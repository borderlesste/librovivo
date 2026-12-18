/**
 * Iconos de Libro Vivo: cuadrícula de 24 px, trazo de pluma de 1,75 px, extremos redondeados, en el color del texto.
 * La chispa de cuatro puntas (la del logo) aparece SOLO en las funciones de IA: dice «esto usa IA» sin adorno extra.
 * Siempre decorativos (aria-hidden): el botón o enlace lleva su propio nombre accesible.
 */
import type { ReactNode } from "react";

/** Estrella de cuatro puntas con las proporciones de la del logo (lado interno = 0,3 del radio). */
function spark(cx: number, cy: number, r: number) {
  const k = 0.3 * r;
  const d = `M${cx} ${cy - r}L${cx + k} ${cy - k}L${cx + r} ${cy}L${cx + k} ${cy + k}L${cx} ${cy + r}L${cx - k} ${cy + k}L${cx - r} ${cy}L${cx - k} ${cy - k}Z`;
  return <path className="spark" d={d} stroke="none" />;
}

const ICONS = {
  back: <path d="M14.5 5.5 8 12l6.5 6.5" />,
  /** Bandera: reportar una respuesta de la IA. */
  flag: (
    <>
      <path d="M5.5 21V4" />
      <path d="M5.5 4.5h11l-2.5 4 2.5 4h-11" />
    </>
  ),
  forward: <path d="M9.5 5.5 16 12l-6.5 6.5" />,
  listen: (
    <>
      <path d="M4.5 16v-4a7.5 7.5 0 0 1 15 0v4" />
      <path d="M4.5 14.5h1.75A1.75 1.75 0 0 1 8 16.25v2.5a1.75 1.75 0 0 1-1.75 1.75H6.25A1.75 1.75 0 0 1 4.5 18.75z" />
      <path d="M19.5 14.5h-1.75A1.75 1.75 0 0 0 16 16.25v2.5a1.75 1.75 0 0 0 1.75 1.75h0A1.75 1.75 0 0 0 19.5 18.75z" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  /** Letra y lengua: tamaño de letra e idioma de lectura. */
  type: (
    <>
      <path d="M3 19 8.25 5h.5L14 19" />
      <path d="M5.1 14h6.8" />
      <path d="m15.5 19 2.75-7.5h.5L21.5 19" />
      <path d="M16.6 16.25h3.8" />
    </>
  ),
  play: <path d="M8 6.2v11.6a1 1 0 0 0 1.53.85l9.2-5.8a1 1 0 0 0 0-1.7l-9.2-5.8A1 1 0 0 0 8 6.2z" fill="currentColor" />,
  pause: (
    <>
      <rect x="6.5" y="5.5" width="3.5" height="13" rx="1" fill="currentColor" />
      <rect x="14" y="5.5" width="3.5" height="13" rx="1" fill="currentColor" />
    </>
  ),
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" />,
  speaker: (
    <>
      <path d="M4 9.5h3.25L11.5 6v12l-4.25-3.5H4z" />
      <path d="M15 9.25a3.9 3.9 0 0 1 0 5.5" />
      <path d="M17.75 6.5a7.8 7.8 0 0 1 0 11" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3.5" width="6" height="10.5" rx="3" />
      <path d="M5.75 11a6.25 6.25 0 0 0 12.5 0" />
      <path d="M12 17.25V20.5M9 20.5h6" />
    </>
  ),
  voice: <path d="M4 10.5v3M7.2 8v8M10.4 5.5v13M13.6 8.5v7M16.8 6.5v11M20 10.5v3" />,
  import: (
    <>
      <path d="M12 4v10.5" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4.5 16.5v1.75A1.75 1.75 0 0 0 6.25 20h11.5a1.75 1.75 0 0 0 1.75-1.75V16.5" />
    </>
  ),
  /** Conversación con el libro (IA). */
  chat: (
    <>
      <path d="M6 8.5h8.25a2.5 2.5 0 0 1 2.5 2.5v4.25a2.5 2.5 0 0 1-2.5 2.5H10L6.75 20.5v-2.75H6a2.5 2.5 0 0 1-2.5-2.5V11A2.5 2.5 0 0 1 6 8.5z" />
      {spark(19, 5.25, 4)}
    </>
  ),
  /** Explicar un pasaje (IA): líneas de texto con la chispa. */
  explain: (
    <>
      <path d="M4 6.5h9M4 10.5h11M4 14.5h7M4 18.5h9" />
      {spark(18.5, 15.5, 4.25)}
    </>
  ),
  /** Sola: marca de «usa IA» en avisos. */
  spark: spark(12, 12, 8),
  settings: (
    <>
      <path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20" />
      <circle cx="15" cy="7.5" r="2.25" />
      <circle cx="9" cy="16.5" r="2.25" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V5.25A1.25 1.25 0 0 1 10.75 4h2.5a1.25 1.25 0 0 1 1.25 1.25V7" />
      <path d="m6.5 7 .9 11.6A1.5 1.5 0 0 0 8.9 20h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
      <path d="M10.25 10.75v5.5M13.75 10.75v5.5" />
    </>
  ),
  book: (
    <>
      <path d="M12 7.5c-2-1.6-4.6-2.3-8-2v12.25c3.4-.3 6 .4 8 2 2-1.6 4.6-2.3 8-2V5.5c-3.4-.3-6 .4-8 2z" />
      <path d="M12 7.5v12.25" />
    </>
  ),
  practice: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m8.5 12.25 2.4 2.4 4.6-4.9" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`icon${className ? ` ${className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name]}
    </svg>
  );
}
