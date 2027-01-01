import type { CSSProperties, ReactElement, ReactNode } from "react";
import { cloneElement, isValidElement, useEffect, useId } from "react";
import type { SchoolClass } from "../lib/types";
import { baseClassName, sortClasses } from "../lib/store";
import { useStore } from "../lib/StoreContext";
import { useI18n } from "../lib/language";

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** "1 class", "2 classes". Use it so a count reads well when it is one. */
export function plural(count: number, one: string, many?: string): string {
  const more = many ?? (/(s|x|z|ch|sh)$/.test(one) ? `${one}es` : `${one}s`);
  return `${count} ${count === 1 ? one : more}`;
}

export function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  return <div className="avatar" style={small ? { width: 30, height: 30, fontSize: 11 } : undefined}>{initials(name)}</div>;
}

export function Card({
  children,
  className = "",
  style,
  id,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  id?: string;
}) {
  return (
    <div className={`card ${className}`} style={style} id={id}>
      {children}
    </div>
  );
}

export function CardHead({ title, action }: { title: string; action?: ReactNode }) {
  const { tr } = useI18n();
  return (
    <div className="card-head">
      <h3>{tr(title)}</h3>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  foot,
  icon,
  tone,
  meter,
}: {
  label: string;
  value: string | number;
  foot?: ReactNode;
  /** A small picture at the top right of the tile. */
  icon?: ReactNode;
  /** The colour of the icon and the meter. */
  tone?: "navy" | "gold" | "green";
  /** A share out of 100. It draws a thin bar under the text. */
  meter?: number;
}) {
  return (
    <div className={`stat${tone ? ` stat-tone-${tone}` : ""}`}>
      {icon ? <span className="stat-icon">{icon}</span> : null}
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {foot ? <div className="stat-foot">{foot}</div> : null}
      {typeof meter === "number" ? (
        <div className="stat-meter">
          <span style={{ width: `${Math.max(0, Math.min(100, meter))}%` }} />
        </div>
      ) : null}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "red" | "amber" | "navy" | "gold";
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

/**
 * Class options in order. A grade with one class in the school shows as "KG 1".
 * A grade with several streams lists "KG 1A", "KG 1B", "KG 1C". The count uses
 * every class in the school, so a filtered list still uses the real streams.
 */
export function ClassOptions({ classes }: { classes: SchoolClass[] }) {
  const { db } = useStore();
  const streamCount = new Map<string, number>();
  for (const c of db.classes) {
    const name = baseClassName(c.name, c.stream);
    streamCount.set(name, (streamCount.get(name) ?? 0) + 1);
  }
  return (
    <>
      {sortClasses(classes).map((c) => {
        const base = baseClassName(c.name, c.stream);
        const many = (streamCount.get(base) ?? 1) > 1;
        const label = many ? c.name : base;
        const programme = c.level === "SHS" && c.programme ? ` — ${c.programme}` : "";
        return <option key={c.id} value={c.id}>{label}{programme}</option>;
      })}
    </>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  // The label points at its box, so a screen reader reads the name of the field.
  const id = useId();
  const child =
    isValidElement(children) && typeof children.type === "string"
      ? cloneElement(children as ReactElement<{ id?: string }>, {
          id: (children.props as { id?: string }).id ?? id,
        })
      : children;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {child}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function Modal({
  title,
  children,
  footer,
  error,
  onClose,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  error?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="modal-body">
          {error ? <div className="alert alert-error">{error}</div> : null}
          {children}
        </div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}

export function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </svg>
  );
}

export function PageHead({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  const { tr } = useI18n();
  return (
    <div className="page-head">
      <div>
        <h1>{tr(title)}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {/* The buttons belong on the screen only. They stay out of the PDF and the printed page. */}
      {actions ? <div className="actions no-print">{actions}</div> : null}
    </div>
  );
}

export function Bar({
  label,
  value,
  max,
  gold = false,
  tone,
}: {
  label: string;
  value: number;
  max: number;
  gold?: boolean;
  /** A colour for a mark that needs care, for example a class below 50. */
  tone?: "red" | "green";
}) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="bar-row">
      <span>{label}</span>
      <span className="bar-track">
        <span className={`bar-fill${gold ? " gold" : ""}${tone ? ` ${tone}` : ""}`} style={{ width: `${pct}%`, display: "block" }} />
      </span>
      <span className="bar-value">{Number.isInteger(value) ? value : value.toFixed(1)}</span>
    </div>
  );
}
