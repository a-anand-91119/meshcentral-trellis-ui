/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
/* Shows messages the server sends while no window is open. */
self.addEventListener('push', event => {
  if (!event.data) return;
  let m;
  try {
    m = event.data.json();
  } catch {
    return;
  }
  event.waitUntil(
    self.registration.showNotification(String(m.title ?? ''), { body: String(m.body ?? ''), data: { url: m.url } }),
  );
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const to = event.notification.data?.url;
  let url = self.registration.scope;
  try {
    const u = new URL(to || '', self.registration.scope);
    if (/^https?:$/.test(u.protocol)) url = u.href;
  } catch {
    /* open the app instead */
  }
  event.waitUntil(self.clients.openWindow(url));
});
