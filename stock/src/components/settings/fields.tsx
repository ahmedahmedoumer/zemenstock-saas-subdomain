import type { ReactNode } from "react";

export const fieldClass =
  "h-10 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-sm text-[#222] outline-none focus:border-[#b9cdfb]";

export const primaryButton = "rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white disabled:opacity-60";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm text-zinc-500">
      {label}
      <span className="mt-1 block">{children}</span>
      {hint ? <span className="mt-1 block text-xs text-zinc-400">{hint}</span> : null}
    </label>
  );
}

/** Fields that belong together, under one name: one column on a phone, two on a tablet, three on a computer. */
export function FieldGroup({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="border-t border-border pt-6 first:border-t-0 first:pt-0">
      <legend className="float-left mb-4 w-full text-base font-semibold text-foreground">{title}</legend>
      <div className="clear-both grid items-start gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
      {note ? <p className="mt-4 max-w-4xl text-xs leading-relaxed text-muted-foreground">{note}</p> : null}
    </fieldset>
  );
}

export function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <Field label={label}>
      <input value={value} onChange={(event) => onChange(event.target.value)} className={fieldClass} />
    </Field>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <Field label={label}>
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-md border border-[#e6e6e6] bg-white p-1"
      />
    </Field>
  );
}

export function SelectField<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      <select value={value} onChange={(event) => onChange(event.target.value as T)} className={fieldClass}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-zinc-600">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

export function ErrorLine({ children }: { children: string | null }) {
  return children ? (
    <p role="alert" className="text-sm text-rose-500">
      {children}
    </p>
  ) : null;
}

export function RowButton({ danger = false, disabled, onClick, children }: { danger?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" disabled={disabled} className={`text-sm disabled:text-zinc-400 ${danger ? "text-[#ef5350]" : "text-[#3b82f6]"}`} onClick={onClick}>
      {children}
    </button>
  );
}
