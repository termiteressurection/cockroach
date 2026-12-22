# CARAPACE

A colorful, jewel-toned cockroach life simulator built on its **own custom WebGL2 3D engine**, **custom Node.js + SQLite backend**, and **zero-dependency WebSocket multiplayer rooms** — no game engines, no npm packages, no external assets.

## Launch on Mac
Double-click `Launch CARAPACE.command`, or run:

```bash
npm start
```

Then open `http://127.0.0.1:4321` (open a second tab to see two stained-glass roaches share the same cathedral live!).

## Controls
- **WASD / Arrow Keys** — Scuttle across tiles and climb straight up the cathedral walls
- **Shift** — Scutter dash
- **Q** — Antennae Vision (aurora scent ribbons, soundwave floor ripples, glowing grout)
- **E** — Chirp & rally your AI colony mates (and ping live friends)
- **F** — Paint a permanent scent glyph on floor or wall (saved to SQLite)
- **C** — Switch camera (*Stray Macro*, *Cathedral Vista*, *Orbital Showcase*)
- **Drag / Scroll** — Orbit and zoom the camera

## Inside
- `server/` — Custom HTTP server, built-in SQLite (`node:sqlite`) persistence (`data/carapace.db`), REST API, and raw RFC 6455 WebSocket room server.
- `public/src/` — Hand-crafted GLSL shaders (thin-film iridescent carapace, wet emerald/terracotta tiles, rain window, volumetric sunbeams, aurora ribbons), procedural 3D meshes, articulated 6-leg tripod gait, life sim, and synthesized Web Audio soundscape.
- `tests/smoke.mjs` — Automated end-to-end backend & live WebSocket sync test (`npm test`).
