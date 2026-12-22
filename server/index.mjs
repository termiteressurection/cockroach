// CARAPACE Server — clean zero-dependency HTTP static + SQLite records server for The Shattered Nave.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CarapaceDB } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DEFAULT_DB = path.join(ROOT_DIR, 'data', 'carapace.db');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export function createCarapaceServer({ dbPath = DEFAULT_DB } = {}) {
  const db = new CarapaceDB(dbPath);

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJSON(res, 200, { ok: true, engine: 'CARAPACE 1985 Glass Physics Engine v0.2' });
      }
      if (pathname === '/api/runs' && req.method === 'GET') {
        const levelId = reqUrl.searchParams.get('levelId') || 'nave-01';
        return sendJSON(res, 200, { runs: db.getRecords(levelId) });
      }
      if (pathname === '/api/runs' && req.method === 'POST') {
        const body = await readJSON(req);
        const run = db.recordRun(body);
        return sendJSON(res, 201, { run, runs: db.getRecords(run.levelId) });
      }
      if (pathname.startsWith('/api/')) {
        return sendJSON(res, 404, { error: 'Not found' });
      }
      return serveStatic(pathname, res);
    } catch (err) {
      if (!res.headersSent) {
        sendJSON(res, err.statusCode || 500, { error: err.message || 'Server error' });
      }
    }
  });

  return {
    server,
    db,
    close() {
      server.close();
      db.close();
    },
  };
}

function serveStatic(pathname, res) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, rel);
  if (!fullPath.startsWith(PUBLIC_DIR + path.sep) && fullPath !== PUBLIC_DIR) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(fullPath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(fullPath).pipe(res);
  });
}

function sendJSON(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readJSON(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 32 * 1024) {
        const e = new Error('Payload too large');
        e.statusCode = 413;
        reject(e);
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch {
        const e = new Error('Invalid JSON');
        e.statusCode = 400;
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  const port = Number(process.env.PORT) || 4321;
  const host = process.env.HOST || '127.0.0.1';
  const app = createCarapaceServer();
  app.server.listen(port, host, () => {
    console.log(`\n  ✦ CARAPACE — Level 01: The Shattered Nave at http://${host}:${port}\n`);
  });
  process.on('SIGINT', () => { app.close(); process.exit(0); });
  process.on('SIGTERM', () => { app.close(); process.exit(0); });
}
