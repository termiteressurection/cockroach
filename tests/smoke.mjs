// End-to-end automated smoke test for CARAPACE's custom HTTP, SQLite DB, REST API, and raw WebSocket multiplayer hub.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import { createCarapaceServer } from '../server/index.mjs';

const app = createCarapaceServer({ dbPath: ':memory:' });

await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const { port } = app.server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  // 1. Health check
  const health = await (await fetch(`${baseUrl}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.match(health.engine, /CARAPACE/);

  // 2. Rooms seeded
  const { rooms } = await (await fetch(`${baseUrl}/api/rooms`)).json();
  assert.equal(rooms.length, 3);
  assert.ok(rooms.some((r) => r.id === 'kitchen'));

  // 3. Static asset serves index.html cleanly
  const html = await (await fetch(`${baseUrl}/`)).text();
  assert.match(html, /CARAPACE/);

  // 4. Path traversal blocked
  const badPath = await fetch(`${baseUrl}/../package.json`);
  assert.ok(badPath.status === 403 || badPath.status === 404);

  // 5. Profile create & update persists in SQLite
  const p1 = await (await fetch(`${baseUrl}/api/profile?clientId=test-roach-1`)).json();
  assert.equal(p1.profile.clientId, 'test-roach-1');
  const p2 = await (
    await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: 'test-roach-1', displayName: 'Opalina', huePrimary: 0.77 }),
    })
  ).json();
  assert.equal(p2.profile.displayName, 'Opalina');
  assert.equal(p2.profile.huePrimary, 0.77);

  // 6. Room state + collecting a treasure unlocks nest item & logs memory
  const before = await (await fetch(`${baseUrl}/api/rooms/kitchen/state`)).json();
  const treasure = before.nodes.find((n) => n.kind === 'treasure' && n.active);
  assert.ok(treasure, 'expected seeded treasure node');

  const collected = await (
    await fetch(`${baseUrl}/api/rooms/kitchen/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId: treasure.id, author: 'Opalina' }),
    })
  ).json();
  assert.equal(collected.ok, true);
  assert.equal(collected.unlockedTreasure.itemKey, treasure.itemKey);

  // 7. Painting a permanent scent glyph persists
  const glyphRes = await (
    await fetch(`${baseUrl}/api/rooms/kitchen/glyphs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'wonder', x: 1.1, y: 0.02, z: -0.5, nx: 0, ny: 1, nz: 0, author: 'Opalina' }),
    })
  ).json();
  assert.equal(glyphRes.glyph.kind, 'wonder');

  const after = await (await fetch(`${baseUrl}/api/rooms/kitchen/state`)).json();
  assert.ok(after.nestItems.some((i) => i.itemKey === treasure.itemKey));
  assert.ok(after.glyphs.some((g) => g.id === glyphRes.glyph.id));

  // 8. Raw WebSocket multiplayer sync across two live clients!
  const wsA = await connectRawWS(port, 'kitchen', 'roach-a');
  const wsB = await connectRawWS(port, 'kitchen', 'roach-b');
  const welcomeA = await wsA.nextJSON();
  assert.equal(welcomeA.type, 'welcome');
  const welcomeB = await wsB.nextJSON();
  assert.equal(welcomeB.type, 'welcome');
  assert.equal(welcomeB.onlineCount, 2);

  wsA.sendJSON({ type: 'state', name: 'Opalina', x: 0.5, y: 1.2, z: -4.25, nx: 0, ny: 0, nz: 1, fx: 0, fy: 1, fz: 0, speed: 2.0 });
  let sawPeerState = false;
  for (let i = 0; i < 4; i++) {
    const msg = await wsB.nextJSON();
    if (msg.type === 'peer_state' && msg.peer.name === 'Opalina' && msg.peer.nz === 1) {
      sawPeerState = true;
      break;
    }
  }
  assert.equal(sawPeerState, true, 'Client B must receive wall-climbing state from Client A');

  wsA.close();
  wsB.close();
  console.log('✓ All 8 CARAPACE backend, SQLite, security, and live WebSocket multiplayer checks passed!');
} finally {
  app.close();
}

function connectRawWS(port, room, clientId) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const sock = net.createConnection(port, '127.0.0.1');
    let raw = Buffer.alloc(0);
    let upgraded = false;
    const queue = [];
    const waiters = [];

    const push = (obj) => {
      if (waiters.length > 0) waiters.shift()(obj);
      else queue.push(obj);
    };

    sock.on('connect', () => {
      sock.write(
        `GET /ws?room=${room}&clientId=${clientId} HTTP/1.1\r\n` +
        `Host: 127.0.0.1:${port}\r\n` +
        `Upgrade: websocket\r\n` +
        `Connection: Upgrade\r\n` +
        `Sec-WebSocket-Key: ${key}\r\n` +
        `Sec-WebSocket-Version: 13\r\n\r\n`
      );
    });

    sock.on('data', (chunk) => {
      raw = Buffer.concat([raw, chunk]);
      if (!upgraded) {
        const idx = raw.indexOf('\r\n\r\n');
        if (idx === -1) return;
        upgraded = true;
        raw = raw.subarray(idx + 4);
        resolve({
          sendJSON(obj) {
            const payload = Buffer.from(JSON.stringify(obj), 'utf8');
            const mask = crypto.randomBytes(4);
            const masked = Buffer.from(payload);
            for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3];
            const hdr = payload.length < 126
              ? Buffer.from([0x81, 0x80 | payload.length])
              : Buffer.from([0x81, 0x80 | 126, (payload.length >> 8) & 255, payload.length & 255]);
            sock.write(Buffer.concat([hdr, mask, masked]));
          },
          nextJSON() {
            if (queue.length > 0) return Promise.resolve(queue.shift());
            return new Promise((res) => waiters.push(res));
          },
          close() {
            sock.destroy();
          },
        });
      }

      while (raw.length >= 2) {
        let len = raw[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (raw.length < 4) return;
          len = raw.readUInt16BE(2);
          off = 4;
        }
        if (raw.length < off + len) return;
        const body = raw.subarray(off, off + len);
        raw = raw.subarray(off + len);
        try {
          push(JSON.parse(body.toString('utf8')));
        } catch {
          // ignore
        }
      }
    });

    sock.on('error', reject);
  });
}
