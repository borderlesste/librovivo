import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { getConfig, repoRoot, type AppConfig } from "../config";
import { AppError } from "../errors";

/** Almacenamiento privado de objetos. Nunca se sirve públicamente: el servidor lee y entrega tras verificar titularidad. */
export interface ObjectStorage {
  put(key: string, body: Uint8Array, contentType?: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
}

function safeKey(key: string): string {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..") || key.startsWith("/")) {
    throw new AppError("invalid_input", "Clave de almacenamiento no válida");
  }
  return key;
}

export class LocalStorage implements ObjectStorage {
  constructor(private readonly root: string) {}
  private file(key: string) {
    return path.join(path.resolve(this.root), safeKey(key));
  }
  async put(key: string, body: Uint8Array) {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, body);
  }
  async get(key: string) {
    return new Uint8Array(await readFile(this.file(key)));
  }
  async exists(key: string) {
    try {
      await stat(this.file(key));
      return true;
    } catch {
      return false;
    }
  }
  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }
}

/** Supabase Storage expone S3 en https://<ref>.storage.supabase.co/storage/v1/s3 (claves solo de servidor: omiten RLS). */
export function isSupabaseS3(endpoint: string | undefined): boolean {
  return !!endpoint && /\.supabase\.(co|com)\/storage\/v1\/s3\/?$/i.test(endpoint);
}

export function assertS3Config(cfg: AppConfig): void {
  const missing = (["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const).filter((k) => !String(cfg[k] ?? "").trim());
  if (missing.length) {
    throw new AppError("storage_error", `STORAGE_DRIVER=s3 requiere: ${missing.join(", ")}. En Supabase: Storage → S3 Configuration (endpoint, región y claves de acceso).`);
  }
  for (const k of ["S3_ENDPOINT", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const) {
    if (/\[[^\]]*\]|<[^>]*>/.test(String(cfg[k]))) throw new AppError("storage_error", `${k} todavía tiene un valor de ejemplo entre [corchetes].`);
  }
}

export class S3Storage implements ObjectStorage {
  private clientPromise: Promise<any>;
  constructor(private readonly cfg: AppConfig) {
    assertS3Config(cfg);
    const compatible = !/\.amazonaws\.com/i.test(cfg.S3_ENDPOINT ?? "");
    this.clientPromise = import("@aws-sdk/client-s3").then(
      (m) =>
        new m.S3Client({
          region: cfg.S3_REGION,
          endpoint: cfg.S3_ENDPOINT,
          // Supabase y otros servicios compatibles usan rutas tipo path.
          forcePathStyle: cfg.S3_FORCE_PATH_STYLE || isSupabaseS3(cfg.S3_ENDPOINT) || compatible,
          credentials: { accessKeyId: cfg.S3_ACCESS_KEY_ID!, secretAccessKey: cfg.S3_SECRET_ACCESS_KEY! },
          // Los SDK recientes añaden sumas CRC por defecto; en servicios compatibles solo cuando son obligatorias.
          ...(compatible ? { requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED" } : {}),
          maxAttempts: 3,
        }),
    );
  }
  private async cmd(name: string, input: Record<string, unknown>) {
    const m: any = await import("@aws-sdk/client-s3");
    const client = await this.clientPromise;
    try {
      return await client.send(new m[name]({ Bucket: this.cfg.S3_BUCKET, ...input }));
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (err?.name === "NoSuchBucket") throw new AppError("storage_error", `El bucket «${this.cfg.S3_BUCKET}» no existe. Créalo como privado en Supabase → Storage.`);
      if (status === 404 || err?.name === "NotFound" || err?.name === "NoSuchKey") throw new AppError("not_found", "Objeto no encontrado");
      if (status === 401 || status === 403) throw new AppError("storage_error", "El almacenamiento rechazó las claves S3 (revisa S3_ACCESS_KEY_ID y S3_SECRET_ACCESS_KEY).");
      // Sin detalles del objeto ni de las claves en el mensaje.
      throw new AppError("storage_error", `Error del almacenamiento (${err?.name ?? "desconocido"}${status ? `, ${status}` : ""}).`);
    }
  }
  async put(key: string, body: Uint8Array, contentType?: string) {
    await this.cmd("PutObjectCommand", { Key: safeKey(key), Body: body, ContentType: contentType ?? "application/octet-stream", ContentLength: body.byteLength });
  }
  async get(key: string) {
    const out = await this.cmd("GetObjectCommand", { Key: safeKey(key) });
    return new Uint8Array(await out.Body.transformToByteArray());
  }
  async exists(key: string) {
    try {
      await this.cmd("HeadObjectCommand", { Key: safeKey(key) });
      return true;
    } catch (err: any) {
      if (err instanceof AppError && err.code === "not_found") return false;
      throw err;
    }
  }
  async delete(key: string) {
    try {
      await this.cmd("DeleteObjectCommand", { Key: safeKey(key) });
    } catch (err: any) {
      if (err instanceof AppError && err.code === "not_found") return;
      throw err;
    }
  }
}

/** Doble en memoria con inyección de fallos transitorios, para pruebas. */
export class MemoryStorage implements ObjectStorage {
  readonly objects = new Map<string, Uint8Array>();
  /** Número de operaciones de borrado que fallarán antes de funcionar. */
  failDeletes = 0;
  failPuts = 0;
  async put(key: string, body: Uint8Array) {
    if (this.failPuts > 0) {
      this.failPuts--;
      throw new AppError("storage_error", "Fallo transitorio simulado (put)");
    }
    this.objects.set(safeKey(key), body);
  }
  async get(key: string) {
    const v = this.objects.get(key);
    if (!v) throw new AppError("not_found", "Objeto no encontrado");
    return v;
  }
  async exists(key: string) {
    return this.objects.has(key);
  }
  async delete(key: string) {
    if (this.failDeletes > 0) {
      this.failDeletes--;
      throw new AppError("storage_error", "Fallo transitorio simulado (delete)");
    }
    this.objects.delete(key);
  }
}

const g = globalThis as unknown as { __libroVivoStorage?: ObjectStorage };

export function getStorage(cfg: AppConfig = getConfig()): ObjectStorage {
  if (!g.__libroVivoStorage) {
    const dir = path.isAbsolute(cfg.STORAGE_LOCAL_DIR) ? cfg.STORAGE_LOCAL_DIR : path.join(repoRoot(), cfg.STORAGE_LOCAL_DIR);
    g.__libroVivoStorage = cfg.STORAGE_DRIVER === "s3" ? new S3Storage(cfg) : new LocalStorage(dir);
  }
  return g.__libroVivoStorage;
}
