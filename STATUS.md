# STATUS (rewrite, never append)

**2026-12-02, M4 done.** Audio is wired in through `src/client/audio.ts` (Web Audio): unlock on the first gesture, every effect picks a random take never repeating the last, engine idle/run loops follow speed and throttle, the siren loops while held, skids on hard steering at speed, music crossfades between title / patrol / pursuit (wanted car loose) / shop / shift-end / fired, and the dispatcher voice lines (shift briefing per quota kind, quota met, APB, fuel low, arrest, end of shift, fired) duck the music. Sound and Music toggles sit on the pause card and persist with the settings. `public/sounds.html` lists every take with a peak meter. Not verified by ear: the browser pane here has no speakers I can judge; levels come from ffmpeg loudnorm at -16 LUFS and the mix gains in `audio.ts` are starting guesses.

Previous milestones: M3 generated art wired in (grass stand-in kept by choice); M2 full shift loop verified in the browser with sim-backed balance; M1 engine and client.

Next: M5 polish: PWA manifest and service worker (guarded, the Artifact frame refuses service workers), phone frame budget at 390x844, haptics on arrest, settings on the title screen, docs and KB entry current, final Pages + Artifact build.

Gates: `npm run typecheck`, `npm test`, `npm run sim`, `npm run build`.
