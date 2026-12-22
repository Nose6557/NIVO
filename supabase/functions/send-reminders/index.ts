// send-reminders — розсилає пуші-нагадування NIVO.
//
// Викликає pg_cron кожні 15 хвилин (див. supabase/migrations/*_push_reminders.sql).
// Розгортається з --no-verify-jwt: cron приходить не з JWT користувача, а з власним
// секретом у заголовку x-cron-secret (функціональний секрет CRON_SECRET, у базі — Vault).
// Без правильного секрету функція відповідає 401 і нічого не робить.
//
// Налаштування — з секретів функції (supabase secrets set …):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:… або https://…), CRON_SECRET.
// Якщо їх немає — з Vault через RPC public.nivo_push_config() (лише service_role):
//   nivo_vapid_public, nivo_vapid_private, nivo_vapid_subject, nivo_cron_secret.
// Так усе налаштовується одним SQL, без секретів функції. Секрети функції, якщо задані, мають пріоритет.
// SUPABASE_URL і ключ доступу до бази Supabase підставляє сам.
//
// Що робить один запуск:
// 1. Бере всі підписки й для кожної рахує локальний час у її зоні (tz).
// 2. Підписка «настала», якщо обраний час потрапляє у вікно
//    [час; час + 60 хв) у обраний день тижня і сьогодні (за локальною датою) ще не слали.
//    Вікно рахується і через північ: 23:55 надішле запуск о 00:00 наступного дня,
//    але день тижня й дата — від 23:55.
// 3. Спершу «застовплює» день (last_sent_on), потім шле — два паралельні запуски
//    не надішлють двічі. Не вдалося надіслати — день звільняємо,
//    і наступний запуск у межах вікна спробує ще раз. Так само вікно в 4 запуски
//    перекриває запуск, що не відбувся (503 від шлюзу).
// 4. 404 / 410 від push-сервісу — підписка мертва, рядок видаляємо.

import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const WINDOW_MIN = 60;
const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"]; // індекс = getUTCDay()

type Sub = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  days: string[] | null;
  time_local: string;
  tz: string;
  last_sent_on: string | null;
  streak_days: number | null;
  streak_through: string | null;
  goal_met_on: string | null;
};

function env(name: string): string {
  return Deno.env.get(name) ?? "";
}

// Ключ до бази з правами service role. Нові проєкти дають SUPABASE_SECRET_KEYS
// (JSON з іменованими sb_secret_… ключами), старі — SUPABASE_SERVICE_ROLE_KEY.
function serviceKey(): string {
  try {
    const keys = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}");
    if (keys && typeof keys.default === "string" && keys.default) return keys.default;
  } catch { /* немає або не JSON — пробуємо старий ключ */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

// Порівняння секретів без раннього виходу на першій відмінності
function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Локальні дата ("YYYY-MM-DD") і хвилини від півночі в зоні tz. null — зона невідома.
function localNow(now: Date, tz: string): { date: string; minutes: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const date = `${get("year")}-${get("month")}-${get("day")}`;
    const minutes = Number(get("hour")) * 60 + Number(get("minute"));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(minutes)) return null;
    return { date, minutes };
  } catch {
    return null;
  }
}

// Календарна арифметика над "YYYY-MM-DD" без годинникових зон
function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dayCode = (date: string) => DAY_CODES[new Date(date + "T00:00:00Z").getUTCDay()];

// Дата, «за яку» слати зараз, або null. Дивимось сьогоднішній і вчорашній
// (для вікна через північ) обраний час.
function dueDate(sub: Sub, now: Date): string | null {
  const m = /^(\d{2}):(\d{2})$/.exec(sub.time_local || "");
  if (!m) return null;
  const sched = Number(m[1]) * 60 + Number(m[2]);
  const loc = localNow(now, sub.tz);
  if (!loc) return null;
  for (const back of [0, 1]) {
    const diff = loc.minutes + back * 1440 - sched;
    if (diff < 0 || diff >= WINDOW_MIN) continue;
    const date = addDays(loc.date, -back);
    if (!(sub.days || []).includes(dayCode(date))) return null;
    if (sub.last_sent_on === date) return null;
    return date;
  }
  return null;
}

// Українські форми множини: 1 тема, 2 теми, 5 тем
function plural(n: number, one: string, few: string, many: string): string {
  const d10 = n % 10, d100 = n % 100;
  if (d10 === 1 && d100 !== 11) return one;
  if (d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14)) return few;
  return many;
}

// Текст пуша. null — сьогодні не турбуємо (ціль уже виконано).
function buildBody(sub: Sub, date: string, due: number): string | null {
  if (sub.goal_met_on === date) return null;
  const streak = sub.streak_days ?? 0;
  // Ланцюг живий, якщо закінчився вчора: сьогодні ціль ще не виконано
  const atRisk = streak >= 2 && sub.streak_through === addDays(date, -1);
  const dueText = due > 0 ? `${due} ${plural(due, "тема", "теми", "тем")} на повторення` : "";
  if (atRisk) {
    const s = `Не загуби ${streak} ${plural(streak, "день", "дні", "днів")} поспіль`;
    return dueText ? `${s} · ${dueText}` : `${s} — 10 хвилин, і ціль на сьогодні виконано`;
  }
  if (dueText) return `${dueText} — 10 хвилин англійської?`;
  return "10 хвилин англійської — почнемо?";
}

