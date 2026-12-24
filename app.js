/* app.js — логіка гри Nivo */

/* Категорії, рівні й теми більше не живуть у коді — вони приходять
   з banks/index.json і файлів паків. Щоб додати категорію, рівень
   чи тему, правити app.js не потрібно: досить даних у banks/. */
let CAT_UA = {};      // slug категорії -> українська назва
let TOPICS = {};      // slug теми     -> { category, label }

/* Бампається разом з NIVO_RELEASED у version.js — інакше браузер може
   віддавати стару версію банків з кешу GitHub Pages. */
const BANK_VERSION = NIVO_RELEASED;

/* переклад речення під поясненням */
const UA_OPEN = new Set(["A1", "A2", "B1"]);   // на цих рівнях відкрито за замовчуванням
let UA_PREF = null;                             // null — дефолт рівня; true/false — вибір користувача

const SESSION_LEN = 15;
const WEAK_SLOTS = 3;      // гарантовані місця для слабких тем у звичайній сесії

let BANK = [];
let LAST_WEAK = [];        // слабкі теми з останнього рендера — годують тост зниження
let LAST_ANSWERS = [];     // відповіді з останнього рендера — годують меню рівня
let SYNCED_EST = null;     // оцінка, вже записана в профіль — щоб не слати те саме двічі
let SYNCED_TRACKER = null; // так само лічильники трекера (JSON)
const LEVEL_BY_ID = {};   // id питання -> "B1"|"B2", годує level.js
let queue = [];
let PROBES = new Set();    // id проб у поточній сесії — картка показує на них мітку
let WEAK_IDS = new Set();  // id повторень слабких тем у поточній сесії — мітка «Повторення»
let idx = 0;
let session = null;
let PRACTICE = null;       // картка теорії, якщо зараз вправи з теми, а не звичайна сесія
let answersLog = [];
let streak = 0;
let qStart = 0;

const $ = id => document.getElementById(id);

// type: "" (нейтрально/завантаження), "error" або "success"
function setMsg(el, text, type = "") {
  el.textContent = text;
  el.classList.remove("error", "success");
  if (type) el.classList.add(type);
}

// поки триває запит, кнопка показує спінер замість підпису
function setBtnLoading(btn, loading) {
  btn.classList.toggle("loading", loading);
  btn.disabled = loading;
}

/* ---------- локалізація помилок авторизації ----------
   Сирий англійський текст із Supabase у UI не потрапляє: усе, що не
   збіглося з відомим паттерном, показуємо як «щось пішло не так». */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapAuthError(err) {
  const raw = (err && (err.message || err.error_description || String(err))) || "";
  const code = err && (err.code || err.name);

  if (code === "TypeError" || /network|fetch|Failed to fetch/i.test(raw)) {
    return { message: "Забагато спроб або немає звʼязку. Спробуйте за хвилину." };
  }
  if (/rate.?limit|too many/i.test(raw) || err?.status === 429) {
    return { message: "Забагато спроб або немає звʼязку. Спробуйте за хвилину." };
  }
  if (/invalid login credentials/i.test(raw)) {
    return { message: "Невірний email або пароль.", fields: ["email", "pass"] };
  }
  if (/email not confirmed/i.test(raw)) {
    return { message: "Підтвердіть email — лист уже в пошті." };
  }
  if (/user already registered|already been registered/i.test(raw)) {
    return { message: "Акаунт із цим email уже існує. Увійдіть." };
  }
  const pw = raw.match(/password should be at least (\d+)/i);
  if (pw) {
    return { message: `Пароль має бути щонайменше ${pw[1]} символів.`, fields: ["pass"] };
  }
  if (/invalid email|unable to validate email/i.test(raw)) {
    return { message: "Схоже, це не email.", fields: ["email"] };
  }
  return { message: "Щось пішло не так. Спробуйте ще раз." };
}

/* ---------- навігація між екранами ---------- */
/* Спільна шапка видна на розділах (головна, список теорії). Деталі (картка) мають
   власну компактну панель, гра й онбординг — без шапки. */
const TOPBAR_SCREENS = new Set(["home", "theory-list", "tense-map"]);

function show(name, { scroll = 0 } = {}) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  $("screen-" + name).classList.add("active");
  currentScreen = name;
  $("app-topbar").hidden = !TOPBAR_SCREENS.has(name);
  $("btn-topbar-back").hidden = name === "home";
  $("btn-topbar-back").setAttribute("aria-label", name === "tense-map" ? "До списку тем" : "На головну");
  window.scrollTo(0, scroll);
}
let currentScreen = "auth";

/* ---------- завантаження питань ---------- */
/* Питання, яке не можна пройти, краще пропустити, ніж показати гравцеві.
   Ці перевірки дублюють фатальні правила з check.html. */
function isPlayable(q, topic) {
  if (!q || !q.id || !topic || !topic.category) return false;
  if (!q.prompt || !q.prompt.trim()) return false;
  if (!q.explain || !q.explain.trim()) return false;

  if (q.type === "mcq") {
    return Array.isArray(q.options)
        && q.options.length >= 2
        && new Set(q.options).size === q.options.length
        && q.options.includes(q.answer);
  }
  if (q.type === "fill") {
    return typeof q.answer === "string" && q.answer.trim().length > 0;
  }
  if (q.type === "order") {
    if (!Array.isArray(q.tokens) || q.tokens.length < 2 || !q.answer) return false;
    const words = String(q.answer).split(/\s+/).filter(Boolean);
    return [...q.tokens].sort().join("\u0001") === [...words].sort().join("\u0001");
  }
  return false;
}

async function loadBank() {
  const bust = url => url + "?v=" + BANK_VERSION;

  const index = await (await fetch(bust("banks/index.json"))).json();

  CAT_UA = {};
  Object.entries(index.categories || {}).forEach(([slug, c]) => {
    CAT_UA[slug] = c.label || slug;
  });
  // Назви сфер — звідти ж (розділ «сфера англійської»)
  Object.entries(index.domains || {}).forEach(([slug, d]) => {
    if (d && d.label) DOMAIN_UA[slug] = d.label;
  });

  const loaded = await Promise.all(
    (index.packs || []).map(meta =>
      fetch(bust("banks/" + meta.file))
        .then(r => r.json())
        .then(pack => ({ meta, pack }))
        .catch(e => {
          console.error("Пак не завантажився:", meta.file, e);
          return null;   // один битий пак не має класти всю гру
        })
    )
  );

  // Прохід 1 — зібрати теми з усіх паків (питання може посилатися на «чужу» тему).
  TOPICS = {};
  for (const entry of loaded) {
    if (!entry) continue;
    Object.entries(entry.pack.topics || {}).forEach(([slug, t]) => {
      if (!TOPICS[slug]) TOPICS[slug] = t;
    });
  }

  // Прохід 2 — розгорнути питання, підставивши категорію, назву теми й рівень.
  BANK = [];
  let skipped = 0;
  for (const entry of loaded) {
    if (!entry) continue;
    const { meta, pack } = entry;
    for (const q of (pack.questions || [])) {
      const topic = TOPICS[q.topic];
      if (!isPlayable(q, topic)) {
        skipped++;
        console.warn("Пропущено зламане питання:", q && q.id, "у", meta.file);
        continue;
      }
      const lvl = q.level || pack.level || meta.level || null;

      // Пак може бути позначений "scored": false — його питання лишаються
      // в грі, але рівень ними НЕ вимірюється. Лексика на впізнавання значно
      // легша за граматичну продукцію: якби вона годувала level.js, точність
      // на рівні була б завищена, і адаптив підіймав би рівень безпідставно.
      const scored = pack.scored !== false;
      if (lvl && scored) LEVEL_BY_ID[q.id] = lvl;

      BANK.push({
        ...q,
        category: topic.category,
        item: topic.label,
        level: lvl,
        scored
      });
    }
  }

  if (skipped) console.warn(`Пропущено зламаних питань: ${skipped}. Деталі — у check.html`);
  if (!BANK.length) throw new Error("Банк питань порожній");
}

/* ---------- теорія ----------
   Картки з theory/*.json. Одна картка покриває кілька тем банку (поле topics).
   Теорія не критична: якщо вона не завантажилась, гра працює без неї. */
let THEORY = [];
const THEORY_BY_TOPIC = {};   // slug теми -> картка
const PRACTICE_LEN = 10;

async function loadTheory() {
  try {
    const bust = url => url + "?v=" + BANK_VERSION;
    const index = await (await fetch(bust("theory/index.json"))).json();
    const cards = await Promise.all((index.cards || []).map(f =>
      fetch(bust("theory/" + f)).then(r => r.json()).catch(e => {
        console.error("Картка теорії не завантажилась:", f, e);
        return null;
      })));
    THEORY = cards.filter(c => c && c.id && Array.isArray(c.topics));
    THEORY.forEach(c => c.topics.forEach(t => { THEORY_BY_TOPIC[t] = c; }));
  } catch (e) {
    console.warn("Теорія не завантажилась — граємо без неї", e);
    THEORY = [];
  }
}

const cardQuestions = card => BANK.filter(q => card.topics.includes(q.topic));

function cardLevels(card) {
  const order = window.Level ? Level.ORDER : ["A1","A2","B1","B2","C1","C2"];
  const set = new Set(cardQuestions(card).map(q => q.level));
  return order.filter(l => set.has(l));
}

// «Повторити»: тема слабка або настав строк повторення — так само, як у Мапі часів
const cardIsWeak = (card, weak) =>
  (weak || []).some(w => (isWeak(w) || isDue(w)) && card.topics.includes(w.item_key));

function track(name, data) {
  try { if (window.umami) umami.track(name, data); } catch (e) { /* аналітика не має ламати гру */ }
}

/* Звідки відкрили картку — туди й повертає «Назад».
   З гри повертаємось до того самого питання: сесія не скидається. */
let theoryFrom = "home";
let theoryCard = null;

/* ---------- навігація теорії й системне «назад» ----------
   Кожен крок у теорії пишемо в історію браузера, тож свайп «назад» на iPhone
   і кнопка «назад» на Android повертають на крок, а не закривають застосунок.
   navBase — звідки зайшли в теорію (головна або підсумок): туди веде останній крок. */
let navBase = "home";
// Прокрутку відновлюємо самі (список тем), інакше браузер стрибає на стару позицію.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
let navDepth = 0;
let listScroll = 0;

// Глибину зберігаємо в самому стані: тоді й «вперед» у браузері не збиває лічильник
function navPush(state) {
  navDepth++;
  history.pushState({ nivo: { ...state, idx: navDepth } }, "");
}

/* Виходячи з теорії не через «назад» (почали вправи), прибираємо її кроки з історії,
   інакше пізніше «назад» відкрив би стару картку. */
let navUnwinding = false;
let navAfterUnwind = null;   // що зробити, коли history.go(-n) справді завершиться (він асинхронний)
function navReset(then) {
  if (!navDepth) { if (then) then(); return; }
  navUnwinding = true;
  navAfterUnwind = then || null;
  history.go(-navDepth);
  navDepth = 0;
}

/* Сесія й вправи — теж крок в історії: системне «назад» посеред гри не закриває
   застосунок, а завершує сесію так само, як кнопка «Вийти» (відповіді зберігаються). */
function navEnterPlay() {
  navReset(() => navPush({ screen: "play" }));
}

// Кнопки «назад» у застосунку роблять те саме, що й системне «назад»
function navBack(fallback) {
  if (navDepth > 0) history.back();
  else fallback();
}

window.addEventListener("popstate", e => {
  if (navUnwinding) {
    navUnwinding = false;
    const then = navAfterUnwind; navAfterUnwind = null;
    if (then) then();
    return;
  }
  const st = e.state && e.state.nivo;
  navDepth = (st && st.idx) || 0;
  if (sheetOpen) { closeSheet({ fromHistory: true }); return; }
  if (currentScreen === "play") { quitSession(); return; }
  if (currentScreen === "result") { renderHome().then(() => show("home")); return; }
  // Поза теорією системне «назад» нічого не робить: так випадково не загубиш сесію.
  if (currentScreen !== "theory" && currentScreen !== "theory-list" && currentScreen !== "tense-map") return;
  if (st && st.screen === "theory-list") { show("theory-list", { scroll: listScroll }); return; }
  if (st && st.screen === "tense-map") { show("tense-map", { scroll: mapScroll }); return; }
  if (st && st.screen === "theory") { renderTheoryScreen(st.id, st.from); return; }
  if (navBase === "result") show("result");
  else renderHome().then(() => show("home"));
});

function openTheory(id, from) {
  if (!THEORY.some(c => c.id === id)) return;
  // Із питання — шторка поверх гри, а не окрема сторінка
  if (from === "play") { openSheet(id); return; }
  if (from === "list") listScroll = window.scrollY;
  else if (from === "tenses") mapScroll = window.scrollY;
  else navBase = from;
  navPush({ screen: "theory", id, from });
  renderTheoryScreen(id, from);
}

