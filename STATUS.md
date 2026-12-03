# STATUS (rewrite, never append)

**2026-12-02, M1 done.** Engine (`src/engine/`, pure, 60 tests) and client (`src/client/`, Canvas 2D, touch HUD, title/briefing/shift/report/shop screens) are integrated and playable in the browser at 375x812 and in landscape. The autopilot (`?bot`) finishes a shift, meets the quota, reaches the report card and the shop, buys an upgrade, starts day 2, and the title screen offers Continue from the `apb-save` save. Art stand-ins are procedural; the generated art (48 webp in `public/art/`) and audio (sfx, music, voice in `public/audio/`) exist but are not wired yet.

Sim: `npm run sim -- --days 3 --seeds 5` passes (quota met 11/15). Engine rulings are in `docs/spec/10-rules.md` section 99.

Next: M2 browser verification of the full loop (APB chase, arrest, interrogation, fired at 9), longer sim, first Pages + Artifact build. Then M3 art wiring (regenerate cruiser, van, civilian-0, civilian-4, asphalt, sidewalk, litter on green), M4 audio client, M5 PWA and polish.

Gates: `npm run typecheck`, `npm test`, `npm run sim`, `npm run build`.
