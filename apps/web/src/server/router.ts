import "server-only";
import { cookies } from "next/headers";
import {
  AppError,
  account,
  activities,
  ads,
  auth,
  books,
  chat,
  consent,
  defaultCtx,
  getConfig,
  getDb,
  library,
  quotaSummary,
  reading,
  reports,
  translation,
  UI_LOCALE_COOKIE,
  voice,
  type Account,
} from "@libro-vivo/core";
import { SESSION_COOKIE, errorResponse, json, rateLimit, requireAccount, sessionToken } from "./http";

type Params = Record<string, string>;
type Handler = (req: Request, p: Params, acc: Account) => Promise<Response>;
type PublicHandler = (req: Request, p: Params) => Promise<Response>;

interface Route {
  method: string;
  pattern: string;
  handler: Handler | PublicHandler;
  public?: boolean;
}

const routes: Route[] = [];
const on = (method: string, pattern: string, handler: Handler) => routes.push({ method, pattern, handler });
const onPublic = (method: string, pattern: string, handler: PublicHandler) => routes.push({ method, pattern, handler, public: true });

function match(pattern: string, path: string): Params | null {
  const a = pattern.split("/").filter(Boolean);
  const b = path.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const out: Params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.startsWith(":")) out[a[i]!.slice(1)] = decodeURIComponent(b[i]!);
    else if (a[i] !== b[i]) return null;
  }
  return out;
}

async function body<T = any>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new AppError("invalid_input", "Solicitud no válida");
  }
}

const ctx = () => defaultCtx();
const int = (v: string | null | undefined) => {
  const n = Number.parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n) || n < 0) throw new AppError("invalid_input", "Número no válido");
  return n;
};
const lang = (acc: Account) => acc.ui_locale;

async function setSessionCookie(token: string, expires: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: getConfig().APP_BASE_URL.startsWith("https:"),
    path: "/",
    expires,
  });
}

// ── Acceso ────────────────────────────────────────────────────────────────
onPublic("POST", "/auth/register", async (req) => {
  const b = await body(req);
  const db = getDb();
  // La edad es obligatoria al registrarse (normas de anuncios para menores).
  const age = b.age ?? (b.adult === true ? "adult" : undefined);
  if (age !== "adult" && age !== "minor") throw new AppError("invalid_input", "Indica si tienes 18 años o más.");
  const acc = await auth.register(db, b.email, b.password, typeof b.locale === "string" ? b.locale : null);
  await ads.setAudience(ctx(), acc.id, age);
  const { token, expiresAt } = await auth.createSession(db, acc.id);
  await setSessionCookie(token, expiresAt);
  return json({ account: { id: acc.id, email: acc.email } }, 201);
});

onPublic("POST", "/auth/login", async (req) => {
  const b = await body(req);
  const { account, token, expiresAt } = await auth.login(getDb(), b.email, b.password);
  await setSessionCookie(token, expiresAt);
  return json({ account: { id: account.id, email: account.email } });
});

onPublic("POST", "/auth/logout", async () => {
  await auth.logout(getDb(), await sessionToken());
  (await cookies()).delete(SESSION_COOKIE);
  return json({ ok: true });
});

// ── Eliminar la cuenta (requisito de Google Play) ────────────────────────
// Desde la app (sesión iniciada): vuelve a pedir la contraseña.
on("DELETE", "/account", async (req, _p, acc) => {
  rateLimit(`delete-account:${acc.id}`, 5);
  const b = await body(req);
  const r = await account.deleteAccount(ctx(), acc.id, { password: b.password, confirm: b.confirm });
  (await cookies()).delete(SESSION_COOKIE);
  return json(r);
});
// Desde la página web pública /eliminar-cuenta, sin la app: correo y contraseña.
onPublic("POST", "/account/delete-request", async (req) => {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "local";
  rateLimit(`delete-request:${ip}`, 5);
  const b = await body(req);
  const r = await account.deleteAccountWithCredentials(ctx(), { email: b.email, password: b.password, confirm: b.confirm });
  // Si quien lo pide tenía la sesión abierta en este navegador, se cierra también.
  (await cookies()).delete(SESSION_COOKIE);
  return json(r);
});

