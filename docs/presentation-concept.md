# Presentation concept (rule 21 worksheet)

Template from 3d-game-generation `templates/presentation-concept.md`. A template supplies the structure, never the skin; re-colouring is not re-skinning (tabletop-kb `rules.md` rule 21, owner 2026-10-30). The owner has not yet reacted to this concept (2026-12-02); it is the default in use.

## 1. One-line concept
**A sun-bleached Sunbelt city seen from the dispatch helicopter; the HUD is the cruiser's radio console.**

Afternoon light, long soft shadows, pale asphalt, terracotta and sandstone roofs, turquoise pools, palm trees, strip malls. The interface borrows from a patrol car's dash and radio: rounded dark-teal console panels, amber LED readouts, a dispatch ticker that speaks in radio shorthand ("10-4", "unit 7, be advised").

## 2. Must not look like
| Name | Why it is a risk | What we do differently |
|---|---|---|
| Soy-Hunter (neon synthwave Spy Hunter) | The nearest sibling: top-down car, endless road, canvas | Daylight and warm pastels instead of neon on black; a free-roaming city grid instead of an endless highway; no scanlines, no glow |
| RC Pro Forge (isometric pixel art) | The other top-down driver in the series | Top-down (not isometric), smooth full-detail sprites at screen resolution, never pixel-styled; the interface never looks 8-bit (tabletop-kb rule 29) |
| The 1987 arcade original's screen | The inspiration; its cabinet art, Officer Bob, its fonts and panel layout are Atari's | Original title, officer, city, mugshots and copy; no cabinet bezel, no arcade score font; our own radio-console HUD |

## 3. Tokens, written from nothing
| Surface | Decision |
|---|---|
| Palette (named roles) | `asphalt` #8c8781, `lane` #e9e2cf, `sidewalk` #c9bfae, `grass` #9db46a, `sand` #d8c39a, `roofTerracotta` #c2693f, `roofSand` #d9b98a, `roofGrey` #a8a49c, `pool` #4fc3c7, `cruiserBody` #f4f1ea, `cruiserTrim` #1f2f4a, `lightRed` #ff4d4d, `lightBlue` #4d8dff, `console` #163a3f, `consoleEdge` #2b6a70, `led` #ffb347, `ledDim` #7a5a2a, `alert` #ff6b4a, `ok` #7ddc8a |
| Typefaces | Barlow Condensed (headings, HUD numerals, buttons), Barlow (text). Bundled via fontsource. Sentence case for prose, capitals only for headings and buttons |
| Frame shapes | Rounded console panels (radius 14), 2 px lighter rim, soft inner shadow; no filigree, no pixel borders |
| Title screen | Key art of the cruiser on a wide boulevard at golden hour; the title in Barlow Condensed with a thin amber rule; menu as console buttons |
| HUD | Top console strip: day, shift clock, quota icons, demerit lamps (9), score, fuel gauge. Bottom: steer pad (left), gas and brake pedals (right), siren above them, fire once the gun is owned |
| Event feed | A one-line dispatch ticker under the top strip in radio shorthand |
| Prompts and modals | Console cards sliding up from the bottom, one named button each |
| Icons | Line icons in `led` amber on `console`: litter, thumb, speedometer, bottle, bullhorn, star (wanted), pump, donut |
| Transitions | Shift start: clock flips in; shift end: console dims and the report card types in |
| Music and voice | Daytime patrol groove (calm), pursuit cue (tense), end-of-shift sting, fired sting; a dispatcher voice for quota and APB calls |
| End screen | A citation-style report card: tickets, demerits, cash, score, "Copy report" |

## 4. Kept from the siblings (structure only, rule 16)
Fixed-step sim and `advance()` hook (Virtually Off), steer pad plus pedals touch layout (Type R Racer decision 15, Soy-Hunter `js/input.js`), canvas fit at any window shape (Magitek Wars `fit()`, rule 28), save/Continue flow (rule 22).

## 5. Checks before the first playable ships
- [ ] Screenshots of the title, the shift briefing and a mid-shift view beside Soy-Hunter's and RC Pro Forge's; none could be mistaken for another.
- [ ] A check greps the stylesheet and palette for neon cyan/magenta on black and for pixel fonts (0 hits).
- [ ] Owner's reaction recorded in `PLAN.md` with the date.

## Sources
Owner decisions of 2026-12-02 (PLAN.md D1-D9); tabletop-kb `rules.md` 16, 21, 28, 29; 3d-game-generation `templates/presentation-concept.md`.