type Cfg = { cron: string; vapidPublic: string; vapidPrivate: string; vapidSubject: string };
let cfgCache: Cfg | null = null;

// Секрети функції мають пріоритет; чого бракує — беремо з Vault (кешуємо на час життя інстансу)
// deno-lint-ignore no-explicit-any
async function loadCfg(db: any): Promise<Cfg> {
  if (cfgCache) return cfgCache;
  const cfg: Cfg = {
    cron: env("CRON_SECRET"),
    vapidPublic: env("VAPID_PUBLIC_KEY"),
    vapidPrivate: env("VAPID_PRIVATE_KEY"),
    vapidSubject: env("VAPID_SUBJECT"),
  };
  if (!cfg.cron || !cfg.vapidPublic || !cfg.vapidPrivate || !cfg.vapidSubject) {
    const { data, error } = await db.rpc("nivo_push_config");
    if (error) console.error("nivo_push_config", error.message);
    const v = (data ?? {}) as Record<string, string>;
    cfg.cron ||= v.nivo_cron_secret ?? "";
    cfg.vapidPublic ||= v.nivo_vapid_public ?? "";
    cfg.vapidPrivate ||= v.nivo_vapid_private ?? "";
    cfg.vapidSubject ||= v.nivo_vapid_subject ?? "";
  }
  if (cfg.cron && cfg.vapidPublic && cfg.vapidPrivate && cfg.vapidSubject) cfgCache = cfg;
  return cfg;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

  const key = serviceKey();
  if (!env("SUPABASE_URL") || !key) {
    return Response.json({ error: "Не налаштовано: ключ бази" }, { status: 500 });
  }
  const db = createClient(env("SUPABASE_URL"), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const cfg = await loadCfg(db);

  if (!sameSecret(req.headers.get("x-cron-secret") ?? "", cfg.cron)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!cfg.vapidPublic || !cfg.vapidPrivate || !cfg.vapidSubject) {
    return Response.json({ error: "Не налаштовано: VAPID_*" }, { status: 500 });
  }
  webpush.setVapidDetails(cfg.vapidSubject, cfg.vapidPublic, cfg.vapidPrivate);

  // Для перевірки вручну: { "dry_run": true } — нічого не шле й не пише,
  // лише показує, кому що пішло б зараз.
  let dryRun = false;
  try {
    const body = await req.json();
    dryRun = body?.dry_run === true;
  } catch { /* порожнє тіло */ }

  const { data, error } = await db.from("push_subscriptions").select(
    "id,user_id,endpoint,p256dh,auth,days,time_local,tz,last_sent_on,streak_days,streak_through,goal_met_on",
  );
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const now = new Date();
  const stats = { total: (data || []).length, due: 0, sent: 0, skipped: 0, removed: 0, failed: 0 };
  const preview: { id: string; body: string | null }[] = [];

  for (const sub of (data || []) as Sub[]) {
    const date = dueDate(sub, now);
    if (!date) continue;
    stats.due++;

    // Скільки тем чекають на повторення (графік 1 / 3 / 7 / 21 день у weak_items).
    // Немає колонки next_review (міграцію не виконано) — просто без цієї частини.
    let due = 0;
    const r = await db.from("weak_items")
      .select("item_key", { count: "exact", head: true })
      .eq("user_id", sub.user_id)
      .lte("next_review", now.toISOString());
    if (!r.error && typeof r.count === "number") due = r.count;

    const body = buildBody(sub, date, due);
    if (dryRun) { preview.push({ id: sub.id, body }); continue; }

    // Застовпити день: оновлюємо, лише якщо last_sent_on досі старий
    let claim = db.from("push_subscriptions").update({ last_sent_on: date }).eq("id", sub.id);
    claim = sub.last_sent_on === null ? claim.is("last_sent_on", null) : claim.eq("last_sent_on", sub.last_sent_on);
    const claimed = await claim.select("id");
    if (claimed.error || !claimed.data || !claimed.data.length) continue;   // інший запуск уже взяв

    if (body === null) { stats.skipped++; continue; }

    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: "NIVO", body, tag: "nivo-reminder" }),
        { TTL: 4 * 60 * 60, urgency: "normal" },
      );
      stats.sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        await db.from("push_subscriptions").delete().eq("id", sub.id);
        stats.removed++;
      } else {
        stats.failed++;
        console.warn("push failed", sub.id, code, (e as Error).message, (e as { body?: string }).body ?? "");
        const back = await db.from("push_subscriptions").update({ last_sent_on: sub.last_sent_on })
          .eq("id", sub.id).eq("last_sent_on", date);
        if (back.error) console.error("release claim", back.error.message);
      }
    }
  }

  return Response.json(dryRun ? { ...stats, dry_run: true, preview } : stats);
});
