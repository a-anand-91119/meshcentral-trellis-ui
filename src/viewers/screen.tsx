import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Device } from '../data/types.ts';

/* Stand-in for the remote picture. In the real build MeshCentral's own decoder draws onto a <canvas> here
   (CreateAgentRemoteDesktop in agent-desktop-0.0.2.js); everything around it stays the same. */

const Scale = createContext(1);
export const screenSize = (d: Device) => (d.os === 'android' ? { w: 440, h: 900 } : { w: 1280, h: 800 });
/** A plain drawing of the sample screen, for screenshots and recordings. */
export function sampleShot(d: Device) {
  const { w, h } = screenSize(d),
    c = document.createElement('canvas'),
    g = Object.assign(c, { width: w, height: h }).getContext('2d')!,
    sky = g.createLinearGradient(0, 0, w, h);
  sky.addColorStop(0, '#2d6f86');
  sky.addColorStop(1, '#d9705f');
  g.fillStyle = d.os === 'linux' ? '#0b0d0e' : sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  g.font = `500 ${w / 24}px sans-serif`;
  g.textAlign = 'center';
  g.fillText(d.name, w / 2, h / 2);
  g.font = `${w / 44}px sans-serif`;
  g.fillText('Sample picture', w / 2, h / 2 + w / 20);
  return c;
}

