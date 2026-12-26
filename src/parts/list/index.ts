import { LIVE } from '../../mode.ts';
import type { ListApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';

export const list: ListApi = LIVE ? live : sample;