// Idioma de la interfaz (Ajustes → Idioma): se guarda en la cuenta y en la cookie.
on("PUT", "/account/locale", async (req, _p, acc) => {
  const locale = await auth.setUiLocale(getDb(), acc.id, (await body(req)).locale);
  (await cookies()).set(UI_LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return json({ locale });
});

on("GET", "/auth/me", async (_req, _p, acc) => json({ account: { id: acc.id, email: acc.email, uiLocale: acc.ui_locale, audience: acc.audience } }));

// ── Biblioteca y categorías ───────────────────────────────────────────────
on("GET", "/library", async (_req, _p, acc) => json(await library.getLibrary(ctx(), acc.id)));
on("GET", "/quota", async (_req, _p, acc) => json(await quotaSummary(getDb(), acc.id)));
on("POST", "/categories", async (req, _p, acc) => json(await library.createCategory(ctx(), acc.id, (await body(req)).name), 201));
on("PATCH", "/categories/:id", async (req, p, acc) => json(await library.renameCategory(ctx(), acc.id, p.id!, (await body(req)).name)));
on("DELETE", "/categories/:id", async (_req, p, acc) => {
  await library.deleteCategory(ctx(), acc.id, p.id!);
  return json({ ok: true });
});

// ── Importación ───────────────────────────────────────────────────────────
on("POST", "/books", async (req, _p, acc) => {
  rateLimit(`import:${acc.id}`, 10);
  const max = getConfig().IMPORT_MAX_BYTES;
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > max + 64 * 1024) throw new AppError("file_too_large", "El archivo supera el tamaño máximo permitido.");
  const form = await req.formData().catch(() => {
    throw new AppError("invalid_input", "Formulario no válido");
  });
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("invalid_input", "Selecciona un archivo .epub o .pdf");
  if (file.size > max) throw new AppError("file_too_large", "El archivo supera el tamaño máximo permitido.");
  const book = await books.startImport(ctx(), acc.id, {
    bytes: new Uint8Array(await file.arrayBuffer()),
    rightsConfirmed: form.get("rightsConfirmed") === "true",
    categoryId: (form.get("categoryId") as string) || null,
    uploadKey: String(form.get("uploadKey") ?? ""),
    fileName: file.name,
  });
  return json({ id: book.id, status: book.status }, 201);
});

on("POST", "/books/sample", async (req, _p, acc) => {
  const book = await books.addSampleBook(ctx(), acc.id, (await body(req)).sampleKey);
  return json({ id: book.id, status: book.status }, 201);
});

on("POST", "/books/:id/retry", async (_req, p, acc) => {
  const b = await books.retryImport(ctx(), acc.id, p.id!);
  return json({ id: b.id, status: b.status });
});

on("DELETE", "/books/:id", async (req, p, acc) => {
  await books.deleteBook(ctx(), acc.id, p.id!, (await body(req)).confirm === true);
  return json({ ok: true });
});

on("PATCH", "/books/:id/category", async (req, p, acc) => {
  await library.setBookCategory(ctx(), acc.id, p.id!, (await body(req)).categoryId ?? null);
  return json({ ok: true });
});

on("GET", "/books/:id/cover", async (_req, p, acc) => {
  const cover = await library.getCover(ctx(), acc.id, p.id!);
  if (!cover) throw new AppError("not_found", "Sin portada");
  return new Response(Buffer.from(cover.bytes), {
    headers: { "content-type": cover.mime, "cache-control": "private, max-age=3600", "content-security-policy": "default-src 'none'" },
  });
});

