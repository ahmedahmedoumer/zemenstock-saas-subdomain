export function nextReference(documents: { reference: string }[], prefix: string) {
  const pattern = new RegExp(`^${prefix}_(\\d+)$`);
  let max = 0;
  for (const document of documents) {
    const match = pattern.exec(document.reference);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}_${String(max + 1).padStart(4, '0')}`;
}
