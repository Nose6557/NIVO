// Публічні ключі Supabase. Publishable-ключ призначений для клієнтського коду —
// доступ до даних обмежують політики RLS у самій базі.
// Ніколи не додавай сюди sb_secret_... ключ.
window.NIVO_CONFIG = {
  SUPABASE_URL: "https://owdjnqqpvxybcgzjhznk.supabase.co",
  SUPABASE_KEY: "sb_publishable_iFqk0V8JLr8Jzds6pZLEug_Shrzw2bP",
  // Публічний VAPID-ключ для пушів-нагадувань (README → «Пуші»). Публічний за
  // визначенням; приватний живе лише в секретах Edge Function. Порожньо — пушів
  // в інтерфейсі немає, лишається тільки .ics.
  VAPID_PUBLIC_KEY: "BI3SE515q1loELk-a_GABZtCQgs8Q1cHHfPVGWlyj1reHmYHZ7xqu3V3T7kwB_dvbPE7ChMa5uqBBoxjsSZU4CY"
};