function renderTheoryScreen(id, from) {
  const card = THEORY.find(c => c.id === id);
  theoryCard = card;
  theoryFrom = from;
  const box = $("th-card");
  box.innerHTML = "";
  box.appendChild(NivoUI.createTheoryCard({
    card,
    levels: cardLevels(card),
    eyebrow: "Теорія · " + (CAT_UA[card.category] || card.category)
  }));
  $("th-bar-title").textContent = card.title;
  const label = { list: "До списку тем", tenses: "До мапи часів", result: "До підсумку", home: "На головну" };
  $("btn-theory-back").setAttribute("aria-label", label[from] || "Назад");
  const n = Math.min(PRACTICE_LEN, cardQuestions(card).length);
  $("th-cta").hidden = !n;
  $("th-practice-note").hidden = !n;
  $("btn-theory-practice").textContent = "Вправи з теми · " + n;
  track("theory-open", { card: card.id, from });
  show("theory");
  watchTitle();
}

// Назва в панелі проявляється, коли великий заголовок картки пішов під панель
let titleObserver = null;
function watchTitle() {
  const bar = $("th-appbar");
  bar.classList.remove("scrolled");
  if (titleObserver) titleObserver.disconnect();
  const h = $("th-card").querySelector(".th-title");
  if (!h || !("IntersectionObserver" in window)) return;
  titleObserver = new IntersectionObserver(([en]) => {
    bar.classList.toggle("scrolled", !en.isIntersecting && en.boundingClientRect.top < 60);
  }, { rootMargin: "-56px 0px 0px 0px" });
  titleObserver.observe(h);
}

async function goHomeFromTheory() {
  await renderHome();
  show("home");
}

/* ---------- шторка теорії поверх питання ---------- */
let sheetOpen = false;
let sheetReturnFocus = null;

function openSheet(id) {
  const card = THEORY.find(c => c.id === id);
  sheetReturnFocus = document.activeElement;
  $("th-sheet-title").textContent = card.title;
  const body = $("th-sheet-body");
  body.innerHTML = "";
  body.appendChild(NivoUI.createTheoryCard({
    card,
    levels: cardLevels(card),
    eyebrow: "Теорія · " + (CAT_UA[card.category] || card.category)
  }));
  body.scrollTop = 0;
  $("th-sheet-panel").style.transform = "";
  $("th-sheet").hidden = false;
  document.body.classList.add("sheet-open");
  sheetOpen = true;
  navPush({ screen: "sheet" });
  track("theory-open", { card: card.id, from: "play" });
  $("th-sheet-close").focus({ preventScroll: true });
}

function closeSheet({ fromHistory = false } = {}) {
  if (!sheetOpen) return;
  if (!fromHistory) { history.back(); return; }   // закриє popstate
  sheetOpen = false;
  $("th-sheet").hidden = true;
  document.body.classList.remove("sheet-open");
  if (sheetReturnFocus && sheetReturnFocus.focus) sheetReturnFocus.focus({ preventScroll: true });
}

// Свайп униз за «ручку» шторки: далі 120 px або різкий рух — закрити, інакше повернути
(function sheetDrag() {
  const head = $("th-sheet-head"), panel = $("th-sheet-panel");
  let y0 = null, t0 = 0, dy = 0;
  head.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    y0 = e.clientY; t0 = performance.now(); dy = 0;
    panel.classList.add("dragging");
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener("pointermove", e => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    panel.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 === null) return;
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    panel.classList.remove("dragging");
    y0 = null;
    if (dy > 120 || (fast && dy > 30)) {
      panel.style.transform = "translateY(100%)";
      setTimeout(() => closeSheet(), 180);
    } else {
      panel.style.transform = "";
    }
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
})();

/* Фільтр списку теорії: null — усі рівні, "weak" — теми з помилками (з усіх рівнів),
   інакше рівень. undefined — ще не обирали: тоді відкриваємо на рівні користувача. */
let theoryFilter;

async function openTheoryList() {
  theoryFilter = undefined;   // з головної список щоразу відкривається на твоєму рівні
  navBase = "home";
  const stats = await Store.getStats();
  renderTheoryList(stats.weak);
  navPush({ screen: "theory-list" });
  show("theory-list");
}

function renderTheoryList(weak) {
  $("th-map").hidden = !THEORY.some(c => c.category === "tenses");
  const lv = window.Level ? Level.current().level : null;
  if (theoryFilter === undefined) theoryFilter = lv || null;
  const weakCount = THEORY.filter(c => cardIsWeak(c, weak)).length;
  if (theoryFilter === "weak" && !weakCount) theoryFilter = lv || null;   // усе вже закрито
  const onlyWeak = theoryFilter === "weak";
  const mine = onlyWeak ? null : theoryFilter;

  // «Повторити» — окремо від рівнів: теми з помилками бувають з будь-якого рівня.
  const wb = $("th-weak");
  wb.hidden = !weakCount;
  wb.textContent = "Повторити · " + weakCount;
  wb.setAttribute("aria-pressed", String(onlyWeak));
  wb.onclick = () => { theoryFilter = onlyWeak ? (lv || null) : "weak"; renderTheoryList(weak); track("theory-filter", { level: "weak" }); };

  // Кнопки рівнів: «Усі» і лише ті рівні, для яких є хоч одна картка.
  const seg = $("th-levels");
  seg.innerHTML = "";
  const withCards = new Set(THEORY.flatMap(cardLevels));
  [null, ...Level.ORDER.filter(l => withCards.has(l))].forEach(l => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = l === null ? "Усі" : l;
    if (l) b.dataset.level = l;
    if (l && l === lv) b.classList.add("mine");
    b.title = l === lv ? "Твій рівень" : "";
    b.setAttribute("aria-pressed", String(!onlyWeak && l === mine));
    b.onclick = () => { theoryFilter = l; renderTheoryList(weak); track("theory-filter", { level: l || "all" }); };
    seg.appendChild(b);
  });

  const box = $("th-list");
  box.innerHTML = "";
  // Категорії — у тому порядку, що й у banks/index.json
  Object.keys(CAT_UA).forEach(cat => {
    const cards = THEORY
      .filter(c => c.category === cat)
      .map(c => ({ c, levels: cardLevels(c), weak: cardIsWeak(c, weak) }))
      .filter(x => x.levels.length && (!mine || x.levels.includes(mine)) && (!onlyWeak || x.weak))
      .sort((a, b) => (b.weak - a.weak) ||
        (Level.ORDER.indexOf(a.levels[0]) - Level.ORDER.indexOf(b.levels[0])));
    if (!cards.length) return;
    const g = document.createElement("section");
    g.className = "th-group";
    const h = document.createElement("h2");
    h.textContent = CAT_UA[cat];
    g.appendChild(h);
    cards.forEach(({ c, levels, weak: wk }) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "th-row";
      const t = document.createElement("span");
      t.className = "t";
      t.textContent = c.title;
      row.appendChild(t);
      if (wk && !onlyWeak) {   // у фільтрі «Повторити» мітка на кожному рядку зайва
        const w = document.createElement("span");
        w.className = "wk";
        w.textContent = "повторити";
        row.appendChild(w);
      }
      const lvBox = document.createElement("span");
      lvBox.className = "lv";
      levels.forEach(l => {
        const b = document.createElement("span");
        b.dataset.level = l;
        b.textContent = l;
        lvBox.appendChild(b);
      });
      row.appendChild(lvBox);
      row.onclick = () => openTheory(c.id, "list");
      g.appendChild(row);
    });
    box.appendChild(g);
  });
  if (!box.children.length) box.innerHTML = '<p class="note dim">Для цього рівня теорії поки немає.</p>';

}

/* ---------- мапа часів ----------
   Усі картки категорії tenses за рівнями: картка стоїть під найнижчим рівнем своїх
   питань. Точність — лише зі звичайних сесій (answers; вправи з теми туди не пишуться),
   відповідь прив'язується до теми через id питання. «повторити» — тема слабка
   або настав строк повернення. Рядок відкриває картку, «назад» вертає сюди. */
let mapScroll = 0;
let TOPIC_BY_QID = null;   // id питання -> тема, будується ліниво з BANK

async function openTenseMap() {
  listScroll = window.scrollY;
  const stats = await Store.getStats();
  renderTenseMap(stats);
  navPush({ screen: "tense-map" });
  show("tense-map");
  track("tense-map");
}

function renderTenseMap(stats) {
  if (!TOPIC_BY_QID) {
    TOPIC_BY_QID = {};
    BANK.forEach(q => { TOPIC_BY_QID[q.id] = q.topic; });
  }
  const byTopic = {};
  (stats.answers || []).forEach(a => {
    const t = TOPIC_BY_QID[a.question_id];
    if (!t) return;
    const d = byTopic[t] || (byTopic[t] = { n: 0, ok: 0 });
    d.n++;
    if (a.is_correct) d.ok++;
  });
  const weak = stats.weak || [];
  const repeat = c => cardIsWeak(c, weak) || weak.some(w => isDue(w) && c.topics.includes(w.item_key));

  const box = $("tmap-list");
  box.innerHTML = "";
  const cards = THEORY.filter(c => c.category === "tenses")
    .map(c => ({ c, lvl: cardLevels(c)[0] }))
    .filter(x => x.lvl);
  Level.ORDER.forEach(lvl => {
    const mine = cards.filter(x => x.lvl === lvl);
    if (!mine.length) return;
    const g = document.createElement("section");
    g.className = "tmap-group";
    g.dataset.level = lvl;
    const h = document.createElement("h2");
    h.textContent = lvl;
    g.appendChild(h);
    mine.forEach(({ c }) => {
      const d = c.topics.reduce((s, t) => {
        const x = byTopic[t];
        if (x) { s.n += x.n; s.ok += x.ok; }
        return s;
      }, { n: 0, ok: 0 });
      const row = document.createElement("button");
      row.type = "button";
      row.className = "tmap-row";
      const t = document.createElement("span");
      t.className = "t";
      t.textContent = c.title;
      row.appendChild(t);
      if (repeat(c)) {
        const w = document.createElement("span");
        w.className = "wk";
        w.textContent = "повторити";
        row.appendChild(w);
      }
      const acc = document.createElement("span");
      acc.className = "tmap-acc";
      // Відсоток — лише від 3 відповідей: одна-дві дають «100%» чи «0%», які нічого не кажуть
      if (d.n >= 3) {
        const pct = Math.round(d.ok / d.n * 100);
        const rail = document.createElement("span");
        rail.className = "tmap-rail";
        const fill = document.createElement("span");
        fill.className = "tmap-fill" + (pct >= 80 ? " ok" : pct >= 50 ? " mid" : " low");
        fill.style.width = pct + "%";
        rail.appendChild(fill);
        const v = document.createElement("span");
        v.className = "tmap-pct";
        v.textContent = pct + "%";
        acc.append(rail, v);
        row.title = `${d.ok} з ${d.n} правильно`;
      } else {
        acc.classList.add("none");
        acc.textContent = d.n ? `${d.ok} з ${d.n}` : "ще не було";
      }
      row.appendChild(acc);
      row.onclick = () => openTheory(c.id, "tenses");
      g.appendChild(row);
    });
    box.appendChild(g);
  });
  if (!box.children.length) box.innerHTML = '<p class="note dim">Карток про часи поки немає.</p>';
}

$("th-map").appendChild(NivoUI.createNavRow({ title: "Мапа часів", onClick: openTenseMap }));

/* Секція на головній: список слабких тем, а якщо їх немає — кілька тем свого рівня.
   Порядок випадковий, але сталий до перезапуску: після «назад» рядки на тих самих місцях. */
const HOME_THEORY_ROWS = 5;
let homeTheoryOrder = null;
// Рівні картки для рядка списку: «B1» або «A1–B1»
function cardLevelRange(c) {
  const l = cardLevels(c);
  return l.length > 1 ? l[0] + "–" + l[l.length - 1] : l[0];
}

function renderHomeTheory(weak) {
  const block = $("th-home");
  block.hidden = !THEORY.length;
  if (!THEORY.length) return;
  const lv = window.Level ? Level.current().level : null;
  let picks = THEORY.filter(c => cardIsWeak(c, weak));
  let note;
  if (picks.length) {
    const anyWeak = (weak || []).some(w => isWeak(w) && picks.some(c => c.topics.includes(w.item_key)));
    note = anyWeak
      ? "Тут у тебе найбільше помилок — варто перечитати правило й потренуватися:"
      : "Час повторити ці теми — перечитай правило й потренуйся:";
  } else {
    picks = lv ? THEORY.filter(c => cardLevels(c).includes(lv)) : THEORY;
    if (!homeTheoryOrder) homeTheoryOrder = new Map(shuffle(THEORY).map((c, i) => [c.id, i]));
    picks = [...picks].sort((a, b) => homeTheoryOrder.get(a.id) - homeTheoryOrder.get(b.id));
    note = "Коротко про правило з прикладами, а потім вправи саме з цієї теми.";
  }
  $("th-home-note").textContent = note;
  const list = $("th-home-list");
  list.innerHTML = "";
  picks.slice(0, HOME_THEORY_ROWS).forEach(c => {
    list.appendChild(NivoUI.createNavRow({
      title: c.title,
      value: cardLevelRange(c),
      onClick: () => openTheory(c.id, "home")
    }));
  });
  list.hidden = !picks.length;
  const more = $("th-home-more");
  more.innerHTML = "";
  if (THEORY.some(c => c.category === "tenses")) {
    more.appendChild(NivoUI.createNavRow({ title: "Мапа часів", onClick: openTenseMap }));
  }
  more.appendChild(NivoUI.createNavRow({
    title: "Усі теми", value: String(THEORY.length), onClick: openTheoryList
  }));
}

