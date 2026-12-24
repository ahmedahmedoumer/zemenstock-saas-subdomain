import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormSheet } from "@/components/form-sheet";
import { SelectField } from "@/components/select-field";
import { Button, Field, Notice } from "@/components/ui";
import { createPerson, PersonRole } from "@/lib/api";
import { tr } from "@/lib/i18n-text";
import { queryKeys, usePeople } from "@/lib/queries";

export function PartyField({
  role,
  value,
  onChange,
}: {
  role: Extract<PersonRole, "customer" | "supplier">;
  value: string | null;
  onChange: (id: string) => void;
}) {
  const people = usePeople(role);
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const label = role === "customer" ? tr("Customer") : tr("Supplier");

  const mutation = useMutation({
    mutationFn: createPerson,
    onSuccess: async (person) => {
      await client.invalidateQueries({ queryKey: queryKeys.people(role) });
      onChange(person.id);
      setOpen(false);
      setName("");
      setPhone("");
      setEmail("");
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });

  function save() {
    if (!name.trim()) {
      setError(role === "customer" ? "Enter the customer name." : "Enter the supplier name.");
      return;
    }
    mutation.mutate({ role, name: name.trim(), phone: phone.trim() || null, email: email.trim() || null });
  }

  return (
    <>
      <SelectField
        label={label}
        value={value}
        placeholder={role === "customer" ? tr("Choose a customer") : tr("Choose a supplier")}
        options={(people.data ?? []).map((person) => ({ id: person.id, title: person.name, subtitle: person.phone ?? undefined }))}
        onChange={onChange}
        onAdd={() => setOpen(true)}
      />
      <FormSheet visible={open} title={role === "customer" ? tr("New customer") : tr("New supplier")} onClose={() => setOpen(false)}>
        <Field label={tr("Name")} value={name} onChangeText={setName} placeholder={tr("Name")} />
        <Field label={tr("Phone")} value={phone} onChangeText={setPhone} keyboard="phone-pad" placeholder={tr("Optional")} />
        <Field label={tr("Email")} value={email} onChangeText={setEmail} keyboard="email-address" placeholder={tr("Optional")} />
        {error ? <Notice text={error} /> : null}
        <Button label={mutation.isPending ? tr("Saving...") : tr("Save")} disabled={mutation.isPending} onPress={save} />
      </FormSheet>
    </>
  );
}
