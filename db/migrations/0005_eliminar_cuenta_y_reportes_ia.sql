-- Requisitos de Google Play (18-12-2026):
--   1) Eliminar la cuenta desde la app y desde una página web pública.
--   2) Reportar respuestas generadas por IA (conversación y actividades).

-- 1) Eliminación de cuenta. Al pedirla, la cuenta se cierra enseguida (sin sesiones, correo liberado,
--    contraseña inutilizable) y un trabajo 'purge_account' borra archivos y filas; al final se borra
--    la fila de la cuenta y todo lo que cuelga de ella (on delete cascade).
alter table accounts add column if not exists deleted_at timestamptz;

alter table jobs drop constraint if exists jobs_kind_check;
alter table jobs add constraint jobs_kind_check check (kind in ('import', 'translate', 'purge', 'purge_account'));

-- 2) Reportes de respuestas de IA. Se guarda una copia de la respuesta para poder revisarla;
--    la copia se borra si se elimina el libro o la cuenta, y el reporte queda anónimo
--    (solo motivo, tipo y fecha) para estadísticas de calidad.
create table if not exists ai_reports (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid references accounts(id) on delete set null,
  book_id       uuid references books(id) on delete set null,
  target_kind   text not null check (target_kind in ('chat_message', 'activity')),
  message_id    uuid references messages(id) on delete set null,
  activity_id   uuid references activities(id) on delete set null,
  reason        text not null check (reason in ('offensive', 'dangerous', 'sexual', 'incorrect', 'spoiler', 'other')),
  note          text,
  content       text,
  provider      text,
  status        text not null default 'open' check (status in ('open', 'reviewed')),
  created_at    timestamptz not null default now()
);
-- Un reporte por cuenta y elemento: reportar otra vez actualiza el motivo.
create unique index if not exists ai_reports_message_uq on ai_reports(account_id, message_id) where message_id is not null;
create unique index if not exists ai_reports_activity_uq on ai_reports(account_id, activity_id) where activity_id is not null;
create index if not exists ai_reports_status_idx on ai_reports(status, created_at);

-- Igual que 0002: sin acceso por la API de datos de Supabase.
alter table ai_reports enable row level security;
