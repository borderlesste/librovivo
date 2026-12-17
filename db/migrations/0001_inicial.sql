-- Libro Vivo — esquema inicial (MVP v1.3, gratis con anuncios).
-- Todas las tablas con datos de usuario llevan account_id y toda consulta del
-- servidor filtra por él. No hay índices ni cachés compartidos entre cuentas.

create table accounts (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique,
  password_hash text not null,
  ui_locale     text not null default 'es' check (ui_locale in ('es', 'pt-BR')),
  -- Decisión de privacidad para anuncios. 'unknown' = no se solicitan anuncios.
  ad_privacy    text not null default 'unknown'
                check (ad_privacy in ('unknown', 'non_personalized', 'declined')),
  -- Revisión de audiencia: si la cuenta declara ser menor no se piden anuncios.
  audience      text not null default 'unknown' check (audience in ('unknown', 'adult', 'minor')),
  created_at    timestamptz not null default now()
);

create table sessions (
  token_hash  text primary key,
  account_id  uuid not null references accounts(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index sessions_account_idx on sessions(account_id);

-- Categorías: las de sistema tienen account_id nulo y system_key; las privadas
-- pertenecen a una sola cuenta.
create table categories (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid references accounts(id) on delete cascade,
  system_key  text unique,
  name        text not null,
  created_at  timestamptz not null default now(),
  check ((account_id is null) = (system_key is not null))
);
create unique index categories_private_name_uq on categories(account_id, lower(name)) where account_id is not null;

insert into categories (system_key, name) values
  ('ficcion', 'Ficción'),
  ('educacion', 'Educación'),
  ('tecnologia', 'Tecnología'),
  ('negocios', 'Negocios'),
  ('historia', 'Historia'),
  ('desarrollo-personal', 'Desarrollo personal');

create table books (
  id                  uuid primary key default gen_random_uuid(),
  account_id          uuid not null references accounts(id) on delete cascade,
  status              text not null default 'preparing' check (status in ('preparing', 'ready', 'failed')),
  title               text,
  author              text,
  language            text,
  language_source     text check (language_source in ('epub', 'detected', 'user')),
  subjects            text[] not null default '{}',
  category_id         uuid references categories(id) on delete set null,
  category_manual     boolean not null default false,
  is_sample           boolean not null default false,
  sample_key          text,
  upload_key          text not null,
  file_key            text,
  file_sha256         text,
  file_bytes          integer,
  cover_key           text,
  cover_mime          text,
  total_chars         integer not null default 0,
  error_code          text,
  error_message       text,
  rights_confirmed_at timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  last_opened_at      timestamptz,
  finished_at         timestamptz,
  deleted_at          timestamptz,
  purge_status        text check (purge_status in ('pending', 'done')),
  purged_at           timestamptz,
  unique (account_id, upload_key)
);
create index books_account_idx on books(account_id) where deleted_at is null;

create table chapters (
  book_id       uuid not null references books(id) on delete cascade,
  idx           integer not null,
  title         text not null,
  start_offset  integer not null,
  end_offset    integer not null,
  primary key (book_id, idx)
);

create table passages (
  id            uuid primary key default gen_random_uuid(),
  book_id       uuid not null references books(id) on delete cascade,
  chapter_idx   integer not null,
  idx           integer not null,
  anchor        text not null,
  kind          text not null check (kind in ('h', 'p', 'li', 'quote')),
  text          text not null,
  start_offset  integer not null,
  end_offset    integer not null,
  tsv           tsvector generated always as (to_tsvector('simple', text)) stored,
  unique (book_id, idx),
  unique (book_id, anchor)
);
create index passages_tsv_idx on passages using gin (tsv);
create index passages_book_chapter_idx on passages (book_id, chapter_idx, idx);

-- Cola de trabajos (importación, traducción, purga). Idempotente por clave.
create table jobs (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('import', 'translate', 'purge')),
  account_id       uuid not null,
  book_id          uuid,
  payload          jsonb not null default '{}',
  status           text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'cancelled')),
  attempts         integer not null default 0,
  max_attempts     integer not null default 5,
  run_after        timestamptz not null default now(),
  locked_at        timestamptz,
  last_error       text,
  idempotency_key  text not null unique,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index jobs_pick_idx on jobs (status, run_after);

