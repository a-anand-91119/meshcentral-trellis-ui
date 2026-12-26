/** Why the server turned a connection away, in words. Nothing when someone was simply not signed in yet. */
export function whyEnded(cause: string, wasIn: boolean): string | undefined {
  const c = cause.toLowerCase();
  if (c.startsWith('expired')) return 'Your session has expired. Sign in again.';
  if (c.startsWith('banned')) return 'Too many failed tries from this address. Wait a while, then try again.';
  if (c.startsWith('locked')) return 'This account is locked.';
  if (c === 'invalidorigin')
    return `The server does not accept connections from ${location.host}. An administrator can add this address to "allowedOrigin" in the server settings.`;
  if (c === 'nokey')
    return 'This address needs the key of the server at the end. Ask your administrator for the full address.';
  if (c === 'notools') return 'This account may not be used here.';
  if (c.startsWith('emailvalidation')) return 'Confirm your email address first. Check your mailbox for the link.';
  if (c === '2farequired' || c === 'tokenrequired') return 'The server wants a second step. Sign in again.';
  return wasIn ? 'Your session has ended. Sign in again.' : undefined;
}
/** The server ended the connection on purpose. `cause` is its own message, or "token" for a session with a login token that was cut off right away. */
export function whyHalted(cause: string): { title: string; text: string } {
  if (cause === 'token')
    return {
      title: 'The server ended the connection',
      text: 'It ended before anything was loaded. Usually connecting again helps. You signed in with a login token though, and one that is valid for more than 24 days does not work in a browser. If yours is, sign out and use your password or a shorter token.',
    };
  if (/session count/i.test(cause))
    return {
      title: 'Too many open windows',
      text: 'This server limits how many windows can be connected at the same time. Close one that you do not need, then connect again.',
    };
  if (/administrator/i.test(cause))
    return { title: 'You were disconnected', text: 'An administrator ended this connection.' };
  return { title: 'The server ended the connection', text: cause || 'It gave no reason.' };
}