/* Вправи з теми: до 10 питань з тем картки, ближчі до рівня — першими.
   Відповіді не йдуть у рівень (Store.savePractice не пише в answers),
   але помилки оновлюють слабкі місця. */
function startTopicSession(card) {
  const lv = window.Level ? Level.current().level : null;
  const dist = q => lv ? Math.abs(Level.ORDER.indexOf(q.level) - Level.ORDER.indexOf(lv)) : 0;
  const pool = shuffle(cardQuestions(card)).sort((a, b) => dist(a) - dist(b));
  if (!pool.length) return;
  navEnterPlay();
  PRACTICE = card;
  PROBES = new Set();
  WEAK_IDS = new Set();
  queue = shuffle(pool.slice(0, PRACTICE_LEN));
  idx = 0;
  streak = Store.getStreak().current;
  answersLog = [];
  UA_PREF = null;
  session = {
    started_at: new Date().toISOString(),
    total: queue.length,
    correct: 0,
    bestStreak: streak
  };
  track("theory-practice", { card: card.id });
  show("play");
  renderQuestion();
}

/* ---------- вибір питань ---------- */
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* Пул питань під поточний рівень.
   Позарівневі питання метрику не псують: level.js рахує точність тільки
   на питаннях поточного рівня, решту ігнорує. Тому розширення пулу —
   питання різноманітності, а не коректності вимірювання. */
function levelPool() {
  const lv = window.Level ? Level.current().level : null;
  if (!lv) return BANK;                       // рівень ще не заданий — весь банк

  const at = BANK.filter(q => q.level === lv);
  // Менше двох сесій у пулі — питання почнуть повторюватись у межах вечора.
  if (at.length >= SESSION_LEN * 2) return at;

  const i = Level.ORDER.indexOf(lv);
  const near = BANK.filter(q => Math.abs(Level.ORDER.indexOf(q.level) - i) <= 1);
  if (near.length >= SESSION_LEN) {
    console.info(`рівень ${lv}: лише ${at.length} питань, беремо й сусідні рівні`);
    return near;
  }

  console.info(`рівень ${lv}: замало питань поруч, беремо весь банк`);
  return BANK;
}

/* Слабка тема — єдине визначення на весь код: помилок більше 30% щонайменше
   з двох спроб, і тему ще не закрито двома правильними поспіль. */
function isWeak(w) {
  return w.attempts >= 2 && w.errors / w.attempts > 0.3 && (w.ok_streak ?? 0) < 2;
}

/* ---------- інтервальні повернення тем (1 / 3 / 7 / 21 день) ----------
   Графік ставить Store.savePractice після «Вправ з теми» і рухає Store.saveSession
   (див. reviewAfter у store.js). Тут — лише вибір: тема, чий строк настав, займає
   слот «Повторення» раніше за слабкі теми, а самі слоти спільні (WEAK_SLOTS). */
function isDue(w, now = Date.now()) {
  return !!w.next_review && Date.parse(w.next_review) <= now;
}

// Черга тем на повторення: спершу ті, чий строк настав (давніші першими),
// потім слабкі — з найвищою часткою помилок (рівні — випадково).
function reviewTopics(weak) {
  const due = (weak || []).filter(w => isDue(w))
    .sort((a, b) => Date.parse(a.next_review) - Date.parse(b.next_review));
  const dueKeys = new Set(due.map(w => w.item_key));
  const weakOnes = shuffle((weak || []).filter(w => isWeak(w) && !dueKeys.has(w.item_key)))
    .sort((a, b) => b.errors / b.attempts - a.errors / a.attempts);
  return [...due, ...weakOnes];
}

/* Гарантовані повторення: до WEAK_SLOTS тем — спершу теми, чий строк повернення
   настав (з будь-якого рівня: людина сама взяла їх у «Вправах з теми»), потім
   слабкі (див. reviewTopics), по одному питанню з кожної. Слабкі — не вищі за
   рівень сесії: складніші питання дають помилки, але рівня не міряють. Питання — не з двох останніх сесій, якщо тема має інші.
   taken — id, уже зайняті пробами. */
function pickWeak(weak, taken) {
  const recent = Store.getRecentQids();
  const topics = reviewTopics(weak);
  const picked = [];
  const lv = window.Level ? Level.current().level : null;
  const above = q => !!lv && Level.ORDER.indexOf(q.level) > Level.ORDER.indexOf(lv);
  for (const w of topics) {
    if (picked.length >= WEAK_SLOTS) break;
    const pool = BANK.filter(q => q.topic === w.item_key && !taken.has(q.id) && (isDue(w) || !above(q)));
    if (!pool.length) continue;          // теми вже немає в банку або вона вища за рівень
    const fresh = pool.filter(q => !recent.has(q.id));
    const from = fresh.length ? fresh : pool;
    picked.push({ w, q: from[Math.floor(Math.random() * from.length)] });
  }
  if (topics.length) {
    console.info(`повторення: ${picked.length} із ${topics.length} тем — ` +
      picked.map(p => `${p.w.item_key} (${isDue(p.w) ? "строк " + p.w.review_step : p.w.errors + "/" + p.w.attempts}) → ${p.q.id}`).join(", "));
  }
  return picked.map(p => p.q);
}

function buildQueue(weak) {
  // Пріоритет тим питанням, де частка помилок вища.
  const errRate = {};
  (weak || []).forEach(w => {
    if (w.attempts > 0) errRate[w.item_key] = w.errors / w.attempts;
  });
  const top = (pool, n) => pool
    .map(q => ({
      q,
      weight: (errRate[q.topic] !== undefined ? errRate[q.topic] : 0.35) + Math.random() * 0.5
    }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, n)
    .map(s => s.q);

  // Проби: у ручному режимі, коли оцінка додатка ≠ обраному рівню, сесія
  // обраного рівня не дає жодної відповіді рівня оцінки — міряти її нічим.
  // Тому кілька завдань беремо саме з рівня оцінки. Лише з паків, що годують
  // метрику: питання "scored": false оцінку не рухає і як проба марне.
  PROBES = new Set();
  const pl = window.Level ? Level.probeLevel() : null;
  const probes = pl
    ? top(BANK.filter(q => q.level === pl && q.scored), Level.CFG.PROBES)
    : [];
  probes.forEach(q => PROBES.add(q.id));

  // Слабкі теми повертаються гарантовано, а не лише через вагу: вага працює
  // тільки в межах пулу рівня, а тема могла лишитися на рівні, який ти переріс.
  const review = pickWeak(weak, PROBES);
  WEAK_IDS = new Set(review.map(q => q.id));

  // Сфера (розділ «сфера англійської») лише перерозподіляє ці місця всередині
  // пулу рівня; проби й повторення вже обрано, їх вона не чіпає.
  const rest = domainRest(
    levelPool().filter(q => !PROBES.has(q.id) && !WEAK_IDS.has(q.id)),
    SESSION_LEN - probes.length - review.length,
    [...probes, ...review],
    top
  );
  // Проби й повторення розкидаємо по сесії, а не ставимо блоком на початку.
  [...probes, ...review].forEach(q => rest.splice(Math.floor(Math.random() * (rest.length + 1)), 0, q));
  return rest;
}

function buildWeakQueue(weak) {
  // Робота над помилками рівнем не обмежується: помилка лишається помилкою,
  // навіть якщо тема з рівня, який ти вже переріс.
  const problem = (weak || []).filter(isWeak).map(w => w.item_key);
  const pool = BANK.filter(q => problem.includes(q.topic));
  if (pool.length < 5) return null;
  return shuffle(pool).slice(0, SESSION_LEN);
}

/* ---------- запуск сесії ---------- */
async function startSession(weakOnly) {
  const stats = await Store.getStats();
  if (weakOnly) { PROBES = new Set(); WEAK_IDS = new Set(); }   // у роботі над помилками ні проб, ні міток
  let q = weakOnly ? buildWeakQueue(stats.weak) : buildQueue(stats.weak);
  if (!q) {
    alert("Поки замало даних про слабкі місця — зіграй кілька звичайних сесій.");
    return;
  }
  PRACTICE = null;
  navEnterPlay();
  queue = q;
  idx = 0;
  streak = Store.getStreak().current;   // серія тягнеться між сесіями
  answersLog = [];
  UA_PREF = null;
  session = {
    started_at: new Date().toISOString(),
    total: queue.length,
    correct: 0,
    bestStreak: streak
  };
  show("play");
  renderQuestion();
}

/* ---------- екран гри ----------
   Розмітку збираємо з компонентів ui/*.js один раз; далі renderQuestion()
   і grade() лише оновлюють її на місці. */
const playProgress = NivoUI.createProgress({
  count: "1 / " + SESSION_LEN,
  streak: "0 правильних поспіль",
  actionLabel: "Вийти",
  onAction: quitSession
});
const qBody = document.createElement("div");
const feedback = NivoUI.createFeedback({ onUaToggle: open => { UA_PREF = open; } });
feedback.hidden = true;
const btnNext = document.createElement("button");
btnNext.className = "btn primary";
btnNext.textContent = "Далі";
btnNext.hidden = true;
const qCard = NivoUI.createQuestionCard({ children: [qBody, feedback, btnNext] });
$("play-body").append(playProgress, qCard);

/* ---------- рендер питання ---------- */
function renderQuestion() {
  const q = queue[idx];
  qStart = Date.now();

  playProgress.update({
    value: idx / queue.length,
    count: (idx + 1) + " / " + queue.length,
    streak: streak + " правильних поспіль"
  });
  qCard.update({
    category: CAT_UA[q.category] || q.category,
    prompt: q.prompt,
    badge: PRACTICE ? "Вправи з теми" : PROBES.has(q.id) ? "Перевірка рівня" : "",
    review: WEAK_IDS.has(q.id)
  });
  feedback.hidden = true;
  btnNext.hidden = true;
  // renderFill / renderOrder вішають на кнопку свою перевірку й повертають
  // goNext лише після відповіді. Якщо з такого питання вийшли, не відповівши,
  // стара перевірка лишалась би на кнопці й у наступній сесії.
  btnNext.onclick = goNext;

  const body = qBody;
  body.innerHTML = "";

  if (q.type === "mcq") renderMCQ(q, body);
  else if (q.type === "fill") renderFill(q, body);
  else if (q.type === "order") renderOrder(q, body);
}

function renderMCQ(q, body) {
  shuffle(q.options).forEach(opt => {
    body.appendChild(NivoUI.createAnswerOption({
      text: opt,
      onClick: b => {
        const correct = opt === q.answer;
        body.querySelectorAll(".opt").forEach(x => {
          x.disabled = true;
          if (x.textContent === q.answer) x.classList.add("right");
          else if (x === b) x.classList.add("wrong");
        });
        grade(q, correct);
      }
    }));
  });
}

function renderFill(q, body) {
  const check = () => {
    const val = inp.value.trim().toLowerCase();
    if (!val) return;
    const ok = (q.accept || [q.answer]).some(a => a.toLowerCase() === val);
    inp.disabled = true;
    btnNext.onclick = goNext;
    grade(q, ok);
  };
  const inp = NivoUI.createFillInput({ onSubmit: check });
  body.appendChild(inp);
  inp.focus();

  const btn = btnNext;
  btn.hidden = false;
  btn.textContent = "Перевірити";
  btn.onclick = check;
}

function renderOrder(q, body) {
  const board = NivoUI.createOrderBoard({ tokens: shuffle(q.tokens) });
  body.appendChild(board);

  const check = () => {
    const built = board.getValue();
    const ok = built.toLowerCase() === q.answer.toLowerCase();
    board.lock(ok);
    btnNext.onclick = goNext;
    grade(q, ok);
  };

  const btn = btnNext;
  btn.hidden = false;
  btn.textContent = "Перевірити";
  btn.onclick = check;
}

/* ---------- оцінювання ---------- */
function grade(q, correct) {
  const ms = Date.now() - qStart;
  answersLog.push({
    question_id: q.id,
    category: q.category,
    item_key: q.topic,
    is_correct: correct,
    response_ms: ms
  });

  if (correct) {
    session.correct++;
    streak++;
    if (streak > session.bestStreak) session.bestStreak = streak;
  } else {
    streak = 0;
  }
  // Вправи з теми йдуть одразу після правила — серію з них у «найкращу» не пишемо
  if (!PRACTICE) {
    const st = Store.getStreak();
    Store.setStreak(streak, Math.max(st.best, streak));
  }

  feedback.update({
    correct,
    answer: q.answer,
    explain: q.explain,
    ua: q.ua,
    uaOpen: (UA_PREF === null) ? UA_OPEN.has(q.level) : UA_PREF,
    theory: THEORY_BY_TOPIC[q.topic]
      ? { label: THEORY_BY_TOPIC[q.topic].title, onOpen: () => openTheory(THEORY_BY_TOPIC[q.topic].id, "play") }
      : null
  });
  feedback.hidden = false;
  btnNext.hidden = false;
  btnNext.textContent = (idx + 1 >= queue.length) ? "Завершити" : "Далі";
  btnNext.focus();
}

/* ---------- кінець сесії ---------- */
async function finish() {
  // Крок «гра» стає кроком «підсумок»: системне «назад» з підсумку веде на головну
  if (navDepth > 0) history.replaceState({ nivo: { screen: "result", idx: navDepth } }, "");
  playProgress.update({ value: 1 });
  const btn = btnNext;
  setBtnLoading(btn, true);
  try {
    if (PRACTICE) await Store.savePractice(answersLog);
    else await Store.saveSession(session, answersLog);
  } finally {
    setBtnLoading(btn, false);
  }
  Store.pushRecentQids(queue.map(q => q.id));

  $("res-score").textContent = session.correct + " / " + session.total;
  const pct = Math.round(session.correct / session.total * 100);
  let line;
  if (PRACTICE) {
    if (pct >= 80) line = "Правило працює. Тема повертатиметься у звичайних сесіях — там і перевіриться.";
    else if (pct >= 50) line = "Частина правила вже є. Перечитай типові помилки й спробуй ще раз.";
    else line = "Поки складно — це нормально. Повернись до прикладів і спробуй ще раз.";
  } else if (pct >= 90) line = "Рівень тримається впевнено. Час підвищувати складність.";
  else if (pct >= 70) line = "Міцний результат. Кілька категорій ще просідають.";
  else if (pct >= 50) line = "Основа є, але половина правил ще не стала автоматичною.";
  else line = "Багато нового — це нормально. Пояснення важливіші за рахунок.";
  $("res-line").textContent = line;

  const byCat = {};
  answersLog.forEach(a => {
    if (!byCat[a.category]) byCat[a.category] = { n: 0, ok: 0 };
    byCat[a.category].n++;
    if (a.is_correct) byCat[a.category].ok++;
  });

  const box = $("res-breakdown");
  box.innerHTML = "";
  Object.entries(byCat).forEach(([cat, d]) => {
    box.appendChild(NivoUI.createResultRow({ label: CAT_UA[cat] || cat, value: `${d.ok}/${d.n}` }));
  });
  // У вправах з теми розбивка за категоріями — одна категорія, її ховаємо.
  box.style.display = PRACTICE ? "none" : "";
  $("res-eyebrow").textContent = PRACTICE ? "Вправи з теми" : "Сесію завершено";

  // Теорія до тем, у яких сьогодні були помилки
  const resTh = $("res-theory");
  resTh.innerHTML = "";
  const missed = [...new Set(answersLog.filter(a => !a.is_correct).map(a => THEORY_BY_TOPIC[a.item_key]).filter(Boolean))];
  const toShow = PRACTICE ? [PRACTICE] : missed.slice(0, 3);
  if (toShow.length) {
    const p = document.createElement("p");
    p.className = "note dim";
    p.textContent = PRACTICE ? "Ще раз переглянути правило:" : "Теорія до тем, де були помилки:";
    resTh.appendChild(p);
    const list = document.createElement("div");
    list.className = "nav-list";
    toShow.forEach(c => list.appendChild(NivoUI.createNavRow({
      title: c.title, value: cardLevelRange(c), onClick: () => openTheory(c.id, "result")
    })));
    resTh.appendChild(list);
  }
  resTh.hidden = !toShow.length;
  $("btn-again").textContent = PRACTICE ? "Ще раз ці вправи" : "Ще одна сесія";
  renderGoalResult();

  show("result");
}

/* ---------- денна ціль і нагадування ----------
   Ціль — скільки відповідей на день (Store.getGoal: 10 / 15 / 30). Рахуються відповіді
   звичайних сесій з answers (за answered_at) і вправ з теми (локальний лічильник
   Store.getPracticeDays — у answers вони не пишуться). Дні — за локальною датою.
   «Днів поспіль» — дні з виконаною ціллю, що закінчуються сьогодні; поки сьогодні
   ціль не виконана, відлік іде від учора: день ще не скінчився, ланцюг не перервано.
   Це не «серія» — серія в NIVO означає правильні відповіді поспіль. */
function goalCounts(answers) {
  const by = {};
  (answers || []).forEach(a => {
    const d = a.answered_at && Store.localDay(a.answered_at);
    if (d) by[d] = (by[d] || 0) + 1;
  });
  Object.entries(Store.getPracticeDays()).forEach(([d, n]) => { by[d] = (by[d] || 0) + (n || 0); });
  return by;
}

function goalState(answers) {
  const goal = Store.getGoal();
  const by = goalCounts(answers);
  const now = new Date();
  const today = by[Store.localDay(now)] || 0;
  const met = today >= goal;
  let days = 0;
  // new Date(р, м, д - 1) коректно переходить через місяці й літній час
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (met ? 0 : 1));
  while ((by[Store.localDay(d)] || 0) >= goal) {
    days++;
    d.setDate(d.getDate() - 1);
  }
  return { goal, today, met, days };
}

