-- Нагадування, етап 2: веб-пуші.
-- Виконує власник руками в Supabase → SQL Editor (див. README, розділ «Пуші»).
-- Скрипт можна запускати повторно: усе через if not exists / or replace / unschedule.
--
-- ПЕРЕД ЦИМ у тому ж SQL Editor один раз покласти у Vault секрети (у файлі їх немає
-- і бути не повинно): nivo_cron_secret (випадковий рядок), а також — якщо не задавати
-- секрети функції — nivo_vapid_public, nivo_vapid_private, nivo_vapid_subject:
--   select vault.create_secret('<значення>', '<назва>');

-- 1. Підписки ---------------------------------------------------------------
-- Один рядок = один браузер (endpoint від push-сервісу). Розклад — локальний час
-- і IANA-зона: функція сама рахує, коли в людини «19:00 у вівторок».
-- streak_days / streak_through / goal_met_on — крихітне зведення, яке застосунок
-- оновлює, коли його відкривають (денна ціль живе в localStorage). Нічого, крім
-- цих трьох чисел-дат, про навчання сюди не потрапляє.
create table if not exists public.push_subscriptions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  endpoint       text not null unique,
  p256dh         text not null,
  auth           text not null,
  days           text[] not null default '{MO,TU,WE,TH,FR}',
  time_local     text not null default '19:00',
  tz             text not null default 'Europe/Kyiv',
  last_sent_on   date,
  streak_days    int  not null default 0,
  streak_through date,
  goal_met_on    date,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint push_days_valid check (days <@ array['MO','TU','WE','TH','FR','SA','SU']::text[]),
  constraint push_time_valid check (time_local ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- updated_at ставить база, а не клієнт
create or replace function public.push_subscriptions_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists push_subscriptions_touch on public.push_subscriptions;
create trigger push_subscriptions_touch
  before update on public.push_subscriptions
  for each row execute function public.push_subscriptions_touch();

-- 2. RLS: кожен керує лише своїми рядками. Функція ходить service-ключем і RLS обходить.
alter table public.push_subscriptions enable row level security;

drop policy if exists "push: select own" on public.push_subscriptions;
drop policy if exists "push: insert own" on public.push_subscriptions;
drop policy if exists "push: update own" on public.push_subscriptions;
drop policy if exists "push: delete own" on public.push_subscriptions;

create policy "push: select own" on public.push_subscriptions
  for select to authenticated using (auth.uid() = user_id);
create policy "push: insert own" on public.push_subscriptions
  for insert to authenticated with check (auth.uid() = user_id);
create policy "push: update own" on public.push_subscriptions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "push: delete own" on public.push_subscriptions
  for delete to authenticated using (auth.uid() = user_id);

-- Один браузер, два акаунти: endpoint той самий, а рядок належить попередньому
-- користувачеві — RLS не дасть його перезаписати. Хто знає endpoint, той і володіє
-- цим браузером (адреса push-сервісу — фактично секрет), тож дозволяємо звільнити
-- чужий рядок з цим endpoint, щоб записати свій.
create or replace function public.push_release_endpoint(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_subscriptions
  where endpoint = p_endpoint and user_id <> auth.uid();
$$;

revoke all on function public.push_release_endpoint(text) from public, anon;
grant execute on function public.push_release_endpoint(text) to authenticated;

-- 2б. Налаштування функції з Vault ---------------------------------------------
-- Edge Function бере VAPID-ключі й секрет cron із секретів функції, а чого там немає —
-- звідси. Так усе вмикається одним SQL, без `supabase secrets set`. Викликати може
-- лише service_role (сама функція); anon і authenticated — ні.
create or replace function public.nivo_push_config()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets
  where name in ('nivo_cron_secret', 'nivo_vapid_public', 'nivo_vapid_private', 'nivo_vapid_subject');
$$;

revoke all on function public.nivo_push_config() from public, anon, authenticated;
grant execute on function public.nivo_push_config() to service_role;

-- 3. Розклад: кожні 15 хвилин викликати Edge Function send-reminders -------------
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Повторний запуск скрипта не плодить задачі
select cron.unschedule(jobid) from cron.job where jobname = 'nivo-send-reminders';

select cron.schedule(
  'nivo-send-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://owdjnqqpvxybcgzjhznk.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'nivo_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) as request_id;
  $$
);
