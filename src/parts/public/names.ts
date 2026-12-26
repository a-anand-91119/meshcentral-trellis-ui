/* Pages people open without signing in. They start from index.html?page=invite (any query the server's own page takes can follow),
   or from one of the drop-in views in server/views, which put the page name in <meta name="mesh-page">. */
const names = ['invite', 'code', 'guest', 'messenger', 'terms', 'message', 'download', 'notfound'] as const;
export type PublicName = (typeof names)[number];
export function publicPage(): PublicName | null {
  const name =
    document.querySelector<HTMLMetaElement>('meta[name="mesh-page"]')?.content ||
    new URLSearchParams(location.search).get('page') ||
    '';
  return names.find(n => n === name) ?? null;
}