function renderGoal(answers) {
  const st = goalState(answers);
  const box = $("goal");
  box.hidden = false;
  box.classList.toggle("met", st.met);
  const pct = Math.min(100, Math.round(st.today / st.goal * 100));
  $("goal-arc").setAttribute("stroke-dasharray", pct + " 100");
  $("goal-today").textContent = st.met
    ? `Ціль на сьогодні виконано · ${st.today} / ${st.goal}`
    : `Сьогодні ${st.today} / ${st.goal}`;
  $("goal-days").textContent = "Днів поспіль: " + st.days;
  pushSyncSummary(st);   // зведення для тексту пушів (етап 2), без пушів нічого не робить
}

// Рядок у підсумку. Після збереження відповідей, тож рахує й щойно зіграну сесію.
async function renderGoalResult() {
  const el = $("res-goal");
  el.hidden = true;   // не показувати рядок від попередньої сесії, поки рахуємо
  const stats = await Store.getStats();
  const st = goalState(stats.answers);
  el.textContent = st.met
    ? `Ціль на сьогодні: ${st.today} / ${st.goal} — виконано`
    : `Ціль на сьогодні: ${st.today} / ${st.goal} — ще ${st.goal - st.today} до цілі`;
  el.classList.toggle("met", st.met);
  el.hidden = false;
  pushSyncSummary(st);
}

/* Шторки цілі й нагадувань. Історію браузера не чіпають (на відміну від шторки
   теорії): закриваються хрестиком, тлом, «Готово», Esc або свайпом униз. */
let habitSheet = null;
let habitReturnFocus = null;

function openHabitSheet(id) {
  if (habitSheet) closeHabitSheet();
  closeAvatarMenu();
  habitReturnFocus = document.activeElement;
  habitSheet = $(id);
  habitSheet.querySelector(".sheet-panel").style.transform = "";
  habitSheet.hidden = false;
  document.body.classList.add("sheet-open");
  const first = habitSheet.querySelector("[aria-checked='true'], [aria-pressed], input, .btn");
  if (first) first.focus({ preventScroll: true });
}

function closeHabitSheet() {
  if (!habitSheet) return;
  habitSheet.hidden = true;
  habitSheet = null;
  if (!sheetOpen) document.body.classList.remove("sheet-open");
  // Відкрили з меню аватара — пункт меню вже схований, тож фокус повертаємо на аватар
  const back = habitReturnFocus && habitReturnFocus.isConnected && habitReturnFocus.offsetParent !== null
    ? habitReturnFocus : $("avatar-btn");
  if (back && back.focus) back.focus({ preventScroll: true });
}

document.querySelectorAll(".habit-sheet").forEach(sh => {
  sh.querySelectorAll("[data-close]").forEach(b => { b.onclick = closeHabitSheet; });
  // Свайп униз за «ручку» — як у шторки теорії
  const head = sh.querySelector(".sheet-head"), panel = sh.querySelector(".sheet-panel");
  let y0 = null, t0 = 0, dy = 0;
  head.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    y0 = e.clientY; t0 = performance.now(); dy = 0;
    panel.classList.add("dragging");
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener("pointermove", e => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    panel.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 === null) return;
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    panel.classList.remove("dragging");
    y0 = null;
    if (dy > 80 || (fast && dy > 30)) {
      panel.style.transform = "translateY(100%)";
      setTimeout(closeHabitSheet, 180);
    } else panel.style.transform = "";
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && habitSheet) closeHabitSheet(); });

/* Вибір цілі: зберігаємо одразу, блок на головній оновлюється під шторкою */
function syncGoalOpts() {
  const g = Store.getGoal();
  document.querySelectorAll("#goal-opts [data-goal]").forEach(b => {
    b.setAttribute("aria-checked", String(+b.dataset.goal === g));
  });
}
$("goal-opts").addEventListener("click", e => {
  const b = e.target.closest("[data-goal]");
  if (!b) return;
  Store.setGoal(+b.dataset.goal);
  syncGoalOpts();
  renderGoal(LAST_ANSWERS);
  track("goal-set", { goal: +b.dataset.goal });
});
// Стрілки в групі радіокнопок
$("goal-opts").addEventListener("keydown", e => {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  const opts = [...document.querySelectorAll("#goal-opts [data-goal]")];
  const i = opts.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const next = opts[(i + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? opts.length - 1 : 1)) % opts.length];
  next.focus();
  next.click();
});
$("btn-goal-change").onclick = () => { syncGoalOpts(); openHabitSheet("goal-sheet"); };

/* ---------- нагадування, етап 1: .ics ----------
   Щотижнева подія з RRULE і сигналом на старті. DTSTART — «плаваючий» локальний час
   без TZID: календар ставить подію на 19:00 там, де людина зараз, і так найнадійніше
   імпортують і iOS Calendar, і Google Calendar. UID постійний для розкладу, тож
   повторний імпорт оновлює подію, а не дублює її (SEQUENCE росте). */
const ICS_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];   // індекс = Date.getDay()
const REMIND_DEFAULT = { days: ["MO", "TU", "WE", "TH", "FR"], time: "19:00" };

function remindForm() {
  const days = [...document.querySelectorAll("#remind-days [data-day]")]
    .filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.dataset.day);
  return { days, time: $("remind-time").value || REMIND_DEFAULT.time };
}

function syncRemindForm() {
  const r = Store.getReminders() || REMIND_DEFAULT;
  document.querySelectorAll("#remind-days [data-day]").forEach(b => {
    b.setAttribute("aria-pressed", String(r.days.includes(b.dataset.day)));
  });
  $("remind-time").value = r.time;
  $("btn-remind-ics").disabled = !r.days.length;
  setMsg($("remind-msg"), Store.getReminders()
    ? "Збережено: " + remindSummary(r) + ". Змінив розклад — додай у календар ще раз, подія оновиться."
    : "");
}

function remindSummary(r) {
  const ua = { MO: "Пн", TU: "Вт", WE: "Ср", TH: "Чт", FR: "Пт", SA: "Сб", SU: "Нд" };
  const order = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
  return order.filter(d => r.days.includes(d)).map(d => ua[d]).join(", ") + " о " + r.time;
}

$("remind-days").addEventListener("click", e => {
  const b = e.target.closest("[data-day]");
  if (!b) return;
  b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
  $("btn-remind-ics").disabled = !remindForm().days.length;
  setMsg($("remind-msg"), remindForm().days.length ? "" : "Обери хоча б один день.");
});

// Текст властивості iCalendar: екрануємо \ ; , і переноси рядків
const icsText = s => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Рядки довші за 75 октетів (UTF-8) переносимо: CRLF + пробіл. Багатобайтові літери не ріжемо.
function icsFold(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = "", bytes = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) {
      out.push(cur);
      cur = " "; bytes = 1; limit = 75;
    }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join("\r\n");
}

const pad2 = n => String(n).padStart(2, "0");
const icsLocal = d => d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) +
  "T" + pad2(d.getHours()) + pad2(d.getMinutes()) + "00";
const icsUtc = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function buildIcs(r, now = new Date()) {
  const [hh, mm] = r.time.split(":").map(Number);
  // Перша подія — найближчий обраний день, час якого ще не минув: DTSTART має збігатися з RRULE
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm);
  for (let i = 0; i < 8; i++) {
    if (r.days.includes(ICS_DAYS[start.getDay()]) && start > now) break;
    start.setDate(start.getDate() + 1);
  }
  const end = new Date(start.getTime() + 10 * 60000);
  const url = location.origin + location.pathname;
  const title = "NIVO — 10 хвилин англійської";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NIVO//Reminders//UK",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    "UID:" + r.uid,
    "SEQUENCE:" + (r.seq || 0),
    "DTSTAMP:" + icsUtc(now),
    "DTSTART:" + icsLocal(start),
    "DTEND:" + icsLocal(end),
    "RRULE:FREQ=WEEKLY;BYDAY=" + ICS_DAYS.filter(d => r.days.includes(d)).join(","),
    "SUMMARY:" + icsText(title),
    "DESCRIPTION:" + icsText("Час для англійської: одна сесія — 15 завдань.\nВідкрити NIVO: " + url),
    "URL:" + url,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:" + icsText(title),
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  return lines.map(icsFold).join("\r\n") + "\r\n";
}

