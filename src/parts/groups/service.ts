import { LIVE } from '../../mode.ts';
import type { GroupsApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';

export const groups: GroupsApi = LIVE ? live : sample;
