# STATUS (rewrite, never append)

**2026-12-02, M5 done; the M0-M5 run is complete.** The game is installable: `public/manifest.webmanifest` (standalone, portrait, 192/512/maskable icons rendered from the favicon by `tools/art/icons.mjs`) and `public/sw.js` (shell precached, hashed assets cache-first, art and audio stale-while-revalidate, the page network-first). The worker registers only from a production, top-level, secure page off claude.ai, because the Artifact frame refuses workers (UI-11). The title shows INSTALL while the browser holds a deferred install prompt, and SETTINGS opens the same rows as the pause card (touch controls, auto-gas, sound, music, vibration). Haptics (`src/client/haptics.ts`, UI-10) buzz on tickets, real crashes, demerits, wanted hits, arrests, commendations, purchases and the firing; iOS has no vibration API so the row is hidden there.

Frame budget at 390x844 on a 2x display, measured in the desktop browser pane as CPU per tick-plus-draw: median 0.4 ms, 95th percentile 0.8 ms, worst 10.2 ms over 240 frames. Real frame pacing on a phone is not verified: the pane throttles animation frames when the window is not in view, and no phone was in the loop.

Previous milestones: M4 audio (not verified by ear); M3 generated art (grass stand-in kept by choice); M2 full shift loop verified in the browser with sim-backed balance; M1 engine and client.

Known gaps for a next pass: the cruiser can still pin on a building corner at low speed; the sidewalk model ignored the slab count in its prompt; the key arts carry small garbled door lettering; autopilot careers mostly end by day 6-10, so the difficulty curve wants a human's read.

Gates: `npm run typecheck`, `npm test`, `npm run sim`, `npm run build`.
