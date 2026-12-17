# Libro Vivo con Supabase (base de datos y Storage)

Proyecto: `vtpxvmbpwmzllwqxctzp`. Libro Vivo usa Supabase como **Postgres administrado** y como **almacenamiento privado compatible con S3**. El acceso de usuarios sigue siendo el propio de la app (correo y contraseña, sesiones en Postgres), así que **no** se usan `@supabase/server`, `supabase-js`, la clave publicable, la clave secreta ni el JWKS. Esas variables `SUPABASE_*` pueden quedarse en `.env`, pero la app no las lee; la clave secreta da acceso total al proyecto, así que si no la usas es mejor no guardarla.

Documentación consultada el 17-12-2026: [conectarse a Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres), [S3 en Storage](https://supabase.com/docs/guides/storage/s3/authentication), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

## 1. Base de datos

1. En el panel: **Connect → Session pooler** (IPv4, recomendado para un servidor y un trabajador de larga duración). Copia la URI: `postgres://postgres.vtpxvmbpwmzllwqxctzp:[TU-CONTRASEÑA]@aws-…pooler.supabase.com:5432/postgres` y pon tu contraseña de la base (si tiene `@ # / ?`, codifícalos: `@` → `%40`). No uses el *transaction pooler* (6543): está pensado para funciones serverless.
2. **Certificado SSL:** **Database settings → SSL Configuration → Download certificate**. Guárdalo como `certs/prod-ca-2021.crt`. Con `DATABASE_SSL_ROOT_CERT=certs/prod-ca-2021.crt` la conexión se cifra **y** se verifica el servidor. Sin certificado, la app no se conecta a Supabase (no hay modo «cifrar sin verificar»).
3. `DATABASE_POOL_MAX=5`: web y trabajador abren cada uno su pool; 5 + 5 queda dentro del pooler compartido.
4. `pnpm db:migrate` crea las tablas en Supabase.

### Seguridad: la API de datos queda cerrada

Supabase expone el esquema `public` por su API de datos a los roles `anon` y `authenticated` (los de la clave publicable). Libro Vivo no usa esa API: solo su servidor habla con la base. La migración `0002_cerrar_api_supabase.sql` activa RLS en todas las tablas sin políticas y revoca los permisos de `anon` y `authenticated` (también para objetos futuros). Además, cada `pnpm db:migrate` vuelve a cerrar cualquier tabla que una migración nueva deje abierta. El servidor se conecta como `postgres`, dueño de las tablas, y sigue funcionando igual.

### Pruebas

`TEST_DATABASE_URL` **debe** seguir siendo un Postgres local (por ejemplo, `docker compose up -d`): las pruebas borran el esquema en cada ejecución y se niegan a correr contra un host remoto.

## 2. Storage (archivos EPUB y portadas)

1. **Storage → New bucket**: nombre `libro-vivo-privado`, **Public bucket desactivado** (privado).
2. **Storage → S3 Configuration** (en la configuración de Storage): copia el *endpoint* (`https://vtpxvmbpwmzllwqxctzp.storage.supabase.co/storage/v1/s3`) y la **región**, y crea un **Access key** (ID y secreto). Estas claves omiten RLS y dan acceso a todos los buckets: van solo en el `.env` del servidor.
3. En `.env`: `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET=libro-vivo-privado`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE=true`.

Los archivos se guardan bajo `accounts/<cuenta>/books/<libro>/…` y solo los sirve el servidor tras comprobar la titularidad; nunca hay enlaces públicos.

## 3. Comprobar todo

```powershell
pnpm db:migrate
pnpm infra:verificar
```

`infra:verificar` comprueba la conexión (y que el SSL esté verificado), las migraciones, que ninguna tabla esté expuesta a `anon`/`authenticated`, y escribe, lee y borra un archivo de prueba en el bucket. No imprime contraseñas ni claves.

## Qué no se validó desde aquí

El proyecto `vtpxvmbpwmzllwqxctzp` no está en la cuenta de Supabase conectada a esta sesión, así que no pude inspeccionarlo ni ejecutar sus *advisors*. El código se probó con Postgres 16 local (simulando los roles `anon`/`authenticated` de Supabase) y con un servidor S3 simulado; la prueba real es `pnpm infra:verificar` con tus datos.
