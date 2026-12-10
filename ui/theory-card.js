/* ui/theory-card.js — картка теорії до теми (theory/*.json): формула, випадки,
   приклади з перекладом, типові помилки, порівняння із сусідньою темою.

   card    — об'єкт із theory/<id>.json (формат — у README, розділ «Теорія»).
   levels  — рівні, на яких трапляються теми картки (["A2","B1"]); малюються бейджами.
   eyebrow — підпис над заголовком («Теорія · Часи»).
   ua      — показувати переклад прикладів (за замовчуванням так).

   У текстах картки діє проста розмітка: `англійський фрагмент` і **жирний**. */
(function () {
  "use strict";
  const UI = (window.NivoUI = window.NivoUI || {});

  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const inline = s => esc(s)
    .replace(/`([^`]+)`/g, '<span class="th-en">$1</span>')
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function section(title) {
    const s = el("section", "th-sec");
    s.appendChild(el("h3", "th-h mono", esc(title)));
    return s;
  }

  function example([en, ua], showUa) {
    const p = el("p", "th-ex");
    p.appendChild(el("span", "th-ex-en", inline(en)));
    if (ua && showUa) p.appendChild(el("span", "th-ex-ua", inline(ua)));
    return p;
  }

  function markers(list) {
    const box = el("div", "th-markers");
    list.forEach(m => box.appendChild(el("span", "th-mk", inline(m))));
    return box;
  }

  /** @param {{card:object, levels?:string[], eyebrow?:string, ua?:boolean}} props */
  UI.createTheoryCard = function ({ card, levels = [], eyebrow = "", ua = true } = {}) {
    const root = el("article", "theory");
    root.dataset.card = card.id;

    const head = el("header", "th-head");
    if (levels.length) {
      const lv = el("div", "th-levels");
      levels.forEach(l => {
        const b = el("span", "th-lvl", esc(l));
        b.dataset.level = l;
        lv.appendChild(b);
      });
      head.appendChild(lv);
    }
    if (eyebrow) head.appendChild(el("p", "eyebrow th-eyebrow", esc(eyebrow)));
    head.appendChild(el("h2", "th-title", esc(card.title)));
    head.appendChild(el("p", "th-lead", inline(card.lead)));
    root.appendChild(head);

    if (card.formula || card.note) {
      const s = section("Формула");
      if (card.formula) {
        const f = el("div", "th-formula");
        card.formula.forEach(line => {
          const m = /^([+−?])\s+/.exec(line);
          const row = el("div", "th-f-row");
          row.appendChild(el("span", "th-f-sign" + (m ? (m[1] === "+" ? " plus" : m[1] === "−" ? " minus" : " ask") : ""), m ? m[1] : "·"));
          row.appendChild(el("span", "th-f-text", inline(m ? line.slice(m[0].length) : line)));
          f.appendChild(row);
        });
        s.appendChild(f);
      }
      if (card.note) s.appendChild(el("p", "th-note", inline(card.note)));
      root.appendChild(s);
    }

    if (card.cases && card.cases.length) {
      const s = section(card.cases.length === 1 ? "Окремий випадок" : "Випадки");
      card.cases.forEach((c, i) => {
        const box = el("div", "th-case");
        box.appendChild(el("p", "th-case-t", (card.cases.length > 1 ? (i + 1) + ". " : "") + inline(c.title)));
        if (c.markers) box.appendChild(markers(c.markers));
        c.examples.forEach(e => box.appendChild(example(e, ua)));
        s.appendChild(box);
      });
      root.appendChild(s);
    }

    if (card.examples && card.examples.length) {
      const s = section(card.cases ? "Ще приклади" : "Приклади");
      card.examples.forEach(e => s.appendChild(example(e, ua)));
      root.appendChild(s);
    }

    if (card.mistakes && card.mistakes.length) {
      const s = section(card.mistakes.length === 1 ? "Типова помилка" : "Типові помилки");
      card.mistakes.forEach(m => {
        const box = el("div", "th-mistake");
        box.appendChild(el("p", "th-wrong", '<span class="th-tag">не так</span><s>' + inline(m.wrong) + "</s>"));
        box.appendChild(el("p", "th-right", '<span class="th-tag">так</span>' + inline(m.right)));
        box.appendChild(el("p", "th-why", inline(m.why)));
        s.appendChild(box);
      });
      root.appendChild(s);
    }

    if (card.compare) {
      const s = section(card.compare.title);
      const grid = el("div", "th-compare");
      card.compare.items.forEach(it => {
        const col = el("div", "th-cmp");
        col.appendChild(el("p", "th-cmp-name", inline(it.name)));
        col.appendChild(el("p", "th-cmp-when", inline(it.when)));
        if (it.markers) col.appendChild(el("p", "th-cmp-mk", inline(it.markers.join(", "))));
        col.appendChild(el("p", "th-cmp-ex th-en", inline(it.example)));
        grid.appendChild(col);
      });
      s.appendChild(grid);
      if (card.compare.note) s.appendChild(el("p", "th-note", inline(card.compare.note)));
      root.appendChild(s);
    }

    return root;
  };
})();