function Win({
  title,
  x,
  y,
  w,
  h,
  children,
  mac,
}: {
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  children: ReactNode;
  mac?: boolean;
}) {
  const scale = useContext(Scale);
  const [at, setAt] = useState({ x, y });
  const [state, setState] = useState<'normal' | 'max' | 'closed'>('normal');
  useEffect(() => setAt({ x, y }), [x, y]);
  if (state === 'closed') return null;
  const drag = (e: React.PointerEvent) => {
    if (state === 'max' || (e.target as Element).closest('button')) return;
    const from = { px: e.clientX, py: e.clientY, ...at },
      el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (m: Event) => {
      const p = m as PointerEvent;
      setAt({ x: from.x + (p.clientX - from.px) / scale, y: Math.max(0, from.y + (p.clientY - from.py) / scale) });
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
  return (
    <div
      className={`rw ${mac ? 'mac' : ''}`}
      style={
        state === 'max'
          ? { left: 0, top: mac ? 28 : 0, width: 1280, height: mac ? 700 : 752 }
          : { left: at.x, top: at.y, width: w, height: h }
      }
    >
      <div className="rw-bar" onPointerDown={drag}>
        {mac && (
          <span className="lights">
            <button aria-label="Close" onClick={() => setState('closed')} />
            <button aria-label="Minimise" />
            <button aria-label="Zoom" onClick={() => setState(state === 'max' ? 'normal' : 'max')} />
          </span>
        )}
        <b>{title}</b>
        {!mac && (
          <span className="ctl">
            <button aria-label="Maximise" onClick={() => setState(state === 'max' ? 'normal' : 'max')}>
              ▢
            </button>
            <button aria-label="Close" onClick={() => setState('closed')}>
              ✕
            </button>
          </span>
        )}
      </div>
      <div className="rw-body">{children}</div>
    </div>
  );
}

const products = [
  ['Flat white', '4.20'],
  ['Filter coffee', '3.10'],
  ['Oat latte', '4.60'],
  ['Cinnamon bun', '3.90'],
  ['Rye sandwich', '7.50'],
  ['Beans 250 g', '11.00'],
  ['Gift card', '25.00'],
  ['Water', '2.20'],
  ['Tea', '3.00'],
];

function Till() {
  const [cart, setCart] = useState([0, 3, 3]);
  const total = cart.reduce((sum, i) => sum + Number(products[i][1]), 0);
  return (
    <div className="till">
      <div className="till-grid">
        {products.map(([name, price], i) => (
          <button key={name} onClick={() => setCart([...cart.slice(-8), i])}>
            <b>{name}</b>
            <span>{price}</span>
          </button>
        ))}
      </div>
      <aside>
        <h4>Order 1184</h4>
        {cart.map((i, k) => (
          <p key={k}>
            <span>{products[i][0]}</span>
            <span>{products[i][1]}</span>
          </p>
        ))}
        <footer>
          <p>
            <b>Total</b>
            <b>{total.toFixed(2)}</b>
          </p>
          <button onClick={() => setCart([])}>Take payment</button>
        </footer>
      </aside>
    </div>
  );
}
function Packing() {
  const [done, setDone] = useState(2);
  const lines = ['Desk lamp, black', 'USB-C cable 2 m', 'Notebook A5, dotted', 'Cork board 60 × 40', 'Label roll, 500'];
  return (
    <div className="pack">
      <header>
        <b>Packing line</b>
        <span>Order 77-20418</span>
      </header>
      {lines.map((l, i) => (
        <button key={l} className={i < done ? 'done' : i === done ? 'now' : ''} onClick={() => setDone(i + 1)}>
          <i>{i < done ? '✓' : i + 1}</i>
          {l}
          <span>
            Bin {String.fromCharCode(65 + i)}
            {12 + i * 7}
          </span>
        </button>
      ))}
      <footer>
        {done >= lines.length ? 'Order complete. Print the label.' : `${done} of ${lines.length} scanned`}
      </footer>
    </div>
  );
}
const Signage = () => (
  <div className="sign">
    <div className="sun" />
    <div className="hill a" />
    <div className="hill b" />
    <h4>Winter roast is here</h4>
    <p>Until 31 January</p>
  </div>
);
function Tty({ d }: { d: Device }) {
  return (
    <pre className="tty">
      {`${d.osName} ${d.name.toLowerCase()} tty1

${d.name.toLowerCase()} login: ops
Password:
Welcome to ${d.osName}

  System load:  ${(d.cpuLoad! / 25).toFixed(2)}        Memory usage: ${Math.round(d.ramUsed! * 100)}%
  Processes:    ${180 + d.cpuLoad!}         IPv4 address: ${d.ip}

ops@${d.name.toLowerCase()}:~$ `}
      <i className="caret" />
    </pre>
  );
}
function Phone({ d }: { d: Device }) {
  const [count, setCount] = useState(14);
  return (
    <div className="phone">
      <header>
        <span>10:42</span>
        <span>{d.battery}%</span>
      </header>
      <h4>Stock count</h4>
      <p>Aisle 7, shelf B</p>
      <div className="code">
        {Array.from({ length: 34 }, (_, i) => (
          <i key={i} style={{ width: 2 + ((i * 7) % 5) }} />
        ))}
      </div>
      <strong>{count}</strong>
      <p>Label roll, 500</p>
      <div className="phone-row">
        <button onClick={() => setCount(Math.max(0, count - 1))}>−</button>
        <button onClick={() => setCount(count + 1)}>+</button>
      </div>
      <button className="phone-main">Save and scan next</button>
    </div>
  );
}
function Sheet() {
  const rows = [
    ['Rent', 18400, 18400],
    ['Payroll', 92150, 90000],
    ['Cloud', 7310, 6500],
    ['Travel', 2980, 4000],
    ['Repairs', 1240, 1500],
    ['Training', 860, 2000],
  ] as const;
  return (
    <table className="sheet">
      <thead>
        <tr>
          <th />
          <th>A</th>
          <th>B</th>
          <th>C</th>
          <th>D</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th>1</th>
          <td>
            <b>Cost</b>
          </td>
          <td>
            <b>December</b>
          </td>
          <td>
            <b>Budget</b>
          </td>
          <td>
            <b>Difference</b>
          </td>
        </tr>
        {rows.map((r, i) => (
          <tr key={r[0]}>
            <th>{i + 2}</th>
            <td>{r[0]}</td>
            <td>{r[1].toLocaleString('en')}</td>
            <td>{r[2].toLocaleString('en')}</td>
            <td>{(r[2] - r[1]).toLocaleString('en')}</td>
          </tr>
        ))}
        {Array.from({ length: 7 }, (_, i) => (
          <tr key={i}>
            <th>{i + 8}</th>
            <td />
            <td />
            <td />
            <td />
          </tr>
        ))}
      </tbody>
    </table>
  );
}
const Notepad = ({ text }: { text: string }) => (
  <textarea
    className="note"
    aria-label="Notepad on the remote device"
    defaultValue={text}
    key={text}
    spellCheck={false}
  />
);

export interface ScreenProps {
  device: Device;
  /** Remote input allowed. */
  input?: boolean;
  locked?: boolean;
  wallpaper?: boolean;
  /** Text sent with "Type text" or paste. */
  typed?: string;
  notice?: string;
  secure?: boolean;
  onSecure?: (locked: boolean) => void;
  /** 0 to 1. Drives the scripted scene used by the recording player. */
  play?: number;
  zoom?: number | 'fit' | 'fill';
  rotate?: number;
  cursor?: boolean;
}

export function RemoteScreen({
  device: d,
  input,
  locked,
  wallpaper = true,
  typed = '',
  notice,
  secure,
  onSecure,
  play,
  zoom = 'fit',
  rotate = 0,
  cursor,
}: ScreenProps) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState([0, 0]);
  const [start, setStart] = useState(false);
  const { w, h } = screenSize(d);
  const turned = rotate % 180 !== 0;
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth && el.clientHeight)
        setFit([el.clientWidth / (turned ? h : w), el.clientHeight / (turned ? w : h)]);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h, turned]);
  const scale = zoom === 'fill' ? fit[0] : zoom === 'fit' ? Math.min(...fit) : zoom,
    down = zoom === 'fill' ? fit[1] : scale;
  const has = (t: string) => d.tags.includes(t);
  const server = d.osName.includes('Server');
  const text = `Shift notes\n\nPrinter asks for a new ribbon every morning.\nSpare ribbons: cupboard B, second shelf.\n${typed}`;
  const step = play === undefined ? 1 : play;

  const scene = locked ? (
    <div className="lock">
      <strong>10:42</strong>
      <span>Thursday 24 December</span>
      <p>{d.name}</p>
    </div>
  ) : has('pos') ? (
    <Till />
  ) : has('kiosk') ? (
    <Packing />
  ) : has('signage') ? (
    <Signage />
  ) : d.os === 'android' ? (
    <Phone d={d} />
  ) : d.os === 'linux' ? (
    <Tty d={d} />
  ) : (
    <>
      {d.os === 'mac' && (
        <div className="macbar">
          <b></b>
          <b>Files</b>
          <span>File</span>
          <span>Edit</span>
          <span>View</span>
          <span className="grow" />
          <span>Thu 24 Dec 10:42</span>
        </div>
      )}
      {has('finance') && step > 0.1 && (
        <Win title="Budget 2026.xlsx" x={150} y={70} w={760} h={520}>
          <Sheet />
        </Win>
      )}
      {has('design') && (
        <Win mac title="Poster, winter roast" x={250} y={80} w={780} h={540}>
          <Signage />
        </Win>
      )}
      {server && (
        <Win title="Server Manager" x={130} y={60} w={900} h={560}>
          <div className="srvmgr">
            <nav>
              <b>Dashboard</b>
              <span>Local server</span>
              <span>All servers</span>
              <span>File and storage</span>
            </nav>
            <div>
              {['Active Directory', 'DNS', 'File services', 'Local server'].map((r, i) => (
                <section key={r}>
                  <b>{r}</b>
                  <span>Manageability</span>
                  <span>Events{i === 2 ? ' (3)' : ''}</span>
                  <span>Services</span>
                </section>
              ))}
            </div>
          </div>
        </Win>
      )}
      {!has('finance') && !server && d.os === 'windows' && (
        <>
          {step > 0.25 && (
            <Win title="Printers and scanners" x={90} y={70} w={620} h={440}>
              <div className="setts">
                <h4>Badge printer</h4>
                <p>
                  Status: <b className={step > 0.8 ? 'good' : 'alert'}>{step > 0.8 ? 'Ready' : 'Paused, ribbon low'}</b>
                </p>
                {['Open print queue', 'Print a test page', 'Run the troubleshooter', 'Printer properties'].map(x => (
                  <button key={x}>{x}</button>
                ))}
              </div>
            </Win>
          )}
          {step > 0.5 && (
            <Win title="shift-notes.txt" x={610} y={260} w={500} h={340}>
              <Notepad text={text} />
            </Win>
          )}
        </>
      )}
      {typed && (has('finance') || d.os === 'mac' || server) && (
        <Win title="Untitled.txt" mac={d.os === 'mac'} x={640} y={330} w={480} h={280}>
          <Notepad text={typed} />
        </Win>
      )}
      {d.os === 'mac' ? (
        <div className="dock">
          {['#1a73e8', '#34a853', '#f29900', '#e8453c', '#7b61ff', '#8a9096'].map(c => (
            <i key={c} style={{ background: c }} />
          ))}
        </div>
      ) : (
        <div className="taskbar">
          <button aria-label="Start" className="startbtn" onClick={() => setStart(!start)}>
            <i />
            <i />
            <i />
            <i />
          </button>
          <b style={{ background: '#f4c152' }} />
          <b style={{ background: '#2f7fe0' }} />
          <b style={{ background: '#e9ecef' }} />
          <span>
            10:42
            <br />
            24/12/2026
          </span>
        </div>
      )}
      {start && (
        <div className="start">
          <p>Pinned</p>
          <div>
            {['Edge', 'Word', 'Excel', 'Settings', 'Files', 'Terminal', 'Photos', 'Notes'].map((a, i) => (
              <button key={a} onClick={() => setStart(false)}>
                <i style={{ background: `hsl(${200 + i * 19} 60% ${46 + (i % 3) * 8}%)` }} />
                {a}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className={`screen ${typeof zoom === 'number' ? 'free' : ''}`} ref={box}>
      <div className="screen-size" style={{ width: (turned ? h : w) * scale, height: (turned ? w : h) * down }}>
        <div
          className={`remote ${d.os} ${wallpaper ? '' : 'plain'}`}
          inert={!input || undefined}
          style={{
            width: w,
            height: h,
            transform: `translate(-50%, -50%) scale(${scale}, ${down}) rotate(${rotate}deg)`,
          }}
        >
          <Scale.Provider value={scale}>{scene}</Scale.Provider>
          {notice && (
            <div className="rtoast">
              <b>Message from support</b>
              {notice}
            </div>
          )}
          {secure && (
            <div className="secure">
              {['Lock', 'Switch user', 'Sign out', 'Task Manager'].map(x => (
                <button key={x} onClick={() => onSecure?.(x === 'Lock')}>
                  {x}
                </button>
              ))}
              <button onClick={() => onSecure?.(false)}>Cancel</button>
            </div>
          )}
          {cursor && (
            <svg
              className="rcursor"
              width="22"
              height="28"
              viewBox="0 0 14 18"
              style={{ left: 300 + Math.sin(step * 19) * 210 + step * 260, top: 260 + Math.cos(step * 13) * 150 }}
            >
              <path d="M1 1v13l3.5-3 2.3 5.4 2.4-1L6.900 10H12z" fill="#fff" stroke="#000" />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
