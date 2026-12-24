import type { Bank, LedgerTransaction } from "@/lib/api";
import { money } from "@/lib/api";

export const accountExportColumns = [
  "account",
  "accountNumber",
  "accountType",
  "date",
  "reference",
  "type",
  "party",
  "method",
  "direction",
  "amount",
  "payslip",
] as const;

export type AccountExportColumn = (typeof accountExportColumns)[number];

type Translate = (key: string) => string;

export function accountForTransaction(transaction: LedgerTransaction, banks: Bank[]) {
  if (transaction.bankId) return banks.find((bank) => bank.id === transaction.bankId) ?? null;
  if (transaction.method === "cash") return banks.find((bank) => bank.kind === "cash") ?? null;
  return null;
}

export function transactionsForAccount(transactions: LedgerTransaction[], banks: Bank[], accountId: string) {
  const bank = banks.find((item) => item.id === accountId);
  return transactions.filter((transaction) => {
    if (transaction.bankId === accountId) return true;
    return bank?.kind === "cash" && transaction.method === "cash" && !transaction.bankId;
  });
}

export function accountExportHeaders(columns: AccountExportColumn[], t: Translate) {
  return columns.map((column) => columnLabel(column, t));
}

export function accountExportRows(
  transactions: LedgerTransaction[],
  banks: Bank[],
  columns: AccountExportColumn[],
  t: Translate,
) {
  return transactions.map((transaction) => {
    const bank = accountForTransaction(transaction, banks);
    return columns.map((column) => cellValue(column, transaction, bank, t));
  });
}

function columnLabel(column: AccountExportColumn, t: Translate) {
  if (column === "account") return t("account");
  if (column === "accountNumber") return t("accountNumber");
  if (column === "accountType") return `${t("account")} ${t("accountType")}`;
  if (column === "date") return t("date");
  if (column === "reference") return t("reference");
  if (column === "type") return t("type");
  if (column === "party") return t("party");
  if (column === "method") return t("method");
  if (column === "direction") return t("direction");
  if (column === "amount") return t("amount");
  return t("payslip");
}

function cellValue(column: AccountExportColumn, transaction: LedgerTransaction, bank: Bank | null, t: Translate) {
  if (column === "account") return bank?.name ?? transaction.bankName ?? "";
  if (column === "accountNumber") return bank?.accountNumber ?? transaction.accountNumber ?? "";
  if (column === "accountType") return (bank?.kind ?? transaction.accountKind) === "cash" ? t("cash") : t("bank");
  if (column === "date") return new Date(transaction.createdAt).toLocaleString();
  if (column === "reference") return transaction.reference;
  if (column === "type") return sourceLabel(transaction.source, t);
  if (column === "party") return transaction.partyName;
  if (column === "method") return transaction.method === "bank" ? t("transfer") : t("cash");
  if (column === "direction") return transaction.direction === "in" ? t("directionIn") : t("directionOut");
  if (column === "amount") return money(transaction.amount);
  return transaction.payslipUrl ?? "";
}

export function sourceLabel(source: string, t: Translate) {
  if (source === "sale") return t("sale");
  if (source === "sale-return") return t("saleReturn");
  if (source === "purchase-return") return t("purchaseReturn");
  if (source === "expense") return t("expense");
  if (source === "purchase") return t("purchase");
  return source;
}