// ── Ficha y lector ────────────────────────────────────────────────────────
on("GET", "/books/:id", async (_req, p, acc) => json(await reading.getBookDetail(ctx(), acc.id, p.id!)));
on("PATCH", "/books/:id/language", async (req, p, acc) => {
  await reading.setBookLanguage(ctx(), acc.id, p.id!, (await body(req)).lang);
  return json({ ok: true });
});
on("GET", "/books/:id/chapters/:idx", async (req, p, acc) => {
  const l = new URL(req.url).searchParams.get("lang");
  return json(await reading.getChapterContent(ctx(), acc.id, p.id!, int(p.idx), l));
});
on("POST", "/books/:id/progress", async (req, p, acc) => {
  const b = await body(req);
  return json(await reading.confirmRead(ctx(), acc.id, p.id!, { start: b.start, end: b.end }));
});
on("POST", "/books/:id/resume", async (req, p, acc) => {
  const b = await body(req);
  await reading.saveResume(ctx(), acc.id, p.id!, { anchor: b.anchor, atEnd: !!b.atEnd });
  return json({ ok: true });
});
on("PUT", "/books/:id/view-lang", async (req, p, acc) => {
  const b = await body(req);
  await reading.setViewLang(ctx(), acc.id, p.id!, b.lang ?? null);
  return json({ ok: true });
});
on("GET", "/books/:id/search", async (req, p, acc) => json(await reading.searchInBook(ctx(), acc.id, p.id!, new URL(req.url).searchParams.get("q") ?? "")));
on("GET", "/books/:id/passages/:pid", async (_req, p, acc) => json(await reading.locatePassage(ctx(), acc.id, p.id!, p.pid!)));

// ── Conversación y voz ────────────────────────────────────────────────────
on("GET", "/books/:id/conversation", async (_req, p, acc) => json(await chat.getConversation(ctx(), acc.id, p.id!, lang(acc))));
on("PUT", "/books/:id/conversation/spoilers", async (req, p, acc) => {
  const b = await body(req);
  await chat.setSpoilers(ctx(), acc.id, p.id!, !!b.allowed, b.confirmed === true);
  return json({ ok: true });
});
on("POST", "/books/:id/conversation/ask", async (req, p, acc) => {
  rateLimit(`ask:${acc.id}`, 12);
  const b = await body(req);
  return json(
    await chat.ask(ctx(), acc.id, p.id!, {
      question: b.question,
      mode: b.mode,
      selection: b.selection,
      requestKey: b.requestKey,
      viaVoice: !!b.viaVoice,
      uiLang: lang(acc),
    }),
  );
});
on("POST", "/books/:id/voice", async (req, p, acc) => {
  rateLimit(`voice:${acc.id}`, 6);
  const cfg = getConfig();
  if (Number(req.headers.get("content-length") ?? 0) > cfg.VOICE_MAX_BYTES + 16 * 1024) throw new AppError("invalid_input", "Audio demasiado largo.");
  const form = await req.formData();
  const file = form.get("audio");
  if (!(file instanceof File)) throw new AppError("invalid_input", "No se recibió audio.");
  // El audio se procesa en memoria y se descarta; no se guarda.
  return json(
    await voice.transcribeQuestion(ctx(), acc.id, p.id!, {
      audio: new Uint8Array(await file.arrayBuffer()),
      mime: file.type || "audio/webm",
      durationMs: Number(form.get("durationMs") ?? 0),
      uiLang: lang(acc),
    }),
  );
});

// ── Actividades ───────────────────────────────────────────────────────────
on("POST", "/books/:id/activities/:chapter", async (_req, p, acc) => {
  rateLimit(`activity:${acc.id}`, 10);
  return json(await activities.getOrCreateActivity(ctx(), acc.id, p.id!, int(p.chapter), lang(acc)));
});
on("POST", "/activities/:id/answer", async (req, p, acc) => {
  const b = await body(req);
  return json(await activities.answerActivity(ctx(), acc.id, p.id!, String(b.questionId), b.choice));
});
on("POST", "/activities/:id/skip", async (_req, p, acc) => {
  await activities.skipActivity(ctx(), acc.id, p.id!);
  return json({ ok: true });
});

