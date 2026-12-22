// Minimal custom SQLite store for Level 01 sandbox runs & best records (Node 24 built-in node:sqlite).

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export class CarapaceDB {
  constructor(dbPath) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS level_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        level_id TEXT NOT NULL,
        player_name TEXT NOT NULL,
        duration_sec REAL NOT NULL,
        panes_shattered INTEGER NOT NULL,
        props_knocked INTEGER NOT NULL,
        spawned_count INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
  }

  recordRun({ levelId = 'nave-01', playerName = 'Glass Knight', durationSec = 0, panesShattered = 0, propsKnocked = 0, spawnedCount = 0 }) {
    const now = Date.now();
    const safeName = String(playerName || 'Glass Knight').trim().slice(0, 28) || 'Glass Knight';
    const dur = Math.max(0.1, Number(durationSec) || 0.1);
    const panes = Math.max(0, Math.floor(Number(panesShattered) || 0));
    const knocked = Math.max(0, Math.floor(Number(propsKnocked) || 0));
    const spawned = Math.max(0, Math.floor(Number(spawnedCount) || 0));
    const res = this.db.prepare(`
      INSERT INTO level_runs (level_id, player_name, duration_sec, panes_shattered, props_knocked, spawned_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(String(levelId).slice(0, 32), safeName, dur, panes, knocked, spawned, now);
    return {
      id: Number(res.lastInsertRowid),
      levelId, playerName: safeName, durationSec: dur, panesShattered: panes, propsKnocked: knocked, spawnedCount: spawned, createdAt: now,
    };
  }

  getRecords(levelId = 'nave-01') {
    const rows = this.db.prepare(`
      SELECT id, level_id AS levelId, player_name AS playerName, duration_sec AS durationSec,
             panes_shattered AS panesShattered, props_knocked AS propsKnocked,
             spawned_count AS spawnedCount, created_at AS createdAt
      FROM level_runs WHERE level_id = ?
      ORDER BY duration_sec ASC LIMIT 10
    `).all(String(levelId).slice(0, 32));
    return rows;
  }

  close() {
    this.db.close();
  }
}
