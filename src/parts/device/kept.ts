import { touched } from '../../live/core.ts';

export interface Kept {
  at?: number;
  data?: unknown;
  bad?: string;
  busy?: boolean;
}
/** Every question is written into the events of the device and can take a minute, so an answer is kept until someone asks again. Only in memory. */
export const kept = new Map<string, Kept>();
/** After a restart nothing of this has to be true any more. */
export function forget(ids: string[]) {
  for (const k of kept.keys()) if (ids.includes(k.split(' ')[0])) kept.delete(k);
  touched();
}
