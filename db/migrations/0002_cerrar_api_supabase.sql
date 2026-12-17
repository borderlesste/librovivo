-- Libro Vivo solo accede a la base desde su servidor (rol postgres, que omite RLS como dueño de las tablas).
-- En Supabase, el esquema public se expone por la API de datos a los roles anon y authenticated:
-- con la clave publicable cualquiera podría leer o escribir tablas sin RLS. Esta migración lo cierra:
--   1) RLS activado en todas las tablas de public (sin políticas = sin acceso por la API);
--   2) se revocan los permisos de anon y authenticated, también para objetos futuros.
-- En un Postgres local sin esos roles, solo activa RLS (no cambia nada para el servidor).

do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;

  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all tables in schema public from anon, authenticated';
    execute 'revoke all on all sequences in schema public from anon, authenticated';
    execute 'revoke all on all functions in schema public from anon, authenticated';
    execute 'alter default privileges in schema public revoke all on tables from anon, authenticated';
    execute 'alter default privileges in schema public revoke all on sequences from anon, authenticated';
    execute 'alter default privileges in schema public revoke all on functions from anon, authenticated';
  end if;
end
$$;
