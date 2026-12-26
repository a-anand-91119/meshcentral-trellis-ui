import { createElement, type ReactNode } from 'react';
import { safeUrl } from '../brand/brand.ts';

const allowed = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'b',
  'strong',
  'i',
  'em',
  'u',
  'small',
  'sub',
  'sup',
  'br',
  'hr',
  'blockquote',
  'pre',
  'code',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'div',
  'span',
  'section',
  'dl',
  'dt',
  'dd',
]);
const dropped = new Set([
  'script',
  'style',
  'title',
  'template',
  'iframe',
  'object',
  'embed',
  'form',
  'noscript',
  'textarea',
  'select',
]);
/** Shows formatted text from the server. Only plain formatting and safe links get through: no attributes, no scripts, nothing that loads. */
export function Words({ html }: { html: string }) {
  if (!/<[a-z!/]/i.test(html)) return <div className="words plain-text">{html}</div>;
  let key = 0;
  const walk = (n: Node): ReactNode => {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent;
    if (!(n instanceof Element)) return null;
    const tag = n.localName;
    if (dropped.has(tag)) return null;
    const inside = [...n.childNodes].map(walk),
      k = key++;
    if (tag === 'a') {
      const url = safeUrl(n.getAttribute('href'));
      return url ? (
        <a key={k} href={url} target="_blank" rel="noreferrer noopener">
          {inside}
        </a>
      ) : (
        <span key={k}>{inside}</span>
      );
    }
    if (tag === 'br' || tag === 'hr') return createElement(tag, { key: k });
    if (!allowed.has(tag)) return <span key={k}>{inside}</span>;
    // White space between table rows is not allowed there.
    return createElement(
      tag,
      { key: k },
      /^(table|thead|tbody|tr)$/.test(tag) ? inside.filter(x => typeof x !== 'string') : inside,
    );
  };
  return (
    <div className="words">{[...new DOMParser().parseFromString(html, 'text/html').body.childNodes].map(walk)}</div>
  );
}
