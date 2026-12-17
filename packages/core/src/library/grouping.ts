export type ProgressFilter = "all" | "reading" | "unstarted" | "finished";

export interface LibraryBook {
  id: string;
  title: string;
  author?: string | null;
  categoryId: string | null;
  categoryName: string | null;
  status: "preparing" | "ready" | "failed";
  percent: number;
  started: boolean;
  finished: boolean;
  lastOpenedAt: string | null;
  isSample: boolean;
}

export interface LibraryGroup {
  categoryId: string | null;
  name: string;
  count: number;
  books: LibraryBook[];
}

export const UNCATEGORIZED = "Sin categoría";

const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

/** Clave estable, insensible a mayúsculas y acentos. */
export function foldKey(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es").trim();
}

export function compareTitles(a: LibraryBook, b: LibraryBook): number {
  return collator.compare(a.title, b.title) || a.id.localeCompare(b.id);
}

export function matchesProgress(book: LibraryBook, filter: ProgressFilter): boolean {
  switch (filter) {
    case "reading":
      return book.started && !book.finished;
    case "unstarted":
      return !book.started;
    case "finished":
      return book.finished;
    default:
      return true;
  }
}

export function matchesSearch(book: LibraryBook, q: string): boolean {
  const k = foldKey(q);
  if (!k) return true;
  return foldKey(book.title).includes(k) || (book.author ? foldKey(book.author).includes(k) : false);
}

export interface LibraryQuery {
  q?: string;
  categoryId?: string | "all" | "none";
  progress?: ProgressFilter;
}

/**
 * Agrupa por categoría principal: grupos en orden alfabético y «Sin categoría» al final;
 * dentro de cada grupo, por título (estable, insensible a mayúsculas y acentos). Oculta grupos vacíos.
 */
export function groupLibrary(books: LibraryBook[], query: LibraryQuery = {}): LibraryGroup[] {
  const filtered = books.filter(
    (b) =>
      matchesSearch(b, query.q ?? "") &&
      matchesProgress(b, query.progress ?? "all") &&
      (query.categoryId === undefined || query.categoryId === "all"
        ? true
        : query.categoryId === "none"
          ? b.categoryId === null
          : b.categoryId === query.categoryId),
  );
  const map = new Map<string, LibraryGroup>();
  for (const b of filtered) {
    const key = b.categoryId ?? "__none__";
    let g = map.get(key);
    if (!g) {
      g = { categoryId: b.categoryId, name: b.categoryId ? (b.categoryName ?? UNCATEGORIZED) : UNCATEGORIZED, count: 0, books: [] };
      map.set(key, g);
    }
    if (!g.books.some((x) => x.id === b.id)) g.books.push(b);
  }
  const groups = [...map.values()];
  for (const g of groups) {
    g.books.sort(compareTitles);
    g.count = g.books.length;
  }
  return groups.sort((a, b) => {
    if (a.categoryId === null) return 1;
    if (b.categoryId === null) return -1;
    return collator.compare(a.name, b.name);
  });
}

/** «En lectura»: abiertos y no terminados, el más reciente primero. Independiente de filtros. */
export function inProgress(books: LibraryBook[]): LibraryBook[] {
  return books
    .filter((b) => b.status === "ready" && b.started && !b.finished && b.lastOpenedAt)
    .sort((a, b) => (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? ""));
}

/** Coincidencia inequívoca del tema del EPUB con una sola categoría existente. */
export function matchCategoryFromSubjects(
  subjects: string[],
  categories: Array<{ id: string; name: string }>,
): string | null {
  const subjectKeys = new Set(subjects.map(foldKey).filter(Boolean));
  const hits = categories.filter((c) => subjectKeys.has(foldKey(c.name)));
  return hits.length === 1 ? hits[0]!.id : null;
}
