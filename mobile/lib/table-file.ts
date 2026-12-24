import { Directory, File, Paths } from "expo-file-system";
import { StorageAccessFramework } from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Alert, Platform } from "react-native";

const downloadFolder = new File(Paths.document, "download-folder.txt");
let saving = false;

export async function shareTextFile(name: string, content: string, mime: string) {
  if (Platform.OS === "web") {
    await downloadInBrowser(name, content, mime);
    return;
  }
  if (Platform.OS === "android") {
    if (saving) return;
    saving = true;
    try {
      await saveToAndroidDownloads(name, content, mime);
      Alert.alert("Downloaded", `${name} is in your Downloads folder.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save the file.";
      Alert.alert("Could not download", message);
    } finally {
      saving = false;
    }
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(content);
  if (!(await Sharing.isAvailableAsync())) throw new Error("This device cannot save files.");
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name });
}

/**
 * Saves a PNG held as base64. Android puts it in Downloads, iOS opens the share sheet where it
 * can be saved to Photos or Files, and the browser downloads it.
 */
export async function savePng(name: string, base64: string) {
  const data = base64.replace(/^data:image\/png;base64,/, "").replace(/\s/g, "");
  if (Platform.OS === "web") {
    const link = document.createElement("a");
    link.href = `data:image/png;base64,${data}`;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return `Saved ${name}.`;
  }
  if (Platform.OS === "android") {
    if (!(await writePublicDownload(name, data, "base64"))) {
      const directoryUri = await androidDownloadDirectory();
      const base = name.replace(/\.[^.]+$/, "") || "download";
      const fileUri = await StorageAccessFramework.createFileAsync(directoryUri, base, "image/png");
      await StorageAccessFramework.writeAsStringAsync(fileUri, data, { encoding: "base64" });
    }
    return `Saved ${name} to your Downloads folder.`;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(data, { encoding: "base64" });
  if (!(await Sharing.isAvailableAsync())) throw new Error("This device cannot save files.");
  await Sharing.shareAsync(file.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: name });
  return null;
}

async function downloadInBrowser(name: string, content: string, mime: string) {
  const savePicker = (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  if (savePicker) {
    try {
      const handle = await savePicker({
        suggestedName: name,
        types: [{ description: name, accept: { [mime]: [extensionOf(name)] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(new Blob([content], { type: mime }));
      await writable.close();
      return;
    } catch (error) {
      if (isCancel(error)) throw new Error("Save cancelled.");
    }
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type SaveFilePicker = (options: {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}) => Promise<{
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
}>;

async function saveToAndroidDownloads(name: string, content: string, mime: string) {
  if (await writePublicDownload(name, content)) return;
  const directoryUri = await androidDownloadDirectory();
  const base = name.replace(/\.[^.]+$/, "") || "download";
  const fileUri = await StorageAccessFramework.createFileAsync(directoryUri, base, mime);
  await StorageAccessFramework.writeAsStringAsync(fileUri, content);
}

async function writePublicDownload(name: string, content: string, encoding: "utf8" | "base64" = "utf8") {
  try {
    const file = new File("file:///storage/emulated/0/Download", name);
    if (file.exists) file.delete();
    file.create();
    await file.write(content, { encoding });
    return file.exists;
  } catch {
    return false;
  }
}

async function androidDownloadDirectory() {
  const saved = savedDownloadUri();
  if (saved && (await canUseDirectory(saved))) return saved;
  const permissions = await StorageAccessFramework.requestDirectoryPermissionsAsync(
    StorageAccessFramework.getUriForDirectoryInRoot("Download"),
  );
  if (!permissions.granted) throw new Error("Allow the Download folder so the file can be saved there.");
  rememberDownloadUri(permissions.directoryUri);
  return permissions.directoryUri;
}

async function canUseDirectory(uri: string) {
  try {
    await StorageAccessFramework.readDirectoryAsync(uri);
    return true;
  } catch {
    return false;
  }
}

function savedDownloadUri() {
  if (!downloadFolder.exists) return null;
  const uri = downloadFolder.textSync().trim();
  return uri || null;
}

function rememberDownloadUri(uri: string) {
  if (downloadFolder.exists) downloadFolder.delete();
  downloadFolder.create();
  downloadFolder.writeSync(uri);
}

export async function exportPdf(title: string, headers: string[], rows: string[][]) {
  const safe = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "list";
  await shareTextFile(`${safe}.pdf`, buildPdf(title, headers, rows), "application/pdf");
}

export async function exportCsv(title: string, headers: string[], rows: string[][]) {
  const safe = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "list";
  const body = [headers, ...rows]
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","))
    .join("\n");
  await shareTextFile(`${safe}.csv`, body, "text/csv");
}

export async function downloadSample(name: string, csv: string) {
  if (Platform.OS === "web") {
    await downloadInBrowser(name, csv, "text/csv");
    return `Saved ${name}.`;
  }
  if (Platform.OS === "ios") {
    await saveOnIos(name, csv, "text/csv");
    return `Saved ${name}.`;
  }
  await saveToAndroidDownloads(name, csv, "text/csv");
  return `${name} is in your Downloads folder.`;
}

async function saveOnIos(name: string, content: string, mime: string) {
  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (isCancel(error)) throw new Error("Save cancelled.");
    throw error;
  }
  await writeInto(directory, name, content, mime);
}

async function writeInto(directory: Directory, name: string, content: string, mime: string) {
  const current = new File(directory, name);
  if (current.exists) current.delete();
  const file = directory.createFile(name, mime);
  await file.write(content);
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot) : ".csv";
}

function isCancel(error: unknown) {
  if (error instanceof DOMException && error.name === "AbortError") return true;
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return message.includes("cancel");
}

function buildPdf(title: string, headers: string[], rows: string[][]) {
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 32;
  const size = 8;
  const rowHeight = 14;
  const columns = Math.max(headers.length, 1);
  const columnWidth = (pageWidth - margin * 2) / columns;
  const headerY = pageHeight - margin - 28;
  const perPage = Math.max(1, Math.floor((headerY - margin) / rowHeight) - 1);
  const chunks: string[][][] = [];
  for (let index = 0; index < rows.length; index += perPage) chunks.push(rows.slice(index, index + perPage));
  if (!chunks.length) chunks.push([]);

  const pages = chunks.map((chunk, pageIndex) => {
    let stream = line(margin, pageHeight - margin - 4, `${title}   ${pageIndex + 1} / ${chunks.length}`, 12, pageWidth - margin * 2);
    headers.forEach((header, column) => {
      stream += line(margin + column * columnWidth, headerY, header, size, columnWidth - 6);
    });
    stream += `${margin} ${(headerY - 3).toFixed(1)} m ${(pageWidth - margin).toFixed(1)} ${(headerY - 3).toFixed(1)} l S\n`;
    chunk.forEach((row, rowIndex) => {
      const y = headerY - (rowIndex + 1) * rowHeight;
      headers.forEach((_, column) => {
        stream += line(margin + column * columnWidth, y, row[column] ?? "", size, columnWidth - 6);
      });
    });
    return stream;
  });

  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids: string[] = [];
  pages.forEach((stream, index) => {
    const contentId = 4 + index * 2;
    const pageId = contentId + 1;
    kids.push(`${pageId} 0 R`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    );
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((data, index) => {
    offsets[index + 1] = pdf.length;
    pdf += `${index + 1} 0 obj\n${data}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
}

function line(x: number, y: number, value: string, size: number, width: number) {
  const max = Math.max(1, Math.floor(width / (size * 0.5)));
  const text = winAnsi(value);
  const shown = text.length > max ? `${text.slice(0, Math.max(1, max - 3))}...` : text;
  return `BT /F1 ${size} Tf 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escapePdf(shown)}) Tj ET\n`;
}

function winAnsi(value: string) {
  return value.replace(/[^\x20-\x7E]/g, "?");
}

function escapePdf(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}
