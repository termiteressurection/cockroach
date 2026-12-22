// CARAPACE Server — zero-dependency custom HTTP + REST API + SQLite + WebSocket room hub.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CarapaceDB } from './db.mjs';
import { upgradeToWebSocket } from './ws.mjs';
import { getRoomBlueprint } from './rooms.mjs';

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
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

export function createCarapaceServer({ dbPath = DEFAULT_DB } = {}) {
  const db = new CarapaceDB(dbPath);
  const peersByRoom = new Map(); // roomId -> Map<clientId, { conn, meta }>

  function getRoomPeers(roomId) {
    if (!peersByRoom.has(roomId)) peersByRoom.set(roomId, new Map());
    return peersByRoom.get(roomId);
  }

  function broadcast(roomId, msg, exceptClientId = null) {
    const peers = peersByRoom.get(roomId);
    if (!peers) return;
    for (const [id, peer] of peers.entries()) {
      if (id === exceptClientId) continue;
      peer.conn.sendJSON(msg);
    }
  }

  function countOnline(roomId) {
    return peersByRoom.get(roomId)?.size || 0;
  }

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJSON(res, 200, {
          ok: true,
          engine: 'CARAPACE Engine v0.1',
          uptimeSec: Math.round(process.uptime()),
          onlineTotal: [...peersByRoom.values()].reduce((s, m) => s + m.size, 0),
        });
      }

      if (pathname === '/api/rooms' && req.method === 'GET') {
        const rooms = db.listRooms().map((r) => ({ ...r, onlineCount: countOnline(r.id) }));
        return sendJSON(res, 200, { rooms });
      }

      const stateMatch = pathname.match(/^\/api\/rooms\/([a-z0-9_-]+)\/state$/);
      if (stateMatch && req.method === 'GET') {
        const state = db.getRoomState(stateMatch[1]);
        state.room.onlineCount = countOnline(state.room.id);
        return sendJSON(res, 200, state);
      }

      if (pathname === '/api/profile' && req.method === 'GET') {
        const clientId = reqUrl.searchParams.get('clientId') || 'guest';
        return sendJSON(res, 200, { profile: db.getOrCreateProfile(clientId) });
      }

      if (pathname === '/api/profile' && req.method === 'PUT') {
        const body = await readJSON(req);
        const profile = db.updateProfile(body);
        return sendJSON(res, 200, { profile });
      }

      const collectMatch = pathname.match(/^\/api\/rooms\/([a-z0-9_-]+)\/collect$/);
      if (collectMatch && req.method === 'POST') {
        const body = await readJSON(req);
        const roomId = getRoomBlueprint(collectMatch[1]).id;
        const result = db.collectNode(roomId, body.nodeId, body.author);
        if (result.ok) {
          broadcast(roomId, { type: 'node_collected', ...result, author: body.author });
        }
        return sendJSON(res, result.ok ? 200 : 409, result);
      }

      const glyphMatch = pathname.match(/^\/api\/rooms\/([a-z0-9_-]+)\/glyphs$/);
      if (glyphMatch && req.method === 'POST') {
        const body = await readJSON(req);
        const roomId = getRoomBlueprint(glyphMatch[1]).id;
        const glyph = db.addGlyph(roomId, body);
        broadcast(roomId, { type: 'glyph_added', glyph });
        return sendJSON(res, 201, { glyph });
      }

      const memMatch = pathname.match(/^\/api\/rooms\/([a-z0-9_-]+)\/memories$/);
      if (memMatch && req.method === 'POST') {
        const body = await readJSON(req);
        const roomId = getRoomBlueprint(memMatch[1]).id;
        const memory = db.addMemory(roomId, body.kind || 'note', body.text, body.author);
        broadcast(roomId, { type: 'memory_added', memory });
        return sendJSON(res, 201, { memory });
      }

      const weatherMatch = pathname.match(/^\/api\/rooms\/([a-z0-9_-]+)\/weather$/);
      if (weatherMatch && req.method === 'POST') {
        const body = await readJSON(req);
        const roomId = getRoomBlueprint(weatherMatch[1]).id;
        const room = db.setWeather(roomId, body.weather, body.worldTime);
        broadcast(roomId, { type: 'weather_changed', room });
        return sendJSON(res, 200, { room });
      }

      const chirpMatch = pathname.match(/^\/api\/rooms\/([a-z0-9_-]+)\/chirp$/);
      if (chirpMatch && req.method === 'POST') {
        const body = await readJSON(req);
        const roomId = getRoomBlueprint(chirpMatch[1]).id;
        broadcast(roomId, {
          type: 'chirp',
          clientId: body.clientId,
          author: body.author,
          x: Number(body.x) || 0,
          y: Number(body.y) || 0,
          z: Number(body.z) || 0,
          color: body.color || '#72f7ff',
        });
        return sendJSON(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/')) {
        return sendJSON(res, 404, { error: 'Not found' });
      }

      return serveStatic(pathname, res);
    } catch (err) {
      console.error('CARAPACE request error:', err);
      if (!res.headersSent) {
        sendJSON(res, err.statusCode || 500, { error: err.message || 'Server error' });
      }
    }
  });

  server.on('upgrade', (req, socket) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const conn = upgradeToWebSocket(req, socket);
    if (!conn) return;

    const clientId = (reqUrl.searchParams.get('clientId') || `r-${Math.random().toString(36).slice(2, 10)}`).slice(0, 48);
    let roomId = getRoomBlueprint(reqUrl.searchParams.get('room') || 'kitchen').id;
    const roomPeers = getRoomPeers(roomId);
    const meta = { clientId, roomId, state: null };
    roomPeers.set(clientId, { conn, meta });

    conn.sendJSON({
      type: 'welcome',
      clientId,
      roomId,
      onlineCount: roomPeers.size,
      peers: [...roomPeers.values()]
        .filter((p) => p.meta.clientId !== clientId && p.meta.state)
        .map((p) => p.meta.state),
    });
    broadcast(roomId, { type: 'presence', onlineCount: roomPeers.size }, clientId);

    conn.setHandlers({
      onMessage(msg) {
        if (!msg || typeof msg.type !== 'string') return;
        if (msg.type === 'state') {
          const safeState = {
            clientId,
            name: String(msg.name || 'Wanderer').slice(0, 24),
            x: num(msg.x, -6, 6, 0),
            y: num(msg.y, -0.5, 4.5, 0),
            z: num(msg.z, -6, 6, 0),
            nx: num(msg.nx, -1, 1, 0),
            ny: num(msg.ny, -1, 1, 1),
            nz: num(msg.nz, -1, 1, 0),
            fx: num(msg.fx, -1, 1, 0),
            fy: num(msg.fy, -1, 1, 0),
            fz: num(msg.fz, -1, 1, 1),
            speed: num(msg.speed, 0, 12, 0),
            huePrimary: num(msg.huePrimary, 0, 1, 0.49),
            hueShift: num(msg.hueShift, 0, 1, 0.86),
            glowIntensity: num(msg.glowIntensity, 0, 1, 0.72),
            carrying: msg.carrying ? String(msg.carrying).slice(0, 20) : null,
            vision: Boolean(msg.vision),
          };
          meta.state = safeState;
          broadcast(roomId, { type: 'peer_state', peer: safeState }, clientId);
        } else if (msg.type === 'chirp') {
          broadcast(roomId, {
            type: 'chirp',
            clientId,
            x: num(msg.x, -6, 6, 0),
            y: num(msg.y, -0.5, 4.5, 0),
            z: num(msg.z, -6, 6, 0),
            color: /^#[0-9a-fA-F]{6}$/.test(msg.color || '') ? msg.color : '#6bf4ff',
          }, clientId);
        } else if (msg.type === 'room_switch') {
          const nextRoom = getRoomBlueprint(msg.roomId).id;
          if (nextRoom !== roomId) {
            const oldPeers = getRoomPeers(roomId);
            oldPeers.delete(clientId);
            broadcast(roomId, { type: 'peer_left', clientId, onlineCount: oldPeers.size });
            roomId = nextRoom;
            meta.roomId = nextRoom;
            meta.state = null;
            const nextPeers = getRoomPeers(roomId);
            nextPeers.set(clientId, { conn, meta });
            conn.sendJSON({
              type: 'welcome',
              clientId,
              roomId,
              onlineCount: nextPeers.size,
              peers: [...nextPeers.values()]
                .filter((p) => p.meta.clientId !== clientId && p.meta.state)
                .map((p) => p.meta.state),
            });
            broadcast(roomId, { type: 'presence', onlineCount: nextPeers.size }, clientId);
          }
        }
      },
      onClose() {
        const currentPeers = getRoomPeers(roomId);
        currentPeers.delete(clientId);
        broadcast(roomId, { type: 'peer_left', clientId, onlineCount: currentPeers.size });
      },
    });
  });

  const ticker = setInterval(() => {
    const { respawned, clocks } = db.tickWorld();
    for (const node of respawned) {
      broadcast(node.roomId, { type: 'node_respawned', node });
    }
    for (const clock of clocks) {
      broadcast(clock.id, { type: 'world_tick', clock });
    }
  }, 1000);
  ticker.unref();

  return {
    server,
    db,
    close() {
      clearInterval(ticker);
      for (const peers of peersByRoom.values()) {
        for (const p of peers.values()) p.conn.close(1001);
      }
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
    const ext = path.extname(fullPath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(fullPath).pipe(res);
  });
}

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJSON(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function num(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

// Run directly when executed via `node server/index.mjs`
const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  const port = Number(process.env.PORT) || 4321;
  const host = process.env.HOST || '127.0.0.1';
  const app = createCarapaceServer();
  app.server.listen(port, host, () => {
    console.log(`\n  ✦ CARAPACE Engine Server listening at http://${host}:${port}\n  ✦ Database: ${DEFAULT_DB}\n`);
  });
  const shutdown = () => {
    app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