// ── Traducción ────────────────────────────────────────────────────────────
on("GET", "/books/:id/translations/estimate", async (req, p, acc) => {
  const s = new URL(req.url).searchParams;
  const range = s.get("start") !== null ? { start: int(s.get("start")), end: int(s.get("end")) } : undefined;
  return json(await translation.estimateTranslation(ctx(), acc.id, p.id!, int(s.get("chapter")), String(s.get("lang") ?? ""), range));
});
on("POST", "/books/:id/translations", async (req, p, acc) => {
  rateLimit(`translate:${acc.id}`, 6);
  const b = await body(req);
  return json(await translation.requestTranslation(ctx(), acc.id, p.id!, { chapterIdx: int(b.chapterIdx), targetLang: String(b.targetLang), range: b.range }), 202);
});
on("GET", "/translations/:id", async (_req, p, acc) => json(await translation.getTranslation(ctx(), acc.id, p.id!)));
on("DELETE", "/translations/:id", async (_req, p, acc) => {
  await translation.cancelTranslation(ctx(), acc.id, p.id!);
  return json({ ok: true });
});
on("POST", "/translations/:id/report", async (req, p, acc) => {
  const b = await body(req);
  await translation.reportTranslation(ctx(), acc.id, p.id!, String(b.passageId), String(b.reason ?? "otro"));
  return json({ ok: true });
});
on("GET", "/books/:id/glossary", async (req, p, acc) => json(await translation.listGlossary(ctx(), acc.id, p.id!, String(new URL(req.url).searchParams.get("lang") ?? ""))));
on("PUT", "/books/:id/glossary", async (req, p, acc) => {
  const b = await body(req);
  await translation.upsertGlossary(ctx(), acc.id, p.id!, String(b.lang), b.source, b.target);
  return json({ ok: true });
});
on("DELETE", "/books/:id/glossary", async (req, p, acc) => {
  const b = await body(req);
  await translation.deleteGlossary(ctx(), acc.id, p.id!, String(b.lang), String(b.source));
  return json({ ok: true });
});

// ── Consentimiento de IA para libros propios (sección 8 revisada) ─────────
on("GET", "/ai/consent", async (_req, _p, acc) => json(await consent.getAiConsent(ctx(), acc.id)));
on("PUT", "/ai/consent", async (req, _p, acc) => {
  const b = await body(req);
  return json(await consent.giveAiConsent(ctx(), acc.id, { accepted: b.accepted === true, ageConfirmed: b.ageConfirmed === true }));
});
on("DELETE", "/ai/consent", async (_req, _p, acc) => json(await consent.revokeAiConsent(ctx(), acc.id)));

// ── Reportar respuestas de la IA (política de Google Play) ────────────────
on("POST", "/ai/reports", async (req, _p, acc) => {
  rateLimit(`ai-report:${acc.id}`, 20);
  const b = await body(req);
  return json(await reports.reportAiResponse(ctx(), acc.id, { target: b.target, id: b.id, reason: b.reason, note: b.note }), 201);
});

// ── Publicidad de prueba ──────────────────────────────────────────────────
on("GET", "/ads/decision", async (_req, _p, acc) => json(await ads.adDecision(ctx(), acc.id)));
on("PUT", "/account/age", async (req, _p, acc) => {
  const b = await body(req);
  await ads.setAudience(ctx(), acc.id, b.audience);
  return json({ ok: true });
});
on("POST", "/ads/event", async (req) => {
  const b = await body(req);
  await ads.recordAdEvent(String(b.state), Number(b.ms ?? 0));
  return json({ ok: true });
});

const SAFE_METHODS = new Set(["GET", "HEAD"]);

/** Punto de entrada de /api/*: verifica origen y cabecera anti-CSRF, sesión y titularidad (en los servicios). */
export async function dispatch(req: Request, pathParts: string[]): Promise<Response> {
  try {
    const path = `/${pathParts.join("/")}`;
    const candidates = routes.filter((r) => match(r.pattern, path));
    const route = candidates.find((r) => r.method === req.method);
    if (!route) throw new AppError(candidates.length ? "invalid_input" : "not_found", candidates.length ? "Método no permitido" : "Ruta no encontrada");
    if (!SAFE_METHODS.has(req.method)) {
      // Defensa CSRF: cabecera propia (no se puede enviar desde formularios de otros sitios) y mismo origen.
      if (req.headers.get("x-libro-vivo") !== "1") throw new AppError("forbidden", "Solicitud rechazada");
      const origin = req.headers.get("origin");
      const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
      if (origin && host && new URL(origin).host !== host) throw new AppError("forbidden", "Origen no permitido");
    }
    const params = match(route.pattern, path)!;
    if (route.public) return await (route.handler as PublicHandler)(req, params);
    const acc = await requireAccount();
    return await (route.handler as Handler)(req, params, acc);
  } catch (err) {
    return errorResponse(err);
  }
}
