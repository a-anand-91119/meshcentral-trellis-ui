import { LIVE } from '../../mode.ts';
import type { DoorApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';

export const door: DoorApi = LIVE ? live : sample;
