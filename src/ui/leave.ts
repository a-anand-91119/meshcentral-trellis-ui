/* Closing or reloading the page ends sessions and transfers, and drops what was not saved. The browser asks first while there is something to lose. */
const busy = new Set<() => boolean>();
let sure = false;
/** Adds a reason to ask. Returns what takes it away again. */
export const askWhile = (f: () => boolean) => {
  busy.add(f);
  return () => {
    busy.delete(f);
  };
};
/** From here on nobody is asked: the page leaves by itself, after signing out for example. */
export const leaving = () => {
  sure = true;
};
addEventListener('beforeunload', e => {
  if (!sure && [...busy].some(f => f())) {
    e.preventDefault();
    e.returnValue = true;
  }
});

/** Whether a session that has just opened may take the keyboard. Not while somebody is writing elsewhere: the rest of it would go to the device. */
export const handsFree = () => {
  const a = document.activeElement;
  return (
    !a ||
    !(
      a.matches('input:not([type=checkbox], [type=radio], [type=button]), textarea, select, [contenteditable]') ||
      !!a.closest('dialog')
    )
  );
};
