import { isDevProject } from './env.ts';

const PROD_ORIGINS = [
  'https://web.vacationist.app',
  'https://vacationist.app',
  'https://www.vacationist.app',
];

const DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
];

export function getAllowedOrigins(): Set<string> {
  return new Set(isDevProject() ? [...PROD_ORIGINS, ...DEV_ORIGINS] : PROD_ORIGINS);
}

export function isOriginAllowed(origin: string | null): boolean {
  if (!origin) return true;
  return getAllowedOrigins().has(origin);
}

export function corsHeaders(
  req: Request,
  methods = 'POST, OPTIONS',
  allowHeaders = 'authorization, x-client-info, apikey, content-type',
): Record<string, string> {
  const origin = req.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowHeaders,
    Vary: 'Origin',
  };
  if (origin && getAllowedOrigins().has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function handleCorsPreflight(
  req: Request,
  methods = 'POST, OPTIONS',
  allowHeaders = 'authorization, x-client-info, apikey, content-type',
): Response | null {
  if (req.method !== 'OPTIONS') return null;
  const origin = req.headers.get('Origin');
  if (origin && !getAllowedOrigins().has(origin)) {
    return new Response('Forbidden', { status: 403, headers: corsHeaders(req, methods, allowHeaders) });
  }
  return new Response(null, { status: 204, headers: corsHeaders(req, methods, allowHeaders) });
}
