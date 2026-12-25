import type { ReactNode } from "react";

/** A round icon button of the header. The children are the lines of a 24 by 24 icon. */
export function HeaderButton({
  label,
  title,
  expanded,
  onClick,
  className = "flex",
  badge,
  children,
}: {
  label: string;
  title?: string;
  expanded?: boolean;
  onClick: () => void;
  className?: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-expanded={expanded}
      onClick={onClick}
      className={`relative size-9 items-center justify-center rounded-xl transition-colors hover:bg-muted hover:text-foreground ${className}`}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        {children}
      </svg>
      {badge}
    </button>
  );
}
