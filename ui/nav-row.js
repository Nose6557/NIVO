/* ui/nav-row.js — рядок клікабельного списку, як у «Параметрах» iOS: кольорова
   іконка, назва, приглушене значення праворуч і стрілка. Рядки кладемо в .nav-list —
   одна спільна плашка, між рядками тонка лінія від тексту до краю. */
(function () {
  "use strict";
  const UI = (window.NivoUI = window.NivoUI || {});

  // Іконка: [колір плитки, вміст svg 24×24 лінією]. Ключі — категорії банку й розділи теорії
  const ICONS = {
    "tenses":         ["#0a7aea", '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>'],
    "articles":       ["#5e5ce6", '<path d="M6 19 11.5 5h1L18 19M8 14h8"/>'],
    "prepositions":   ["#1f9d45", '<path d="M12 20s6-5.6 6-10a6 6 0 0 0-12 0c0 4.4 6 10 6 10Z"/><circle cx="12" cy="10" r="2"/>'],
    "word order":     ["#c2620a", '<path d="M8 19V5M5 8l3-3 3 3M16 5v14M13 16l3 3 3-3"/>'],
    "syntax":         ["#6e6e73", '<path d="M5 7h14M5 12h9M5 17h12"/>'],
    "agreement":      ["#0b8a8f", '<path d="m4 12.5 4 4 8-9M12 16l.5.5 8-9"/>'],
    "conditionals":   ["#a838c4", '<path d="M12 20v-7M12 13 6 6M12 13l6-7M6 10V6h4M14 6h4v4"/>'],
    "vocabulary":     ["#d6304f", '<path d="M12 7c-2-1.5-4.5-2-8-2v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V5c-3.5 0-6 .5-8 2ZM12 7v13"/>'],
    "phrasal verbs":  ["#8b6239", '<path d="M10 14a4 4 0 0 0 5.7 0l2.6-2.600a4 4 0 0 0-5.7-5.700L11.5 6.800M14 10a4 4 0 0 0-5.7 0l-2.6 2.600a4 4 0 0 0 5.7 5.700l1.1-1.1"/>'],
    "word formation": ["#0f7fa8", '<rect x="4.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.5"/><path d="M16.5 5v6M13.5 8h6"/>'],
    "register":       ["#4a5a8a", '<rect x="4" y="8" width="16" height="11" rx="2"/><path d="M9 8V5.500h6V8M4 13h16"/>'],
    "spelling":       ["#d1346f", '<path d="m5 19 1-4L16 5l3 3L9 18l-4 1ZM14 7l3 3"/>'],
    "idioms":         ["#9a7400", '<path d="M5 6h14v10h-7l-4 3.500V16H5Z"/>'],
    "map":            ["#0a7aea", '<path d="m4 6.5 5-2 6 2 5-2v13l-5 2-6-2-5 2ZM9 4.500v13M15 6.500v13"/>'],
    "all":            ["#6e6e73", '<path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>']
  };

  /** @param {{title:string, icon?:string, value?:string, onClick?:Function}} props
      icon — ключ із ICONS; невідомий показуємо як «all». */
  UI.createNavRow = function ({ title, icon, value, onClick } = {}) {
    const [color, path] = ICONS[icon] || ICONS.all;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "nav-row";

    const tile = document.createElement("span");
    tile.className = "nav-row-icon";
    tile.style.background = color;
    tile.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;

    const body = document.createElement("span");
    body.className = "nav-row-body";
    const t = document.createElement("span");
    t.className = "nav-row-title";
    t.textContent = title || "";
    body.appendChild(t);
    if (value) {
      const v = document.createElement("span");
      v.className = "nav-row-value";
      v.textContent = value;
      body.appendChild(v);
    }
    body.insertAdjacentHTML("beforeend",
      '<svg class="nav-row-chev" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6"/></svg>');

    row.append(tile, body);
    if (onClick) row.onclick = onClick;
    return row;
  };
})();
