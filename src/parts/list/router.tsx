import { useEffect, useState } from 'react';
import { Dialog } from '../../ui/kit.tsx';
import { list } from './index.ts';

/** MeshCentral Router is a separate program for reaching ports of devices. */
export function RouterDialog() {
  const [x, setX] = useState<{ windows: string; mac: string; start: string }>(),
    [failed, setFailed] = useState('');
  useEffect(() => {
    list.routerApp().then(setX, (e: Error) => setFailed(e.message));
  }, []);
  return (
    <Dialog title="MeshCentral Router">
      <p>
        A program for your own computer. It connects a local port to a port of a device through this server, for example
        for remote desktop, SSH or a web page.
      </p>
      {failed ? (
        <p className="failed" role="alert">
          {failed}
        </p>
      ) : !x ? (
        <span className="spinner" />
      ) : (
        <>
          <div className="row">
            <a className="btn plain" href={x.windows} download>
              Download for Windows
            </a>
            <a className="btn plain" href={x.mac} download>
              Download for macOS
            </a>
          </div>
          <p className="muted">Run it once and choose Install, so that it can be started from here.</p>
          <div>
            <a className="btn primary" href={x.start}>
              Start and sign in
            </a>
          </div>
        </>
      )}
    </Dialog>
  );
}
