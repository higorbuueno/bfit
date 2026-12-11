// Funciona offline: o app fica guardado no celular e as fotos dos exercícios também, depois da primeira vez.
const VERSAO = "treino-v12";
const APP = ["./", "index.html", "css/app.css", "js/app.js", "js/store.js", "js/plano.js", "config.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(APP)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO && k !== "fotos").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // fotos dos exercícios: do cache primeiro (não mudam)
  if (url.hostname === "raw.githubusercontent.com") {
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
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
});
