# ROOKIE BEAT

An original top-down police-patrol arcade game for the browser, built phone-first with touch controls. You are a rookie officer working a daily ticket quota in a sun-bleached Sunbelt city: light up the siren to pull over litterbugs, speeders, hitchhikers and worse, keep the tank full, stay out of the chief's bad books, and answer the all-points bulletin when a wanted driver shows up.

In the family of the 1987 arcade police game A.P.B.; this is an original work by **evilgouki**, not affiliated with Atari. No title, character, art, sound or text from the original is used.

Play: https://dragoonant.github.io/ants-police-burple/

Install it: on a phone, open the link and use the browser's Add to Home Screen (the title shows INSTALL where the browser offers a prompt). Sound starts after the first tap. Settings (touch controls, auto-gas, sound, music, vibration) are on the title screen and the pause card.

## Controls
| Action | Touch | Keyboard | Gamepad |
|---|---|---|---|
| Steer | left thumb pad | A / D or arrows | left stick |
| Gas / brake | right-hand pedals | W / S or arrows | RT / LT |
| Siren | button above the pedals | Space | A |
| Fire (once the pistol is bought) | button beside the siren | F | X |
| Pause | top-right | Esc | Start |

## Develop
```
npm install
npm run dev        # http://localhost:5177
npm test           # Vitest, tests named by rule id
npm run sim        # headless shifts with the autopilot and invariants
npm run build
```
Pushing to `main` runs the gates and deploys to GitHub Pages. Docs: `PLAN.md` (decisions), `STATUS.md`, `docs/spec/10-rules.md` (the rules, with ids), `docs/presentation-concept.md`.
