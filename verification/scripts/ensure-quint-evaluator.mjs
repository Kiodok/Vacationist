import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 1000;

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function loadQuintInternals(repoRoot) {
  const requireFromRoot = createRequire(import.meta.url);
  const quintDist = join(repoRoot, 'node_modules', '@informalsystems', 'quint', 'dist', 'src');
  try {
    const { QUINT_EVALUATOR_VERSION } = requireFromRoot(join(quintDist, 'rust', 'binaryManager.js'));
    const { rustEvaluatorDir } = requireFromRoot(join(quintDist, 'config.js'));
    const { releaseTarget } = requireFromRoot(join(quintDist, 'download.js'));
    if (
      typeof QUINT_EVALUATOR_VERSION !== 'string' ||
      typeof rustEvaluatorDir !== 'function' ||
      typeof releaseTarget !== 'function'
    ) {
      throw new Error('Unexpected export shape in @informalsystems/quint internals');
    }
    return { version: QUINT_EVALUATOR_VERSION, rustEvaluatorDir, releaseTarget };
  } catch (err) {
    console.warn(
      `[quint] Could not load @informalsystems/quint internals (${err instanceof Error ? err.message : String(err)}); falling back to Quint's built-in evaluator downloader.`,
    );
    return null;
  }
}

function loadAdmZip(repoRoot) {
  const quintPkgPath = join(repoRoot, 'node_modules', '@informalsystems', 'quint', 'package.json');
  try {
    return createRequire(quintPkgPath)('adm-zip');
  } catch {
    return createRequire(import.meta.url)('adm-zip');
  }
}

async function downloadWithRetry(url, destPath) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'vacationist-quint-fetch' },
      });
      if (!res.ok || !res.body) {
        const err = new Error(`HTTP ${res.status} fetching ${url}`);
        const retryable = res.status === 429 || res.status >= 500;
        if (!retryable) {
          throw Object.assign(err, { nonRetryable: true });
        }
        throw err;
      }
      await pipeline(Readable.fromWeb(res.body), createWriteStream(destPath));
      return;
    } catch (err) {
      lastError = err;
      if (err && typeof err === 'object' && err.nonRetryable) {
        throw err;
      }
      if (attempt < MAX_ATTEMPTS) {
        const delayMs = BASE_BACKOFF_MS * 2 ** (attempt - 1);
        console.warn(
          `[quint] Download attempt ${attempt}/${MAX_ATTEMPTS} failed (${err instanceof Error ? err.message : String(err)}); retrying in ${delayMs}ms...`,
        );
        await sleep(delayMs);
      }
    }
  }
  throw lastError;
}

export async function ensureQuintEvaluator() {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const repoRoot = join(scriptDir, '..', '..');
  const internals = loadQuintInternals(repoRoot);
  if (!internals) {
    return null;
  }

  const { version, rustEvaluatorDir, releaseTarget } = internals;
  const target = releaseTarget(process.platform, process.arch);
  if (target.isLeft()) {
    throw new Error(target.value);
  }

  const { triple, archive } = target.value;
  const executable = process.platform === 'win32' ? 'quint_evaluator.exe' : 'quint_evaluator';
  const assetName = `quint_evaluator-${triple}${archive}`;
  const evaluatorDir = rustEvaluatorDir(version);
  const executablePath = join(evaluatorDir, executable);

  if (existsSync(executablePath)) {
    return executablePath;
  }

  const url = `https://github.com/quint-co/quint/releases/download/evaluator/${version}/${assetName}`;
  const parentDir = dirname(evaluatorDir);
  mkdirSync(parentDir, { recursive: true });
  const tmpDir = mkdtempSync(join(parentDir, 'rust-evaluator-tmp-'));

  try {
    const archivePath = join(tmpDir, assetName);
    await downloadWithRetry(url, archivePath);

    const unpackDir = join(tmpDir, 'unpacked');
    mkdirSync(unpackDir, { recursive: true });

    if (archive === '.tar.gz') {
      execFileSync('tar', ['-xzf', archivePath, '-C', unpackDir]);
    } else if (archive === '.zip') {
      const AdmZip = loadAdmZip(repoRoot);
      const zip = new AdmZip(archivePath);
      zip.extractAllTo(unpackDir, true);
    } else {
      throw new Error(`Unsupported evaluator archive format: ${archive}`);
    }

    const extractedExe = join(unpackDir, executable);
    if (!existsSync(extractedExe)) {
      throw new Error(`Expected evaluator executable not found after extraction: ${extractedExe}`);
    }

    if (process.platform !== 'win32') {
      chmodSync(extractedExe, 0o755);
    }

    mkdirSync(evaluatorDir, { recursive: true });
    try {
      renameSync(extractedExe, executablePath);
    } catch (err) {
      if (!existsSync(executablePath)) {
        throw err;
      }
    }

    console.log(`[quint] Installed Rust evaluator ${version} at ${executablePath}`);
    return executablePath;
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  const selfPath = resolve(fileURLToPath(import.meta.url));
  const invokedPath = resolve(process.argv[1]);
  return process.platform === 'win32'
    ? selfPath.toLowerCase() === invokedPath.toLowerCase()
    : selfPath === invokedPath;
})();

if (isMain) {
  await ensureQuintEvaluator();
}
