/** Intervalos semiabiertos [inicio, fin) sobre el texto original del libro, en caracteres. */
export type Interval = [number, number];

export function normalize(list: Interval[]): Interval[] {
  const sorted = list
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .map(([a, b]) => [Math.max(0, Math.floor(a)), Math.floor(b)] as Interval)
    .sort((x, y) => x[0] - y[0]);
  const out: Interval[] = [];
  for (const cur of sorted) {
    const last = out[out.length - 1];
    if (last && cur[0] <= last[1]) last[1] = Math.max(last[1], cur[1]);
    else out.push([cur[0], cur[1]]);
  }
  return out;
}

/** Une un intervalo nuevo sin contar dos veces lo ya confirmado. */
export function addInterval(list: Interval[], add: Interval, total: number): Interval[] {
  const clipped: Interval = [Math.max(0, add[0]), Math.min(total, add[1])];
  return normalize([...list, clipped]);
}

export function coveredLength(list: Interval[]): number {
  return normalize(list).reduce((n, [a, b]) => n + (b - a), 0);
}

/** Longitud confirmada dentro de [start, end). */
export function coveredWithin(list: Interval[], start: number, end: number): number {
  let n = 0;
  for (const [a, b] of normalize(list)) {
    const lo = Math.max(a, start);
    const hi = Math.min(b, end);
    if (hi > lo) n += hi - lo;
  }
  return n;
}

export function fullyCovered(list: Interval[], start: number, end: number): boolean {
  if (end <= start) return true;
  return coveredWithin(list, start, end) >= end - start;
}

export function percent(list: Interval[], total: number): number {
  if (total <= 0) return 0;
  const p = (coveredLength(list) / total) * 100;
  // No mostrar 100 % salvo que esté todo confirmado.
  return coveredLength(list) >= total ? 100 : Math.min(99, Math.floor(p));
}

export type ChapterState = "unread" | "reading" | "read";

export function chapterState(list: Interval[], start: number, end: number, isResumeChapter: boolean): ChapterState {
  if (fullyCovered(list, start, end)) return "read";
  if (coveredWithin(list, start, end) > 0 || isResumeChapter) return "reading";
  return "unread";
}
