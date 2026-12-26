import type { Msg } from '../../../live/api.ts';
import { Line, type Entry } from './line.ts';

/* Sample mode: somebody invented on the other side. Uses the real conversation code with the relay cut off. */
const door = { url: () => Promise.reject(new Error('sample')), ice: () => Promise.resolve(undefined) };
const answers = ['Got it, thank you.', 'Yes, I can see that on my screen.', 'All right, I will wait here.'];
let turn = 0;
export class SampleLine extends Line {
  protected override simulated = true;
  constructor(
    name: string,
    private wait = 1200,
    before: Entry[] = [],
  ) {
    super(name, door);
    this.entries = before;
  }
  override start() {
    this.state = 'waiting';
    this.changed();
    setTimeout(() => {
      if (this.state !== 'waiting') return;
      this.recording = false;
      this.arrive();
    }, this.wait);
  }
  private hear(m: Msg, ms: number) {
    setTimeout(() => {
      if (this.state === 'open') this.take(JSON.stringify(m));
    }, ms);
  }
  protected override post(m: Msg) {
    if (m.action === 'chat') {
      this.hear({ action: 'outtext', value: true }, 700);
      this.hear({ action: 'chat', msg: answers[turn++ % answers.length] }, 2400);
    }
    if (m.action === 'fileUploadStart') {
      this.hear({ action: 'fileUploadAck', id: m.id }, 200);
      this.hear({ action: 'fileUploadAck', id: m.id }, 200);
    }
    if (m.action === 'fileData') this.hear({ action: 'fileUploadAck', id: m.id }, 15);
    if (m.action === 'fileUploadEnd') this.hear({ action: 'fileUploadAck', id: m.id }, 30);
  }
  /** A drawn picture instead of asking for the real camera. */
  protected override media(kind: 'voice' | 'video' | 'screen'): Promise<MediaStream> {
    const s = new MediaStream();
    if (kind !== 'screen') {
      const c = new AudioContext();
      s.addTrack(c.createMediaStreamDestination().stream.getAudioTracks()[0]);
    }
    if (kind !== 'voice') {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 360;
      const g = c.getContext('2d')!;
      const draw = () => {
        g.fillStyle = '#2b3136';
        g.fillRect(0, 0, 640, 360);
        g.fillStyle = '#8b959d';
        if (kind === 'video') {
          g.beginPath();
          g.arc(320, 150, 62, 0, 7);
          g.fill();
          g.beginPath();
          g.ellipse(320, 340, 130, 100, 0, 0, 7);
          g.fill();
        } else {
          g.fillRect(90, 60, 460, 26);
          g.fillRect(90, 110, 220, 190);
          g.fillRect(330, 110, 220, 190);
        }
      };
      draw();
      const t = c.captureStream(4).getVideoTracks()[0],
        tick = setInterval(() => {
          if (t.readyState === 'ended') clearInterval(tick);
          else draw();
        }, 250);
      s.addTrack(t);
    }
    return Promise.resolve(s);
  }
}
