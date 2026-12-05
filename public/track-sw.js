// Tiny service worker for the public order-tracking page: it only lets the page show a notification
// (with a long vibration pattern) while the tab is in the background, and brings the tab back on tap.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
// Web Push from the Sefay server when the order is ready: a long buzz pattern and a notification that stays until tapped.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'Your car is ready', {
      body: data.body || '',
      tag: 'order-ready',
      requireInteraction: true,
      vibrate: data.vibrate || [600, 200, 600, 200, 600, 200, 600, 200, 600],
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => (list.length ? list[0].focus() : undefined)),
  )
})