$("btn-remind-ics").onclick = () => {
  const form = remindForm();
  if (!form.days.length) { setMsg($("remind-msg"), "Обери хоча б один день.", "error"); return; }
  const prev = Store.getReminders();
  const uid = (prev && prev.uid) ||
    ((crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)) + "@nivo");
  const r = { ...form, uid, seq: prev ? (prev.seq || 0) + 1 : 0, updated_at: new Date().toISOString() };
  Store.setReminders(r);
  const blob = new Blob([buildIcs(r)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "nivo-nagaduvannia.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  setMsg($("remind-msg"), "Файл завантажено — відкрий його, щоб додати подію: " + remindSummary(r) + ".", "success");
  track("reminder-ics", { days: r.days.length, time: r.time });
};

function openReminders() { syncRemindForm(); openHabitSheet("remind-sheet"); }
$("btn-goal-remind").onclick = openReminders;
$("btn-remind-menu").onclick = openReminders;

/* ---------- нагадування, етап 2: пуші ----------
   Вмикається лише тоді, коли в config.js є VAPID_PUBLIC_KEY: без нього шторка
   така сама, як на етапі 1. Пуш шле Edge Function send-reminders (README → «Пуші»)
   за розкладом із push_subscriptions, тож це працює лише з акаунтом.
   Дозвіл на сповіщення питаємо тільки на дотик до перемикача. На iPhone/iPad пуші
   приходять лише встановленому застосунку — у Safari показуємо підказку
   й ведемо в шторку встановлення.
   Текст пуша функція складає зі зведення, яке тут синхронізується: дні поспіль,
   де закінчується ланцюг і чи виконано ціль сьогодні (pushSyncSummary). */
const PUSH_KEY = ((window.NIVO_CONFIG || {}).VAPID_PUBLIC_KEY || "").trim();
let pushOn = false;        // підписка цього браузера є і належить цьому акаунту
let pushBusy = false;
let pushSchedTimer = null;

const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const pushSched = () => ({ ...remindForm(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" });

// VAPID-ключ у base64url → байти для applicationServerKey
function pushKeyBytes(b64) {
  const s = (b64 + "=".repeat((4 - b64.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

// Реєстрація SW: чекаємо не вічно — без неї підписатися неможливо
async function pushRegistration() {
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg) return reg;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, rej) => setTimeout(() => rej(new Error("sw-timeout")), 10000))
  ]);
}

async function pushCurrentSub() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? await reg.pushManager.getSubscription() : null;
  } catch (e) { return null; }
}

// Підписка зроблена під інший VAPID-ключ: push-сервіс відхиляє такі пуші (Apple — 400)
function pushKeyStale(sub) {
  if (!sub || !sub.options || !sub.options.applicationServerKey) return false;
  const key = pushKeyBytes(PUSH_KEY), old = new Uint8Array(sub.options.applicationServerKey);
  return old.length !== key.length || old.some((b, i) => b !== key[i]);
}

// Ключ змінили, а пуші тут увімкнено — переплітаємо підписку з тим самим розкладом.
// Раз на запуск. Не вийшло — перемикач стане вимкненим, а шторка попросить увімкнути знову.
let pushHealing = null;
let pushHealFailed = false;
function pushHeal() {
  if (!pushHealing) pushHealing = pushHealRun().catch(e => console.warn("push heal", e));
  return pushHealing;
}
async function pushHealRun() {
  if (!PUSH_KEY || !pushSupported() || Notification.permission !== "granted" || !Store.getPushLocal()) return;
  const sub = await pushCurrentSub();
  if (!pushKeyStale(sub)) return;
  const row = await Store.getPushSubscription(sub.endpoint);
  if (!row) return;   // немає зв'язку або рядка — старе не чіпаємо
  pushHealFailed = true;
  const reg = await pushRegistration();
  await sub.unsubscribe();
  await Store.deletePushSubscription(sub.endpoint);
  const fresh = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(PUSH_KEY) });
  const res = await Store.savePushSubscription(fresh.toJSON(), { days: row.days, time: row.time_local, tz: pushSched().tz });
  if (!res.ok) return;
  pushHealFailed = false;
  track("push-heal");
}

function pushSetSwitch(on) {
  pushOn = on;
  $("push-switch").setAttribute("aria-checked", String(on));
}

function pushNote(text, type = "") { setMsg($("push-note"), text, type); }

// Стан блоку в шторці. Викликається при відкритті шторки й після дій
async function pushRender() {
  const box = $("push-box");
  if (!PUSH_KEY) { box.hidden = true; return; }
  box.hidden = false;
  if (!Store._pushTable) {
    // Таблиці на сервері ще немає — показуємо причину, а не ховаємо блок мовчки
    pushSetSwitch(false);
    $("push-switch").disabled = true;
    pushNote("Сповіщення від NIVO ще налаштовуються. Поки що додай подію в календар — кнопка нижче.", "error");
    return;
  }
  $("remind-intro").textContent = "Обери дні й час — NIVO надішле сповіщення, або додай щотижневу подію в календар.";
  const sw = $("push-switch"), inst = $("push-install");
  inst.hidden = true;
  sw.hidden = false;
  sw.disabled = false;

  if (Store.mode !== "supabase" || !Store.user) {
    sw.hidden = true;
    pushNote("Сповіщення від NIVO працюють з акаунтом. Без акаунта — додай подію в календар.");
    return;
  }
  if (isIOS() && !isStandalone()) {
    sw.hidden = true;
    pushNote("На iPhone сповіщення працюють, коли NIVO встановлено на екран „Додому“");
    inst.hidden = false;
    return;
  }
  if (!pushSupported()) {
    sw.hidden = true;
    pushNote("Цей браузер не вміє показувати сповіщення — додай подію в календар.");
    return;
  }

  // Швидко — з пристрою, потім звіряємо з браузером і сервером
  pushSetSwitch(!!Store.getPushLocal());
  if (Notification.permission === "denied") {
    pushSetSwitch(false);
    sw.disabled = true;
    pushNote("Сповіщення заблоковано в налаштуваннях браузера. Дозволь їх для цього сайту — і ввімкни тут знову.", "error");
    return;
  }
  await pushHeal();
  const sub = await pushCurrentSub();
  const row = sub && Notification.permission === "granted" ? await Store.getPushSubscription(sub.endpoint) : null;
  if (!Store._pushTable) { box.hidden = true; return; }
  pushSetSwitch(!!row);
  if (row) Store.setPushLocal(sub.endpoint);
  else if (Store.getPushLocal()) Store.setPushLocal(null);
  pushNote(row ? "Увімкнено: " + remindSummary({ days: row.days || [], time: row.time_local }) + "."
    : pushHealFailed ? "Сповіщення оновилися — увімкни їх ще раз." : "", !row && pushHealFailed ? "error" : "");
}

// Розклад з форми зберігаємо й локально — шторка відкриється з ним же
function pushKeepSchedule(s) {
  const prev = Store.getReminders();
  Store.setReminders({ ...(prev || {}), days: s.days, time: s.time });
}

async function pushEnable() {
  const s = pushSched();
  if (!s.days.length) { pushNote("Обери хоча б один день.", "error"); return; }
  // Дозвіл — лише тут, на дотик
  let perm = Notification.permission;
  if (perm !== "granted") perm = await Notification.requestPermission();
  if (perm !== "granted") {
    track("push-denied", { perm });
    pushSetSwitch(false);
    if (perm === "denied") {
      $("push-switch").disabled = true;
      pushNote("Сповіщення заблоковано. Дозволь їх для цього сайту в налаштуваннях браузера — і ввімкни тут знову.", "error");
    } else pushNote("Без дозволу сповіщення не прийдуть. Спробуй ще раз, коли будеш готовий.");
    return;
  }
  pushNote("Вмикаю…");
  let sub;
  try {
    const reg = await pushRegistration();
    const key = pushKeyBytes(PUSH_KEY);
    sub = await reg.pushManager.getSubscription();
    // Підписка з іншим VAPID-ключем (ключ змінили) — переплітаємо
    if (pushKeyStale(sub)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  } catch (e) {
    console.warn("push subscribe", e);
    pushSetSwitch(false);
    pushNote("Не вдалося підписатися на сповіщення в цьому браузері. Спробуй пізніше або додай подію в календар.", "error");
    return;
  }
  const res = await Store.savePushSubscription(sub.toJSON(), s);
  if (!res.ok) {
    pushSetSwitch(false);
    if (res.error === "unavailable") {
      // Таблиці на сервері ще немає (міграцію не виконано) — пояснюємо, а не ховаємо мовчки
      try { await sub.unsubscribe(); } catch (e) { /* не страшно */ }
      $("push-switch").disabled = true;
      pushNote("Сповіщення від NIVO ще налаштовуються. Поки що додай подію в календар — кнопка нижче.", "error");
      return;
    }
    pushNote("Не вдалося зберегти розклад. Перевір зв’язок і спробуй ще раз.", "error");
    return;
  }
  pushHealFailed = false;
  pushKeepSchedule(s);
  pushSetSwitch(true);
  pushNote("Увімкнено: " + remindSummary(s) + ". Нагадаємо в цей час.", "success");
  track("push-on", { days: s.days.length, time: s.time });
  pushSyncSummary(goalState(LAST_ANSWERS));
}

async function pushDisable() {
  const sub = await pushCurrentSub();
  const endpoint = (sub && sub.endpoint) || (Store.getPushLocal() || {}).endpoint;
  await Store.deletePushSubscription(endpoint);
  try { if (sub) await sub.unsubscribe(); } catch (e) { /* браузер уже забув підписку */ }
  pushSetSwitch(false);
  pushNote("Сповіщення вимкнено.");
  track("push-off");
}

$("push-switch").onclick = async () => {
  if (pushBusy) return;
  pushBusy = true;
  $("push-switch").disabled = true;
  try {
    if (pushOn) await pushDisable();
    else await pushEnable();
  } finally {
    pushBusy = false;
    if (Notification.permission !== "denied" && Store._pushTable !== false) $("push-switch").disabled = false;
  }
};

// Змінили дні чи час при увімкнених пушах — оновлюємо рядок (з паузою, щоб
// не писати на кожен дотик)
function pushScheduleChanged() {
  if (!pushOn) return;
  clearTimeout(pushSchedTimer);
  pushSchedTimer = setTimeout(async () => {
    const s = pushSched();
    if (!s.days.length) return;   // «Обери хоча б один день» уже показано
    const endpoint = (Store.getPushLocal() || {}).endpoint;
    const ok = await Store.updatePushSchedule(endpoint, s);
    if (ok) pushKeepSchedule(s);
    pushNote(ok ? "Розклад сповіщень оновлено: " + remindSummary(s) + "."
      : "Не вдалося оновити розклад сповіщень. Спробуй ще раз.", ok ? "success" : "error");
  }, 600);
}
$("remind-days").addEventListener("click", e => { if (e.target.closest("[data-day]")) pushScheduleChanged(); });
$("remind-time").addEventListener("change", pushScheduleChanged);

$("push-install").onclick = () => { closeHabitSheet(); openInstallSheet(); };

// Зведення цілі для тексту пуша; викликається з renderGoal / renderGoalResult
function pushSyncSummary(st) {
  if (!PUSH_KEY || !st) return;
  const now = new Date();
  const today = Store.localDay(now);
  const yesterday = Store.localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const summary = {
    streak_days: st.days,
    streak_through: st.days ? (st.met ? today : yesterday) : null,
    goal_met_on: st.met ? today : null
  };
  // Спершу лагодимо підписку, щоб зведення потрапило вже в новий рядок
  pushHeal().then(() => Store.syncPushSummary(summary));
}

function openRemindersPush() {
  openReminders();
  if (!PUSH_KEY) return;
  // Розклад, збережений лише для пушів (без .ics), не підписуємо «додай у календар ще раз»
  if (!(Store.getReminders() || {}).uid) setMsg($("remind-msg"), "");
  pushRender();
}
$("btn-goal-remind").onclick = openRemindersPush;
$("btn-remind-menu").onclick = openRemindersPush;

/* ---------- встановлення PWA ----------
   Пропонуємо не з першого візиту: картка на головній з'являється після першої
   звичайної сесії, «Не зараз» ховає її на 7 днів. У меню аватара пункт
   «Встановити застосунок» доступний завжди, поки встановлення можливе.
   Chromium (Android, десктоп) дає beforeinstallprompt: ховаємо системну плашку
   й показуємо свій запит за кнопкою. На iPhone/iPad такої події немає —
   кнопка відкриває шторку з трьома кроками через «Поділитися». */
const INSTALL_SNOOZE_KEY = "nivo.installSnooze";
const INSTALL_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
let installPrompt = null;      // відкладена подія beforeinstallprompt; prompt() працює лише раз
let installDone = false;       // appinstalled у цій вкладці: вона сама лишається в браузері
let installSessions = 0;       // звичайних сесій завершено (оновлює renderHome)
let installCardTracked = false;
let installSheetOpen = false;
let installReturnFocus = null;

function isStandalone() {
  try {
    if (window.matchMedia && matchMedia("(display-mode: standalone)").matches) return true;
  } catch (e) { /* старі браузери без matchMedia */ }
  return navigator.standalone === true;
}

// iPadOS у режимі «як на комп'ютері» називає себе Mac, але має сенсорний екран
function isIOS() {
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function canInstall() {
  if (installDone || isStandalone()) return false;
  return !!installPrompt || isIOS();
}

const installPlatform = () => installPrompt ? "prompt" : "ios";

function installSnoozed() {
  try { return Number(localStorage.getItem(INSTALL_SNOOZE_KEY) || 0) > Date.now(); }
  catch (e) { return false; }
}

function snoozeInstall() {
  try { localStorage.setItem(INSTALL_SNOOZE_KEY, String(Date.now() + INSTALL_SNOOZE_MS)); } catch (e) {}
}

// Викликається з renderHome (з кількістю сесій) і на події встановлення (без аргументу)
function renderInstall(sessions) {
  if (typeof sessions === "number") installSessions = sessions;
  const can = canInstall();
  $("btn-install-menu").hidden = !can;
  const show = can && installSessions > 0 && !installSnoozed();
  $("install-card").hidden = !show;
  if (show && !installCardTracked) {
    installCardTracked = true;
    track("install-card", { platform: installPlatform() });
  }
}

async function startInstall(from) {
  track("install-click", { from, platform: installPlatform() });
  if (installPrompt) {
    const ev = installPrompt;
    installPrompt = null;
    try {
      ev.prompt();
      const choice = await ev.userChoice;
      const outcome = choice && choice.outcome;
      track("install-outcome", { outcome: outcome || "unknown" });
      // Відмовились у системному вікні — картка не нагадує ще 7 днів, як після «Не зараз»
      if (outcome === "dismissed") snoozeInstall();
    } catch (e) { /* запит уже використано або браузер його скасував */ }
    renderInstall();
    return;
  }
  if (isIOS()) openInstallSheet();
}

function openInstallSheet() {
  if (installSheetOpen) return;
  const active = document.activeElement;
  // З меню аватара фокус повертаємо на аватар: сам пункт ховається разом із меню
  installReturnFocus = active && active.closest && active.closest(".avatar-menu") ? $("avatar-btn") : active;
  closeAvatarMenu();
  $("install-sheet-panel").style.transform = "";
  $("install-sheet").hidden = false;
  document.body.classList.add("sheet-open");
  installSheetOpen = true;
  track("install-ios-sheet");
  $("install-sheet-close").focus({ preventScroll: true });
}

function closeInstallSheet() {
  if (!installSheetOpen) return;
  installSheetOpen = false;
  $("install-sheet").hidden = true;
  if (!sheetOpen) document.body.classList.remove("sheet-open");
  const f = installReturnFocus;
  installReturnFocus = null;
  if (f && f.focus && document.contains(f)) f.focus({ preventScroll: true });
}

// Свайп униз за «ручку» — як у шторки теорії, але без запису в історію
(function installSheetDrag() {
  const head = $("install-sheet-head"), panel = $("install-sheet-panel");
  let y0 = null, t0 = 0, dy = 0;
  head.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    y0 = e.clientY; t0 = performance.now(); dy = 0;
    panel.classList.add("dragging");
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener("pointermove", e => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    panel.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 === null) return;
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    panel.classList.remove("dragging");
    y0 = null;
    if (dy > 120 || (fast && dy > 30)) {
      panel.style.transform = "translateY(100%)";
      setTimeout(closeInstallSheet, 180);
    } else {
      panel.style.transform = "";
    }
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
})();

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  installPrompt = e;
  renderInstall();
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installDone = true;
  closeInstallSheet();
  renderInstall();
});

