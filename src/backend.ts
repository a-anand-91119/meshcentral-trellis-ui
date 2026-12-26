import type { SessionKind } from './data/types.ts';

/* Everything the interface can ask for. The pages only know this contract: sample/ answers it from memory,
   live/ answers it from a MeshCentral server. */

export interface Proc {
  pid: number;
  name: string;
  user?: string;
  cpu?: number;
}
export interface Service {
  id: string;
  name: string;
  on: boolean;
  state: string;
}
export type PowerCell = 'on' | 'sleep' | 'off' | '';
/** One stretch of a day. `at` and `size` are parts of that day, `from` and `to` are in ms. */
export interface PowerPart {
  state: PowerCell;
  at: number;
  size: number;
  from: number;
  to: number;
}
export interface PowerDay {
  name: string;
  parts: PowerPart[];
}
export interface Section {
  title: string;
  rows: [string, string | number | undefined][];
}

export interface Entry {
  name: string;
  dir?: Entry[];
  size?: number;
  day: string;
  text?: string;
  drive?: boolean;
  shared?: boolean;
  /** Only for drives: free bytes and what sort of drive it is. */ free?: number;
  kind?: string;
  /** When it was changed, in ms. Shown instead of `day` where known. */ at?: number;
}
export type Progress = (part: number, text?: string) => void;
export interface FileSource {
  /** An omitted operation is available. */
  can?: Partial<
    Record<
      | 'paste'
      | 'zip'
      | 'unzip'
      | 'find'
      | 'open'
      | /** New folder. */ 'make'
      | /** New file. */ 'file'
      | 'rename'
      | 'edit'
      | /** Going to a typed path. */ 'go',
      boolean
    >
  >;
  /** Folders with something in them are only deleted when `inside` is set, and `unzip` takes a folder to put things into. */
  careful?: boolean;
  /** Files larger than this many bytes do not fit in the browser's memory. They need `to` in `download`, or `hand`. */
  roomy?: number;
  /** Leaves a file to the browser's own download. How that goes stays unknown here. */
  hand?(path: string[], name: string): Promise<void>;
  list(path: string[]): Promise<Entry[]>;
  make(path: string[], name: string, folder: boolean): Promise<unknown>;
  rename(path: string[], from: string, to: string): Promise<unknown>;
  remove(path: string[], names: string[], inside?: boolean): Promise<unknown>;
  paste(from: string[], names: string[], to: string[], cut: boolean): Promise<unknown>;
  zip(path: string[], names: string[], to: string, progress?: Progress, signal?: AbortSignal): Promise<unknown>;
  unzip(path: string[], name: string, progress?: Progress, into?: string[], signal?: AbortSignal): Promise<unknown>;
  open(path: string[], name: string, folder?: boolean): void;
  editable(e: Entry): boolean;
  read(path: string[], name: string): Promise<string>;
  write(path: string[], name: string, text: string): Promise<unknown>;
  /** The file as it is, for text in other encodings. Without these two, files are edited as UTF-8 through `read` and `write`. */
  bytes?(path: string[], name: string): Promise<Uint8Array>;
  store?(path: string[], name: string, data: Uint8Array<ArrayBuffer>): Promise<unknown>;
  /** True while reading ("down") or saving ("up") a small file has to wait for a transfer that runs. */
  waits?(way: 'up' | 'down'): boolean;
  /** Whether size and date are still those of the moment before the file was last read. */
  unchanged?(path: string[], name: string): Promise<boolean>;
  /** True when transfers and zipping stop on their `signal`. */
  stops?: boolean;
  /** `known` is the file of the same name that is already there. A source may then send only what is missing, and resolves to "same" when nothing was. */
  upload(path: string[], file: File, progress: Progress, signal?: AbortSignal, known?: Entry): Promise<unknown>;
  /** Resolves to the number of bytes that arrived, where that is known. `to` is a file on this computer to write them to as they come. */
  download(
    path: string[],
    e: Entry,
    progress: Progress,
    signal?: AbortSignal,
    to?: FileSystemWritableFileStream,
  ): Promise<unknown>;
  /** Calls `hit` with the full path of each match. Resolves when the search ends. */
  find(
    path: string[],
    pattern: string,
    hit: (path: string[]) => void,
  ): {
    done: Promise<unknown>;
    stop: () => void;
    /** The folder the device really goes through, when it is not the one asked for. */ from?: string;
  };
}

export interface RegValue {
  name: string;
  type: string;
  data: string;
}
export interface RegistrySource {
  list(path: string[]): Promise<{ keys: string[]; values: RegValue[] }>;
}

export interface Backend {
  /** Null while the session is still being opened. */
  files(id: string): FileSource | null;
  open(id: string, kind: SessionKind, method: string): void;
  close(id: string, kind: SessionKind): void;

  clipboard(id: string): Promise<string>;
  setClipboard(id: string, text: string): Promise<unknown>;

  addEvent(id: string, text: string): Promise<unknown>;
  /** Hardware and system facts. Also fills in the device's model, memory and disks. */
  details(id: string): Promise<Section[]>;
  processes(id: string): Promise<Proc[]>;
  endProcess(id: string, p: Proc): Promise<unknown>;
  services(id: string): Promise<Service[]>;
}

/** Set once in main.tsx, before anything is drawn. */
export let backend: Backend;
export const provide = (b: Backend) => {
  backend = b;
};
