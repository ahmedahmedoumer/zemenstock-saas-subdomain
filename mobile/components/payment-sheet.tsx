import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { FormSheet } from "@/components/form-sheet";
import { SelectField } from "@/components/select-field";
import { Button, Field, Notice } from "@/components/ui";
import { addPurchasePayment, addSalePayment, getBanks, getPurchasePayments, getSalePayments, uploadPayslip } from "@/lib/api";
import { money, prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { queryKeys } from "@/lib/queries";

export type PaymentTarget = { id: string; reference: string; due: number; kind?: "sale" | "purchase"; mode?: "add" | "show" };

type Slip = { uri: string; name: string; mimeType?: string };

export function PaymentSheet({ target, onClose }: { target: PaymentTarget | null; onClose: () => void }) {
  const client = useQueryClient();
  const kind = target?.kind ?? "sale";
  const showing = target?.mode === "show";
  const banks = useQuery({ queryKey: ["banks"], queryFn: getBanks, enabled: Boolean(target) && !showing });
  const history = useQuery({
    queryKey: ["trade-payments", kind, target?.id],
    queryFn: () => (kind === "purchase" ? getPurchasePayments(target!.id) : getSalePayments(target!.id)),
    enabled: Boolean(target) && showing,
  });
  const transferBanks = (banks.data ?? []).filter((bank) => bank.kind !== "cash");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "bank">("cash");
  const [bankId, setBankId] = useState<string | null>(null);
  const [slip, setSlip] = useState<Slip | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setAmount(String(target.due));
    setMethod("cash");
    setBankId(null);
    setSlip(null);
    setError(null);
  }, [target]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error(kind === "purchase" ? "Choose a purchase." : "Choose a sale.");
      const value = Math.round(Number(amount) * 100) / 100;
      if (!Number.isFinite(value) || value <= 0) throw new Error("Enter an amount greater than zero.");
      if (value - target.due > 0.001) throw new Error(`The most you can pay is ${money(target.due)}.`);
      if (method === "bank" && !bankId) throw new Error("Choose a bank for the transfer.");
      const uploaded = method === "bank" && slip ? await uploadPayslip(slip) : null;
      const body = { amount: value, paymentMethod: method, bankId: method === "bank" ? bankId : null, payslipUrl: uploaded?.url ?? null };
      return kind === "purchase" ? addPurchasePayment(target.id, body) : addSalePayment(target.id, body);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: kind === "purchase" ? queryKeys.purchases : queryKeys.sales }),
        client.invalidateQueries({ queryKey: kind === "purchase" ? queryKeys.purchase(target?.id ?? "") : queryKeys.sale(target?.id ?? "") }),
        client.invalidateQueries({ queryKey: ["trade-payments", kind, target?.id] }),
        client.invalidateQueries({ queryKey: ["dashboard"] }),
        client.invalidateQueries({ queryKey: ["banks"] }),
      ]);
      onClose();
    },
    onError: (cause: Error) => setError(cause.message),
  });

  return (
    <FormSheet visible={Boolean(target)} title={target ? `${showing ? tr("Payments") : tr("Create payment")} · ${target.reference}` : tr("Payment")} onClose={onClose}>
      {showing ? (
        history.isPending ? (
          <Text className="text-sm text-muted">{tr("Loading payments...")}</Text>
        ) : history.isError ? (
          <Text className="text-sm text-bad">{history.error.message}</Text>
        ) : (history.data ?? []).length === 0 ? (
          <Text className="text-sm text-muted">{tr("No payments yet.")}</Text>
        ) : (
          (history.data ?? []).map((payment) => (
            <View key={payment.id} className="flex-row items-center justify-between rounded-xl bg-[#f7f8fb] px-3 py-3">
              <View className="min-w-0 flex-1 pr-3">
                <Text className="text-sm font-semibold text-ink">{payment.method === "bank" ? payment.bankName || tr("Transfer") : tr("Cash")}</Text>
                <Text className="text-xs text-muted">{prettyDay(payment.createdAt)}</Text>
              </View>
              <Text className="text-base font-bold text-ink">{money(payment.amount)}</Text>
            </View>
          ))
        )
      ) : null}
      {showing ? null : (
      <>
      <View className="flex-row items-center justify-between rounded-2xl bg-[#fdecec] px-4 py-3">
        <Text className="text-sm font-semibold text-[#c62828]">{tr("Amount due")}</Text>
        <Text className="text-lg font-bold text-[#c62828]">{money(target?.due ?? 0)}</Text>
      </View>
      <Field label={kind === "purchase" ? tr("Amount paid") : tr("Amount received")} value={amount} keyboard="decimal-pad" onChangeText={setAmount} />
      <View className="flex-row gap-2">
        {(["cash", "bank"] as const).map((option) => (
          <Pressable
            key={option}
            onPress={() => setMethod(option)}
            className={`flex-1 items-center rounded-xl py-3 ${method === option ? "bg-brand" : "border border-line bg-card"}`}
          >
            <Text className={`font-semibold ${method === option ? "text-white" : "text-ink"}`}>{option === "cash" ? tr("Cash") : tr("Transfer")}</Text>
          </Pressable>
        ))}
      </View>
      {method === "bank" ? (
        <>
          <SelectField
            label={tr("Bank")}
            value={bankId}
            placeholder={transferBanks.length ? tr("Choose a bank") : tr("Add a bank under Accounting")}
            options={transferBanks.map((bank) => ({ id: bank.id, title: bank.name, subtitle: money(bank.balance) }))}
            onChange={setBankId}
          />
          <Button
            label={slip?.name || tr("Attach payslip")}
            tone="plain"
            onPress={() => {
              void DocumentPicker.getDocumentAsync({ type: ["image/*", "application/pdf"], copyToCacheDirectory: true }).then((result) => {
                const file = result.canceled ? null : result.assets[0];
                if (file) setSlip({ uri: file.uri, name: file.name, mimeType: file.mimeType });
              });
            }}
          />
        </>
      ) : null}
      {error ? <Notice text={error} /> : null}
      <Button label={mutation.isPending ? tr("Saving...") : tr("Save payment")} disabled={mutation.isPending} onPress={() => { setError(null); mutation.mutate(); }} />
      </>
      )}
    </FormSheet>
  );
}
