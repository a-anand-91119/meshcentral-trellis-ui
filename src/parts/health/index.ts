import { LIVE } from '../../mode.ts';
import type { HealthApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';
export const health: HealthApi = LIVE ? live : sample;
