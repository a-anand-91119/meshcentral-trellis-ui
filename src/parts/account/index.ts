import { LIVE } from '../../mode.ts';
import type { AccountApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';

export const account: AccountApi = LIVE ? live : sample;