$("btn-install").onclick = () => startInstall("card");
$("btn-install-menu").onclick = () => startInstall("menu");
$("btn-install-later").onclick = () => {
  snoozeInstall();
  track("install-later");
  $("install-card").hidden = true;
  $("btn-start").focus({ preventScroll: true });
};
$("install-sheet-close").onclick = closeInstallSheet;
$("install-sheet-ok").onclick = closeInstallSheet;
$("install-sheet-backdrop").onclick = closeInstallSheet;
document.addEventListener("keydown", e => { if (e.key === "Escape" && installSheetOpen) closeInstallSheet(); });

/* Фокус не виходить за межі відкритої шторки (усі шторки — aria-modal) */
document.addEventListener("keydown", e => {
  if (e.key !== "Tab") return;
  const sheet = [...document.querySelectorAll(".sheet")].find(s => !s.hidden);
  if (!sheet) return;
  const items = [...sheet.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
    .filter(el => !el.disabled && el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!sheet.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

/* ---------- головний екран ---------- */
// найдовший ланцюг is_correct поспіль у хронологічному масиві відповідей
function longestCorrectRun(answers) {
  let best = 0, run = 0;
  for (const a of (answers || [])) {
    if (a.is_correct) { run++; if (run > best) best = run; }
    else run = 0;
  }
  return best;
}

async function renderHome() {
  const stats = await Store.getStats();

  $("s-sessions").textContent = stats.sessions.length;
  $("s-answers").textContent = stats.answers.length;

  const ok = stats.answers.filter(a => a.is_correct).length;
  $("s-acc").textContent = stats.answers.length
    ? Math.round(ok / stats.answers.length * 100) + "%"
    : "—";
  // найкраща серія = найдовший ланцюг правильних поспіль за всю історію
  // відповідей (наскрізно через сесії), підстрахований дзеркалом у Store
  // на випадок кинутих сесій
  $("s-streak").textContent = Math.max(
    longestCorrectRun(stats.answers),
    Store.getStreak().best
  );

  const byCat = {};
  stats.answers.forEach(a => {
    if (!byCat[a.category]) byCat[a.category] = { n: 0, ok: 0 };
    byCat[a.category].n++;
    if (a.is_correct) byCat[a.category].ok++;
  });

  const bars = $("temper-bars");
  bars.innerHTML = "";
  Object.keys(CAT_UA).forEach(cat => {
    const d = byCat[cat];
    bars.appendChild(NivoUI.createCategoryBar({
      name: CAT_UA[cat],
      accuracy: d ? (d.n ? d.ok / d.n : 0) : null
    }));
  });

  const email = Store.mode === "supabase" && Store.user ? Store.user.email : null;
  $("who").textContent = email || "гостьовий режим";
  $("avatar-initial").textContent = email ? email[0].toUpperCase() : "?";

  LAST_WEAK = stats.weak || [];
  LAST_ANSWERS = stats.answers || [];
  renderHomeTheory(LAST_WEAK);
  renderLevelBadge(LAST_ANSWERS);
  renderLevelMenu();
  renderLevelProgress(LAST_ANSWERS);
  renderDomainChip();
  renderGoal(LAST_ANSWERS);
  renderInstall(stats.sessions.length);
}

/* ---------- бейдж рівня ---------- */
function renderLevelBadge(answers) {
  const el = $("level-badge");
  const btn = $("avatar-btn");
  if (!el || !window.Level) return;

  const st = Level.compute(answers, LEVEL_BY_ID);

  // Рівень ще не визначено — бейджа просто немає.
  if (!st.level) {
    NivoUI.updateLevelBadge(el, null);
    btn.removeAttribute("title");
    btn.removeAttribute("data-level");
    return;
  }

  NivoUI.updateLevelBadge(el, st.level);
  // Той самий data-level на кнопці — фарбує літеру аватара в колір рівня
  // (CSS: .avatar-btn{color:var(--level-color, ...)}).
  btn.dataset.level = st.level;

  const locked = Level.current().locked;
  // Авто: лише рівень — оцінка тут дорівнює рівню, а відсоток поточної
  // перевірки є проміжним результатом, який не показуємо.
  // Ручний: обраний рівень і оцінка додатка, навіть коли вони збігаються.
  btn.title = locked
    ? `Обрано ${st.level} · оцінка додатка ${st.estimate}`
    : `Рівень ${st.level}`;

  // Рівень зберігають дії в меню, а оцінку — ніщо: вона змінюється від
  // відповідей. Тому синхронізуємо її саме тут, після кожного перерахунку.
  // У ручному режимі зміна оцінки тиха: ні привітання, ні тосту — її видно
  // в меню, а рішення про рівень лишається за людиною.
  let saved = null;
  if (st.changed) {
    SYNCED_EST = st.estimate;
    saved = Store.saveLevel(st.level, st.source, false, st.estimate);
    onLevelChanged(st.changed);
  } else if (st.estimate && st.estimate !== SYNCED_EST) {
    SYNCED_EST = st.estimate;
    saved = Store.saveLevel(st.level, st.source, locked, st.estimate);
  }
  syncLevelTracker(saved);
}

/* Лічильники трекера — у профіль, після самого рівня: вони мають сенс лише разом
   з оцінкою, яку міряли. Не записалося — спробуємо з наступним рендером. */
async function syncLevelTracker(after) {
  if (Store.mode !== "supabase" || !Store.user) return;
  const t = Level.tracker();
  const json = JSON.stringify(t);
  if (!t || json === SYNCED_TRACKER) return;
  SYNCED_TRACKER = json;
  await after;
  const ok = await Store.saveLevelTracker(t);
  if (!ok && SYNCED_TRACKER === json) SYNCED_TRACKER = null;
}

/* Асиметрія навмисна: підвищення святкуємо повноекранно, зниження —
   тихий тост про зміну складності, без згадки про падіння статусу. */
function onLevelChanged(changed) {
  if (!window.Onboard) return;
  if (changed.dir === "up") Onboard.celebrate(changed);
  else Onboard.notifyDown(changed, weakestLabel());
}

/* Найпроблемніша тема — щоб тост говорив про конкретику, а не про рівень. */
function weakestLabel() {
  const w = (LAST_WEAK || [])
    .filter(x => x.attempts >= 3)
    .sort((a, b) => (b.errors / b.attempts) - (a.errors / a.attempts))[0];
  if (!w) return null;
  const q = BANK.find(x => x.topic === w.item_key);
  return q ? q.item : null;
}

/* ---------- експорт для аналізу ---------- */
async function buildExport() {
  const s = await Store.getStats();
  const lines = [];
  lines.push("NIVO — звіт про прогрес");
  lines.push("Дата: " + new Date().toISOString().slice(0, 10));
  lines.push("Сесій: " + s.sessions.length + " | Відповідей: " + s.answers.length);

  const ok = s.answers.filter(a => a.is_correct).length;
  lines.push("Загальна точність: " + (s.answers.length ? Math.round(ok / s.answers.length * 100) : 0) + "%");
  lines.push("");
  lines.push("ЗА КАТЕГОРІЯМИ:");

  const byCat = {};
  s.answers.forEach(a => {
    if (!byCat[a.category]) byCat[a.category] = { n: 0, ok: 0, ms: 0 };
    byCat[a.category].n++;
    if (a.is_correct) byCat[a.category].ok++;
    byCat[a.category].ms += a.response_ms || 0;
  });
  Object.entries(byCat).forEach(([c, d]) => {
    lines.push(`- ${CAT_UA[c] || c}: ${d.ok}/${d.n} (${Math.round(d.ok / d.n * 100)}%), сер. час ${Math.round(d.ms / d.n / 100) / 10}с`);
  });

  lines.push("");
  lines.push("ЗА РІВНЯМИ CEFR:");
  const byLvl = {};
  s.answers.forEach(a => {
    const lv = LEVEL_BY_ID[a.question_id] || "—";
    if (!byLvl[lv]) byLvl[lv] = { n: 0, ok: 0, ms: 0 };
    byLvl[lv].n++;
    if (a.is_correct) byLvl[lv].ok++;
    byLvl[lv].ms += a.response_ms || 0;
  });
  const order = window.Level ? Level.ORDER : ["A1","A2","B1","B2","C1","C2"];
  [...order, "—"].forEach(lv => {
    const d = byLvl[lv]; if (!d) return;
    const name = lv === "—" ? "Без рівня (лексика / видалені питання)" : lv;
    lines.push(`- ${name}: ${d.ok}/${d.n} (${Math.round(d.ok / d.n * 100)}%), сер. час ${Math.round(d.ms / d.n / 100) / 10}с`);
  });

  lines.push("");
  lines.push("СЛАБКІ МІСЦЯ (помилки / спроби):");
  s.weak
    .filter(w => w.errors > 0)
    .sort((a, b) => (b.errors / b.attempts) - (a.errors / a.attempts))
    .slice(0, 15)
    .forEach(w => {
      const t = TOPICS[w.item_key];
      const name = t ? t.label : w.item_key;   // slug лишається запасним варіантом
      lines.push(`- ${name} [${CAT_UA[w.category] || w.category}]: ${w.errors}/${w.attempts}`);
    });

  return lines.join("\n");
}

/* ---------- обробники ---------- */
let authMode = "in";

// поле → елементи для підсвітки й тексту помилки
const AUTH_FIELDS = {
  email: { input: () => $("auth-email"), err: () => $("auth-email-err"), wrap: () => $("auth-email").closest(".field") },
  pass:  { input: () => $("auth-pass"),  err: () => $("auth-pass-err"),  wrap: () => $("auth-pass").closest(".field") },
};

function setFieldError(name, text) {
  const f = AUTH_FIELDS[name]; if (!f) return;
  f.err().textContent = text || "";
  f.wrap().classList.toggle("has-error", !!text);
}
function clearFieldErrors(names) {
  (names || Object.keys(AUTH_FIELDS)).forEach(n => setFieldError(n, ""));
}
function markFields(names) {
  Object.keys(AUTH_FIELDS).forEach(n => AUTH_FIELDS[n].wrap().classList.toggle("has-error", names.includes(n)));
}

document.querySelectorAll("[data-authtab]").forEach(t => {
  t.onclick = () => {
    document.querySelectorAll("[data-authtab]").forEach(x => {
      x.classList.remove("active");
      x.setAttribute("aria-selected", "false");
    });
    t.classList.add("active");
    t.setAttribute("aria-selected", "true");
    authMode = t.dataset.authtab;
    $("auth-submit").textContent = authMode === "in" ? "Увійти" : "Створити акаунт";
    $("auth-pass").setAttribute("autocomplete", authMode === "in" ? "current-password" : "new-password");
    setMsg($("auth-msg"), "");
    clearFieldErrors();
  };
});

// blur email — валідуємо формат; input на email/pass — гасимо помилки й банер
$("auth-email").addEventListener("blur", () => {
  const v = $("auth-email").value.trim();
  if (v && !EMAIL_RE.test(v)) setFieldError("email", "Схоже, це не email");
});
$("auth-email").addEventListener("input", () => {
  setFieldError("email", "");
  setMsg($("auth-msg"), "");
  AUTH_FIELDS.pass.wrap().classList.remove("has-error");
});
$("auth-pass").addEventListener("input", () => {
  setFieldError("pass", "");
  setMsg($("auth-msg"), "");
  AUTH_FIELDS.email.wrap().classList.remove("has-error");
});

// показати/сховати пароль
$("auth-pw-toggle").onclick = () => {
  const btn = $("auth-pw-toggle");
  const inp = $("auth-pass");
  const on = inp.type === "password";
  inp.type = on ? "text" : "password";
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  btn.setAttribute("aria-label", on ? "Сховати пароль" : "Показати пароль");
};

$("auth-submit").onclick = async () => {
  const email = $("auth-email").value.trim();
  const pass = $("auth-pass").value;
  const msg = $("auth-msg");
  const btn = $("auth-submit");

  clearFieldErrors();
  setMsg(msg, "");

  let bad = false;
  if (!email) { setFieldError("email", "Введіть email"); bad = true; }
  else if (!EMAIL_RE.test(email)) { setFieldError("email", "Схоже, це не email"); bad = true; }
  if (!pass) { setFieldError("pass", "Введіть пароль"); bad = true; }
  if (bad) return;

  setBtnLoading(btn, true);
  try {
    if (authMode === "in") await Store.signIn(email, pass);
    else {
      const r = await Store.signUp(email, pass);
      if (!r.session) {
        setMsg(msg, "Акаунт створено. Підтвердьте пошту, потім увійдіть.", "success");
        return;
      }
    }
    await enterAccount();
  } catch (e) {
    const m = mapAuthError(e);
    setMsg(msg, m.message, "error");
    if (m.fields) markFields(m.fields);
  } finally {
    setBtnLoading(btn, false);
  }
};

$("auth-forgot").onclick = () => {
  $("forgot-email").value = $("auth-email").value.trim();
  setMsg($("forgot-msg"), "");
  show("forgot");
};

$("forgot-back").onclick = () => {
  setMsg($("auth-msg"), "");
  clearFieldErrors();
  show("auth");
};

$("forgot-submit").onclick = async () => {
  const email = $("forgot-email").value.trim();
  const msg = $("forgot-msg");
  const btn = $("forgot-submit");
  if (!email) { setMsg(msg, "Введіть email.", "error"); return; }
  if (!EMAIL_RE.test(email)) { setMsg(msg, "Схоже, це не email.", "error"); return; }
  setMsg(msg, "");
  setBtnLoading(btn, true);
  try {
    await Store.resetPasswordForEmail(email);
    setMsg(msg, "Перевірте пошту — надіслали посилання для скидання пароля.", "success");
  } catch (e) {
    setMsg(msg, mapAuthError(e).message, "error");
  } finally {
    setBtnLoading(btn, false);
  }
};

$("newpass-submit").onclick = async () => {
  const pass = $("newpass-pass").value;
  const msg = $("newpass-msg");
  const btn = $("newpass-submit");
  if (!pass || pass.length < 6) { setMsg(msg, "Пароль має бути щонайменше 6 символів.", "error"); return; }
  setMsg(msg, "");
  setBtnLoading(btn, true);
  try {
    await Store.updatePassword(pass);
    setMsg(msg, "Пароль оновлено.", "success");
    await enterAccount();
  } catch (e) {
    setMsg(msg, mapAuthError(e).message, "error");
  } finally {
    setBtnLoading(btn, false);
  }
};

$("auth-skip").onclick = async () => {
  await BANK_READY;   // натиснули ще під час завантаження — чекаємо банк, інакше онбординг без питань
  guestChosen = true;
  Store.useGuest();
  if (needsOnboarding()) {
    Onboard.start(BANK, async () => { await renderHome(); show("home"); });
    return;
  }
  await renderHome();
  show("home");
};

$("btn-retest").onclick = () => {
  closeAvatarMenu();
  if (!window.Onboard) return;
  Onboard.retest(BANK, async () => { await renderHome(); show("home"); });
};

$("level-lock").onclick = async () => {
  if (!window.Level) return;
  const on = !Level.current().locked;
  const st = Level.setLocked(on);
  if (st.level) {
    SYNCED_EST = st.est;
    await Store.saveLevel(st.level, st.source, on, st.est);
  }
  renderLevelMenu();
  renderLevelBadge(LAST_ANSWERS);
  // Ручний → авто з іншою оцінкою: рівень стає оцінкою. Лише тост — інакше
  // екран привітання можна було б отримати двома кліками перемикача.
  if (st.switched && window.Onboard) {
    Onboard.toast(`Рівень змінено на ${st.switched.to} — за оцінкою додатка`);
  }
};

/* Ручний вибір рівня зі списку: міняє лише рівень завдань, оцінку не чіпає. */
$("level-picker").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-lv]");
  if (!b || !window.Level) return;
  const cur = Level.current();
  if (b.dataset.lv === cur.level && cur.locked) return;   // вже стоїть
  const st = Level.setManual(b.dataset.lv);
  await Store.saveLevel(st.level, st.source, st.locked, st.est);
  renderLevelMenu();
  renderLevelBadge(LAST_ANSWERS);
});

/* Меню рівня: перемикач режиму, список рівнів і рядок під ним —
   поточний рівень в авто, оцінка додатка в ручному. */
function renderLevelMenu() {
  if (!window.Level) return;
  // Спершу compute — він може змінити рівень (адаптив). Читати стан до нього
  // означало б малювати меню по вже застарілому рівню.
  const st = Level.compute(LAST_ANSWERS, LEVEL_BY_ID);
  const cur = Level.current();

  const picker = $("level-picker");
  const sw = $("level-lock");
  const hint = $("lock-hint");
  const estEl = $("level-est");

  // «Автоматичний рівень» — увімкнено, коли рівень НЕ зафіксовано (адаптив працює).
  const auto = !cur.locked;

  if (picker) {
    picker.hidden = auto;
    picker.querySelectorAll("button").forEach(b => {
      b.classList.toggle("active", b.dataset.lv === cur.level);
      // Обраний — заливка, оцінка — точка. Коли вони збігаються, точки немає.
      const est = b.dataset.lv === st.estimate && st.estimate !== cur.level;
      b.classList.toggle("est", est);
      if (est) b.title = "Оцінка додатка"; else b.removeAttribute("title");
    });
  }

  if (sw) {
    sw.setAttribute("aria-checked", auto ? "true" : "false");
    sw.disabled = !cur.level;
  }

  if (hint) {
    hint.textContent = auto
      ? "Рівень підлаштовується під твої відповіді."
      : "Обери рівень для запитань.";
  }

  if (estEl) {
    if (!cur.level) {
      estEl.textContent = "";
      estEl.removeAttribute("data-level");
    } else if (auto) {
      // В авто-режимі рівень і оцінка — одне значення, тож показуємо рівно те,
      // що на аватарі. Проміжний результат перевірки тут не світимо.
      estEl.dataset.level = cur.level;
      estEl.innerHTML = `Поточний рівень: <b>${cur.level}</b>`;
    } else {
      // Літеру рівня фарбуємо в його колір щабля (див. [data-level] у CSS).
      // Нижчу оцінку в ручному режимі кажемо прямо: рішення тут за людиною,
      // і їй потрібна чесна інформація.
      estEl.dataset.level = st.estimate;
      const d = Level.ORDER.indexOf(st.estimate) - Level.ORDER.indexOf(cur.level);
      const rel = d === 0 ? "збігається з обраним" : (d > 0 ? "вище за обраний" : "нижче за обраний");
      estEl.innerHTML = `Оцінка додатка: <b>${st.estimate}</b> — ${rel}.`;
    }
  }
  renderMenuPath();   // шлях до наступного рівня (розділ «твій прогрес»)
}

$("btn-signout").onclick = async () => {
  // Пуші належать акаунту: після виходу цей браузер не має отримувати чужі нагадування.
  // Поки сесія ще жива — видаляємо рядок і відписуємо браузер.
  if (Store.getPushLocal && Store.getPushLocal()) {
    try { await pushDisable(); } catch (e) { console.warn("push off on signout", e); }
  }
  await Store.signOut();
  // Рівень належить акаунту, а не браузеру. Якби він лишався, наступна людина
  // на цьому пристрої отримала б його в гостьовому режимі без самооцінки —
  // і записала б у власний профіль, щойно створить акаунт.
  if (window.Level) Level.reset();
  SYNCED_EST = null;
  SYNCED_TRACKER = null;
  closeAvatarMenu();
  setMsg($("auth-msg"), "");
  show("auth");
};

function closeAvatarMenu() {
  $("avatar-dropdown").hidden = true;
  $("avatar-btn").setAttribute("aria-expanded", "false");
}

$("avatar-btn").onclick = (e) => {
  e.stopPropagation();
  const dd = $("avatar-dropdown");
  const willOpen = dd.hidden;
  dd.hidden = !willOpen;
  $("avatar-btn").setAttribute("aria-expanded", String(willOpen));
};

document.addEventListener("click", (e) => {
  if (!$("avatar-dropdown").hidden && !e.target.closest(".avatar-menu")) closeAvatarMenu();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("avatar-dropdown").hidden) closeAvatarMenu();
});

