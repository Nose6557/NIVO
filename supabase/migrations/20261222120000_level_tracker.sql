-- Лічильники трекера рівня в профілі: { v, est, source, up, down, seen }.
-- Без колонки все працює, лічильники лишаються в браузері (store.js).
alter table public.profiles add column if not exists level_tracker jsonb;
