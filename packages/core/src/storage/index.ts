import { existsSync } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { getConfig, type AppConfig } from "../config";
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

export class S3Storage implements ObjectStorage {
  private clientPromise: Promise<any>;
  constructor(private readonly cfg: AppConfig) {
    this.clientPromise = import("@aws-sdk/client-s3").then(
      (m) =>
        new m.S3Client({
          region: cfg.S3_REGION,
          endpoint: cfg.S3_ENDPOINT || undefined,
          forcePathStyle: cfg.S3_FORCE_PATH_STYLE,
          credentials:
            cfg.S3_ACCESS_KEY_ID && cfg.S3_SECRET_ACCESS_KEY
              ? { accessKeyId: cfg.S3_ACCESS_KEY_ID, secretAccessKey: cfg.S3_SECRET_ACCESS_KEY }
              : undefined,
        }),
    );
  }
  private async cmd(name: string, input: Record<string, unknown>) {
    const m: any = await import("@aws-sdk/client-s3");
    const client = await this.clientPromise;
    return client.send(new m[name]({ Bucket: this.cfg.S3_BUCKET, ...input }));
  }
  async put(key: string, body: Uint8Array, contentType?: string) {
    await this.cmd("PutObjectCommand", { Key: safeKey(key), Body: body, ContentType: contentType });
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
      if (err?.$metadata?.httpStatusCode === 404 || err?.name === "NotFound") return false;
      throw err;
    }
  }
  async delete(key: string) {
    await this.cmd("DeleteObjectCommand", { Key: safeKey(key) });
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

/** Raíz del monorepo (donde está pnpm-workspace.yaml), para que web y trabajador compartan la misma carpeta local. */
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

export function getStorage(cfg: AppConfig = getConfig()): ObjectStorage {
  if (!g.__libroVivoStorage) {
    const dir = path.isAbsolute(cfg.STORAGE_LOCAL_DIR) ? cfg.STORAGE_LOCAL_DIR : path.join(repoRoot(), cfg.STORAGE_LOCAL_DIR);
    g.__libroVivoStorage = cfg.STORAGE_DRIVER === "s3" ? new S3Storage(cfg) : new LocalStorage(dir);
  }
  return g.__libroVivoStorage;
}
