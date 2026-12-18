"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useT } from "@/i18n";
import { Icon } from "./Icon";

export function Header({ back, title }: { back?: string; title?: string }) {
  const t = useT();
  return (
    <header className="app-header">
      {back ? (
        <Link href={back} className="header-link" aria-label={t("nav.back")}>
          <Icon name="back" />
          {t("nav.back")}
        </Link>
      ) : (
        <Link href="/biblioteca" className="brand">
          <img src="/logo.svg" alt="" width={28} height={28} />
          LIBRO VIVO
        </Link>
      )}
      {title ? (
        <span className="small" style={{ color: "#dfe6f1", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {title}
        </span>
      ) : null}
      <span className="spacer" />
      <Link href="/ajustes" className="header-link">
        <Icon name="settings" />
        {t("nav.settings")}
      </Link>
    </header>
  );
}

const PALETTE = ["#1a6b5a", "#305945", "#8c4a2f", "#4f3d6b", "#2f4f7a", "#7a5b1f"];

export function Cover({ bookId, title, hasCover, size = 64 }: { bookId: string; title: string; hasCover: boolean; size?: number }) {
  const h = Math.round(size * 1.15);
  const color = PALETTE[[...bookId].reduce((n, c) => n + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <div className="cover" style={{ width: size, height: h, background: color }} aria-hidden="true">
      {hasCover ? <img src={`/api/books/${bookId}/cover`} alt="" loading="lazy" /> : <span className="initials">{title.slice(0, 18)}</span>}
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label}>
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/** Diálogo modal accesible basado en <dialog>. */
export function Sheet({ open, onClose, labelledBy, children }: { open: boolean; onClose: () => void; labelledBy: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={labelledBy} onClose={onClose} onCancel={onClose}>
      {open ? <div className="sheet-body">{children}</div> : null}
    </dialog>
  );
}

export function Notice({ kind = "warn", children }: { kind?: "warn" | "info" | "error"; children: React.ReactNode }) {
  return (
    <div className={`notice ${kind === "warn" ? "" : kind}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}
