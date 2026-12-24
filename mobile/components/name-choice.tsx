import { useMemo, useState } from "react";
import { FormSheet } from "@/components/form-sheet";
import { SelectField } from "@/components/select-field";
import { Button, Field, Notice } from "@/components/ui";
import { tr } from "@/lib/i18n-text";

export function NameChoice({
  label,
  value,
  placeholder,
  options,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const choices = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const item of [...options, ...added, value]) {
      const name = item.trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
    return names.sort((left, right) => left.localeCompare(right));
  }, [added, options, value]);

  function save() {
    const name = draft.trim();
    if (!name) {
      setError(tr("Enter this: {label}", { label }));
      return;
    }
    setAdded((current) => (current.some((item) => item.toLowerCase() === name.toLowerCase()) ? current : [...current, name]));
    onChange(name);
    setDraft("");
    setError(null);
    setOpen(false);
  }

  return (
    <>
      <SelectField
        label={label}
        value={value || null}
        placeholder={placeholder}
        options={choices.map((name) => ({ id: name, title: name }))}
        onChange={onChange}
        onAdd={() => setOpen(true)}
      />
      <FormSheet visible={open} title={tr("New {label}", { label: label.toLowerCase() })} onClose={() => setOpen(false)}>
        <Field label={label} value={draft} onChangeText={setDraft} placeholder={placeholder} />
        {error ? <Notice text={error} /> : null}
        <Button label={tr("Add")} onPress={save} />
      </FormSheet>
    </>
  );
}
