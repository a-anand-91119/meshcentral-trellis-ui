/* Remembers which files the installers wrote, with a fingerprint of each. A file somebody else made, or changed afterwards, is recognised and never lost.
   The list is "mesh-next.json" beside the files. It is written before the files are, so an installation that was cut short can still be taken away.
   Every file is written beside its place and then moved there, so there is always either the old or the new one, never half of one. */
import {
  chmodSync,
  chownSync,
  constants,
  copyFileSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const print = data => createHash('sha256').update(data).digest('hex');
export const stop = text => {
  console.error(text);
  process.exit(1);
};
process.on('uncaughtException', e =>
  stop(`Stopped: ${e.message}\nEvery file is still either the old or the new one. Run this again when that is solved.`),
);
/** The server may run as another account than the installer, so everything can be read by all, whatever the umask says. A file that is replaced keeps its rights and owner,
    and what is new belongs to whoever owns the folder. */
const like = (f, mode, model) => {
  chmodSync(f, mode);
  if (process.getuid?.() === 0)
    try {
      chownSync(f, model.uid, model.gid);
    } catch {
      /* a disk without owners */
    }
};
const folderFor = d => {
  if (existsSync(d)) return;
  const up = dirname(d);
  folderFor(up);
  mkdirSync(d);
  like(d, 0o755, statSync(up));
};
const kind = f => {
  const s = lstatSync(f, { throwIfNoEntry: false });
  return !s ? 'none' : s.isFile() ? 'file' : s.isDirectory() ? 'folder' : 'odd';
};

/** `allowed` says which paths, relative to `folder`, the list may name. Anything else in it is not ours to touch. */
export function owned(folder, allowed) {
  /** The place of a file. A link in or on the way to it could lead anywhere, so that ends the installation, before anything was written. */
  const at = name => {
    const parts = name.split('/');
    let f = folder;
    if (!['none', 'folder'].includes(kind(f))) stop(`${f} is a link or not a folder. Move it away first.`);
    parts.forEach((p, i) => {
      f = join(f, p);
      const k = kind(f),
        last = i === parts.length - 1;
      if (k !== 'none' && k !== (last ? 'file' : 'folder'))
        stop(`${f} is a link or not an ordinary ${last ? 'file' : 'folder'}. Move it away first.`);
    });
    return f;
  };
  const list = at('mesh-next.json');
  let files = {};
  if (existsSync(list)) {
    let old;
    try {
      old = JSON.parse(readFileSync(list, 'utf8'));
    } catch {
      /* refused below */
    }
    if (
      old?.app !== 'mesh-next' ||
      typeof old.files !== 'object' ||
      !old.files ||
      Object.entries(old.files).some(
        ([n, h]) =>
          !allowed(n) ||
          n.split('/').some(p => p === '..' || p === '.') ||
          ![h].flat().every(x => typeof x === 'string'),
      )
    )
      stop(`${list} was not written by this installer, or was changed. Move it away first.`);
    files = old.files;
  }
  const dirs = new Set(['']),
    put = (name, data) => {
      const to = at(name),
        part = `${to}.part-${process.pid}`,
        old = lstatSync(to, { throwIfNoEntry: false });
      folderFor(dirname(to));
      if (kind(part) !== 'none') stop(`${part} is in the way. Move it away first.`);
      try {
        writeFileSync(part, data, { flag: 'wx' });
        like(part, old ? old.mode & 0o777 : 0o644, old ?? statSync(dirname(to)));
        renameSync(part, to);
      } catch (e) {
        rmSync(part, { force: true });
        throw e;
      }
    };
  const save = () => put('mesh-next.json', JSON.stringify({ app: 'mesh-next', files }, null, 1));
  /** none, ours (as it was written), changed (ours, edited since) or theirs (never written by us). */
  const state = name => {
    const f = at(name);
    return !existsSync(f)
      ? 'none'
      : !Object.hasOwn(files, name)
        ? 'theirs'
        : [files[name]].flat().includes(print(readFileSync(f)))
          ? 'ours'
          : 'changed';
  };
  return {
    /** Takes away the unfinished files of an installation that crashed. */
    sweep() {
      const all = [...Object.keys(files), 'mesh-next.json'],
        left = new Set(all.map(n => join(folder, ...n.split('/')))),
        places = new Set([...left].map(f => dirname(f)));
      for (const d of places)
        if (kind(d) === 'folder')
          for (const n of readdirSync(d)) {
            const m = /^(.+)\.part-(\d+)$/.exec(n);
            if (m && left.has(join(d, m[1])) && !runs(Number(m[2])) && kind(join(d, n)) === 'file') rmSync(join(d, n));
          }
    },
    state,
    names: () => Object.keys(files),
    known: () => Object.keys(files).length > 0,
    /** Says beforehand what will be written. Until all of it is, both versions of a file count as ours. */
    plan(all) {
      for (const [name, data] of all) files[name] = [...new Set([files[name] ?? [], print(data)].flat())];
      save();
    },
    write(name, data) {
      put(name, data);
    },
    /** After everything was written. */
    settle(all) {
      for (const [name, data] of all) files[name] = print(data);
      save();
    },
    /** Keeps a copy of an edited file beside it. Returns its name. */
    aside(name) {
      let to = `${name}.yours`;
      for (let i = 2; kind(join(folder, ...to.split('/'))) !== 'none'; i++) to = `${name}.yours${i}`;
      copyFileSync(at(name), at(to), constants.COPYFILE_EXCL);
      return to;
    },
    /** Takes the file away if it still is as it was written. Either way it is not ours any more. */
    drop(name) {
      const s = state(name),
        up = name.split('/').slice(0, -1);
      up.forEach((_, i) => dirs.add(up.slice(0, i + 1).join('/')));
      if (s === 'ours') rmSync(at(name));
      delete files[name];
      return s;
    },
    /** Ends the list and takes away the folders that only held our files. */
    done() {
      if (Object.keys(files).length) return save();
      rmSync(list, { force: true });
      for (const d of [...dirs].sort((a, b) => b.length - a.length)) {
        const f = d ? join(folder, ...d.split('/')) : folder;
        if (kind(f) === 'folder' && !readdirSync(f).length) rmdirSync(f);
      }
    },
  };
}
const runs = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
/** Two installations of the same server at once would take each other's files away, so the second one waits outside. The mark holds the number of
    the process and lies in the server's folder, or in the web folder when nothing may be written there. install.mjs starts views/install.mjs, which belongs to it. */
export function alone(root) {
  const marks = [root, join(root, 'meshcentral-web')].map(d => join(d, '.mesh-next.lock')),
    read = m => {
      try {
        return Number(readFileSync(m, 'utf8')) || 0;
      } catch {
        return 0;
      }
    };
  const busy = (m, pid) =>
    stop(
      `Another installation is busy with this server${pid ? ` (process ${pid})` : ''}. If that is not so, delete ${m}.`,
    );
  if (marks.includes(process.env.MESH_NEXT) && read(process.env.MESH_NEXT) === process.ppid) return;
  let why;
  for (const m of marks)
    for (let again = false; ; again = true) {
      try {
        writeFileSync(m, String(process.pid), { flag: 'wx' });
        process.env.MESH_NEXT = m;
        process.on('exit', () => rmSync(m, { force: true }));
        return;
      } catch (e) {
        if (e.code !== 'EEXIST') {
          why = e;
          break;
        }
      }
      const pid = read(m);
      if (again || !pid || runs(pid)) busy(m, pid);
      // Left behind by a crash. Moving it away works for only one of several that find it. Whoever then holds a newer mark puts it back.
      const old = `${m}.${process.pid}`;
      try {
        renameSync(m, old);
      } catch {
        busy(m, 0);
      }
      if (read(old) !== pid) {
        try {
          linkSync(old, m);
        } catch {
          /* there is one again */
        }
        rmSync(old, { force: true });
        busy(m, 0);
      }
      rmSync(old, { force: true });
    }
  stop(`Nothing can be written in ${root}: ${why.message}`);
}
/** The program itself: installed with npm, or as it lies in the official container. */
export const program = root =>
  ['node_modules/meshcentral', 'meshcentral'].map(p => join(root, p)).find(p => existsSync(join(p, 'views')));
/** The web folders of a server: the common one, and those of domains that have their own. */
export function webFolders(root) {
  // The server only looks for folders of the domains in config.json. Another one, such as "meshcentral-web-old", is somebody's copy.
  let known;
  try {
    const c = JSON.parse(readFileSync(join(root, 'meshcentral-data/config.json'), 'utf8')),
      d = Object.entries(c).find(([k]) => k.toLowerCase() === 'domains')?.[1];
    known = Object.keys(d ?? {}).map(n => n.toLowerCase());
  } catch {
    /* kept somewhere else: then every folder may be one */
  }
  return readdirSync(root)
    .filter(n => n === 'meshcentral-web' || /^meshcentral-web-./.test(n))
    .map(n => ({ domain: n.slice(16), folder: join(root, n) }))
    .filter(w => !w.domain || !known || known.includes(w.domain.toLowerCase()));
}
/** Pages in a views folder that open this interface. */
export function openers(folder) {
  return ['views', 'views/translations']
    .flatMap(d => {
      const f = join(folder, d);
      return existsSync(f)
        ? readdirSync(f)
            .filter(n => n.endsWith('.handlebars'))
            .map(n => join(f, n))
        : [];
    })
    .filter(f => /base\.href\s*=[^;]*'next\/'/.test(readFileSync(f, 'utf8')));
}
