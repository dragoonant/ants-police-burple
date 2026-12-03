# ROOKIE BEAT rules spec (the spec is the product)

Rule ids are stable; tests, code comments and commits cite them. Numbers live in `src/data/tuning.json` (the JSON wins when this text disagrees). Values marked *(tune)* are starting guesses and need an `npm run sim` result to change (rule 30). Ambiguities become `RULING: <id> | <what we did> | <why>` in section 99 and never block work.

Coordinates: metres, +x east, +y south (screen space). Heading 0 = east, pi/2 = south.

## 0. Engine contract (ARCH)
- **ARCH-1** `src/engine/` imports no DOM, canvas, audio or timer API. It reads numbers only from `src/data/tuning.json`.
- **ARCH-2** `createGame(seed: number): GameState` returns a plain-JSON state (no classes, Maps, Sets, functions or undefined). `JSON.parse(JSON.stringify(s))` deep-equals `s` after any number of steps.
- **ARCH-3** `step(state, input, dt = TICK): GameEvent[]` advances one fixed tick in place and returns the events of that tick, in order. It never throws on any input; inputs are clamped. Only programmer errors throw.
- **ARCH-4** All randomness comes from `state.rng` (sfc32). Same seed and same input sequence replay to a deep-equal state.
- **ARCH-5** `query.*` owns every number the client shows: `hud(state): HudView`, `minimap(state): MinimapView`, `shopItems(state): ShopItem[]`, `quotaLabel(kind)`, `kmh(speed)`. The client does no rules maths.
- **ARCH-6** Phase transitions are engine functions: `startShift(state)`, `endShift(state, reason)`, `buyUpgrade(state, id): {ok, reason?}`, `leaveShop(state)`, `interrogationTap(state)`. Each returns the events it caused. Illegal calls return `[]` or `{ok:false, reason}` and leave the state unchanged.
- **ARCH-7** `save.toEnvelope(state): SaveEnvelope` and `save.fromJSON(text): LoadResult`. Loading validates the version, the game tag and the shape, and says why when it refuses.
- **ARCH-8** `bot.drive(state, memory): Input` is a deterministic autopilot used by the sim and e2e: it heads for the nearest quota offender (or the wanted car once called), honours fuel (visits a gas station below `fuelLowAt`), and slows for pedestrians. `tools/sim.ts` plays whole shifts headless with invariants checked after every step.
- **ARCH-9** Events drive everything the client shows besides the world itself: ticker lines, floats, sounds, screen changes. An effect can never show what the engine did not do.

## 1. City (CITY)
- **CITY-1** The city is a grid of `blocksX` x `blocksY` blocks, each `blockSize` square, separated and ringed by roads `roadWidth` wide. World size = blocks x blockSize + (blocks + 1) x roadWidth per axis. Outside the ring road is out of bounds: a soft wall that stops the car (`crash what:'edge'`, no demerit).
- **CITY-2** Each road has two lanes per direction; civilians drive on the right (US style) at `laneOffset` from the road centre line. Sidewalks of width `sidewalk` border every block.
- **CITY-3** Each block is split into 2-6 lots (houses, stores, offices, a park or a pool) by the seeded RNG; lots are axis-aligned rectangles inside the block minus sidewalks. Buildings (house, store, office) are solid. Parks, pools and parking lots are drivable at off-road speed (pools count as `water`: off-road speed and a splash event later).
- **CITY-4** `gasStations` blocks and `donutShops` blocks are zones: the whole block minus sidewalks is a drivable lot with the zone's rectangle inside it, facing one road. One extra zone is the precinct (decorative in M1).
- **CITY-5** Props (palms, trees, bushes, hydrants, lamps, signs, cacti) sit on sidewalks and in parks. Solid props stop the car below `propBreakSpeed` and break above it (`broken: true`, no demerit).
- **CITY-6** `surfaceAt(city, x, y): Surface` is the single door for "what is under this point"; traffic, collision and rendering all use it.
- **CITY-7** The city is regenerated from `seed + day` at every `startShift`, so each shift is a new district.

