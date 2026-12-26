import type { Entry, FileSource } from '../../backend.ts';
import type { Msg } from '../../live/api.ts';
export interface ServerSource extends FileSource {
  subscribe?: (hit: () => void) => () => void;
  quota?: (path: string[]) => { used: number; max: number } | undefined;
  publicLink?: (path: string[], name: string) => string | undefined;
  /** A folder as it was when the server last sent the list, without asking again. Nothing when it is not there. */ peek?: (
    path: string[],
  ) => Entry[] | undefined;
  /** The server's own names for a path. */ keys?: (path: string[]) => string[];
}
export interface LibraryApi {
  files(): ServerSource;
  events(options: Msg): Promise<Msg[]>;
  download(recording: Msg): Promise<void>;
  recordings(limit?: number): Promise<Msg[]>;
  report(options: Msg): Promise<Msg>;
  /** `event` is the server's own record of what just happened. */
  subscribe(hit: (event?: Msg) => void): () => void;
}
