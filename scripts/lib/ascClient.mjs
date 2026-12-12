/**
 * Minimal App Store Connect API client: JWT auth (ES256, node:crypto only, no dependency)
 * and a thin fetch wrapper. Used by scripts/appstore-publish.mjs.
 *
 * Credentials come from the environment only (ASC_ISSUER_ID, ASC_KEY_ID, ASC_P8_PATH) and are
 * never logged, never embedded in a request body, and never written to a file by this module.
 */

import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API_BASE = 'https://api.appstoreconnect.apple.com/v1';
const JWT_TTL_SECONDS = 600; // Apple rejects tokens with exp more than 20 minutes out; keep well under.

function base64url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Loads ASC_ISSUER_ID / ASC_KEY_ID / ASC_P8_PATH from the environment. Throws with a clear
 * message (naming the missing variable, never its value) if any are absent.
 */
export function loadAscCredentials() {
  const issuerId = process.env.ASC_ISSUER_ID;
  const keyId = process.env.ASC_KEY_ID;
  const p8Path = process.env.ASC_P8_PATH;
  const missing = [
    !issuerId && 'ASC_ISSUER_ID',
    !keyId && 'ASC_KEY_ID',
    !p8Path && 'ASC_P8_PATH',
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Set them in your shell session; never commit them to a file in this repo.'
    );
  }
  return { issuerId, keyId, p8Path };
}

/**
 * Signs a fresh App Store Connect API JWT.
 *
 * `dsaEncoding: 'ieee-p1363'` is required: Node's default DER (ASN.1) signature encoding for
 * ECDSA is NOT what Apple's verifier expects for ES256 JWTs, and a DER-encoded signature is
 * silently rejected with a bare 401 (no helpful error body) rather than a signature-format error.
 */
export function createAscJwt({ issuerId, keyId, p8Path, ttlSeconds = JWT_TTL_SECONDS }) {
  const privateKey = readFileSync(p8Path, 'utf8');
  const header = { alg: 'ES256', kid: keyId, typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: issuerId, iat: now, exp: now + ttlSeconds, aud: 'appstoreconnect-v1' };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = createSign('SHA256')
    .update(signingInput)
    .sign({ key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${signingInput}.${base64url(signature)}`;
}

export class AscApiError extends Error {
  constructor(message, { status, url, method, body }) {
    super(message);
    this.name = 'AscApiError';
    this.status = status;
    this.url = url;
    this.method = method;
    this.body = body;
  }
}

/**
 * Thin wrapper over the ASC REST API. Re-signs a JWT per call (ES256 signing is cheap; this
 * avoids tracking token expiry across a long-running script run).
 */
export class AscClient {
  constructor(credentials = loadAscCredentials()) {
    this.credentials = credentials;
  }

  _token() {
    return createAscJwt(this.credentials);
  }

  /** Authenticated JSON:API request against api.appstoreconnect.apple.com. */
  async request(method, path, body) {
    const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
    const headers = { Authorization: `Bearer ${this._token()}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return this._handle(res, { method, url });
  }

  /**
   * Uploads one raw-byte chunk to an Asset Library `uploadOperations` entry. These URLs are
   * unauthenticated and time-limited by Apple: no bearer token goes on this request, and the
   * URL itself must never be logged (it is a capability URL).
   */
  async uploadChunk({ method, url, requestHeaders, bytes }) {
    const headers = {};
    for (const h of requestHeaders ?? []) headers[h.name] = h.value;
    const res = await fetch(url, { method, headers, body: bytes });
    return this._handle(res, { method, url: '<upload-operation-url-redacted>' });
  }

  async _handle(res, { method, url }) {
    if (res.status === 429) {
      throw new AscApiError(`Rate limited (429) on ${method} ${url}`, { status: 429, url, method });
    }
    if (!res.ok) {
      let body;
      try {
        body = await res.json();
      } catch {
        body = await res.text().catch(() => '');
      }
      const detail = body?.errors
        ? body.errors.map((e) => `${e.code ?? e.status}: ${e.title ?? ''} ${e.detail ?? ''}`.trim()).join('; ')
        : typeof body === 'string'
          ? body
          : JSON.stringify(body);
      throw new AscApiError(`ASC API error ${res.status} on ${method} ${url}: ${detail}`, {
        status: res.status,
        url,
        method,
        body,
      });
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  get(path) {
    return this.request('GET', path);
  }

  post(path, body) {
    return this.request('POST', path, body);
  }

  patch(path, body) {
    return this.request('PATCH', path, body);
  }

  delete(path) {
    return this.request('DELETE', path);
  }

  /** Follows every page of a JSON:API collection and returns the concatenated `data` array. */
  async getAllPages(path) {
    let next = path;
    const all = [];
    while (next) {
      const page = await this.get(next);
      all.push(...(page?.data ?? []));
      next = page?.links?.next ?? null;
      if (next) next = next.replace(API_BASE, '');
    }
    return all;
  }
}
