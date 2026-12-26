import { useEffect, useRef } from 'react';

/** Keys of the devices page. Letters go into the search field, which gets the focus first and then types them itself. */
export function useKeys(on: { escape(): void; names(): void; help(): void }) {
  const now = useRef(on);
  now.current = on;
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null,
        typing = !!el?.matches('input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable=true]');
      if (e.defaultPrevented || e.isComposing || document.querySelector('dialog[open], .menu[role=menu], .finder'))
        return;
      if (e.ctrlKey && !e.altKey && !e.metaKey && (e.key === '`' || e.code === 'Backquote')) {
        e.preventDefault();
        return now.current.names();
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Escape' && !e.shiftKey && (!typing || el!.hasAttribute('data-typing')))
        return now.current.escape();
      if (typing) return;
      if (e.key === '?') {
        e.preventDefault();
        return now.current.help();
      }
      if (document.querySelector('.list-screens .desk-keys')) return; // on the wall these keys were meant for a device the mouse has just left
      if ((e.key.length === 1 && e.key !== ' ') || e.key === 'Backspace') {
        const to = document.querySelector<HTMLInputElement>('.page input[data-typing]');
        if (to) {
          to.focus();
          to.setSelectionRange(to.value.length, to.value.length);
        }
      }
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, []);
}
