// Reçoit les notifications « à toi de jouer » même quand le jeu est fermé, et ouvre la partie quand on les touche.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch {
    m = { corps: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(m.titre || 'Lettre', {
      body: m.corps || 'À toi de jouer.',
      icon: '/icone-192.png',
      badge: '/icone-192.png',
      tag: m.partie ? `lettre-${m.partie}` : 'lettre', // une seule notification par partie
      renotify: true,
      data: { url: m.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenetres) => {
      // le jeu est déjà ouvert sur cette partie : on y revient ; sinon on l'ouvre
      for (const f of fenetres) if (f.url === url && 'focus' in f) return f.focus();
      for (const f of fenetres) if ('navigate' in f && 'focus' in f) return f.navigate(url).then((x) => (x || f).focus());
      return self.clients.openWindow(url);
    }),
  );
});
