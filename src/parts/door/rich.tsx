import { Fragment, type ReactNode } from 'react';
import { safeUrl } from '../brand/brand.ts';

const keep = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'P',
  'DIV',
  'UL',
  'OL',
  'LI',
  'H1',
  'H2',
  'H3',
  'H4',
  'CENTER',
  'SPAN',
]);
function draw(n: Node, i: number): ReactNode {
  if (n.nodeType === Node.TEXT_NODE) return n.textContent;
  if (!(n instanceof HTMLElement)) return null;
  const inside = [...n.childNodes].map(draw);
  switch (n.tagName) {
    case 'BR':
      return <br key={i} />;
    case 'A': {
      const url = safeUrl(n.getAttribute('href'));
      return url ? (
        <a key={i} href={url} target="_blank" rel="noreferrer noopener">
          {inside}
        </a>
      ) : (
        <Fragment key={i}>{inside}</Fragment>
      );
    }
    case 'B':
    case 'STRONG':
    case 'H1':
    case 'H2':
    case 'H3':
    case 'H4':
      return <b key={i}>{inside}</b>;
    case 'I':
    case 'EM':
      return <em key={i}>{inside}</em>;
    case 'P':
    case 'DIV':
    case 'CENTER':
      return (
        <span key={i} className="rich-line">
          {inside}
        </span>
      );
    case 'LI':
      return (
        <span key={i} className="rich-line">
          • {inside}
        </span>
      );
    default:
      return keep.has(n.tagName) ? <Fragment key={i}>{inside}</Fragment> : null;
  }
}
/** Text an administrator wrote as HTML in the server's settings. Words, line breaks, bold and links are kept. Nothing in it can run. */
export const Rich = ({ html }: { html: string }) => (
  <>{[...new DOMParser().parseFromString(html, 'text/html').body.childNodes].map(draw)}</>
);
export const hasWords = (html: string) => !!new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim();
