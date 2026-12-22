/* ui/nav-row.js — рядок клікабельного списку, як у «Параметрах» iOS: назва,
   приглушене значення праворуч і стрілка. Рядки кладемо в .nav-list —
   одна спільна плашка, між рядками тонка лінія від тексту до краю. */
(function () {
  "use strict";
  const UI = (window.NivoUI = window.NivoUI || {});

  /** @param {{title:string, value?:string, onClick?:Function}} props */
  UI.createNavRow = function ({ title, value, onClick } = {}) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "nav-row";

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

    row.appendChild(body);
    if (onClick) row.onclick = onClick;
    return row;
  };
})();
