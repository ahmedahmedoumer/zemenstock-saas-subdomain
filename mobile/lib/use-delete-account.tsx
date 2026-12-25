import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { FormSheet } from "@/components/form-sheet";
import { Button, Field, Notice } from "@/components/ui";
import { accountSummary, deleteAccount } from "@/lib/account";
import { tr, trMessage } from "@/lib/i18n-text";
import { useForgetStock } from "@/lib/use-leave-stock";

const same = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase();

/** Closing the login for good, from inside the app. Google Play requires it of every app that lets people register. */
export function useDeleteAccount() {
  const [open, setOpen] = useState(false);
  const sheet = open ? <DeleteAccountSheet onClose={() => setOpen(false)} /> : null;
  return { deleteAccount: () => setOpen(true), sheet };
}

function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const forget = useForgetStock();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const summary = useQuery({ queryKey: ["account-summary"], queryFn: accountSummary, retry: false, staleTime: 0, gcTime: 0, networkMode: "always" });
  const owned = summary.data?.owned ?? [];
  const joined = summary.data?.joined ?? [];
  const remove = useMutation({
    networkMode: "always",
    mutationFn: () => deleteAccount(password, owned.map((stock) => stock.slug)),
    onSuccess: () => forget({ otherStock: true }),
    // The stocks may have changed since they were shown.
    onError: () => void client.invalidateQueries({ queryKey: ["account-summary"] }),
  });
  const close = () => {
    if (!remove.isPending) onClose();
  };
  const ready = Boolean(password) && (!owned[0] || same(name, owned[0].name));

  return (
    <FormSheet visible title={tr("Delete account")} onClose={close}>
      {summary.data ? (
        <>
          {owned.length ? (
            <View className="rounded-xl bg-bad/10 px-3 py-3">
              <Text className="text-[15px] font-semibold leading-[22px] text-bad">
                {tr("{names} will be deleted with everything in it: products, sales, purchases, payments, people, photos and reports. Staff lose their access.", {
                  names: owned.map((stock) => stock.name).join(", "),
                })}
              </Text>
            </View>
          ) : null}
          {joined.length ? (
            <Text className="text-[15px] leading-[22px] text-muted">
              {tr("You will be removed from {names}. The owner keeps the sales and other records you made.", { names: joined.map((stock) => stock.name).join(", ") })}
            </Text>
          ) : null}
          <Text className="text-[15px] leading-[22px] text-muted">
            {tr("Your login {email} is closed for good. This cannot be undone. Export the reports you want to keep first.", { email: summary.data.email })}
          </Text>
          {owned[0] ? <Field label={tr("Type {name} to confirm", { name: owned[0].name })} value={name} onChangeText={setName} /> : null}
          <Field label={tr("Your password")} value={password} onChangeText={setPassword} secure />
          {remove.error ? <Notice text={trMessage(remove.error.message)} /> : null}
          <Button label={tr("Keep my account")} onPress={close} disabled={remove.isPending} />
          <Button
            label={remove.isPending ? tr("Deleting...") : tr("Delete my account")}
            tone="danger"
            disabled={!ready || remove.isPending}
            onPress={() => remove.mutate()}
          />
        </>
      ) : summary.error ? (
        <>
          <Notice text={trMessage(summary.error.message)} />
          <Button label={tr("Try again")} disabled={summary.isFetching} onPress={() => void summary.refetch()} />
        </>
      ) : (
        <ActivityIndicator />
      )}
    </FormSheet>
  );
}
