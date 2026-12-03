# ROOKIE BEAT: agent orientation

An **original** top-down police-patrol arcade game for the browser, phone-first, by **evilgouki** (never the owner's real name, email or home path; use `%USERPROFILE%`). In the family of the 1987 arcade game A.P.B.; nothing of Atari's is used: no title, officer, cabinet art, fonts, sounds or copy (PLAN D1, D2).

Knowledge base: `C:/Claude Code Projects/arcade-kb` (seeded 2026-12-02 from `C:/Claude Code Projects/tabletop-kb` and `C:/Claude Code Projects/3d-game-generation`). Read its `rules.md` first, `recipe.md` for the build order, `gotchas.md` for the area you touch. Living entry: `projects/rookie-beat.md`, updated at the end of every milestone (rule 19).

- **Orientation docs:** `PLAN.md` (decisions D#, open questions with defaults, milestones), `STATUS.md` (rewrite, never append), `docs/spec/10-rules.md` (rule ids; **the spec is the product**), `docs/presentation-concept.md` (rule 21).
- **Engine contract (frozen once tests exist):** `src/engine/` has no DOM. `createGame(seed, options)` makes a plain-JSON state; `step(state, input, dt)` advances one fixed 1/60 s tick in place and returns events; `query.*` owns every number the HUD shows; the seeded RNG lives in the state; `JSON.parse(JSON.stringify(state))` deep-equals `state`.
- **Every ambiguity** becomes `RULING: <id> | <what we did> | <why>` in the spec; never block on it.
- **Balance changes** need a `npm run sim` result (rule 30); numbers live in `src/data/tuning.json`, never in prose.
- **Standing rules applied without re-asking:** playable first (1); no native tooltips, every number from the engine (8); audio judged by ear, say "not verified by ear" (9); GPU etiquette (10, 17); privacy (11); pipeline per item (13); own look (21); save/Continue from the first playable (22); rule 24 CSS and listeners; game fills the window at any shape (28); the interface never looks 8-bit (29); several takes per frequent sound (35).
- **Image prompts** describe people and vehicles in measurements and materials only; the banned word list is KB `rules.md` rule 23 and is not copied into this repo. Never "pixel art" in a prompt.
- **Studios:** Flux Studio 7880 for art, Audio Studio 7890 for sound; start with `remote/studios.ps1 start` in `C:/Claude Code Projects/3D Model Generation`; one GPU job at a time; stop them when done. Owner pre-approved GPU runs for this project (D7).
- **Windows:** forward slashes in paths; check `git status` for stray folders.
- **Before every commit:** grep the staged diff for the real name and the home path (it must print nothing); commits end with the attribution lines the session provides.
- **Layout:** `src/engine/` (types, rng, city, sim, traffic, offenders, day, query, save, bot), `src/client/` (input, render, sprites, hud, screens, audio), `src/main.ts` (canvas fit, loop, screen state machine), `src/data/tuning.json`, `tests/`, `tools/sim.ts`, `tools/art/`, `tools/audio/`.
- Gates: `npm run typecheck`, `npm test`, `npm run sim`, `npm run build`. Deploy: push to `main` runs the gates and deploys to GitHub Pages.
