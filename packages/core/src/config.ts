import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Carga el .env de la raíz del monorepo (donde está pnpm-workspace.yaml) para scripts de consola y el trabajador.
 * Las variables ya definidas en el entorno tienen prioridad. Next.js lo carga desde next.config.ts.
 */
/** Raíz del monorepo (donde está pnpm-workspace.yaml); web y trabajador resuelven rutas relativas desde aquí. */
export function repoRoot(start = process.cwd()): string {
  let dir = path.resolve(start);
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(start);
}

export function loadRootEnv(start = process.cwd()): string | null {
  let dir = path.resolve(start);
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) {
      const file = path.join(dir, ".env");
      if (existsSync(file)) {
        process.loadEnvFile(file);
        return file;
      }
      return null;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const bool = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

const int = (def: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? def : Number.parseInt(v, 10)))
    .pipe(z.number().int().nonnegative());

const schema = z.object({
  DATABASE_URL: z.string().default("postgres://postgres@localhost:5432/librovivo"),
  // Conexiones máximas por proceso (web y trabajador abren su propio pool). Con el pooler de Supabase, usa 5.
  DATABASE_POOL_MAX: int(10),
  // Certificado raíz del servidor (Supabase: Database settings → SSL Configuration → Download certificate).
  // Con él la conexión se cifra Y se verifica (equivale a sslmode=verify-full).
  DATABASE_SSL_ROOT_CERT: z.string().optional().default(""),
  APP_BASE_URL: z.string().default("http://localhost:3000"),

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default(".data/storage"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default("libro-vivo-privado"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: bool,

  // IA de texto: 'mock' simula solo con los EPUB ficticios; 'freeai' usa el adaptador servidor.
  AI_TEXT_PROVIDER: z.enum(["mock", "freeai"]).default("mock"),
  // Interruptor de servidor: libros reales de usuarios hacia un proveedor externo. Desactivado por defecto (sección 8).
  AI_REAL_BOOKS_ENABLED: bool,
  FREEAI_API_KEY: z.string().optional(),
  FREEAI_TEXT_MODEL: z.string().optional(),
  FREEAI_TIMEOUT_MS: int(30000),
  /** Plazo para actividades y traducción (respuestas más largas). */
  FREEAI_LONG_TIMEOUT_MS: int(90000),
  FREEAI_MAX_CONCURRENCY: int(2),
  FREEAI_MAX_REQUESTS_PER_MINUTE: int(40),
  FREEAI_MAX_RETRIES: int(2),
  // Sección 8 (revisada 17-12-2026): se permite la ruta automática de FreeAI (p. ej. auto/coding:free),
  // que elige el modelo y lo cambia según capacidad. Debe activarse de forma explícita.
  FREEAI_ALLOW_AUTO_ROUTE: bool,
  // Versión del aviso de IA que acepta cada usuario antes de usar la IA con sus propios libros.
  // Si cambias el texto del aviso, cambia la versión: se volverá a pedir el consentimiento.
  AI_CONSENT_VERSION: z.string().default("2026-12-17"),

  TRANSCRIPTION_PROVIDER: z.enum(["mock", "none"]).default("mock"),

  // Política de privacidad y eliminación de cuenta (requisitos de Google Play).
  /** Correo de contacto de privacidad que aparece en /privacidad y /eliminar-cuenta. Obligatorio antes de publicar. */
  PRIVACY_CONTACT_EMAIL: z.string().default(""),
  /** Fecha de la versión vigente de la política de privacidad (se muestra en /privacidad). */
  PRIVACY_POLICY_DATE: z.string().default("2026-12-18"),

  // Publicidad: 'off' | 'mock'. Nunca hay anuncios reales en esta entrega.
  /**
   * off: sin anuncios · mock: banner simulado en la web · test: AdMob en Android con los IDs de prueba de Google
   * · live: AdMob en Android con ADMOB_BANNER_ID (anuncios reales). En la web normal solo se ve el simulado (mock/test).
   */
  ADS_MODE: z.enum(["off", "mock", "test", "live"]).default("mock"),
  /** Bloque de anuncios de banner de tu cuenta de AdMob (ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN). Obligatorio con ADS_MODE=live. */
  ADMOB_BANNER_ID: z.string().regex(/^ca-app-pub-\d{16}\/\d{10}$/, "debe tener la forma ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN").optional(),
  /** ID de editor (pub-XXXXXXXXXXXXXXXX) para servir /app-ads.txt. */
  ADMOB_PUBLISHER_ID: z.string().regex(/^pub-\d{16}$/, "debe tener la forma pub-XXXXXXXXXXXXXXXX").optional(),
  /** IDs de dispositivos de prueba (separados por comas): reciben anuncios de prueba aunque ADS_MODE=live. */
  ADMOB_TEST_DEVICES: z.string().default(""),

  // Cupos piloto (configurables, mes calendario UTC).
  /**
   * Límites mensuales de IA (preguntas, traducción, actividades). Desactivados por defecto: FreeAI no
   * cobra (decisión del dueño, 17-12-2026). Actívalos solo con un proveedor de pago.
   */
  AI_MONTHLY_LIMITS: bool,
  QUOTA_ACTIVE_BOOKS: int(5),
  QUOTA_IMPORTS_PER_MONTH: int(5),
  QUOTA_QUESTIONS_PER_MONTH: int(20),
  QUOTA_VOICE_QUESTIONS_PER_MONTH: int(3),
  QUOTA_TRANSLATION_WORDS_PER_MONTH: int(2000),
  QUOTA_ACTIVITIES_PER_MONTH: int(5),

  // Límites de importación.
  IMPORT_MAX_BYTES: int(20 * 1024 * 1024),
  IMPORT_MAX_UNCOMPRESSED_BYTES: int(120 * 1024 * 1024),
  IMPORT_MAX_FILES: int(2000),
  IMPORT_MAX_TEXT_CHARS: int(3_000_000),

  VOICE_MAX_SECONDS: int(30),
  VOICE_MAX_BYTES: int(2 * 1024 * 1024),

  TRANSLATION_PAIRS: z.string().default("en>es,es>en,pt-BR>es,es>pt-BR,en>pt-BR,pt-BR>en"),
  TRANSLATION_VERSION: z.string().default("t1"),
  TRANSLATION_BATCH_PARAGRAPHS: int(8),
  TRANSLATION_FULL_BOOK_ENABLED: bool,

  SESSION_DAYS: int(30),
  WORKER_POLL_MS: int(1500),
});

export type AppConfig = z.infer<typeof schema>;

let cached: AppConfig | undefined;

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  // Una línea vacía en .env (VAR=) significa «usar el valor por defecto», no un valor inválido.
  const clean: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) clean[k] = typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v;
  // LV_STORAGE_DRIVER tiene prioridad: en Vercel, STORAGE_DRIVER también lo lee buildah al compilar
  // la imagen del trabajador (Daemons) y «s3» le rompe la compilación.
  if (clean.LV_STORAGE_DRIVER) clean.STORAGE_DRIVER = clean.LV_STORAGE_DRIVER;
  const parsed = schema.safeParse(clean);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuración no válida en .env → ${issues}`);
  }
  const cfg = parsed.data;
  if (cfg.ADS_MODE === "live") {
    if (!cfg.ADMOB_BANNER_ID) throw new Error("Configuración no válida en .env → ADS_MODE=live necesita ADMOB_BANNER_ID (el bloque de banner de tu cuenta de AdMob).");
    if (cfg.ADMOB_BANNER_ID.startsWith(`ca-app-pub-${ADMOB_TEST_PUBLISHER}/`)) {
      throw new Error("Configuración no válida en .env → ADMOB_BANNER_ID es un ID de prueba de Google; con ADS_MODE=live usa el de tu cuenta, o ADS_MODE=test.");
    }
  }
  return cfg;
}

/** Editor de los IDs de prueba públicos de Google AdMob. */
export const ADMOB_TEST_PUBLISHER = "3940256099942544";
/** Banner adaptable de prueba de Google (https://developers.google.com/admob/android/test-ads). */
export const ADMOB_TEST_BANNER_ID = `ca-app-pub-${ADMOB_TEST_PUBLISHER}/9214589741`;

export function getConfig(): AppConfig {
  if (!cached) cached = loadConfig();
  return cached;
}

/** Solo para pruebas. */
export function setConfigForTests(overrides: Partial<Record<keyof AppConfig, string>>): AppConfig {
  cached = loadConfig({ ...process.env, ...overrides });
  return cached;
}

export interface QuotaLimits {
  activeBooks: number;
  imports: number;
  /** null = sin límite mensual */
  questions: number | null;
  voiceQuestions: number | null;
  translationWords: number | null;
  activities: number | null;
}

export function quotaLimits(cfg: AppConfig = getConfig()): QuotaLimits {
  return {
    activeBooks: cfg.QUOTA_ACTIVE_BOOKS,
    imports: cfg.QUOTA_IMPORTS_PER_MONTH,
    questions: cfg.AI_MONTHLY_LIMITS ? cfg.QUOTA_QUESTIONS_PER_MONTH : null,
    voiceQuestions: cfg.QUOTA_VOICE_QUESTIONS_PER_MONTH,
    translationWords: cfg.AI_MONTHLY_LIMITS ? cfg.QUOTA_TRANSLATION_WORDS_PER_MONTH : null,
    activities: cfg.AI_MONTHLY_LIMITS ? cfg.QUOTA_ACTIVITIES_PER_MONTH : null,
  };
}

export function translationPairs(cfg: AppConfig = getConfig()): Array<[string, string]> {
  return cfg.TRANSLATION_PAIRS.split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const [a, b] = p.split(">");
      return [a ?? "", b ?? ""] as [string, string];
    })
    .filter(([a, b]) => a && b);
}
