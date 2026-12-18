-- Sección 8 revisada (17-12-2026): consentimiento por cuenta antes de enviar fragmentos de libros propios a FreeAI.
alter table accounts add column if not exists ai_consent_at timestamptz;
alter table accounts add column if not exists ai_consent_version text;
alter table accounts add column if not exists ai_consent_age_confirmed boolean not null default false;
