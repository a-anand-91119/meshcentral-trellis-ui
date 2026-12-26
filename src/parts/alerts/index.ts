import { LIVE } from '../../mode.ts';
import type { AlertsApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';
export const alerts: AlertsApi = LIVE ? live : sample;
