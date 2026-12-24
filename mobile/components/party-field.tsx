import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormSheet } from "@/components/form-sheet";
import { SelectField } from "@/components/select-field";
import { Button, Field, Notice } from "@/components/ui";
import { createPerson, PersonRole } from "@/lib/api";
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
  const label = role === "customer" ? "Customer" : "Supplier";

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
      setError(`Enter the ${label.toLowerCase()} name.`);
      return;
    }
    mutation.mutate({ role, name: name.trim(), phone: phone.trim() || null, email: email.trim() || null });
  }

  return (
    <>
      <SelectField
        label={label}
        value={value}
        placeholder={role === "customer" ? "Choose a customer" : "Choose a supplier"}
        options={(people.data ?? []).map((person) => ({ id: person.id, title: person.name, subtitle: person.phone ?? undefined }))}
        onChange={onChange}
        onAdd={() => setOpen(true)}
      />
      <FormSheet visible={open} title={`New ${label.toLowerCase()}`} onClose={() => setOpen(false)}>
        <Field label="Name" value={name} onChangeText={setName} placeholder="Name" />
        <Field label="Phone" value={phone} onChangeText={setPhone} keyboard="phone-pad" placeholder="Optional" />
        <Field label="Email" value={email} onChangeText={setEmail} keyboard="email-address" placeholder="Optional" />
        {error ? <Notice text={error} /> : null}
        <Button label={mutation.isPending ? "Saving..." : "Save"} disabled={mutation.isPending} onPress={save} />
      </FormSheet>
    </>
  );
}
