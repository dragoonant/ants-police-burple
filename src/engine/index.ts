// Public engine API (ARCH). The client imports only from here.
import { buyUpgrade, createGame, endShift, enterShop, interrogationTap, leaveShop, startShift } from './day';
import { step } from './sim';
import { query } from './query';
import * as saveModule from './save';
import * as botModule from './bot';

export * from './types';
export type { BotMemory } from './bot';
export { createGame, step, startShift, endShift, enterShop, buyUpgrade, leaveShop, interrogationTap, query };
export const save = { KEY: saveModule.KEY, toEnvelope: saveModule.toEnvelope, fromJSON: saveModule.fromJSON };
export const bot = { createMemory: botModule.createMemory, drive: botModule.drive };
