import { LIVE } from '../../mode.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';
import type { LibraryApi } from './api.ts';
export const library: LibraryApi = LIVE ? live : sample;
export { csv } from '../../format.ts';
