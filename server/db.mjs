// Built-in Node 24 SQLite persistence layer for CARAPACE.
// Zero external packages — stores world state, profiles, nest treasures, scent glyphs, and colony memories.

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROOM_BLUEPRINTS, SHELL_PRESETS, getRoomBlueprint } from './rooms.mjs';

const MAX_GLYPHS_PER_ROOM = 160;
const MAX_MEMORIES_PER_ROOM = 80;
const RESPAWN_MS = 26_000;

export class CarapaceDB {
  constructor(dbPath) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this._migrate();
    this._seed();
  }

  _migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        subtitle TEXT NOT NULL,
        harmony INTEGER NOT NULL DEFAULT 32,
        world_time REAL NOT NULL DEFAULT 0.72,
        weather TEXT NOT NULL DEFAULT 'sunrain',
        crumbs_fed INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profiles (
        client_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        shell_preset TEXT NOT NULL,
        hue_primary REAL NOT NULL,
        hue_shift REAL NOT NULL,
        glow_intensity REAL NOT NULL,
        antenna_glow REAL NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS world_nodes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        z REAL NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        respawn_at INTEGER NOT NULL DEFAULT 0,
        item_key TEXT,
        label TEXT NOT NULL,
        color_hex TEXT NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS nest_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL,
        item_key TEXT NOT NULL,
        label TEXT NOT NULL,
        color_hex TEXT NOT NULL,
        found_by TEXT NOT NULL,
        found_at INTEGER NOT NULL,
        slot_index INTEGER NOT NULL,
        UNIQUE(room_id, item_key),
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS glyphs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        z REAL NOT NULL,
        nx REAL NOT NULL,
        ny REAL NOT NULL,
        nz REAL NOT NULL,
        color_hex TEXT NOT NULL,
        author TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        text TEXT NOT NULL,
        author TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );
    `);
  }

  _seed() {
    const now = Date.now();
    const checkRoom = this.db.prepare('SELECT id FROM rooms WHERE id = ?');
    const insertRoom = this.db.prepare(`
      INSERT INTO rooms (id, name, subtitle, harmony, world_time, weather, crumbs_fed, updated_at)
      VALUES (?, ?, ?, 36, ?, ?, 0, ?)
    `);
    const insertNode = this.db.prepare(`
      INSERT INTO world_nodes (room_id, kind, x, y, z, active, respawn_at, item_key, label, color_hex)
      VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?, ?)
    `);
    const insertMemory = this.db.prepare(`
      INSERT INTO memories (room_id, kind, text, author, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    const insertGlyph = this.db.prepare(`
      INSERT INTO glyphs (room_id, kind, x, y, z, nx, ny, nz, color_hex, author, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const bp of ROOM_BLUEPRINTS) {
      if (checkRoom.get(bp.id)) continue;
      insertRoom.run(bp.id, bp.name, bp.subtitle, bp.worldTime, bp.weather, now);
      for (const n of bp.nodes) {
        insertNode.run(bp.id, n.kind, n.x, n.y, n.z, n.itemKey ?? null, n.label, n.color);
      }
      for (const m of bp.seedMemories) {
        insertMemory.run(bp.id, m.kind, m.text, m.author, now);
      }
      for (const g of bp.seedGlyphs) {
        insertGlyph.run(bp.id, g.kind, g.x, g.y, g.z, g.nx, g.ny, g.nz, g.color, g.author, now);
      }
    }
  }

  listRooms() {
    const rows = this.db.prepare(`
      SELECT id, name, subtitle, harmony, world_time AS worldTime, weather, crumbs_fed AS crumbsFed, updated_at AS updatedAt
      FROM rooms
    `).all();
    const nestCount = this.db.prepare('SELECT COUNT(*) AS c FROM nest_items WHERE room_id = ?');
    const glyphCount = this.db.prepare('SELECT COUNT(*) AS c FROM glyphs WHERE room_id = ?');
    return rows.map((r) => {
      const bp = getRoomBlueprint(r.id);
      return {
        ...r,
        colors: bp.colors,
        nestCount: nestCount.get(r.id).c,
        glyphCount: glyphCount.get(r.id).c,
      };
    });
  }

  getRoomState(roomId) {
    const bp = getRoomBlueprint(roomId);
    const room = this.db.prepare(`
      SELECT id, name, subtitle, harmony, world_time AS worldTime, weather, crumbs_fed AS crumbsFed, updated_at AS updatedAt
      FROM rooms WHERE id = ?
    `).get(bp.id);

    const nodes = this.db.prepare(`
      SELECT id, kind, x, y, z, active, respawn_at AS respawnAt, item_key AS itemKey, label, color_hex AS color
      FROM world_nodes WHERE room_id = ? ORDER BY id ASC
    `).all(bp.id);

    const nestItems = this.db.prepare(`
      SELECT id, item_key AS itemKey, label, color_hex AS color, found_by AS foundBy, found_at AS foundAt, slot_index AS slotIndex
      FROM nest_items WHERE room_id = ? ORDER BY slot_index ASC
    `).all(bp.id);

    const glyphs = this.db.prepare(`
      SELECT id, kind, x, y, z, nx, ny, nz, color_hex AS color, author, created_at AS createdAt
      FROM glyphs WHERE room_id = ? ORDER BY id DESC LIMIT ?
    `).all(bp.id, MAX_GLYPHS_PER_ROOM).reverse();

    const memories = this.db.prepare(`
      SELECT id, kind, text, author, created_at AS createdAt
      FROM memories WHERE room_id = ? ORDER BY id DESC LIMIT ?
    `).all(bp.id, MAX_MEMORIES_PER_ROOM);

    return {
      room: {
        ...room,
        nestPos: bp.nestPos,
        colors: bp.colors,
      },
      nodes,
      nestItems,
      glyphs,
      memories,
      shellPresets: SHELL_PRESETS,
    };
  }

  getOrCreateProfile(clientId) {
    const safeId = sanitizeId(clientId);
    let row = this.db.prepare(`
      SELECT client_id AS clientId, display_name AS displayName, shell_preset AS shellPreset,
             hue_primary AS huePrimary, hue_shift AS hueShift, glow_intensity AS glowIntensity,
             antenna_glow AS antennaGlow, updated_at AS updatedAt
      FROM profiles WHERE client_id = ?
    `).get(safeId);

    if (!row) {
      const preset = SHELL_PRESETS[0];
      const now = Date.now();
      const suffix = safeId.slice(-4).toUpperCase();
      row = {
        clientId: safeId,
        displayName: `Luma-${suffix}`,
        shellPreset: preset.id,
        huePrimary: preset.huePrimary,
        hueShift: preset.hueShift,
        glowIntensity: preset.glowIntensity,
        antennaGlow: preset.antennaGlow,
        updatedAt: now,
      };
      this.db.prepare(`
        INSERT INTO profiles (client_id, display_name, shell_preset, hue_primary, hue_shift, glow_intensity, antenna_glow, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        row.clientId, row.displayName, row.shellPreset,
        row.huePrimary, row.hueShift, row.glowIntensity, row.antennaGlow, row.updatedAt
      );
    }
    return row;
  }

  updateProfile(input) {
    const current = this.getOrCreateProfile(input.clientId);
    const displayName = clampText(input.displayName ?? current.displayName, 24) || current.displayName;
    const shellPreset = clampText(input.shellPreset ?? current.shellPreset, 24) || current.shellPreset;
    const huePrimary = clamp01(input.huePrimary, current.huePrimary);
    const hueShift = clamp01(input.hueShift, current.hueShift);
    const glowIntensity = clamp01(input.glowIntensity, current.glowIntensity);
    const antennaGlow = clamp01(input.antennaGlow, current.antennaGlow);
    const now = Date.now();

    this.db.prepare(`
      UPDATE profiles
      SET display_name = ?, shell_preset = ?, hue_primary = ?, hue_shift = ?, glow_intensity = ?, antenna_glow = ?, updated_at = ?
      WHERE client_id = ?
    `).run(displayName, shellPreset, huePrimary, hueShift, glowIntensity, antennaGlow, now, current.clientId);

    return {
      clientId: current.clientId,
      displayName,
      shellPreset,
      huePrimary,
      hueShift,
      glowIntensity,
      antennaGlow,
      updatedAt: now,
    };
  }

  collectNode(roomId, nodeId, authorName) {
    const bp = getRoomBlueprint(roomId);
    const author = clampText(authorName, 24) || 'Wanderer';
    const now = Date.now();
    const node = this.db.prepare(`
      SELECT id, kind, active, item_key AS itemKey, label, color_hex AS color
      FROM world_nodes WHERE id = ? AND room_id = ?
    `).get(Number(nodeId), bp.id);

    if (!node || !node.active) {
      return { ok: false, reason: 'already_collected' };
    }

    const harmonyGain = node.kind === 'treasure' ? 10 : node.kind === 'honey' ? 5 : 4;
    const crumbGain = node.kind === 'crumb' || node.kind === 'honey' ? 1 : 0;
    const respawnAt = node.kind === 'treasure' ? 0 : now + RESPAWN_MS;

    this.db.prepare('UPDATE world_nodes SET active = 0, respawn_at = ? WHERE id = ?').run(respawnAt, node.id);
    this.db.prepare(`
      UPDATE rooms
      SET harmony = MIN(100, harmony + ?),
          crumbs_fed = crumbs_fed + ?,
          updated_at = ?
      WHERE id = ?
    `).run(harmonyGain, crumbGain, now, bp.id);

    let unlockedTreasure = null;
    let memoryText = `${author} carried a ${node.label} toward the bottle-cap nest.`;

    if (node.kind === 'treasure' && node.itemKey) {
      const existing = this.db.prepare('SELECT id FROM nest_items WHERE room_id = ? AND item_key = ?').get(bp.id, node.itemKey);
      if (!existing) {
        const slotIndex = this.db.prepare('SELECT COUNT(*) AS c FROM nest_items WHERE room_id = ?').get(bp.id).c;
        this.db.prepare(`
          INSERT INTO nest_items (room_id, item_key, label, color_hex, found_by, found_at, slot_index)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(bp.id, node.itemKey, node.label, node.color, author, now, slotIndex);
        unlockedTreasure = { itemKey: node.itemKey, label: node.label, color: node.color, foundBy: author, foundAt: now, slotIndex };
        memoryText = `${author} crowned the nest with a gleaming ${node.label}.`;
      }
    } else if (node.kind === 'honey') {
      memoryText = `${author} sipped ${node.label} — the tiles pulsed warmer.`;
    }

    const memory = this.addMemory(bp.id, node.kind, memoryText, author);
    const room = this.db.prepare(`
      SELECT id, harmony, crumbs_fed AS crumbsFed, world_time AS worldTime, weather FROM rooms WHERE id = ?
    `).get(bp.id);

    return { ok: true, nodeId: node.id, respawnAt, room, unlockedTreasure, memory };
  }

  addGlyph(roomId, payload) {
    const bp = getRoomBlueprint(roomId);
    const now = Date.now();
    const kind = ['food', 'home', 'wonder'].includes(payload.kind) ? payload.kind : 'wonder';
    const defaults = { food: '#ffbe55', home: '#ff7ea8', wonder: '#7ef7ff' };
    const color = /^#[0-9a-fA-F]{6}$/.test(payload.color || '') ? payload.color : defaults[kind];
    const author = clampText(payload.author, 24) || 'Wanderer';
    const x = clampRange(payload.x, -6, 6, 0);
    const y = clampRange(payload.y, -0.5, 4.5, 0.02);
    const z = clampRange(payload.z, -6, 6, 0);
    const nx = clampRange(payload.nx, -1, 1, 0);
    const ny = clampRange(payload.ny, -1, 1, 1);
    const nz = clampRange(payload.nz, -1, 1, 0);

    const res = this.db.prepare(`
      INSERT INTO glyphs (room_id, kind, x, y, z, nx, ny, nz, color_hex, author, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(bp.id, kind, x, y, z, nx, ny, nz, color, author, now);

    // Keep room glyph trail bounded and lush
    this.db.prepare(`
      DELETE FROM glyphs WHERE room_id = ? AND id NOT IN (
        SELECT id FROM glyphs WHERE room_id = ? ORDER BY id DESC LIMIT ?
      )
    `).run(bp.id, bp.id, MAX_GLYPHS_PER_ROOM);

    return {
      id: Number(res.lastInsertRowid),
      roomId: bp.id,
      kind, x, y, z, nx, ny, nz, color, author, createdAt: now,
    };
  }

  addMemory(roomId, kind, text, author) {
    const bp = getRoomBlueprint(roomId);
    const now = Date.now();
    const safeText = clampText(text, 180) || 'A quiet ripple crossed the tiles.';
    const safeAuthor = clampText(author, 24) || 'Colony';
    const safeKind = clampText(kind, 20) || 'note';

    const res = this.db.prepare(`
      INSERT INTO memories (room_id, kind, text, author, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(bp.id, safeKind, safeText, safeAuthor, now);

    this.db.prepare(`
      DELETE FROM memories WHERE room_id = ? AND id NOT IN (
        SELECT id FROM memories WHERE room_id = ? ORDER BY id DESC LIMIT ?
      )
    `).run(bp.id, bp.id, MAX_MEMORIES_PER_ROOM);

    return {
      id: Number(res.lastInsertRowid),
      roomId: bp.id,
      kind: safeKind,
      text: safeText,
      author: safeAuthor,
      createdAt: now,
    };
  }

  setWeather(roomId, weather, worldTime) {
    const bp = getRoomBlueprint(roomId);
    const allowed = ['sunrain', 'golden', 'neon', 'mist'];
    const safeWeather = allowed.includes(weather) ? weather : bp.weather;
    const now = Date.now();
    if (typeof worldTime === 'number' && Number.isFinite(worldTime)) {
      const wrapped = ((worldTime % 1) + 1) % 1;
      this.db.prepare('UPDATE rooms SET weather = ?, world_time = ?, updated_at = ? WHERE id = ?').run(safeWeather, wrapped, now, bp.id);
    } else {
      this.db.prepare('UPDATE rooms SET weather = ?, updated_at = ? WHERE id = ?').run(safeWeather, now, bp.id);
    }
    return this.db.prepare('SELECT id, weather, world_time AS worldTime, harmony, crumbs_fed AS crumbsFed FROM rooms WHERE id = ?').get(bp.id);
  }

  tickWorld() {
    const now = Date.now();
    const respawned = this.db.prepare(`
      SELECT id, room_id AS roomId, kind, x, y, z, item_key AS itemKey, label, color_hex AS color
      FROM world_nodes WHERE active = 0 AND respawn_at > 0 AND respawn_at <= ?
    `).all(now);

    if (respawned.length > 0) {
      const update = this.db.prepare('UPDATE world_nodes SET active = 1, respawn_at = 0 WHERE id = ?');
      for (const n of respawned) update.run(n.id);
    }

    // Advance the living day/night sky cycle softly (~10 minutes per full revolution)
    this.db.prepare('UPDATE rooms SET world_time = (world_time + 0.0014) - CAST((world_time + 0.0014) AS INT), updated_at = ?').run(now);
    const clocks = this.db.prepare('SELECT id, world_time AS worldTime, weather, harmony, crumbs_fed AS crumbsFed FROM rooms').all();
    return { respawned, clocks };
  }

  close() {
    this.db.close();
  }
}

function sanitizeId(v) {
  const s = String(v || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return s.length >= 4 ? s : `anon-${Math.random().toString(36).slice(2, 10)}`;
}

function clampText(v, max) {
  return String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

function clamp01(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

function clampRange(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
