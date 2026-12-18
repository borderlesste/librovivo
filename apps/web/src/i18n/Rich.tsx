import { Fragment } from "react";

/**
 * Pinta un texto traducido con marcas mínimas: **negrita**, *cursiva* y {nombre} sustituido por un nodo.
 * Sirve en servidor y cliente (sin estado).
 */
export function Rich({ text, vars = {} }: { text: string; vars?: Record<string, React.ReactNode> }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\{\w+\})/g).filter((p) => p !== "");
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
        if (p.startsWith("*") && p.endsWith("*") && p.length > 2) return <em key={i}>{p.slice(1, -1)}</em>;
        const m = /^\{(\w+)\}$/.exec(p);
        if (m) return <Fragment key={i}>{vars[m[1]!] ?? p}</Fragment>;
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}
