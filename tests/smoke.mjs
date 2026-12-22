// Smoke tests for CARAPACE — Level 01: The Shattered Nave backend & SQLite runs API.

import assert from 'node:assert/strict';
import { createCarapaceServer } from '../server/index.mjs';

const app = createCarapaceServer({ dbPath: ':memory:' });
await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
const { port } = app.server.address();
const base = `http://127.0.0.1:${port}`;

try {
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);

  const html = await (await fetch(`${base}/`)).text();
  assert.match(html, /THE SHATTERED NAVE/);
  assert.match(html, /PAUSED/);

  const bad = await fetch(`${base}/../package.json`);
  assert.ok(bad.status === 403 || bad.status === 404);

  const save = await (await fetch(`${base}/api/runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ levelId: 'nave-01', playerName: 'Glass Knight', durationSec: 18.4, panesShattered: 5, propsKnocked: 9, spawnedCount: 2 }),
  })).json();
  assert.equal(save.run.panesShattered, 5);

  const list = await (await fetch(`${base}/api/runs?levelId=nave-01`)).json();
  assert.equal(list.runs.length, 1);
  assert.equal(list.runs[0].durationSec, 18.4);

  console.log('✓ All Level 01 backend, SQLite runs, pause/HUD serving, and security checks passed!');
} finally {
  app.close();
}