$("btn-start").onclick = () => startSession(false);
$("btn-weak").onclick = () => startSession(true);

function goNext() {
  idx++;
  if (idx >= queue.length) finish();
  else renderQuestion();
}
btnNext.onclick = goNext;

async function quitSession() {
  if (currentScreen !== "play") return;   // уже вийшли (кнопка й системне «назад» разом)
  navReset();
  show("home");   // одразу, щоб повторне «назад» не запустило вихід удруге
  if (answersLog.length) {
    session.total = answersLog.length;
    if (PRACTICE) await Store.savePractice(answersLog);
    else await Store.saveSession(session, answersLog);
  }
  await renderHome();
  show("home");
}

$("btn-again").onclick = () => PRACTICE ? startTopicSession(PRACTICE) : startSession(false);

$("btn-topbar-back").onclick = () => navBack(goHomeFromTheory);
$("btn-theory-back").onclick = () => navBack(() => theoryFrom === "list" ? show("theory-list", { scroll: listScroll })
  : theoryFrom === "tenses" ? show("tense-map", { scroll: mapScroll })
  : theoryFrom === "result" ? show("result") : goHomeFromTheory());
$("th-sheet-close").onclick = () => closeSheet();
$("th-sheet-back").onclick = () => closeSheet();
$("th-sheet-backdrop").onclick = () => closeSheet();
document.addEventListener("keydown", e => { if (e.key === "Escape" && sheetOpen) closeSheet(); });
$("btn-theory-practice").onclick = () => theoryCard && startTopicSession(theoryCard);

$("btn-home").onclick = async () => { navReset(); await renderHome(); show("home"); };

function closeExportModal() {
  $("export-modal").hidden = true;
}

$("btn-export").onclick = async () => {
  const box = $("export-box");
  box.value = await buildExport();
  $("export-modal").hidden = false;
  box.select();
};

$("btn-export-close").onclick = closeExportModal;

$("btn-export-copy").onclick = async () => {
  const box = $("export-box");
  const btn = $("btn-export-copy");
  try {
    await navigator.clipboard.writeText(box.value);
  } catch {
    box.select();
    document.execCommand("copy");
  }
  const original = btn.textContent;
  btn.textContent = "Скопійовано";
  setTimeout(() => { btn.textContent = original; }, 1500);
};

$("export-modal").addEventListener("click", (e) => {
  if (e.target.id === "export-modal") closeExportModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("export-modal").hidden) closeExportModal();
});

/* ---------- твій прогрес: точність за рівнями й шлях до наступного ----------
   Точність — лише за відповідями звичайних сесій на питання, що годують рівень
   (LEVEL_BY_ID: без паків "scored": false; вправи з теми в answers не пишуться).
   Шлях до наступного рівня — Level.promotionPath: та сама арифметика, що
   й у Level.compute (вікна, пороги, підтвердження). Викликати після compute. */
const PROGRESS_MIN = 5;   // менше відповідей на рівні — відсоток ще нічого не каже

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function accuracyByLevel(answers) {
  const by = {};
  Level.ORDER.forEach(lv => { by[lv] = { n: 0, ok: 0 }; });
  (answers || []).forEach(a => {
    const lv = a && LEVEL_BY_ID[a.question_id];
    if (!lv || !by[lv]) return;
    by[lv].n++;
    if (a.is_correct) by[lv].ok++;
  });
  return by;
}

/* Рядок про шлях до наступного рівня. short — для меню аватара: лише скільки
   відповідей, без проміжного результату перевірки (в авто його не світимо). */
