import { setFilter, setSearch } from '../list/settings.ts';
import { go } from '../../store.ts';

/** Opens the devices of a group with a search already filled in, for the charts. */
export function showDevices(group: string, search: string) {
  setFilter(0);
  setSearch(search);
  go(`group-${group}-overview`);
}
