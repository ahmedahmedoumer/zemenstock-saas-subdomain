"use client";

import { Bank, imageSrc, money } from "@/lib/api";
import { useAppearance } from "@/lib/appearance";

export function BankPaymentFields({
  banks,
  bankId,
  onBankId,
  onFile,
}: {
  banks: Bank[];
  bankId: string;
  onBankId: (id: string) => void;
  onFile: (file: File | null) => void;
}) {
  const { t } = useAppearance();
  const choices = banks.filter((bank) => bank.kind !== "cash");
  const selected = choices.find((bank) => bank.id === bankId) ?? null;
  return (
    <div className="space-y-2">
      <label className="block text-sm text-zinc-500">
        {t("bank")}
        <select
          value={bankId}
          onChange={(event) => onBankId(event.target.value)}
          className="mt-1 h-10 w-full rounded-md border border-zinc-200 px-3 text-sm text-zinc-800"
        >
          {choices.length === 0 ? <option value="">{t("addBankUnderAccounting")}</option> : null}
          {choices.map((bank) => (
            <option key={bank.id} value={bank.id}>
              {bank.name} · {money(bank.balance)}
            </option>
          ))}
        </select>
      </label>
      {selected ? (
        <p className={`text-sm ${selected.balance < 0 ? "text-rose-500" : "text-zinc-500"}`}>
          {t("balance")} {money(selected.balance)}. {t("negativeBalanceAllowed")}
        </p>
      ) : null}
      <label className="block text-sm text-zinc-500">
        {t("payslip")}
        <input
          type="file"
          accept="image/*,.pdf,application/pdf"
          className="mt-1 block w-full text-sm text-zinc-700"
          onChange={(event) => onFile(event.target.files?.[0] ?? null)}
        />
      </label>
    </div>
  );
}

export function PayslipLink({ url }: { url: string | null | undefined }) {
  const { t } = useAppearance();
  const href = imageSrc(url ?? null);
  if (!href) return <span className="text-zinc-300">—</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-[var(--theme)]">
      {t("viewPayslip")}
    </a>
  );
}
