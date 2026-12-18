#!/usr/bin/env node
/**
 * Zero-dependency local HTTP CONNECT proxy wrapper for `eas` that caps upload
 * throughput (client -> upstream) to avoid saturating home router uplinks
 * (bufferbloat) during EAS build archive uploads.
 *
 * Downloads (upstream -> client) are never throttled.
 *
 * Override or disable via EAS_UPLOAD_MBPS:
 *   EAS_UPLOAD_MBPS=18 npm run build:dev   # 18 Mbit/s cap
 *   EAS_UPLOAD_MBPS=off npm run build:dev  # bypass proxy completely
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DEFAULT_UPLOAD_MBPS = 15;
const DEFAULT_CHUNK_SIZE = 16 * 1024;
const DEFAULT_MIN_BURST_BYTES = 32 * 1024;
// Cover at least one ~15.6 ms Windows timer tick (with margin) so coarse
// setTimeout wakeups don't clip earned tokens and undershoot the target cap.
const DEFAULT_BURST_SECONDS = 0.025;

export function parseUploadMbps(raw = process.env.EAS_UPLOAD_MBPS) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return DEFAULT_UPLOAD_MBPS;
  }
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === '0' || normalized === 'off' || normalized === 'false') {
    return null;
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(
      `Invalid EAS_UPLOAD_MBPS value "${raw}". Use a positive number (Mbit/s), 0, or "off".`,
    );
  }
  return value;
}

export function createTokenBucket(
  bytesPerSec,
  maxBurstBytes = Math.max(DEFAULT_MIN_BURST_BYTES, Math.ceil(bytesPerSec * DEFAULT_BURST_SECONDS)),
) {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    throw new Error(`Invalid bytesPerSec: ${bytesPerSec}`);
  }
  const burst = Math.max(1, maxBurstBytes);
  let tokens = burst;
  let lastNs = process.hrtime.bigint();
  let timer = null;
  const queue = [];

  function refill() {
    const nowNs = process.hrtime.bigint();
    const elapsedNs = nowNs - lastNs;
    if (elapsedNs > 0n) {
      tokens = Math.min(burst, tokens + (Number(elapsedNs) / 1e9) * bytesPerSec);
      lastNs = nowNs;
    }
  }

  function schedule() {
    if (timer || queue.length === 0) return;
    refill();
    const head = queue[0];
    const deficit = head.bytes - tokens;
    const waitMs = deficit <= 0 ? 0 : Math.max(1, Math.ceil((deficit / bytesPerSec) * 1000));
    timer = setTimeout(() => {
      timer = null;
      drain();
    }, waitMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  function drain() {
    while (queue.length > 0) {
      const head = queue[0];
      if (head.cancelled) {
        queue.shift();
        continue;
      }
      refill();
      if (tokens >= head.bytes) {
        tokens -= head.bytes;
        queue.shift();
        head.resolve();
      } else {
        schedule();
        return;
      }
    }
  }

  function consume(bytes) {
    if (bytes <= 0) return Promise.resolve();
    const capped = Math.min(bytes, burst);
    refill();
    if (queue.length === 0 && tokens >= capped) {
      tokens -= capped;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      queue.push({ bytes: capped, resolve, cancelled: false });
      schedule();
    });
  }

  function cancel(entry) {
    entry.cancelled = true;
  }

  function consumeCancellable(bytes) {
    if (bytes <= 0) return { promise: Promise.resolve(), cancel: () => {} };
    const capped = Math.min(bytes, burst);
    refill();
    if (queue.length === 0 && tokens >= capped) {
      tokens -= capped;
      return { promise: Promise.resolve(), cancel: () => {} };
    }
    let entry;
    const promise = new Promise((resolve) => {
      entry = { bytes: capped, resolve, cancelled: false };
      queue.push(entry);
      schedule();
    });
    return {
      promise,
      cancel: () => {
        if (entry) {
          cancel(entry);
          entry.resolve();
        }
      },
    };
  }

  return { consume, consumeCancellable };
}

export function createThrottleTransform(bucket, chunkSize = DEFAULT_CHUNK_SIZE) {
  let pendingCancel = null;
  let closed = false;

  return new Transform({
    async transform(chunk, _encoding, callback) {
      try {
        for (let offset = 0; offset < chunk.length; offset += chunkSize) {
          if (closed || this.destroyed) {
            callback();
            return;
          }
          const slice = chunk.subarray(offset, Math.min(offset + chunkSize, chunk.length));
          const req = bucket.consumeCancellable(slice.length);
          pendingCancel = req.cancel;
          await req.promise;
          pendingCancel = null;
          if (closed || this.destroyed) {
            callback();
            return;
          }
          this.push(slice);
        }
        callback();
      } catch (err) {
        callback(err);
      }
    },
    destroy(err, callback) {
      closed = true;
      if (pendingCancel) {
        pendingCancel();
        pendingCancel = null;
      }
      callback(err);
    },
  });
}

function parseConnectTarget(authority) {
  if (!authority) return null;
  let parsed;
  try {
    parsed = new URL(`http://${authority}`);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  const port = parsed.port ? Number(parsed.port) : 443;
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }
  return { host, port };
}

export async function startThrottleProxy({
  mbps = DEFAULT_UPLOAD_MBPS,
  chunkSize = DEFAULT_CHUNK_SIZE,
  maxBurstBytes,
} = {}) {
  const bytesPerSec = (mbps * 1_000_000) / 8;
  const bucket = createTokenBucket(bytesPerSec, maxBurstBytes);
  const sockets = new Set();

  const server = http.createServer((_req, res) => {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('CONNECT method required\n');
  });

  server.on('connect', (req, clientSocket, head) => {
    const target = parseConnectTarget(req.url);
    if (!target) {
      if (!clientSocket.destroyed) {
        clientSocket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      }
      return;
    }

    sockets.add(clientSocket);
    let established = false;
    let throttle = null;

    const upstream = net.connect(target.port, target.host);
    sockets.add(upstream);

    clientSocket.setNoDelay(true);
    upstream.setNoDelay(true);

    const cleanup = () => {
      sockets.delete(clientSocket);
      sockets.delete(upstream);
      if (throttle && !throttle.destroyed) {
        throttle.destroy();
      }
    };

    clientSocket.on('error', () => {
      if (!upstream.destroyed) upstream.destroy();
      cleanup();
    });

    upstream.on('error', () => {
      if (!established && !clientSocket.destroyed) {
        clientSocket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
      } else if (!clientSocket.destroyed) {
        clientSocket.destroy();
      }
      cleanup();
    });

    clientSocket.on('close', () => {
      if (!upstream.destroyed) upstream.destroy();
      cleanup();
    });

    upstream.on('close', () => {
      if (!clientSocket.destroyed) clientSocket.destroy();
      cleanup();
    });

    upstream.on('connect', () => {
      if (clientSocket.destroyed) {
        upstream.destroy();
        cleanup();
        return;
      }
      established = true;
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');

      // Downloads (upstream -> client) stay unthrottled.
      upstream.pipe(clientSocket);

      // Uploads (client -> upstream) pass through the shared token bucket.
      throttle = createThrottleTransform(bucket, chunkSize);
      throttle.on('error', () => {
        if (!upstream.destroyed) upstream.destroy();
        if (!clientSocket.destroyed) clientSocket.destroy();
      });

      if (head && head.length > 0) {
        throttle.write(head);
      }
      clientSocket.pipe(throttle).pipe(upstream);
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  server.unref();
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}`;

  async function close() {
    for (const sock of sockets) {
      if (!sock.destroyed) sock.destroy();
    }
    sockets.clear();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, url, port: address.port, bytesPerSec, close };
}

function findOnPath(filename) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, filename);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function quoteCmdArg(arg) {
  if (/^[a-zA-Z0-9_./:\\=-]+$/.test(arg)) {
    return arg;
  }
  return `"${arg.replace(/"/g, '""')}"`;
}

export function resolveEasInvocation(easArgs) {
  if (process.platform !== 'win32') {
    return { command: 'eas', args: easArgs, shell: false };
  }

  const easCmd = findOnPath('eas.cmd');
  if (easCmd) {
    const easBinRun = path.join(path.dirname(easCmd), 'node_modules', 'eas-cli', 'bin', 'run');
    if (fs.existsSync(easBinRun)) {
      return {
        command: process.execPath,
        args: [easBinRun, ...easArgs],
        shell: false,
      };
    }
    return {
      command: easCmd,
      args: easArgs.map(quoteCmdArg),
      shell: true,
    };
  }

  const easExe = findOnPath('eas.exe');
  if (easExe) {
    return { command: easExe, args: easArgs, shell: false };
  }

  return {
    command: 'eas.cmd',
    args: easArgs.map(quoteCmdArg),
    shell: true,
  };
}

async function main() {
  const easArgs = process.argv.slice(2);
  let mbps;
  try {
    mbps = parseUploadMbps(process.env.EAS_UPLOAD_MBPS);
  } catch (err) {
    console.error(`[eas-throttled] ${err.message}`);
    process.exit(1);
  }

  let proxy = null;
  const childEnv = { ...process.env };

  if (mbps === null) {
    console.log(
      `[eas-throttled] Upload cap disabled (EAS_UPLOAD_MBPS=${process.env.EAS_UPLOAD_MBPS}).`,
    );
  } else {
    proxy = await startThrottleProxy({ mbps });
    childEnv.https_proxy = proxy.url;
    childEnv.HTTPS_PROXY = proxy.url;
    console.log(
      `[eas-throttled] Upload cap active: ${mbps} Mbit/s (${(proxy.bytesPerSec / 1_000_000).toFixed(2)} MB/s) via local proxy (override with EAS_UPLOAD_MBPS)`,
    );
  }

  const invocation = resolveEasInvocation(easArgs);
  const child = spawn(invocation.command, invocation.args, {
    cwd: path.join(ROOT, 'apps', 'mobile'),
    stdio: 'inherit',
    env: childEnv,
    shell: invocation.shell,
  });

  const forwardSignal = (sig) => {
    if (!child.killed) {
      try {
        child.kill(sig);
      } catch {
        // Ignore errors when forwarding signals to an exiting child.
      }
    }
  };

  process.on('SIGINT', forwardSignal);
  process.on('SIGTERM', forwardSignal);

  const finalize = async (code, signal) => {
    process.off('SIGINT', forwardSignal);
    process.off('SIGTERM', forwardSignal);
    if (proxy) {
      await proxy.close();
      proxy = null;
    }
    if (typeof code === 'number') {
      process.exit(code);
    }
    process.exit(signal ? 1 : 0);
  };

  child.once('error', async (err) => {
    console.error(`[eas-throttled] Failed to launch eas: ${err.message}`);
    await finalize(1, null);
  });

  child.once('exit', (code, signal) => {
    void finalize(code, signal);
  });
}

const isDirectRun =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  main().catch((err) => {
    console.error(`[eas-throttled] ${err.message}`);
    process.exit(1);
  });
}
