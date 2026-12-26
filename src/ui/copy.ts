/** Puts text in the clipboard. False when the browser did not do it, so nobody is told "Copied" for nothing.
    The second way is for pages without https and for browsers that refuse the first. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* not there, or not allowed */
  }
  const before = document.activeElement as HTMLElement | null,
    box = document.createElement('textarea');
  let done = false;
  box.value = text;
  box.readOnly = true;
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(box);
  box.select();
  try {
    done = document.execCommand('copy');
  } catch {
    /* the same */
  }
  box.remove();
  before?.focus?.({ preventScroll: true });
  return done;
}
