/**
 * Revisión de los reportes de respuestas de IA (solo para el equipo; no hay pantalla de administración).
 *   pnpm reportes:ia                 → reportes abiertos, del más reciente al más antiguo
 *   pnpm reportes:ia todos           → también los revisados
 *   pnpm reportes:ia revisado <id>   → marca un reporte como revisado
 */
import { loadRootEnv } from "./config";
import { getDb } from "./db";
import { listAiReports, markAiReportReviewed } from "./services/reports";

loadRootEnv();

const REASONS: Record<string, string> = {
  offensive: "ofensiva",
  dangerous: "peligrosa",
  sexual: "sexual",
  incorrect: "incorrecta",
  spoiler: "spoiler",
  other: "otro",
};

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const db = getDb();
  try {
    if (cmd === "revisado") {
      if (!arg) throw new Error("Indica el id del reporte: pnpm reportes:ia revisado <id>");
      await markAiReportReviewed(db, arg);
      console.log(`Reporte ${arg} marcado como revisado.`);
      return;
    }
    const rows = await listAiReports(db, { status: cmd === "todos" ? undefined : "open", limit: 100 });
    if (!rows.length) {
      console.log("No hay reportes abiertos.");
      return;
    }
    for (const r of rows) {
      console.log(`\n── ${r.id} · ${new Date(r.created_at).toISOString()} · ${r.target_kind === "activity" ? "actividad" : "conversación"} · ${REASONS[r.reason] ?? r.reason} · ${r.status} · ${r.provider ?? "-"}`);
      if (r.note) console.log(`Nota: ${r.note}`);
      console.log(r.content ? r.content.slice(0, 1200) : "(contenido borrado: el libro o la cuenta se eliminaron)");
    }
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
