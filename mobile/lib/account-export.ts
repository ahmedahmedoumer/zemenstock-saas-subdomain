import type { Bank, LedgerTransaction } from "@/lib/api";
import { money, prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";

export const accountExportColumns = [
  { id: "account", get label() { return tr("Account"); } },
  { id: "accountNumber", get label() { return tr("Account number"); } },
  { id: "accountType", get label() { return tr("Account type"); } },
  { id: "date", get label() { return tr("Date"); } },
  { id: "reference", get label() { return tr("Reference"); } },
  { id: "type", get label() { return tr("Transaction type"); } },
  { id: "party", get label() { return tr("Party"); } },
  { id: "method", get label() { return tr("Method"); } },
  { id: "direction", get label() { return tr("Direction"); } },
  { id: "amount", get label() { return tr("Amount"); } },
  { id: "payslip", get label() { return tr("Payslip"); } },
] as const;

export type AccountExportColumn = (typeof accountExportColumns)[number]["id"];

export const defaultAccountExportColumns = accountExportColumns.filter((column) => column.id !== "payslip").map((column) => column.id);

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

export function accountExportHeaders(columns: AccountExportColumn[]) {
  return columns.map((column) => accountExportColumns.find((item) => item.id === column)?.label ?? column);
}

export function accountExportRows(transactions: LedgerTransaction[], banks: Bank[], columns: AccountExportColumn[]) {
  return transactions.map((transaction) => {
    const bank = accountForTransaction(transaction, banks);
    return columns.map((column) => cellValue(column, transaction, bank));
  });
}

function cellValue(column: AccountExportColumn, transaction: LedgerTransaction, bank: Bank | null) {
  if (column === "account") return bank?.name ?? transaction.bankName ?? "";
  if (column === "accountNumber") return bank?.accountNumber ?? "";
  if (column === "accountType") return (bank?.kind ?? "bank") === "cash" ? tr("Cash") : tr("Bank");
  if (column === "date") return prettyDay(transaction.createdAt);
  if (column === "reference") return transaction.reference;
  if (column === "type") return sourceLabel(transaction.source);
  if (column === "party") return transaction.partyName;
  if (column === "method") return transaction.method === "bank" ? tr("Transfer") : tr("Cash");
  if (column === "direction") return transaction.direction === "in" ? tr("In") : tr("Out");
  if (column === "amount") return money(transaction.amount);
  return transaction.payslipUrl ?? "";
}

function sourceLabel(source: string) {
  if (source === "sale") return tr("Sale");
  if (source === "purchase") return tr("Purchase");
  if (source === "expense") return tr("Expense");
  if (source === "sale-return") return tr("Sale return");
  if (source === "purchase-return") return tr("Purchase return");
  return source;
}
