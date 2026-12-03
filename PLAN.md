# ROOKIE BEAT PLAN

Template from 3d-game-generation `templates/PLAN.md`. Owner decisions carry the owner's words and a date; the recommended default for every open question is written here and work continues on it (rules 14, 20).

**Status:** M0 scaffold and docs, 2026-12-02. See `STATUS.md`.

## 1. Decisions
| # | Topic | Decision | Who / when | Source |
|---|---|---|---|---|
| D1 | What the game is | An original top-down police-patrol arcade game in the family of the 1987 Atari arcade game A.P.B.: a rookie officer, a daily ticket quota, siren pull-overs, demerits, fuel, donuts, wanted-criminal chases and an interrogation mini-game. Own the genre, not the franchise (rule 29): original title, officer, city, mugshots, art and copy. "All Points Bulletin" stays as a generic police term for the wanted mechanic | owner, 2026-12-02 ("create a modern version of the arcade game A.P.B. Web-based, for play primarily on mobile device so touch controls") | this session |
| D2 | Title and theme | **ROOKIE BEAT**; an original human rookie in an invented Sunbelt city. Repo name stays `ants-police-burple` | owner, 2026-12-02 (multiple-choice answers) | this session |
| D3 | Orientation | Portrait first; landscape also fills the window (rule 28) | owner, 2026-12-02 | this session |
| D4 | Stack | Vite + TypeScript strict + Canvas 2D; Vitest; headless sim with an autopilot; tests at phone size (390x844) through the in-app browser and the `advance()` hook | owner, 2026-12-02 | 3d-game-generation `recipe.md` section 11 |
| D5 | Hosting | GitHub Pages from `main` (`.github/workflows/deploy.yml`) plus a private claude.ai Artifact at the end of M2, M3, M4 and M5 | owner, 2026-12-02 ("Create playable builds at the ends of M2, M3, M4, and M5 for me to try out (artifact and deploy the github pages.)") | rule 28 of 3d-game-generation |
| D6 | Touch controls | Analogue steer pad bottom-left; gas and brake pedals bottom-right; siren button above the pedals; a fire button appears once the gun upgrade is owned. Keyboard and gamepad on desktop | owner, 2026-12-02 ("first option, but wasn't there also a shoot button too?") | Type R Racer `DECISIONS.md` 15; Soy-Hunter `js/input.js` |
| D7 | GPU runs | Pre-approved for this project: announce when GPU work starts, one job at a time, stop the studios when done | owner, 2026-12-02 | rules 10, 17 |
| D8 | Knowledge base | A new arcade-games KB at `C:/Claude Code Projects/arcade-kb`, seeded from tabletop-kb and 3d-game-generation; this game is its first entry (`projects/rookie-beat.md`) | owner, 2026-12-02 | this session |
| D9 | Run mode | M0 through M5 without owner intervention; playable builds at the end of M2-M5 | owner, 2026-12-02 ("run through all the way to M5 - no intervention from my side") | this session |
| D10 | Presentation concept (rule 21) | "A sun-bleached Sunbelt city seen from the dispatch helicopter; the HUD is the cruiser's radio console" | default in use; owner has not reacted | `docs/presentation-concept.md` |
| D11 | Save key (rule 22) | `apb-save`; autosave at shift start and at every shift end; Continue reopens at the start of the current shift | default in use | rule 22 |
| D12 | Art pipeline | Flux Studio (FLUX.2 klein, port 7880) for every 2D asset; no Hunyuan (2D game). Manifest, contact sheets, picks, alpha keying, atlas. Never "pixel art" in a prompt; the interface never looks 8-bit | default in use | tabletop-kb `local-ai-studios.md`; rule 29; RC Pro Forge lessons |
| D13 | Audio pipeline | Audio Studio (port 7890): Stable Audio Open for SFX with several takes each (rule 35), ACE-Step for music states, Qwen voice design for the dispatcher. `sounds.html`; "not verified by ear" until the owner listens (rule 9) | default in use | tabletop-kb `local-ai-studios.md` |

## 2. Open questions (each with a default; never blocks work)
| # | Question | Recommended default (in use) | Asked | Answer |
|---|---|---|---|---|
| Q1 | Presentation concept D10 | In use | 2026-12-02, in the plan message | pending |
| Q2 | Does the new KB get a GitHub remote, and private or public? | Private `dragoonant/arcade-kb`, created only when the owner says so | 2026-12-02, in the plan message | pending |
| Q3 | Shift length and quota curve | 120 s and quota 3 on day 1, +10 s and +1 per day, capped at 180 s / 10 (`src/data/tuning.json`, marked tune) | not asked | sim-backed (rule 30) |

## 3. Standing rules adopted
tabletop-kb `rules.md` 1, 6, 8-13, 17, 19-24, 28, 29, 35 as is; 3d-game-generation rules 2, 3, 18, 28, 29, 30 as is; 25 adapted (generous touch zones), 26 adapted (sprites and audio preloaded before Start enables), 27 adapted (keyboard and gamepad maps); 30-34 of tabletop-kb not applicable (card games). The full adapted list lives in the arcade-kb `rules.md`.

## 4. Milestones
| # | Milestone | Done when | Status | Date |
|---|---|---|---|---|
| M0 | Scaffold, `CLAUDE.md`, `PLAN.md`, `STATUS.md`, spec slice, presentation concept, Pages workflow | `npm run build` green; pushed | done | 2026-12-02 |
| M1 | Engine and first playable: city, car, scrolling camera, litterbugs and speeders, siren pull-over, quota, shift clock, demerits, fuel, touch HUD, save/Continue | Playable on a phone from Pages; screenshot | done | 2026-12-02 |
| M2 | Full shift loop: all offender types, traffic, pedestrians, donut shop, gas stations, speed shop, wanted criminals with mugshots, chase and interrogation, difficulty curve, fired at 9 demerits, report card | Ten shifts playable by the autopilot in the sim; Pages + Artifact build | done (sim: 1 of 5 careers reaches day 10, others end days 6-9) | 2026-12-02 |
| M3 | Art through Flux Studio | Every stand-in replaced; side-by-side look check; Pages + Artifact build | done (grass stand-in kept by choice; look check in the browser only) | 2026-12-02 |
| M4 | Audio through Audio Studio | Levelled takes on `sounds.html`; music states; dispatcher voice; Pages + Artifact build | done (not verified by ear) | 2026-12-02 |
| M5 | Polish: phone frame budget at 390x844, settings, haptics, PWA install, KB entry | No hitch on a phone; docs current; Pages + Artifact build | done (CPU per frame measured in the desktop pane, 0.4 ms median at 390x844 2x; phone pacing not verified) | 2026-12-02 |

## 5. Out of scope for now
Two-player, online leaderboards, tilt steering, a level editor.

## Sources
Owner messages of 2026-12-02 in this session; tabletop-kb `rules.md`, `recipe.md`, `local-ai-studios.md`, `other-projects.md`; 3d-game-generation `rules.md`, `recipe.md`, `templates/`.
