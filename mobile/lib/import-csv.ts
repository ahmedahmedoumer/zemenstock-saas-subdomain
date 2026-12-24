import * as DocumentPicker from "expo-document-picker";
import { request } from "@/lib/api";

export type ImportResult = { created: number; errors: string[] };

export type CsvFile = {
  uri: string;
  name: string;
  mimeType?: string;
  file?: File;
};

export async function pickCsv() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["text/csv", "text/comma-separated-values", "text/plain", "application/vnd.ms-excel"],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const file = result.assets[0];
  if (!file?.name.toLowerCase().endsWith(".csv")) throw new Error("Choose a .csv file. Download the sample if you need the columns.");
  return file;
}

export function importCsv(path: string, file: CsvFile) {
  const body = new FormData();
  if (file.file) body.append("file", file.file, file.name);
  else body.append("file", { uri: file.uri, name: file.name, type: file.mimeType || "text/csv" } as unknown as Blob);
  return request<ImportResult>(path, { method: "POST", body });
}
