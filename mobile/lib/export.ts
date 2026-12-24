import { Share } from "react-native";

function cell(value: string) {
  const text = value.replaceAll('"', '""');
  return /[",\n]/.test(text) ? `"${text}"` : text;
}

export async function exportTable(title: string, headers: string[], rows: string[][]) {
  const csv = [headers, ...rows].map((row) => row.map((value) => cell(String(value))).join(",")).join("\n");
  await Share.share({ title, message: csv });
}