## 2. The cruiser (CAR)
- **CAR-1** Throttle adds `accel` m/s², brake subtracts `brake`, no input coasts down by `coast`. Top speed `maxSpeed`; reversing (brake held at a standstill) tops out at `reverseMax`. *(tune)*
- **CAR-2** Steering turns the heading by `steer * steerRate` rad/s, scaled by `min(1, |speed| / steerLowSpeed)` so a parked car does not spin, and reduced towards `steerHighSpeedFactor` at top speed. Tires upgrade raises the high-speed factor by `upgradeGripPerLevel` per level.
- **CAR-3** Off road (sidewalk, grass, lot, water) the top speed is `offRoadSpeedFactor` x and `offRoadDrag` is added. Zones count as road.
- **CAR-4** Hitting a building: the car is pushed out of the rectangle and speed drops to `buildingBounceSpeedFactor` x (armor raises this by `upgradeArmorPerLevel` per level, capped at 0.9). `crash what:'building'` when speed before impact >= `crashMinSpeed`. No demerit.
- **CAR-5** Hitting a civilian car at relative speed >= `crashMinSpeed`: both lose speed, `crash what:'civilian'`, one demerit `civilianCar` per civilian per collision (`hit` flag resets when apart). Hitting a pedestrian: `crash what:'pedestrian'`, one demerit `pedestrian`, the pedestrian is removed. `crashCooldown` stops a single impact double-counting.
- **CAR-6** Fuel burns at `fuelBurnIdle` per second plus `fuelBurnThrottle * throttle`. Below `fuelLowAt`: `fuelLow` once. At 0: `fuelEmpty`, then the shift ends with reason `fuel` and one demerit `outOfFuel` (DAY-6).
- **CAR-7** Refuelling: inside a `gas` zone with |speed| <= `refuelMaxSpeed`, fuel rises `refuelRate` per second (`refuelStart` / `refuelStop` events). Free.
- **CAR-8** Upgrades: engine raises `maxSpeed` and `accel` by their per-level factors; brakes raise `brake`; siren raises `siren.range`; radar shows offenders on the minimap; gun enables fire; armor and tires as above. Levels and prices: SHOP.

## 3. Traffic (TRF)
- **TRF-1** `traffic.cars` civilian cars drive the lanes at `carSpeed ± carSpeedVariance`, keep `followGap` behind the car ahead in their lane (stopping if needed), and at each intersection pick straight / left / right by RNG, never a U-turn. They never leave the road.
- **TRF-2** A civilian that is hit stops for 2 s then drives on. Civilians stop for the player's car when it blocks their lane ahead (they do not swerve).
- **TRF-3** `traffic.pedestrians` walk the sidewalks; with `crossChance` per tick at a corner they cross the road at walking pace; they stand still when a car is within 3 m ahead.
- **TRF-4** Civilians and pedestrians farther than `despawnDistance` from the player are recycled: respawned on a road or sidewalk between `spawnMinDistance` and `despawnDistance` away, never in view (the engine treats "in view" as within 60 m).

## 4. Offenders (OFF)
- **OFF-1** Kinds: litterbug (car, drops `litter` every `litterEvery` s), speeder (car at `speeder.speed`), hitchhiker (on foot, stands at a sidewalk edge with a thumb out), drunk (car weaving across the lane by `weaveAmplitude` over `weavePeriod`), honker (car, `honk` event every `honkEvery` s), wanted (section 7).
- **OFF-2** The engine keeps `aliveOfQuotaKind` offenders of the shift's quota kind and `aliveOther` of other unlocked kinds alive between `spawnMinDistance` and `spawnMaxDistance` from the player, spawned out of view. Kinds unlock by day per `shift.kindsByDay` (index = min(day-1, last)); a shift's quota kind is `kindsByDay[(day-1) % length]`.
- **OFF-3** Every offender has a visible cue the player can read without the HUD: litter trail, speed, the thumb, the weave, honk puffs.
- **OFF-4** Offenders drive the lanes like civilians (TRF-1) at their own speed; a hitchhiker does not move.

