# STATUS (rewrite, never append)

**2026-12-02, M3 done.** Generated art is wired in: `src/client/sprites.ts` builds the procedural stand-ins first, then loads `public/art/index.json` and redraws every named sprite from its webp at the current pixel density (vehicles and pedestrians rotated from nose-up to east-facing, tiles repeating at 3-6 m). Mugshots come from `art/mugshot-<portrait % 8>.webp`, the title screen draws the generated key art (portrait or wide) under a legibility gradient. Generated grass is skipped on purpose (the model draws a radial close-up); the stand-in stays.

Art pipeline lessons (in arcade-kb gotchas too): white vehicles need a green chroma background (`bg: "green"` in the manifest) and the hue-based keyer in `tools/art/process.mjs`; the model ignores "four by four slabs" (sidewalk tiles at 3 m to compensate); the key art still carries small garbled door lettering.

Audio (`public/audio/`: sfx, music, voice) exists but is not wired yet.

Next: M4 audio client (`src/client/audio.ts`, iOS unlock, random takes never repeating the last, music states, dispatcher voice), `sounds.html` level page, then M5 PWA and polish. Pages + private Artifact builds at the end of each.

Gates: `npm run typecheck`, `npm test`, `npm run sim`, `npm run build`.