-- Posición de reanudación e intervalos confirmados (en caracteres del texto original).
create table reading_state (
  book_id        uuid primary key references books(id) on delete cascade,
  account_id     uuid not null references accounts(id) on delete cascade,
  resume_anchor  text,
  resume_offset  integer not null default 0,
  intervals      jsonb not null default '[]',
  read_chars     integer not null default 0,
  reached_end    boolean not null default false,
  view_lang      text,
  updated_at     timestamptz not null default now()
);

create table conversations (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references accounts(id) on delete cascade,
  book_id           uuid not null references books(id) on delete cascade,
  spoilers_allowed  boolean not null default false,
  created_at        timestamptz not null default now(),
  unique (book_id)
);

create table messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references conversations(id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null,
  lang             text,
  -- 'safe' = solo material habilitado; 'unrestricted' = se generó con spoilers permitidos.
  scope            text not null default 'safe' check (scope in ('safe', 'unrestricted')),
  status           text not null default 'ok' check (status in ('ok', 'abstained', 'error', 'unavailable')),
  via_voice        boolean not null default false,
  request_key      text,
  created_at       timestamptz not null default now()
);
create unique index messages_request_key_uq on messages(conversation_id, request_key) where request_key is not null;

create table citations (
  message_id  uuid not null references messages(id) on delete cascade,
  passage_id  uuid not null references passages(id) on delete cascade,
  ord         integer not null,
  primary key (message_id, passage_id)
);

create table activities (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references accounts(id) on delete cascade,
  book_id      uuid not null references books(id) on delete cascade,
  chapter_idx  integer not null,
  status       text not null check (status in ('ready', 'unavailable')),
  questions    jsonb not null default '[]',
  lang         text,
  counted      boolean not null default false,
  skipped      boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (book_id, chapter_idx)
);

create table activity_answers (
  activity_id  uuid not null references activities(id) on delete cascade,
  question_id  text not null,
  choice       integer not null,
  correct      boolean not null,
  created_at   timestamptz not null default now(),
  primary key (activity_id, question_id)
);

create table translations (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references accounts(id) on delete cascade,
  book_id           uuid not null references books(id) on delete cascade,
  book_fingerprint  text not null,
  chapter_idx       integer not null,
  source_lang       text not null,
  target_lang       text not null,
  version           text not null,
  range_start_idx   integer not null,
  range_end_idx     integer not null,
  status            text not null check (status in ('queued', 'running', 'available', 'partial', 'error', 'cancelled')),
  words_planned     integer not null,
  words_used        integer not null default 0,
  reservation_id    uuid,
  error_message     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index translations_key_uq on translations
  (account_id, book_fingerprint, chapter_idx, target_lang, version, range_start_idx, range_end_idx)
  where status <> 'cancelled';

create table passage_translations (
  translation_id  uuid not null references translations(id) on delete cascade,
  passage_id      uuid not null references passages(id) on delete cascade,
  text            text,
  status          text not null check (status in ('ok', 'failed')),
  primary key (translation_id, passage_id)
);

create table glossary_entries (
  account_id   uuid not null references accounts(id) on delete cascade,
  book_id      uuid not null references books(id) on delete cascade,
  target_lang  text not null,
  source_term  text not null,
  target_term  text not null,
  primary key (book_id, target_lang, source_term)
);

create table translation_reports (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references accounts(id) on delete cascade,
  translation_id  uuid not null references translations(id) on delete cascade,
  passage_id      uuid not null references passages(id) on delete cascade,
  reason          text not null,
  created_at      timestamptz not null default now()
);

-- Cuotas mensuales (UTC). used + reserved <= límite, siempre en una sola sentencia.
create table quota_usage (
  account_id  uuid not null references accounts(id) on delete cascade,
  period      text not null,
  resource    text not null,
  used        integer not null default 0 check (used >= 0),
  reserved    integer not null default 0 check (reserved >= 0),
  primary key (account_id, period, resource)
);

create table quota_reservations (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references accounts(id) on delete cascade,
  period      text not null,
  resource    text not null,
  amount      integer not null check (amount > 0),
  settled     integer,
  status      text not null check (status in ('reserved', 'settled', 'released')),
  idem_key    text not null unique,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Métricas agregadas: nunca títulos, textos, preguntas, respuestas ni audio.
create table metrics (
  id          bigserial primary key,
  name        text not null,
  value       double precision not null default 1,
  tags        jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index metrics_name_time_idx on metrics(name, created_at);
