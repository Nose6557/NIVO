/* store.js — єдиний шар доступу до даних.
   Працює у двох режимах: Supabase (з акаунтом) або localStorage (гість).
   Уся решта коду знає лише про цей інтерфейс — тому бекенд можна замінити,
   не чіпаючи логіку гри. */

(function () {
  const cfg = window.NIVO_CONFIG || {};
  let sb = null;
  let mode = "local";           // "supabase" | "local"
  let user = null;
  const LS = "nivo_local_v1";
  const LS_LEGACY = "wordforge_local_v1"; // старий ключ (Wordforge) — для міграції даних гостей

  if (window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_KEY) {
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);
  }

  /* ---------- локальне сховище ---------- */
  function readLocal() {
    try {
      const raw = localStorage.getItem(LS);
      if (raw) return JSON.parse(raw) || blank();
      const legacy = localStorage.getItem(LS_LEGACY);
      if (legacy) {
        localStorage.setItem(LS, legacy);
        localStorage.removeItem(LS_LEGACY);
        return JSON.parse(legacy) || blank();
      }
      return blank();
    } catch { return blank(); }
  }
  function blank() {
    return { sessions: [], answers: [], weak: {} };
  }
  function writeLocal(d) {
    try { localStorage.setItem(LS, JSON.stringify(d)); } catch {}
  }

  /* Наскрізна серія «правильних поспіль». Живе окремим ключем і на пристрої:
     це лічильник точності, а не межа сесії, тому не обнуляється між сесіями
     і не впирається в SESSION_LEN. Найкраще значення дублюється тут, щоб
     пережити кинуту на середині сесію (answers пишуться лише у finish()). */
  const LS_STREAK = "nivo_streak_v1";
  function readStreak() {
    try {
      const d = JSON.parse(localStorage.getItem(LS_STREAK) || "null");
      return { current: (d && d.current) || 0, best: (d && d.best) || 0 };
    } catch { return { current: 0, best: 0 }; }
  }
  function writeStreak(current, best) {
    try { localStorage.setItem(LS_STREAK, JSON.stringify({ current, best })); } catch {}
  }

  /* Id питань двох останніх завершених сесій — щоб повторення слабкої теми
     не показувало те саме питання слово в слово. Живе на пристрої; якщо
     сховище недоступне, просто нічого не виключаємо. */
  const LS_RECENT = "nivo_recent_qids";
  const RECENT_SESSIONS = 2;
  function readRecent() {
    try {
      const d = JSON.parse(localStorage.getItem(LS_RECENT) || "[]");
      return Array.isArray(d) ? d.filter(Array.isArray).slice(-RECENT_SESSIONS) : [];
    } catch { return []; }
  }

  /* ---------- графік повернень тем: 1 / 3 / 7 / 21 день ----------
     Тема з «Вправ з теми» повертається у звичайні сесії: крок 0 — через день.
     Правильна відповідь на тему, чий строк настав, переводить на наступний крок
     (+3, +7, +21 день); після кроку +21 графік знімається. Помилка в звичайній
     сесії скидає графік на крок 0. Поля в рядку теми: review_step (0…3 або null),
     next_review (ISO-дата або null). */
  const REVIEW_DAYS = [1, 3, 7, 21];
  const DAY_MS = 864e5;
  const inDays = (now, d) => new Date(now + d * DAY_MS).toISOString();

  function reviewAfter(prev, answers, practice, now = Date.now()) {
    let step = prev && prev.review_step != null ? prev.review_step : null;
    let next = prev && prev.next_review ? prev.next_review : null;
    if (practice) return { review_step: 0, next_review: inDays(now, REVIEW_DAYS[0]) };
    for (const a of answers) {
      if (step === null) continue;               // тема без графіка — нічого не рахуємо
      if (!a.is_correct) { step = 0; next = inDays(now, REVIEW_DAYS[0]); continue; }
      if (!next || Date.parse(next) > now) continue;   // строк ще не настав
      step++;
      if (step >= REVIEW_DAYS.length) { step = null; next = null; }
      else next = inDays(now, REVIEW_DAYS[step]);
    }
    return { review_step: step, next_review: next };
  }

  /* Поки міграцію з README не виконано, графік акаунта живе на пристрої:
     окрема мапа в localStorage для кожного користувача. */
  const LS_REVIEW = "nivo_review_v1:";
  function readReviewMap(uid) {
    try { return JSON.parse(localStorage.getItem(LS_REVIEW + uid) || "{}") || {}; } catch { return {}; }
  }
  function writeReviewMap(uid, m) {
    try {
      if (Object.keys(m).length) localStorage.setItem(LS_REVIEW + uid, JSON.stringify(m));
      else localStorage.removeItem(LS_REVIEW + uid);
    } catch {}
  }

  /* ---------- авторизація ---------- */
  const Store = {
    get mode() { return mode; },
    get user() { return user; },

    /* серія правильних поспіль */
    getStreak() { return readStreak(); },
    setStreak(current, best) { writeStreak(current, best); },

    /* питання двох останніх завершених сесій */
    getRecentQids() { return new Set(readRecent().flat()); },
    pushRecentQids(ids) {
      const next = [...readRecent(), ids].slice(-RECENT_SESSIONS);
      try { localStorage.setItem(LS_RECENT, JSON.stringify(next)); } catch {}
    },

    async init() {
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      if (data && data.session) {
        user = data.session.user;
        mode = "supabase";
      }
      return user;
    },

    async signUp(email, password) {
      if (!sb) throw new Error("Supabase недоступний");
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) throw error;
      if (data.session) { user = data.user; mode = "supabase"; }
      return data;
    },

    async signIn(email, password) {
      if (!sb) throw new Error("Supabase недоступний");
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      user = data.user;
      mode = "supabase";
      return data;
    },

    async signOut() {
      if (sb && mode === "supabase") await sb.auth.signOut();
      if (mode === "supabase") this.forgetDomain();   // див. розділ «сфера англійської»
      user = null;
      mode = "local";
    },

    useGuest() { mode = "local"; user = null; },

    async resetPasswordForEmail(email) {
      if (!sb) throw new Error("Supabase недоступний");
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname
      });
      if (error) throw error;
    },

    async updatePassword(password) {
      if (!sb) throw new Error("Supabase недоступний");
      const { data, error } = await sb.auth.updateUser({ password });
      if (error) throw error;
      user = data.user;
      mode = "supabase";
      return data;
    },

    // викликається, коли Supabase відкриває посилання зі скидання пароля
    onPasswordRecovery(cb) {
      if (!sb) return;
      sb.auth.onAuthStateChange((event) => {
        if (event === "PASSWORD_RECOVERY") cb();
      });
    },

    /* ---------- запис сесії ---------- */
    async saveSession(session, answers) {
      if (mode === "supabase" && sb && user) {
        const { data, error } = await sb.from("sessions").insert({
          user_id: user.id,
          started_at: session.started_at,
          finished_at: new Date().toISOString(),
          total_questions: session.total,
          correct_count: session.correct,
          best_streak: session.bestStreak
        }).select().single();
        if (error) { console.warn("session insert", error); return; }

        const rows = answers.map(a => ({
          user_id: user.id,
          session_id: data.id,
          question_id: a.question_id,
          category: a.category,
          is_correct: a.is_correct,
          response_ms: a.response_ms
        }));
        const r2 = await sb.from("answers").insert(rows);
        if (r2.error) console.warn("answers insert", r2.error);

        await this._bumpWeak(answers);
      } else {
        const d = readLocal();
        d.sessions.push({
          started_at: session.started_at,
          finished_at: new Date().toISOString(),
          total_questions: session.total,
          correct_count: session.correct,
          best_streak: session.bestStreak
        });
        answers.forEach(a => {
          d.answers.push({ ...a, answered_at: new Date().toISOString() });
          const k = a.item_key;
          if (!d.weak[k]) d.weak[k] = { item_key: k, category: a.category, attempts: 0, errors: 0 };
          d.weak[k].attempts++;
          if (!a.is_correct) d.weak[k].errors++;
          // правильні поспіль у темі: дві — і тема більше не слабка
          d.weak[k].ok_streak = a.is_correct ? (d.weak[k].ok_streak || 0) + 1 : 0;
          Object.assign(d.weak[k], reviewAfter(d.weak[k], [a], false));
          d.weak[k].last_seen = new Date().toISOString();
        });
        writeLocal(d);
      }
    },

    /* Вправи з теми (після картки теорії). Сесію й відповіді НЕ пишемо: рівень
       рахується з таблиці answers, а відповідь одразу після прочитаного правила
       його б завищувала. Оновлюємо лише слабкі місця: помилка робить тему слабкою,
       а правильна відповідь тут тему не закриває — закривають її дві правильні
       поспіль у звичайних сесіях, коли правило вже не перед очима. Кожна тема
       вправ отримує графік повернень (крок 0 — через день). */
    async savePractice(answers) {
      if (!answers.length) return;
      bumpPracticeDay(answers.length);   // для денної цілі: у answers вправи не потрапляють
      if (mode === "supabase" && sb && user) {
        await this._bumpWeak(answers, true);
        return;
      }
      const d = readLocal();
      answers.forEach(a => {
        const k = a.item_key;
        if (!d.weak[k]) d.weak[k] = { item_key: k, category: a.category, attempts: 0, errors: 0 };
        d.weak[k].attempts++;
        if (!a.is_correct) { d.weak[k].errors++; d.weak[k].ok_streak = 0; }
        Object.assign(d.weak[k], reviewAfter(d.weak[k], [a], true));
        d.weak[k].last_seen = new Date().toISOString();
      });
      writeLocal(d);
    },

    // Колонка ok_streak додалася пізніше. Поки міграцію не виконано, пишемо
    // рядки без неї — решта лічильників не має від цього страждати.
    _okStreakCol: true,

    // Колонки графіка повернень (review_step, next_review) — ще пізніші. Без них
    // графік тримаємо в localStorage для цього користувача (див. readReviewMap).
    _reviewCols: true,

    // select("*") повертає лише наявні колонки: немає ключа — немає колонки.
    _detectReviewCols(rows) {
      if (this._reviewCols && rows && rows.length && !("review_step" in rows[0])) {
        this._reviewCols = false;
        console.warn("weak_items: колонок review_step / next_review ще немає — графік повернень тримаємо на пристрої, потрібна міграція з README");
      }
    },

    // Рядки weak_items із графіком: з колонок, а без них — з мапи на пристрої.
    _withReviews(rows) {
      this._detectReviewCols(rows);
      const m = readReviewMap(user.id);
      if (this._reviewCols && !Object.keys(m).length) return rows;
      return rows.map(r => {
        const loc = m[r.item_key];
        if (!loc || (this._reviewCols && r.next_review != null)) return r;
        return { ...r, review_step: loc.review_step, next_review: loc.next_review };
      });
    },

    async _bumpWeak(answers, practice = false) {
      // читаємо наявні записи, оновлюємо лічильники, пишемо назад
      const keys = [...new Set(answers.map(a => a.item_key))];
      const { data: existing } = await sb.from("weak_items")
        .select("*").eq("user_id", user.id).in("item_key", keys);
      const map = {};
      this._withReviews(existing || []).forEach(r => { map[r.item_key] = r; });

      const rows = keys.map(k => {
        const mine = answers.filter(a => a.item_key === k);
        const prev = map[k] || { attempts: 0, errors: 0 };
        // відповіді сесії йдуть по черзі: правильна +1, помилка обнуляє
        // у вправах з теми правильна відповідь серію не нарощує (див. savePractice)
        const okStreak = mine.reduce((n, a) => a.is_correct ? (practice ? n : n + 1) : 0, prev.ok_streak || 0);
        return {
          user_id: user.id,
          item_key: k,
          category: mine[0].category,
          attempts: prev.attempts + mine.length,
          errors: prev.errors + mine.filter(a => !a.is_correct).length,
          ok_streak: okStreak,
          ...reviewAfter(prev, mine, practice),
          last_seen: new Date().toISOString()
        };
      });
      const strip = r => {
        const o = { ...r };
        if (!this._okStreakCol) delete o.ok_streak;
        if (!this._reviewCols) { delete o.review_step; delete o.next_review; }
        return o;
      };
      const put = () => sb.from("weak_items").upsert(rows.map(strip), { onConflict: "user_id,item_key" });
      let { error } = await put();
      // Невідома колонка: спершу вимикаємо ту, яку назвав сервер; якщо не назвав —
      // найновіші (графік), потім ok_streak. Кожну — один раз.
      for (let i = 0; i < 2 && error && this._missingCol(error); i++) {
        const msg = ((error.message || "") + " " + (error.details || "")).toLowerCase();
        if (this._reviewCols && (msg.includes("review") || !msg.includes("ok_streak"))) {
          this._reviewCols = false;
          console.warn("weak_items: колонок review_step / next_review ще немає — графік повернень тримаємо на пристрої, потрібна міграція з README");
        } else if (this._okStreakCol) {
          this._okStreakCol = false;
          console.warn("weak_items: колонки ok_streak ще немає — пишемо без неї, потрібна міграція з README");
        } else break;
        ({ error } = await put());
      }
      if (error) console.warn("weak upsert", error);

      // Графік на пристрої: без колонок — основне сховище; з колонками — прибираємо
      // те, що вже лежить на сервері.
      const m = readReviewMap(user.id);
      rows.forEach(r => {
        if (!this._reviewCols && r.next_review) m[r.item_key] = { review_step: r.review_step, next_review: r.next_review };
        else if (!this._reviewCols || !error) delete m[r.item_key];
      });
      writeReviewMap(user.id, m);
    },

    /* ---------- профіль і рівень ---------- */

    // true, поки не доведено протилежне. Якщо SQL-міграція ще не виконана,
    // Supabase поверне помилку про невідому колонку — тоді тихо переходимо
    // на localStorage і більше не смикаємо сервер. Завдяки цьому файли можна
    // заливати до міграції, нічого не ламаючи.
    _levelCols: true,

    // Колонка level_est додалася пізніше за решту. Якщо її ще немає, не можна
    // глушити синхронізацію рівня цілком — вимикаємо тільки оцінку.
    _estCol: true,

    // Те саме для лічильників трекера (level_tracker).
    _trackerCol: true,

    _missingCol(error) {
      const s = ((error && (error.message || error.details || "")) + "").toLowerCase();
      return error && (error.code === "42703" || s.includes("column") || s.includes("schema cache"));
    },

    async getProfile() {
      if (mode !== "supabase" || !sb || !user || !this._levelCols) return null;
      const cols = "level,level_source,level_locked"
        + (this._estCol ? ",level_est" : "")
        + (this._trackerCol ? ",level_tracker" : "");
      const { data, error } = await sb.from("profiles")
        .select(cols)
        .eq("id", user.id).maybeSingle();
      if (error) {
        if (this._missingCol(error) && this._trackerCol) {
          this._trackerCol = false;
          console.info("profiles: колонки level_tracker ще немає — лічильники рівня тримаємо локально");
          return this.getProfile();   // ще раз, уже без лічильників
        }
        if (this._missingCol(error) && this._estCol) {
          this._estCol = false;
          console.info("profiles: колонки level_est ще немає — оцінку тримаємо локально");
          return this.getProfile();   // ще раз, уже без оцінки
        }
        if (this._missingCol(error)) {
          this._levelCols = false;
          console.info("profiles: колонок рівня ще немає — рівень тримаємо локально");
        } else console.warn("profile select", error);
        return null;
      }
      return data || null;
    },

    async saveLevel(level, source, locked, est) {
      if (mode !== "supabase" || !sb || !user || !this._levelCols) return false;
      const row = {
        id: user.id,
        level,
        level_source: source,
        level_updated_at: new Date().toISOString()
      };
      if (typeof locked === "boolean") row.level_locked = locked;
      // est передають не всі виклики: оцінка змінюється від відповідей,
      // а не від дій у меню. undefined = "не чіпати колонку".
      const withEst = this._estCol && (typeof est === "string" || est === null);
      if (withEst) row.level_est = est;

      const { error } = await sb.from("profiles").upsert(row, { onConflict: "id" });
      if (!error) return true;

      if (this._missingCol(error) && withEst) {
        this._estCol = false;
        console.info("profiles: колонки level_est ще немає — оцінку тримаємо локально");
        delete row.level_est;
        return this.saveLevel(level, source, locked);   // рівень зберігаємо попри все
      }
      if (this._missingCol(error)) {
        this._levelCols = false;
        console.info("profiles: колонок рівня ще немає — рівень тримаємо локально");
      } else console.warn("level upsert", error);
      return false;
    },

    // Лічильники трекера рівня (Level.tracker()) — щоб перевірки не починалися
    // з нуля на новому пристрої чи після перевстановлення.
    async saveLevelTracker(tracker) {
      if (mode !== "supabase" || !sb || !user || !this._levelCols || !this._trackerCol) return false;
      const { error } = await sb.from("profiles").update({ level_tracker: tracker }).eq("id", user.id);
      if (!error) return true;
      if (this._missingCol(error)) {
        this._trackerCol = false;
        console.info("profiles: колонки level_tracker ще немає — лічильники рівня тримаємо локально");
      } else console.warn("level tracker update", error);
      return false;
    },

    /* ---------- читання статистики ---------- */
    /* Усі відповіді сторінками по 1000: Supabase за замовчуванням віддає не більше
       1000 рядків за запит, і тоді активний користувач бачив би лише найстаріші —
       ламалися б «Сьогодні», «Днів поспіль», прогрес і сам рівень. */
    async _allAnswers() {
      const PAGE = 1000, out = [];
      for (let from = 0; from < 200000; from += PAGE) {
        const { data, error } = await sb.from("answers")
          .select("question_id,category,is_correct,response_ms,answered_at")
          .eq("user_id", user.id)
          .order("answered_at", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) { console.warn("answers", error); break; }
        out.push(...(data || []));
        if (!data || data.length < PAGE) break;
      }
      return out;
    },

    async getStats() {
      if (mode === "supabase" && sb && user) {
        const [s, answers, w] = await Promise.all([
          sb.from("sessions").select("*").eq("user_id", user.id),
          this._allAnswers(),
          sb.from("weak_items").select("*").eq("user_id", user.id)
        ]);
        return {
          sessions: s.data || [],
          answers,
          weak: this._withReviews(w.data || [])
        };
      }
      const d = readLocal();
      return {
        sessions: d.sessions,
        answers: d.answers,
        weak: Object.values(d.weak)
      };
    }
  };

  /* ---------- денна ціль і нагадування ----------
     Усе тут живе на пристрої (localStorage), без колонок у Supabase:
     - nivo.goal — денна ціль, скільки відповідей на день (10 / 15 / 30);
     - nivo.practice_days — відповіді у «Вправах з теми» по локальних днях.
       Вправи не пишуться в answers (див. savePractice), тож без цього лічильника
       вони не рахувалися б у денну ціль. Тримаємо останні 60 днів;
     - nivo.reminders — розклад нагадувань (дні тижня й час). Етап 1 робить з нього
       .ics для календаря, етап 2 (пуші) візьме звідси ж. */
  const LS_GOAL = "nivo.goal";
  const LS_PRACTICE_DAYS = "nivo.practice_days";
  const LS_REMIND = "nivo.reminders";
  const GOALS = [10, 15, 30];
  const GOAL_DEFAULT = 15;          // = одна звичайна сесія
  const PRACTICE_KEEP_DAYS = 60;

  // Локальна дата користувача "YYYY-MM-DD" — дні рахуємо за його годинником, не за UTC
  function localDay(d) {
    const x = d instanceof Date ? d : new Date(d);
    if (isNaN(x)) return null;
    const p = n => String(n).padStart(2, "0");
    return x.getFullYear() + "-" + p(x.getMonth() + 1) + "-" + p(x.getDate());
  }
  function readJSON(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      return v === null ? fallback : v;
    } catch { return fallback; }
  }
  function readPracticeDays() {
    const d = readJSON(LS_PRACTICE_DAYS, {});
    return d && typeof d === "object" && !Array.isArray(d) ? d : {};
  }
  function bumpPracticeDay(n) {
    const d = readPracticeDays();
    const today = localDay(new Date());
    d[today] = (d[today] || 0) + n;
    // старі дні прибираємо, щоб ключ не ріс безкінечно
    const edge = new Date();
    edge.setDate(edge.getDate() - PRACTICE_KEEP_DAYS);
    const min = localDay(edge);
    Object.keys(d).forEach(k => { if (k < min) delete d[k]; });
    try { localStorage.setItem(LS_PRACTICE_DAYS, JSON.stringify(d)); } catch {}
  }

  Object.assign(Store, {
    GOALS,
    localDay,
    getGoal() {
      const g = readJSON(LS_GOAL, null);
      const n = g && typeof g === "object" ? g.perDay : g;
      return GOALS.includes(n) ? n : GOAL_DEFAULT;
    },
    setGoal(n) {
      if (!GOALS.includes(n)) return;
      try { localStorage.setItem(LS_GOAL, JSON.stringify({ perDay: n })); } catch {}
    },
    // { "YYYY-MM-DD": кількість відповідей у вправах з теми }
    getPracticeDays() { return readPracticeDays(); },
    // { days: ["MO", …], time: "19:00", uid, seq } або null, якщо ще не налаштовано
    getReminders() {
      const r = readJSON(LS_REMIND, null);
      return r && Array.isArray(r.days) && typeof r.time === "string" ? r : null;
    },
    setReminders(r) {
      try { localStorage.setItem(LS_REMIND, JSON.stringify(r)); } catch {}
    }
  });

  /* ---------- сфера англійської ----------
     Фіксована таксономія з banks/index.json (поле domain у питаннях). Сфера
     змінює лише добір прикладів у звичайній сесії, на рівень не впливає.
     Акаунт: колонка profiles.domain (міграція в README). Гість — і акаунт,
     поки колонки немає, — localStorage nivo.domain. Для акаунта з колонкою той
     самий ключ працює як кеш: getDomain() синхронний, бо сесію збирають одразу. */
  const LS_DOMAIN = "nivo.domain";
  const DOMAINS = ["general", "it", "business", "travel", "daily"];
  const DOMAIN_DEFAULT = "general";

  function readDomain() {
    try {
      const d = localStorage.getItem(LS_DOMAIN);
      return DOMAINS.includes(d) ? d : DOMAIN_DEFAULT;
    } catch { return DOMAIN_DEFAULT; }
  }
  function writeDomain(d) {
    try {
      if (d === DOMAIN_DEFAULT) localStorage.removeItem(LS_DOMAIN);
      else localStorage.setItem(LS_DOMAIN, d);
    } catch {}
  }

  Object.assign(Store, {
    DOMAINS,

    // Колонка profiles.domain — як _estCol: true, поки сервер не сказав інакше.
    _domainCol: true,

    _noDomainCol() {
      this._domainCol = false;
      console.info("profiles: колонки domain ще немає — сферу тримаємо на пристрої, потрібна міграція з README");
    },

    getDomain() { return readDomain(); },

    /** Зберегти сферу: одразу на пристрої, для акаунта — ще й у профіль. */
    async setDomain(d) {
      if (!DOMAINS.includes(d)) return false;
      writeDomain(d);
      if (mode !== "supabase" || !sb || !user || !this._domainCol) return false;
      const { error } = await sb.from("profiles").upsert({ id: user.id, domain: d }, { onConflict: "id" });
      if (!error) return true;
      if (this._missingCol(error)) this._noDomainCol();
      else console.warn("domain upsert", error);
      return false;
    },

    /** Після входу: сервер виграє. Якщо в профілі сфери ще немає, а на пристрої
        її обрали (гостем до реєстрації) — переносимо її нагору, як рівень. */
    async syncDomain() {
      if (mode !== "supabase" || !sb || !user || !this._domainCol) return readDomain();
      const { data, error } = await sb.from("profiles").select("domain").eq("id", user.id).maybeSingle();
      if (error) {
        if (this._missingCol(error)) this._noDomainCol();
        else console.warn("domain select", error);
        return readDomain();
      }
      // select повертає лише наявні колонки: немає ключа — немає колонки
      if (data && !("domain" in data)) { this._noDomainCol(); return readDomain(); }
      const srv = data && DOMAINS.includes(data.domain) ? data.domain : null;
      if (srv) writeDomain(srv);
      else if (readDomain() !== DOMAIN_DEFAULT) await this.setDomain(readDomain());
      return readDomain();
    },

    /** Вихід з акаунта: сфера лежить у профілі, тож кеш на пристрої прибираємо,
        щоб наступна людина не отримала чужу. Без колонки сфера живе лише тут —
        тоді лишаємо. */
    forgetDomain() {
      if (this._domainCol) writeDomain(DOMAIN_DEFAULT);
    }
  });

  /* ---------- пуші-нагадування (етап 2) ----------
     Таблиця push_subscriptions: один рядок на браузер (endpoint), RLS — лише свої.
     Працює тільки з акаунтом: сервер шле пуш користувачеві, а не браузеру гостя.
     Поки міграцію з README не виконано, таблиці немає — тоді _pushTable = false
     і пуші мовчки вимикаються, без повторних запитів.
     nivo.push — на пристрої: який endpoint увімкнено і для якого акаунта; щоб
     не питати сервер під час кожного рендера головної.
     nivo.push_summary:<id> — останнє зведення цілі, вже відправлене на сервер. */
  const LS_PUSH = "nivo.push";
  const LS_PUSH_SUMMARY = "nivo.push_summary:";

  function pushReady() { return mode === "supabase" && sb && user && Store._pushTable; }
  function pushTableError(error) {
    const s = ((error && (error.message || error.details || "")) + "").toLowerCase();
    if (error && (error.code === "42P01" || error.code === "PGRST205" || s.includes("push_subscriptions"))) {
      Store._pushTable = false;
      console.warn("push_subscriptions: таблиці ще немає — пуші вимкнено, потрібна міграція з README");
      return true;
    }
    return false;
  }

  Object.assign(Store, {
    _pushTable: true,

    // { endpoint, user } — увімкнені на цьому пристрої пуші, або null
    getPushLocal() {
      const p = readJSON(LS_PUSH, null);
      return p && typeof p.endpoint === "string" && user && p.user === user.id ? p : null;
    },
    setPushLocal(endpoint) {
      try {
        if (endpoint && user) localStorage.setItem(LS_PUSH, JSON.stringify({ endpoint, user: user.id }));
        else localStorage.removeItem(LS_PUSH);
      } catch {}
    },

    // Рядок підписки цього браузера, якщо він належить поточному акаунту
    async getPushSubscription(endpoint) {
      if (!pushReady() || !endpoint) return null;
      const { data, error } = await sb.from("push_subscriptions")
        .select("endpoint,days,time_local,tz").eq("endpoint", endpoint).maybeSingle();
      if (error) { if (!pushTableError(error)) console.warn("push select", error); return null; }
      return data || null;
    },

    // sub — результат PushSubscription.toJSON(); sched — { days, time, tz }
    async savePushSubscription(sub, sched) {
      if (!pushReady()) return { ok: false, error: "unavailable" };
      const row = {
        user_id: user.id,
        endpoint: sub.endpoint,
        p256dh: sub.keys && sub.keys.p256dh,
        auth: sub.keys && sub.keys.auth,
        days: sched.days,
        time_local: sched.time,
        tz: sched.tz
      };
      const put = () => sb.from("push_subscriptions").upsert(row, { onConflict: "endpoint" });
      let { error } = await put();
      // Цей браузер раніше підписав інший акаунт: звільняємо endpoint і пишемо ще раз
      if (error && (error.code === "42501" || /row-level security/i.test(error.message || ""))) {
        const rel = await sb.rpc("push_release_endpoint", { p_endpoint: sub.endpoint });
        if (!rel.error) ({ error } = await put());
      }
      if (error) {
        if (!pushTableError(error)) console.warn("push upsert", error);
        return { ok: false, error: Store._pushTable ? "save" : "unavailable" };
      }
      this.setPushLocal(sub.endpoint);
      try { localStorage.removeItem(LS_PUSH_SUMMARY + user.id); } catch {}   // нове зведення — з наступним рендером
      return { ok: true };
    },

    async updatePushSchedule(endpoint, sched) {
      if (!pushReady() || !endpoint) return false;
      const { error } = await sb.from("push_subscriptions")
        .update({ days: sched.days, time_local: sched.time, tz: sched.tz })
        .eq("endpoint", endpoint);
      if (error) { if (!pushTableError(error)) console.warn("push update", error); return false; }
      return true;
    },

    async deletePushSubscription(endpoint) {
      this.setPushLocal(null);
      if (!pushReady() || !endpoint) return false;
      const { error } = await sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
      if (error) { if (!pushTableError(error)) console.warn("push delete", error); return false; }
      return true;
    },

    /* Зведення для тексту пуша: { streak_days, streak_through, goal_met_on }.
       Пишемо в усі підписки акаунта (ціль могли виконати на іншому пристрої) і лише
       тоді, коли воно змінилося. Без увімкнених пушів на цьому пристрої не пишемо. */
    async syncPushSummary(summary) {
      if (!pushReady() || !this.getPushLocal()) return;
      const json = JSON.stringify(summary);
      const key = LS_PUSH_SUMMARY + user.id;
      try { if (localStorage.getItem(key) === json) return; } catch {}
      const { error } = await sb.from("push_subscriptions").update(summary).eq("user_id", user.id);
      if (error) { if (!pushTableError(error)) console.warn("push summary", error); return; }
      try { localStorage.setItem(key, json); } catch {}
    }
  });

  window.Store = Store;
})();
