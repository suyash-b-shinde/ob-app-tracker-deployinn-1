// Production server for the OB APP Tracker. No dependencies (Node 18+).
//
// What it does:
//  1. Serves the Angular browser build (dist, or STATIC_DIR).
//  2. Falls back to index.html for any route that is not a file, so refreshing /jobs,
//     /tracker or /reset-password works (SPA routing).
//  3. Injects Supabase configuration from runtime environment variables into index.html:
//       SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY
//     Only the publishable key is accepted. A privileged key stops the server at startup.
//  4. Listens on PORT (set by the hosting platform) or 8080.
//
// Run locally:  npm run build && SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... npm start

import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const STATIC_DIR = resolve(process.env.STATIC_DIR || join(here, 'dist'));
const PORT = Number(process.env.PORT || 8080);
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_KEY = (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();

const PRIVILEGED = /service_role|sb_secret_/i;
const SUPABASE_URL_OK = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;

if (PRIVILEGED.test(SUPABASE_KEY)) {
  console.error('FATAL: SUPABASE_PUBLISHABLE_KEY looks like a privileged key. Use the publishable key only. Exiting.');
  process.exit(1);
}
if (!existsSync(join(STATIC_DIR, 'index.html'))) {
  console.error(`FATAL: no build found at ${STATIC_DIR}. Run "npm run build" first.`);
  process.exit(1);
}

const runtimeConfig = {
  supabaseUrl: SUPABASE_URL_OK.test(SUPABASE_URL) ? SUPABASE_URL : '',
  supabasePublishableKey: SUPABASE_KEY,
};
if (!runtimeConfig.supabaseUrl || !runtimeConfig.supabasePublishableKey) {
  console.warn('WARNING: SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is missing or invalid. The app will show the setup screen.');
}

// Serialise safely for an inline <script>: escape "<" so "</script>" cannot appear.
const configScript =
  '<script>window.__APP_CONFIG__=' +
  JSON.stringify(runtimeConfig).replace(/</g, '\\u003c') +
  ';</script>';

const indexTemplate = readFileSync(join(STATIC_DIR, 'index.html'), 'utf8');
const indexHtml = indexTemplate.includes('<head>')
  ? indexTemplate.replace('<head>', '<head>' + configScript)
  : configScript + indexTemplate;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

// Angular emits content-hashed file names (for example main-ABCD1234.js). Those can be cached forever.
const HASHED = /-[A-Z0-9]{8}\.[a-z0-9]+$/i;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

/** Resolves a URL path to a file inside STATIC_DIR, or null if it would escape the folder. */
function safeFilePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const candidate = normalize(join(STATIC_DIR, decoded));
  if (candidate !== STATIC_DIR && !candidate.startsWith(STATIC_DIR + sep)) return null;
  return candidate;
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD', 'Content-Type': 'text/plain' });
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;

  if (pathname === '/healthz') {
    return send(res, 200, 'ok', { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
  }

  const file = safeFilePath(pathname);
  if (file === null) return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain' });

  const isFile = existsSync(file) && statSync(file).isFile();

  if (isFile && file !== join(STATIC_DIR, 'index.html')) {
    const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
    const cache = HASHED.test(file) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
    const body = readFileSync(file);
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': cache, 'Content-Length': body.length });
    return req.method === 'HEAD' ? res.end() : res.end(body);
  }

  // A missing file with an extension (for example /missing.js) is a real 404, not an app route.
  if (extname(pathname) && !isFile) {
    return send(res, 404, 'Not Found', { 'Content-Type': 'text/plain' });
  }

  // Any other path is an Angular route: return the app shell with runtime config.
  const body = Buffer.from(indexHtml, 'utf8');
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': TYPES['.html'],
    'Cache-Control': 'no-cache',
    'Content-Length': body.length,
  });
  return req.method === 'HEAD' ? res.end() : res.end(body);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`OB APP Tracker listening on port ${PORT}, serving ${STATIC_DIR}`);
});
