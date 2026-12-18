import { AppError } from "../errors";
import { SAMPLES, sampleBlocks, paragraphAnchor, type SampleBlock } from "../samples/definitions";
import { contentTokens } from "./text";
import type { ActivityRequest, ActivityResult, AnswerRequest, AnswerResult, TextAI, TranslateRequest, TranslateResult } from "./types";

/**
 * Doble de demostración. Solo funciona con los EPUB ficticios (ctx.sampleKey):
 * para un libro propio lanza ai_unavailable y nunca inventa respuestas.
 * Es extractivo: recupera el pasaje autorizado con más coincidencias y lo devuelve,
 * traducido con las traducciones de demostración cuando existen.
 */
export class MockText implements TextAI {
  readonly name = "mock";
  readonly simulated = true;

  private fixture(sampleKey?: string) {
    const book = sampleKey ? SAMPLES[sampleKey] : undefined;
    if (!book) throw new AppError("ai_unavailable", "La IA simulada solo está disponible para los libros de muestra.");
    const byAnchor = new Map<string, SampleBlock>();
    for (const ch of sampleBlocks(book)) for (const b of ch) byAnchor.set(b.anchor, b);
    return { book, byAnchor };
  }

  private render(block: SampleBlock | undefined, original: string, lang: string): string {
    if (lang === "es" && block?.es) return block.es;
    if (lang === "en" && block?.en) return block.en;
    return original;
  }

  async answer(req: AnswerRequest): Promise<AnswerResult> {
    const { byAnchor } = this.fixture(req.ctx.sampleKey);
    const q = contentTokens(req.question);
    if (req.mode === "explain") {
      const p = req.passages[0];
      if (!p) return { answer: "", citationIds: [], abstained: true, model: "mock", simulated: true };
      const block = byAnchor.get(p.anchor);
      const text = this.render(block, p.text, req.lang);
      const prefix = req.lang === "en" ? "This passage says that" : req.lang === "pt-BR" ? "Este trecho diz que" : req.lang === "fr" ? "Ce passage raconte que" : "Este pasaje cuenta que";
      return { answer: `${prefix}: «${text}»`, citationIds: [p.id], abstained: false, model: "mock", simulated: true };
    }
    if (q.length === 0) return { answer: "", citationIds: [], abstained: true, model: "mock", simulated: true };

    let best: { id: string; anchor: string; text: string; hits: number } | undefined;
    for (const p of req.passages) {
      const block = byAnchor.get(p.anchor);
      if (block?.kind === "h") continue;
      const vocab = new Set(contentTokens([p.text, block?.es ?? "", block?.en ?? ""].join(" ")));
      const hits = q.filter((t) => vocab.has(t)).length;
      if (!best || hits > best.hits) best = { id: p.id, anchor: p.anchor, text: p.text, hits };
    }
    // Exige que la mayoría de las palabras con contenido de la pregunta estén respaldadas.
    if (!best || best.hits === 0 || best.hits / q.length < 0.6) {
      return { answer: "", citationIds: [], abstained: true, model: "mock", simulated: true };
    }
    const answer = this.render(byAnchor.get(best.anchor), best.text, req.lang);
    return { answer, citationIds: [best.id], abstained: false, model: "mock", simulated: true };
  }

  async activity(req: ActivityRequest): Promise<ActivityResult> {
    const { book } = this.fixture(req.ctx.sampleKey);
    const chapter = book.chapters[req.chapterIdx];
    const allowed = new Map(req.passages.map((p) => [p.anchor, p.id]));
    const questions = (chapter?.activity ?? [])
      .map((q, i) => ({ q, i, pid: allowed.get(paragraphAnchor(req.chapterIdx, q.paragraph)) }))
      .filter((x) => !!x.pid)
      .slice(0, req.maxQuestions)
      .map(({ q, i, pid }) => ({ id: `q${i + 1}`, prompt: q.prompt, options: q.options, correct: q.correct, explanation: q.explanation, passageId: pid! }));
    return { questions, model: "mock", simulated: true };
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { byAnchor } = this.fixture(req.ctx.sampleKey);
    const items = req.items
      .map((it) => {
        const b = byAnchor.get(it.anchor);
        const text = req.targetLang === "es" ? b?.es : req.targetLang === "en" ? b?.en : undefined;
        return text ? { id: it.id, text } : null;
      })
      .filter((x): x is { id: string; text: string } => !!x);
    return { items, model: "mock", simulated: true };
  }
}
