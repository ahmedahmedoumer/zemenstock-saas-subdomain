import type { Bank, LedgerTransaction } from "@/lib/api";
import { money, prettyDay } from "@/lib/format";

export const accountExportColumns = [
  { id: "account", label: "Account" },
  { id: "accountNumber", label: "Account number" },
  { id: "accountType", label: "Account type" },
  { id: "date", label: "Date" },
  { id: "reference", label: "Reference" },
  { id: "type", label: "Transaction type" },
  { id: "party", label: "Party" },
  { id: "method", label: "Method" },
  { id: "direction", label: "Direction" },
  { id: "amount", label: "Amount" },
  { id: "payslip", label: "Payslip" },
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
  if (column === "accountType") return (bank?.kind ?? "bank") === "cash" ? "Cash" : "Bank";
  if (column === "date") return prettyDay(transaction.createdAt);
  if (column === "reference") return transaction.reference;
  if (column === "type") return sourceLabel(transaction.source);
  if (column === "party") return transaction.partyName;
  if (column === "method") return transaction.method === "bank" ? "Transfer" : "Cash";
  if (column === "direction") return transaction.direction === "in" ? "In" : "Out";
  if (column === "amount") return money(transaction.amount);
  return transaction.payslipUrl ?? "";
}

function sourceLabel(source: string) {
  if (source === "sale") return "Sale";
  if (source === "purchase") return "Purchase";
  if (source === "expense") return "Expense";
  if (source === "sale-return") return "Sale return";
  if (source === "purchase-return") return "Purchase return";
  return source;
}
