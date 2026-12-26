import { Suspense, lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { PublicName } from './names.ts';

const pages: Record<PublicName, LazyExoticComponent<ComponentType>> = {
  invite: lazy(() => import('./invite.tsx').then(m => ({ default: m.Invite }))),
  code: lazy(() => import('./code.tsx').then(m => ({ default: m.Code }))),
  guest: lazy(() => import('./guest.tsx').then(m => ({ default: m.GuestPage }))),
  messenger: lazy(() => import('./messenger.tsx').then(m => ({ default: m.Messenger }))),
  terms: lazy(() => import('./terms.tsx').then(m => ({ default: m.Terms }))),
  message: lazy(() => import('./message.tsx').then(m => ({ default: m.Message }))),
  download: lazy(() => import('./message.tsx').then(m => ({ default: m.SharedFile }))),
  notfound: lazy(() => import('./message.tsx').then(m => ({ default: m.NotFound }))),
};
export function PublicPage({ page }: { page: PublicName }) {
  const Page = pages[page];
  return (
    <Suspense
      fallback={
        <main className="login">
          <span className="spinner" />
        </main>
      }
    >
      <Page />
    </Suspense>
  );
}