## 5. Siren and tickets (TKT)
- **TKT-1** With the siren on and an offender of status `loose` within `siren.range` (radius from the cruiser's centre), the offender's `pullover` meter rises by `1/pulloverTime` per second; otherwise it falls by `pulloverDecay` per second to 0. Only the nearest such offender is talked down at a time. `pulloverStart` fires when a meter leaves 0.
- **TKT-2** At `pullover >= 1` the offender becomes `stopping`: it decelerates at `offenderStopDecel`, pulls to the kerb lane, and becomes `stopped` at rest (`pulloverDone`). A speeder with `canFlee` that was already fleeing keeps fleeing instead (OFF-5 below); a stopped offender stays stopped.
- **TKT-3** A `stopped` offender (or a hitchhiker, which is always stoppable in place) is ticketed when the cruiser is within `ticketRange` with |speed| <= `ticketMaxSpeed`: `ticket` event, status `ticketed`, score and cash per kind, `quota.done + 1` when the kind matches (`quota: true`). `quotaMet` fires once when `done` reaches `need`. Ticketed offenders fade and are removed after 2 s.
- **TKT-4** The siren has no effect on civilians in M1 (later: they pull aside).
- **OFF-5** A speeder whose pullover meter first passes 0.5 flees with probability 0.35 *(tune)*: `fleeing: true`, speed `fleeSpeed`, and it ignores the siren for 6 s, after which it can be talked down again. A fleeing offender farther than `offenders.despawnDistance` is `fled` (event, removed, no demerit).

## 6. Shifts, quota, demerits (DAY)
- **DAY-1** Day `d` lasts `min(maxSeconds, baseSeconds + secondsPerDay*(d-1))` seconds and asks for `min(maxQuota, baseQuota + quotaPerDay*(d-1))` tickets of the quota kind (OFF-2). `startShift` regenerates the city (CITY-7), places the cruiser at the precinct facing a road with the fuel it had (full on day 1), resets `shiftTime`, `clock`, `quota.done`, `donutsThisShift`, `wantedTimer`, and emits `shiftStart` and a `dispatch` line naming the quota.
- **DAY-2** The clock counts down during `shift` only. At 0 the shift ends with reason `time`.
- **DAY-3** Ending a shift (`endShift`): if `quota.done < need`, one demerit `missedQuota`. Score gains `clock * timeBonusPerSecond` (time left) plus `quotaBonus` when the quota was met. Meeting the quota also clears `quotaClearsDemerits` demerits (a commendation; `commendation` event; `ShiftReport.demeritsCleared`). The `ShiftReport` is filled and `shiftEnd` fires; phase becomes `shiftEnd`.
- **DAY-4** Demerits are cumulative across shifts. Each demerit emits `demerit` with the running total. At `demeritsToFire` the game is over: `fired` event, phase `fired`, and the save is cleared by the client (SAVE-4).
- **DAY-5** From `shiftEnd` the client moves to `shop` (SHOP-1); `leaveShop` increments `day`, emits nothing, and the client calls `startShift`. Phase `briefing` is the client's pre-shift card; the engine is in `briefing` between `leaveShop` and `startShift`.
- **DAY-6** Out of fuel ends the shift immediately with reason `fuel` (CAR-6). The cruiser starts the next shift with a full tank (the precinct fills it).
- **DAY-7** Bonus tickets (offenders of a non-quota kind) score normally and count in `report.bonusTickets`.

## 7. Wanted (APB)
- **APB-1** From day `wanted.firstDay`, every `everyDays` days, an APB is called `spawnAfterSeconds` into the shift: a wanted car (kind `wanted`, `hitsLeft = ramsToDisable`) spawns out of view, the `Wanted` record gets an original generated name (two word lists, never a real or famous name), a crime line in our own words, a `portrait` index, `bounty` and `bountyCash`. `apb` and a `dispatch` line fire. The wanted car is always shown on the minimap once called.
- **APB-2** The wanted car ignores the siren, drives at `wanted.speed` and flees from the cruiser when it is within 30 m (turns away at intersections).
- **APB-3** Ramming it at relative speed >= `ramMinRelativeSpeed` costs it one hit (`wantedHit by:'ram'`, `ramCooldown` between hits). A bullet hit costs `ramsToDisable / shotsToDisable` of a hit (so `shotsToDisable` shots disable it). At 0 hits it is `disabled` (`wantedDisabled`): it stops where it is.
- **APB-4** Arrest: cruiser within `arrestRange` of a disabled wanted car with |speed| <= `arrestMaxSpeed`: `arrest` event, status `arrested`, phase `interrogation`, `state.interrogation` created (INT-1). The shift clock pauses during interrogation.
- **APB-5** A wanted car not arrested by shift end simply escapes: no demerit, no bounty.

## 8. Gun (GUN)
- **GUN-1** With the gun owned and `fire` held, a bullet leaves the cruiser's nose every `fireInterval` s at `bulletSpeed` along the heading, living `bulletLife` s (`shot` event).
- **GUN-2** A bullet hitting the wanted car counts per APB-3. A bullet hitting a civilian car or pedestrian: one demerit `shotCivilian`, the bullet is removed. Bullets stop at buildings.

## 9. Interrogation (INT)
- **INT-1** `interrogation` starts with `meter 0`, `timeLeft = duration`, `chief 'away'`, `chiefTimer` drawn from `[chiefMinGap, chiefMaxGap]`.
- **INT-2** Each `interrogationTap` while `chief` is `away` or `warn` adds `meterPerTap` (`interrogationTap` event). The meter decays `meterDecay` per second. During `watching`, a tap is excessive force: one demerit `excessiveForce` (at most `maxForceDemerits` per interrogation; later taps while watching add nothing).
- **INT-3** The chief cycle: `away` for the drawn gap, then `warn` for `chiefWarn` s (a visible knock), then `watching` for `chiefWatch` s, then `away` again with a new gap. Each change emits `chief`.
- **INT-4** Meter >= `meterGoal`: result `confessed`, score `bounty`, cash `bountyCash`, clock gains `timeBonus`. `timeLeft` reaching 0: result `lawyer`, nothing gained. Either way `interrogationEnd` fires and the phase returns to `shift` with the wanted record cleared.

## 10. Donuts (DNT)
- **DNT-1** Entering a `donut` zone with |speed| <= `donut.maxSpeed` while `donutsThisShift < perShift`: `donut` event, score `donut.score`, clock gains `donut.timeBonus`, `donutsThisShift + 1`.

## 11. Speed shop (SHOP)
- **SHOP-1** Between shifts the player may buy upgrades with cash. `shopItems` lists each `UpgradeId` with level, max, price `base * growth^level` (rounded to 10) or null when maxed, and `affordable`.
- **SHOP-2** `buyUpgrade` refuses (`{ok:false, reason}`) when maxed, unaffordable, or the phase is not `shop`. On success cash falls, the level rises, `purchase` fires.

## 12. Save and Continue (SAVE)
- **SAVE-1** The client autosaves the envelope at every `shiftStart` and `shiftEnd`, and after every purchase, under `localStorage` key `apb-save`. One slot.
- **SAVE-2** The envelope's `state` is the snapshot; Continue reopens at the start of the current shift when saved mid-shift (the engine's `startShift` is re-run from the saved pre-shift state), or at the shop / briefing when saved there. `summary` names the day, score, cash, demerits and time saved for the Continue button.
- **SAVE-3** New game asks once more when a save exists ("replaces your saved shift").
- **SAVE-4** A finished game (`fired`) clears the save. An unreadable save says why and offers to discard. Refused storage shows a line on the title screen.

