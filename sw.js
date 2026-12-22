/* Nivo service worker — офлайн-оболонка + інсталяція PWA.
   Стратегії:
   - навігація (HTML)       → network-first, фолбек на кешований index.html
   - banks/*.json           → network-first (щоб BANK_VERSION завжди підтягував свіже), фолбек на кеш
   - інші свої статики       → network-first, фолбек на кеш. Раніше було stale-while-revalidate,
                               але тоді після релізу свіжий HTML зустрічався зі старими CSS/JS
                               і верстка ламалась (шапка опинялась унизу)
   - крос-домен (Supabase,   → не перехоплюємо, віддаємо браузеру
     jsDelivr, Umami, шрифти)
   Бампни NIVO_VERSION у version.js при кожному релізі оболонки — старий кеш видалиться сам. */
importScripts("version.js");
const CACHE = "nivo-v" + NIVO_VERSION;

const SHELL = [
  ".",
  "index.html",
  "style.css",
  "version.js",
  "level.js",
  "onboard.js",
  "app.js",
  "ui/answer-option.js",
  "ui/token.js",
  "ui/order-board.js",
  "ui/fill-input.js",
  "ui/progress.js",
  "ui/ua-toggle.js",
  "ui/feedback.js",
  "ui/question-card.js",
  "ui/level-badge.js",
  "ui/category-bar.js",
  "ui/result-row.js",
  "ui/nav-row.js",
  "ui/theory-card.js",
  "store.js",
  "config.js",
  "favicon/icon.svg",
  "favicon/icon-192.png",
  "favicon/icon-512.png"
];

self.addEventListener("install", (e) => {
  // cache: "reload" — повз HTTP-кеш браузера, інакше в новий кеш потрапила б стара версія файлу
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Чужі домени лишаємо браузеру (Supabase / CDN / Umami / Google Fonts).
  if (url.origin !== self.location.origin) return;

  // Навігація → network-first, офлайн-фолбек на оболонку.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Як офлайн-оболонку зберігаємо лише сам застосунок (/ або index.html) і лише 200:
          // інакше theory.html, check.html чи 404 підмінили б index.html у кеші
          const p = url.pathname;
          const isApp = p.endsWith("/") || p.endsWith("/index.html");
          if (isApp && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("index.html", copy)); }
          return res;
        })
        .catch(() => caches.match("index.html").then((r) => r || caches.match(".")))
    );
    return;
  }

  // Питання й теорія → network-first, фолбек на кеш (працює офлайн після першого завантаження).
  if (url.pathname.includes("/banks/") || url.pathname.includes("/theory/")) {
    e.respondWith(
      fetch(req)
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Решта своїх статик → network-first: CSS і JS завжди тієї ж версії, що й HTML.
  // Офлайн — з кешу.
  e.respondWith(
    fetch(req)
      .then((res) => {
        // clone — синхронно, до віддачі: коли браузер почне читати тіло, клонувати вже пізно
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

/* ---------- пуші-нагадування ----------
   Payload від Edge Function send-reminders: { title, body, tag }. Порожній або
   не-JSON пуш теж показуємо — інакше браузер покаже своє «сайт оновився у фоні».
   tag збирає нагадування в одне: нове замінює старе, а не нашаровується.
   Клік відкриває застосунок у межах scope цього SW (той самий сайт, з якого
   підписались) або фокусує вже відкриту вкладку. */
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = { body: e.data ? e.data.text() : "" }; }
  const title = data.title || "NIVO";
  e.waitUntil(self.registration.showNotification(title, {
    body: data.body || "10 хвилин англійської — почнемо?",
    icon: "favicon/icon-192.png",
    badge: "favicon/favicon-32.png",
    tag: data.tag || "nivo-reminder",
    renotify: false,
    lang: "uk",
    data: { url: self.registration.scope }
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const scope = self.registration.scope;
  let url = (e.notification.data && e.notification.data.url) || scope;
  if (!String(url).startsWith(scope)) url = scope;   // лише свій сайт
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(scope));
      if (open) return open.focus();
      return self.clients.openWindow(url);
    })
  );
});
