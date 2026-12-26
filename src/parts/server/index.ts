import { LIVE } from '../../mode.ts';
import type { ServerApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';

export const server: ServerApi = LIVE ? live : sample;