## 13. Client contract (UI), for the client agent
- **UI-1** One canvas fills the window at any size and shape (rule 28): one backing pixel per device pixel, refit on resize, no letterbox bars. Portrait shows about 56 m of world across; landscape shows about 56 m tall and more across.
- **UI-2** Camera: north-up, centred on the cruiser plus a look-ahead of 10 m along the heading, smoothed.
- **UI-3** Touch HUD (PLAN D6): steer pad bottom-left (analogue: horizontal thumb offset / 60 px, clamped), gas and brake pedals bottom-right (held), siren button above the pedals (held), fire button beside the siren once `hud.hasGun`. Pointer capture per control; `touch-action: none` on controls; HUD readouts never sit under the thumbs. Keyboard: arrows / WASD steer and pedal, Space siren, F fire, Enter confirm, Esc pause. Gamepad: left stick steer, RT gas, LT brake, A siren, X fire.
- **UI-4** Top console strip: day, shift clock, quota (icon x done/need), 9 demerit lamps, score, cash, fuel gauge; dispatch ticker beneath. Everything from `query.hud`.
- **UI-5** Screens: title (Continue when a save exists, New shift, How to play), briefing card (day, quota in words), shift, interrogation (tap anywhere on the suspect panel; chief knock and watching states visible), shift report card with Copy report, shop (list from `query.shopItems`, one named button per item, Start next shift), fired screen (final report, New career).
- **UI-6** Rule 24 CSS (`src/client/base.css`) and `selectstart` / `contextmenu` listeners from the first playable.
- **UI-7** `window.__rb = { state, advance(sec), setInput(partial), events, screen }` is exposed for the sim-in-browser and e2e: `advance` steps the engine the given seconds at TICK and draws one frame.
- **UI-8** The world is drawn from `state` and the events: floating texts for tickets and demerits, siren light bar alternating red/blue from `player.sirenTime`, pullover meter arc over the offender being talked down, broken props, litter, skid marks optional.
- **UI-9** Stand-in art is procedural vector drawing in the palette of `docs/presentation-concept.md`, pre-rendered to offscreen sprites once per device pixel ratio; M3 swaps the sprites for generated images at the same paths without changing the renderer's interface (`sprites.get(name)`).