function pathText(pp, { short = false } = {}) {
  if (!pp) return "";
  const cur = Level.current();
  if (pp.status === "top") {
    if (short) return "";
    return cur.locked
      ? `Рівень обрано вручну. Оцінка додатка — ${pp.est}, найвищий рівень у NIVO.`
      : `${pp.est} — найвищий рівень у NIVO. Далі — тримати точність.`;
  }
  if (pp.status === "pending") return short ? "" : "Перевірка рівня — після наступної сесії.";
  if (pp.status === "falling") {
    // В авто зниження не анонсуємо (див. LEVEL-SPEC «Що бачить користувач»)
    if (short || !cur.locked) return short ? "" : `Шлях до ${pp.next} покажемо після наступної перевірки рівня.`;
    return `Оцінка ${pp.est}: у поточній перевірці замало правильних — до ${pp.next} поки не рахуємо.`;
  }

  const n = pp.minAnswers;
  const unit = pp.probing ? plural(n, "проба", "проби", "проб") : plural(n, "відповідь", "відповіді", "відповідей");
  const sessions = pp.probing ? ` (≈ ${Math.ceil(n / Level.CFG.PROBES)} ${plural(Math.ceil(n / Level.CFG.PROBES), "сесія", "сесії", "сесій")})` : "";
  const who = cur.locked ? `Оцінка додатка: до ${pp.next}` : `До ${pp.next}`;
  const head = `${who} — ≈ ${n} ${unit} рівня ${pp.est}${sessions}`;
  if (short) return head + ".";

  const upPct = Math.round(Level.CFG.UP * 100), fastPct = Math.round(Level.CFG.FAST_UP * 100);
  const unitSize = pp.probing ? plural(pp.size, "проба", "проби", "проб") : plural(pp.size, "відповідь", "відповіді", "відповідей");
  const two = `дві перевірки поспіль по ${pp.size} ${unitSize} з точністю від ${upPct}%`;
  let text;
  if (pp.canUp && pp.upDone + 1 >= pp.upNeed) {
    text = `${head}: у цій перевірці треба ${pp.needUp} правильних із ${pp.size} (від ${upPct}%).`;
  } else if (pp.canFast) {
    text = `${head}: у цій перевірці треба ${pp.needFast} правильних із ${pp.size} (від ${fastPct}%)` +
           (pp.canUp ? ` — або ${two}.` : ".");
  } else if (pp.canUp) {
    text = `${head}: ${two}.`;
  } else {
    text = `${head}. Поточна перевірка вже не зарахується (треба було б ${pp.needUp} правильних із ${pp.size}); ` +
           `далі — перевірка від ${fastPct}% або ${two}.`;
  }
  if (cur.locked) text = "Рівень обрано вручну — сам він не зміниться. " + text;
  return text;
}

function renderLevelProgress(answers) {
  const box = $("lvl-progress");
  if (!box || !window.Level) return;
  const cur = Level.current();
  const by = accuracyByLevel(answers);
  const any = Level.ORDER.some(lv => by[lv].n > 0);
  box.hidden = !cur.level && !any;
  if (box.hidden) return;

  const bars = $("lvl-progress-bars");
  bars.innerHTML = "";
  Level.ORDER.forEach(lv => {
    const d = by[lv];
    const enough = d.n >= PROGRESS_MIN;
    const acc = d.n ? d.ok / d.n : null;
    const isCur = lv === cur.level;
    const isEst = cur.locked && lv === cur.est && cur.est !== cur.level;
    const tag = isCur ? (cur.locked ? "обраний" : "твій рівень") : isEst ? "оцінка" : "";
    const row = NivoUI.createCategoryBar({
      name: lv,
      accuracy: acc,
      value: d.n ? `${Math.round(acc * 100)}%` : "—"
    });
    row.classList.add("lvl-bar");
    row.dataset.level = lv;
    row.classList.toggle("cur", isCur);
    row.classList.toggle("few", d.n > 0 && !enough);
    const name = row.querySelector(".tbar-name");
    name.textContent = "";
    const b = document.createElement("b");
    b.textContent = lv;
    name.append(b, " " + (d.n ? `${d.n} ${plural(d.n, "відповідь", "відповіді", "відповідей")}` : "ще немає"));
    if (tag) {
      const t = document.createElement("span");
      t.className = "lvl-tag";
      t.textContent = tag;
      name.append(t);
    }
    // Для читачів екрана — одне речення замість трьох шматків
    row.setAttribute("role", "listitem");
    row.setAttribute("aria-label", `${lv}: ` +
      (d.n ? `точність ${Math.round(acc * 100)}%, ${d.n} ${plural(d.n, "відповідь", "відповіді", "відповідей")}` : "відповідей ще немає") +
      (d.n && !enough ? ", замало даних" : "") + (tag ? `, ${tag}` : ""));
    [...row.children].forEach(c => c.setAttribute("aria-hidden", "true"));
    bars.appendChild(row);
  });

  const pp = cur.level ? Level.promotionPath(answers, LEVEL_BY_ID) : null;
  $("lvl-path").textContent = pathText(pp);
  const win = $("lvl-window");
  if (pp && pp.status === "path" && pp.fresh >= PROGRESS_MIN) {
    win.textContent = `Поточна перевірка: ${pp.fresh} з ${pp.size} відповідей, правильних ${pp.freshOk}.`;
  } else if (pp && pp.status === "path") {
    win.textContent = `Поточна перевірка: ${pp.fresh} з ${pp.size} відповідей — точність покажемо від ${PROGRESS_MIN}.`;
  } else win.textContent = "";
}

/* Той самий шлях коротко — у меню аватара, другим рядком у #level-est
   (renderLevelMenu щоразу перезаписує його вміст, тож дублів не буває) */
function renderMenuPath() {
  const el = $("level-est");
  if (!el || !window.Level || !Level.current().level) return;
  const text = pathText(Level.promotionPath(LAST_ANSWERS, LEVEL_BY_ID), { short: true });
  if (!text) return;
  const span = document.createElement("span");
  span.className = "level-path";
  span.textContent = text;
  el.append(span);
}

/* ---------- сфера англійської ----------
   Вибір у меню аватара (шторка .habit-sheet — той самий патерн, що й денна ціль).
   Сфера лише перерозподіляє місця звичайної сесії всередині пулу рівня:
   щонайменше DOMAIN_MIN з SESSION_LEN — зі сфери, решта — з general. Проби
   й «Повторення» обираються раніше й не змінюються. На скоринг не впливає:
   LEVEL_BY_ID будується з паків і "scored", сфери там немає. */
const DOMAIN_MIN = 8;
const DOMAIN_UA = {   // підміняється назвами з banks/index.json у loadBank
  general: "Загальна", it: "IT", business: "Робота і бізнес", travel: "Подорожі", daily: "Побут"
};

/* pool — пул рівня без проб і повторень; n — скільки місць лишилось;
   fixed — уже обрані проби й повторення (їхні питання сфери теж рахуються). */
function domainRest(pool, n, fixed, top) {
  const d = Store.getDomain();
  if (d === "general" || n <= 0) return top(pool, n);
  const have = fixed.filter(q => q.domain === d).length;
  const taken = new Set();
  const take = list => { list.forEach(q => taken.add(q.id)); return list; };
  // Питань сфери на рівні буває лише кілька десятків, тож спершу ті, яких не було
  // у двох останніх сесіях, і лише потім — нещодавні (як у pickWeak).
  const want = Math.min(n, Math.max(0, DOMAIN_MIN - have));
  const recent = Store.getRecentQids();
  const fresh = take(top(pool.filter(q => q.domain === d && !recent.has(q.id)), want));
  // Нещодавні питання сфери не повторюємо, щоб сесії не ставали однаковими:
  // якщо свіжих не вистачає — решту дає general (нещодавні сфери — лише як останній запас).
  const half = Math.ceil(want / 2);
  const mine = fresh.length >= half ? fresh
    : [...fresh, ...take(top(pool.filter(q => q.domain === d && !taken.has(q.id)), half - fresh.length))];
  const gen = take(top(pool.filter(q => q.domain === "general" && !taken.has(q.id)), n - mine.length));
  // Запас, якщо general не вистачило: спершу ще зі сфери, потім будь-що з пулу
  const extra = take(top(pool.filter(q => q.domain === d && !taken.has(q.id)), n - mine.length - gen.length));
  const other = top(pool.filter(q => !taken.has(q.id)), n - mine.length - gen.length - extra.length);
  if (mine.length + have < DOMAIN_MIN) {
    console.info(`сфера ${d}: на рівні лише ${mine.length + have} питань сфери замість ${DOMAIN_MIN}, решту добрали з general`);
  }
  return shuffle([...mine, ...gen, ...extra, ...other]);
}

/* Попередження, коли для сфери на рівні замало питань: щоб людина не дивувалась,
   чому прикладів зі сфери в сесії мало. */
function renderDomainThin() {
  const d = Store.getDomain(), el = $("domain-thin");
  const lv = window.Level ? Level.current().level : null;
  if (d === "general" || !lv) { el.hidden = true; return; }
  const n = BANK.filter(q => q.domain === d && q.level === lv).length;
  el.hidden = n >= DOMAIN_MIN * 2;
  if (!el.hidden) el.textContent = n
    ? `На рівні ${lv} для сфери «${DOMAIN_UA[d] || d}» поки лише ${n} ${plural(n, "питання", "питання", "питань")} — решту сесії доберемо із загальної англійської.`
    : `На рівні ${lv} для сфери «${DOMAIN_UA[d] || d}» питань поки немає — сесії будуть із загальної англійської. Ми додамо їх згодом.`;
}

function syncDomainOpts() {
  renderDomainThin();
  const d = Store.getDomain();
  document.querySelectorAll("#domain-opts [data-domain]").forEach(b => {
    b.setAttribute("aria-checked", String(b.dataset.domain === d));
    const lab = b.querySelector("b");
    if (lab && DOMAIN_UA[b.dataset.domain]) lab.textContent = DOMAIN_UA[b.dataset.domain];
  });
}

function renderDomainChip() {
  const d = Store.getDomain();
  $("domain-chip-name").textContent = DOMAIN_UA[d] || d;
  $("domain-chip").hidden = false;
}

function openDomainSheet() { syncDomainOpts(); openHabitSheet("domain-sheet"); }

$("domain-opts").addEventListener("click", async e => {
  const b = e.target.closest("[data-domain]");
  if (!b) return;
  const d = b.dataset.domain;
  if (d === Store.getDomain()) return;
  const saved = Store.setDomain(d);   // на пристрої — одразу, у профіль — у фоні
  syncDomainOpts();
  renderDomainChip();
  track("domain-set", { domain: d });
  await saved;
});
$("domain-opts").addEventListener("keydown", e => {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  const opts = [...document.querySelectorAll("#domain-opts [data-domain]")];
  const i = opts.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const next = opts[(i + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? opts.length - 1 : 1)) % opts.length];
  next.focus();
  next.click();
});
$("btn-domain-menu").onclick = openDomainSheet;
$("btn-domain-chip").onclick = openDomainSheet;

/* ---------- старт ---------- */
Store.onPasswordRecovery(() => {
  setMsg($("newpass-msg"), "");
  $("newpass-pass").value = "";
  show("newpass");
});

/* Банк і теорія — до будь-якої дії гостя. guestChosen: людина вже натиснула
   «Спробувати без акаунта», поки вантажилось, — тоді не повертаємо її на екран входу. */
let BANK_READY_DONE;
const BANK_READY = new Promise(r => { BANK_READY_DONE = r; });
let guestChosen = false;

(async function () {
  try {
    await loadBank();
    await loadTheory();
    BANK_READY_DONE();
  } catch (e) {
    console.error(e);
    document.body.innerHTML =
      '<div style="max-width:520px;margin:80px auto;padding:0 20px;text-align:center">' +
      '<h1 style="font-size:22px;margin-bottom:10px">Банк питань не завантажився</h1>' +
      '<p style="color:#8d93a1;font-size:15px;line-height:1.6">Перевір файли в <code>banks/</code> — ' +
      'сторінка <a href="check.html" style="color:#3f7fb5">check.html</a> покаже, що саме не так.</p></div>';
    return;
  }
  const u = await Store.init();
  if (guestChosen) return;
  if (u) {
    await enterAccount();
  } else {
    show("auth");
  }
})();

/* Вхід в акаунт: рівень береться з профілю; якщо його немає ніде — онбординг.
   Після виходу рівень у браузері очищено, тож без цього кроку вхід без
   перезавантаження сторінки лишав би людину взагалі без рівня. */
async function enterAccount() {
  await syncLevelFromProfile();
  await Store.syncDomain();   // сфера з профілю (розділ «сфера англійської»)
  if (needsOnboarding()) {
    Onboard.start(BANK, async () => { await renderHome(); show("home"); });
    return;
  }
  await renderHome();
  show("home");
}

function needsOnboarding() {
  return !!window.Onboard && !!window.Level && !Level.current().level;
}

/* Сервер — джерело правди. Якщо в профілі рівня ще немає, а локально він
   напрацьований (користувачі старої B1/B2-схеми), переносимо його нагору
   й не показуємо онбординг повторно. */
async function syncLevelFromProfile() {
  if (!window.Level || !Store.getProfile) return;
  const p = await Store.getProfile();
  if (p && p.level) {
    Level.hydrate(p);
    SYNCED_EST = p.level_est || null;   // те, що вже лежить на сервері
    return;
  }
  const local = Level.current();
  if (local && local.level) {
    SYNCED_EST = local.est || null;
    await Store.saveLevel(local.level, local.source || "adaptive", local.locked, local.est || null);
    return;
  }
  SYNCED_EST = null;   // рівня немає ніде — оцінки на сервері теж
}
