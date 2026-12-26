import { LIVE } from '../../mode.ts';
import type { PeopleApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';
export const people: PeopleApi = LIVE ? live : sample;