- **UI-10** Haptics: `navigator.vibrate` on tickets, crashes above 6 m/s, demerits, wanted hits, arrests, commendations, purchases and the firing, one pattern per event batch (the longest wins), short taps no closer than 120 ms. A Vibration setting, shown only where the API exists (iOS has none).
- **UI-11** Installable: web manifest (standalone, portrait, 192/512/maskable icons) and a service worker that caches the shell, hashed assets (cache first), art and audio (stale while revalidate) and the page (network first). The worker registers only from a production, top-level, secure page that is not on claude.ai; the title shows INSTALL while the browser holds a deferred install prompt. Settings are reachable from the title as well as the pause card.

## 99. Rulings
Engine rulings logged while building M1 (2026-12-02). Ids cite the rule they interpret.

- RULING: CAR-1 | reverse is allowed only from a standstill with the brake held | lets a player back out of a dead end without a separate control.
- RULING: CAR-1 | no-input coasting also decays reverse speed toward 0 | symmetry.
- RULING: CAR-5 | cars collide as two circles (nose and tail) of radius width/2 | cheap and good enough.
- RULING: CAR-5 | civilian hit hold is 2 s (TRF-2); the hit flag resets when the cars are more than 0.3 m apart | stops one touch counting twice.
- RULING: CAR-5 | running over a hitchhiker counts as a pedestrian hit (demerit, removed) | no rule existed.
- RULING: CAR-5 | the civilian-car demerit only counts when the cruiser itself is moving at crashMinSpeed/2 or faster (2.5 m/s) | a parked cruiser is not blamed when a civilian drives into it.
- RULING: CAR-6 | `fuelLow` fires each time the tank crosses below fuelLowAt | stateless.
- RULING: CITY-1 | vehicles are clamped inside a 1.5 m world margin; a civilian or offender that reaches it stops, and lane spawns are rejected where no intersection lies ahead | keeps everything inside the map.
- RULING: CITY-2 | one lane line per direction at laneOffset (the half-road is 6 m wide, so two visual lanes) | tuning has a single laneOffset.
- RULING: CITY-4 | a zone block is one parking lot covering the whole block interior; the zone rectangle (14 x 10 m, or 10 x 14) touches the inner edge on its facing side | whole block is drivable, car can enter from any side.
- RULING: TRF-1 | civilians pick straight (weight 2), left or right (weight 1) at the intersection, decided 25 m before it; they stop for any car, pedestrian or the player ahead, and a civilian stuck behind a non-player car for over 4 s ignores it (deadlock breaker) | stops four-way gridlock; the player is never ignored.
- RULING: TRF-1 | a civilian about to turn also checks the lane it is turning into | stops them turning into a parked cruiser.
- RULING: OFF-1 | hitchhikers are skipped by the siren and are ticketed in place when the cruiser is within ticketRange and slow | spec says always stoppable in place.
- RULING: OFF-2 | in view means within 60 m; offenders spawn 60-110 m away. If no other unlocked kind exists (day 1) no "other" offenders spawn. Alive means loose, stopping or stopped | day 1 has only litterbugs unlocked.
- RULING: OFF-1 | speeder speed 17 and fleeSpeed 19 (were 19 and 21) | sim 2026-12-02: speeder days were the shifts the autopilot missed most (1/4, 2/9, 1/9); the cruiser's 24 needs a real margin to close on a flier.
- RULING: OFF-5 | a non-fleeing offender beyond despawnDistance is removed silently and respawned; only a fleeing one emits `fled`; the wanted car never despawns | the quota flow stays fed.
- RULING: TKT-2 | a stopped offender never flees again | avoids a frustrating loop; fleeing happens only during the talk-down.
- RULING: TKT-2 / OFF-5 | the pullover meter of a fleeing speeder is held at 0 for the 6 s ignore window, so it cannot be stopped during it; after the window it can be talked down and `fleeing` clears when it becomes `stopping`; a speeder that never flees again stays a normal target | reconciles TKT-2 with OFF-5.
- RULING: TKT-3 | `pulloverDone` fires when the offender is at rest on the kerb line (within 0.3 m) | spec says at rest.
- RULING: DAY-7 / TKT-3 | `quota.done` is capped at `need`; extra quota-kind tickets score normally and count as bonus tickets (`quota:false`) | the sim invariant requires done <= need.
- RULING: APB-1 | the wanted car spawns 60-110 m away on a lane; portrait 0-11; it flees by picking the intersection exit that points away from the cruiser while the cruiser is within 30 m | spec said turns away at intersections.
- RULING: APB-2 | wanted.speed is 16 (was 20) | sim 2026-12-02: at 20 against the cruiser's 24 the autopilot chased for 100 s without a single ram in most shifts; at 16 a straight chase closes in a few seconds.
- RULING: APB-3 | a ram needs relative speed >= ramMinRelativeSpeed (4) whatever crashMinSpeed is; a ram or shot on a non-loose wanted car does nothing | disabled car stays disabled.
- RULING: GUN-2 | bullets pass through non-wanted offenders; they stop at buildings and at the map edge | no rule for them.
- RULING: INT-4 | after the interrogation ends `state.interrogation` is null | phase is back to shift.
- RULING: DAY-1 / DAY-6 | the tank is filled at every `startShift`, including day 1 (DAY-6 overrides DAY-1's "fuel it had") | the spec contradicted itself.
- RULING: DAY-3 | meeting the quota clears quotaClearsDemerits (1) demerits as a commendation; never on a fired shift | sim 2026-12-02: with cumulative demerits and no relief the autopilot was fired by day 6-8 in 5/5 seeds.
- RULING: DAY-3 | time bonus is `round(clock x timeBonusPerSecond)`, also for a fuel ending; `missedQuota` and `outOfFuel` can both be given in one shift | simplest reading.
- RULING: DAY-4 | demerits are clamped at 9; fired mid-shift builds the report with reason 'fired', emits `shiftEnd` then `fired`, and awards no time or quota bonus | the final report card needs a report.
- RULING: DAY-5 | the shop is shown after every shift from day 1 even with nothing affordable | teaches the loop early; the Start button is always available.
- RULING: SAVE-1 | `toEnvelope` leaves `savedAt` empty because the engine has no clock; the client stamps `savedAt` in both the envelope and the summary | ARCH-1.
- RULING: SAVE-2 | `fromJSON` of a `shift` or `interrogation` save rewinds to `briefing` using shiftScoreStart, shiftCashStart and shiftDemeritLog; a `fired` save is refused ("That career is over") | continue reopens at the start of the shift.
- RULING: ARCH-8 | the bot heads for a pump when fuel < 2 x fuelLowAt (40) rather than exactly fuelLowAt | at 20 it often could not reach a pump.
- RULING: DISPATCH | the dispatcher addresses the player as unit 7 in text and voice | the generated voice lines say "Unit seven".
- RULING: UI-11 | the service worker is skipped inside any frame, on claude.ai hosts, on http other than localhost, and in dev builds | the Artifact frame refuses workers, dev modules must not be cached, and a stale worker is worse than none.
- RULING: UI-11 | Artifact builds serve the AAC audio under `.mp4` names (same MP4 container, index.json rewritten at publish time); Pages keeps `.m4a` | the Artifact server serves `.mp4` but not `.m4a`; the client reads paths from index.json so it needs no change.
- RULING: UI-10 | haptics are off for scrapes (crash speed under 6 m/s) and never fire more than one pattern per engine batch | wall scrapes happen every tick; a buzz per tick would be noise, not feedback.
