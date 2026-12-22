// Funciona offline: o app fica guardado no celular e as fotos dos exercícios também, depois da primeira vez.
const VERSAO = "treino-v18";
// sem "index.html": a Cloudflare redireciona para "/" e resposta redirecionada não serve para abrir a página offline
const APP = ["./", "css/app.css", "js/app.js", "js/store.js", "js/plano.js", "js/vendor/supabase.js", "config.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(APP)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO && k !== "fotos").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Aviso de fim do descanso (Web Push, mandado pelo servidor). Com o app aberto na tela, o próprio app já apita:
// a notificação sai em silêncio e some na hora (o iPhone exige mostrar uma a cada aviso recebido).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch {}
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (cs) => {
    // "aberto" só com o app à vista E em foco: na dúvida, avisa (melhor um aviso a mais que um a menos)
    const aberto = !d.teste && cs.some((c) => c.visibilityState === "visible" && c.focused);
    // o próprio app já mostrou o aviso (reserva sem internet, em app.js): troca em silêncio, sem vibrar de novo
    const ja = !d.teste && (await self.registration.getNotifications({ tag: "descanso" })).some((n) => n.data && Date.now() - n.data.em < 60000);
    const quieto = aberto || ja;
    await self.registration.showNotification(d.titulo || "Bora! 💪", {
      body: d.corpo || "Acabou o descanso: próxima série", tag: "descanso", renotify: !quieto, silent: quieto, data: { em: Date.now() },
      icon: "icons/icon-192.png", badge: "icons/icon-192.png", vibrate: quieto ? [] : [250, 120, 250],
    });
    if (aberto) (await self.registration.getNotifications({ tag: "descanso" })).forEach((n) => n.close());
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow("./"))));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // fotos dos exercícios (Storage do Supabase, ou GitHub nos treinos antigos): do cache primeiro (não mudam)
  if (url.hostname === "raw.githubusercontent.com" || url.pathname.includes("/storage/v1/object/public/exercicios/")) {
    e.respondWith(caches.open("fotos").then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone());
      return r;
    }).catch(() => caches.match(req)));
    return;
  }
  // Supabase e outros serviços: sempre rede
  if (url.origin !== location.origin) return;
  // arquivos do app: rede primeiro (pega atualizações), cache se estiver offline
  e.respondWith(fetch(req).then((r) => {
    if (r.ok) caches.open(VERSAO).then((c) => c.put(req, r.clone()));
    return r;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("./"))));
});
