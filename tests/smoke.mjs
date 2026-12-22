// End-to-end automated smoke test for CARAPACE's custom HTTP, SQLite DB, REST API, and raw WebSocket multiplayer hub.

import assert from 'node:assert/strict';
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

  // 8. Real standard WebSocket multiplayer sync across two live clients (validates RFC 6455 accept header too!)
  const wsA = await openStandardWS(`ws://127.0.0.1:${port}/ws?room=kitchen&clientId=roach-a`);
  const wsB = await openStandardWS(`ws://127.0.0.1:${port}/ws?room=kitchen&clientId=roach-b`);
  const welcomeA = await wsA.nextJSON();
  assert.equal(welcomeA.type, 'welcome');
  const welcomeB = await wsB.nextJSON();
  assert.equal(welcomeB.type, 'welcome');
  assert.equal(welcomeB.onlineCount, 2);

  wsA.sendJSON({ type: 'state', name: 'Opalina', x: 0.5, y: 1.2, z: -4.25, nx: 0, ny: 0, nz: 1, fx: 0, fy: 1, fz: 0, speed: 2.0 });
  let sawPeerState = false;
  for (let i = 0; i < 6; i++) {
    const msg = await wsB.nextJSON();
    if (msg.type === 'peer_state' && msg.peer.name === 'Opalina' && msg.peer.nz === 1) {
      sawPeerState = true;
      break;
    }
  }
  assert.equal(sawPeerState, true, 'Client B must receive wall-climbing state from Client A');

  wsA.close();
  wsB.close();
  console.log('✓ All 8 CARAPACE backend, SQLite, security, and real RFC 6455 WebSocket checks passed!');
} finally {
  app.close();
}

function openStandardWS(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = [];
    const waiters = [];
    const push = (obj) => {
      if (waiters.length > 0) waiters.shift()(obj);
      else queue.push(obj);
    };
    ws.addEventListener('message', (ev) => {
      try { push(JSON.parse(ev.data)); } catch { /* ignore */ }
    });
    ws.addEventListener('open', () => {
      resolve({
        sendJSON(obj) { ws.send(JSON.stringify(obj)); },
        nextJSON() {
          if (queue.length > 0) return Promise.resolve(queue.shift());
          return new Promise((res) => waiters.push(res));
        },
        close() { ws.close(); },
      });
    });
    ws.addEventListener('error', (err) => reject(err));
  });
}
