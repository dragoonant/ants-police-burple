// Invented names, crime lines and radio shorthand. Everything here is original wording; no real, famous or
// film/game-sourced names or lines. Randomness comes from the caller's rng (state.rng).
import tuning from '../data/tuning.json';
import type { OffenderKind } from './types';
import { type HasRng, int, pick } from './rng';

const FIRST = [
  'Dell', 'Tansy', 'Corwin', 'Mabry', 'Fenna', 'Orrin', 'Bexley', 'Ottoline', 'Rudd', 'Lysa',
  'Hollis', 'Jory', 'Pim', 'Garnet', 'Sable', 'Marlo', 'Tobiah', 'Nessa', 'Cleve', 'Odalys',
  'Brannock', 'Zeva', 'Halden', 'Isolde', 'Quinlan', 'Marigold',
];
const LAST = [
  'Marrow', 'Quill', 'Bellweather', 'Sumpter', 'Grimsby', 'Tumbril', 'Larkspur', 'Haverstraw', 'Ironbark',
  'Kettleby', 'Mulvane', 'Pennywhistle', 'Rookwood', 'Slocum', 'Tarrant', 'Vandermeer', 'Whitlock', 'Yarrow',
  'Ashgrove', 'Crumley', 'Dunmore', 'Fennimore', 'Gallowglass', 'Hobbleby',
];
const CRIMES = [
  'skipped bail on six unpaid tickets',
  'ran a chop shop out of a bowling alley',
  'sold forged parking permits to half the county',
  'drove a stolen ice cream truck through a farmers market',
  'cleaned out a mattress warehouse using a borrowed hearse',
  'kept forty stolen scooters in a rented storage unit',
  'painted over every street sign on Maple Row',
  'ran a fake tow service and towed the real ones',
  'swapped the prizes at the county fair for bricks',
  'pawned the same grandfather clock nine times',
  'siphoned diesel from the city bus depot every Sunday',
  'sold counterfeit lottery scratchers from a minivan',
  'hot-wired a street sweeper and led a slow chase',
  'sold the same beachfront lot to eleven buyers',
  'emptied the vending machines at three hospitals',
  'turned a car wash into a getaway garage',
];

export interface WantedIdentity { name: string; crime: string; portrait: number }

export function makeWantedIdentity(h: HasRng): WantedIdentity {
  return {
    name: `${pick(h, FIRST)} ${pick(h, LAST)}`,
    crime: pick(h, CRIMES),
    portrait: int(h, tuning.engine.portraits),
  };
}

export function quotaLabel(kind: OffenderKind): string {
  switch (kind) {
    case 'litterbug': return 'litterbugs';
    case 'speeder': return 'speeders';
    case 'hitchhiker': return 'hitchhikers';
    case 'drunk': return 'drunk drivers';
    case 'honker': return 'honkers';
    case 'wanted': return 'wanted cars';
  }
}

export function dispatchShiftStart(h: HasRng, need: number, kind: OffenderKind): string {
  const what = `${need} ${quotaLabel(kind)}`;
  return pick(h, [
    `Dispatch to unit 7: today's sheet reads ${what}. Get moving, rookie.`,
    `Roll call done. You owe the desk ${what} before the whistle.`,
    `Unit 7, your board is ${what}. Keep it clean out there.`,
  ]);
}
export function dispatchQuotaMet(h: HasRng): string {
  return pick(h, [
    'Dispatch: sheet is full. Anything extra is gravy.',
    'Quota logged. Nice work, rookie; keep rolling for the bonus.',
    'That fills your board. Stay out until the whistle if you like.',
  ]);
}
export function dispatchApb(h: HasRng, name: string, crime: string): string {
  return pick(h, [
    `All units, bulletin: ${name}, who ${crime}. Last seen in the district.`,
    `Priority call: find ${name}. Reason: ${crime}. Do not let them reach the line.`,
  ]);
}
export function dispatchFuelLow(h: HasRng): string {
  return pick(h, [
    'Unit 7, your gauge is nearly dry. Find a pump.',
    'Fuel warning on 12. Pump first, tickets after.',
  ]);
}
export function dispatchShiftEnd(h: HasRng): string {
  return pick(h, [
    'Dispatch: shift over. Bring the cruiser home and hand in your sheet.',
    'End of watch for unit 7. Good enough for a rookie.',
  ]);
}
