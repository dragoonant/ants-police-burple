# STATUS (rewrite, never append)

**2026-12-02, M2 done.** The full shift loop is verified in the browser at 375x812: all five offender kinds, traffic and pedestrians, siren pull-over and tickets, the APB wanted car with mugshot card, ram to disable, arrest and the tap-to-press interrogation (chief away / warning / watching, excessive force demerit), confession result card, shift report with Copy report, speed shop purchases, quota commendation, fired at nine demerits with the final report, Continue from the `apb-save` save (a fired save is cleared).

Balance (all sim-backed, see spec section 99): meeting the quota clears one demerit; the wanted car runs at 16 m/s and speeders at 17/19; the cruiser scrapes along walls and props instead of pinning. `npm run sim -- --days 10 --seeds 5`: quota met 27/39 shifts (69%), day-1 quota met 5/5, arrests 14, 1 of 5 autopilot careers reaches day 10 (the rest end by demerits on days 6-9).

Art stand-ins are procedural; generated art (`public/art/`, 48 webp) and audio (`public/audio/`) exist but are not wired yet.

Next: M3 art wiring (regenerate cruiser, van, civilian-0, civilian-4, asphalt, sidewalk, litter on green; swap `src/client/sprites.ts` to the webp set; mugshots by portrait index; title key art), then M4 audio client, M5 PWA and polish. Pages + private Artifact builds at the end of each.

Gates: `npm run typecheck`, `npm test`, `npm run sim`, `npm run build`.
