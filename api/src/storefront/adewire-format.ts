export function publicAsset(origin: string, url: string | null | undefined) {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${origin}${url.startsWith('/') ? url : `/${url}`}`;
}

export function proformaPdf(lines: string[]) {
  const commands = ['BT', '/F1 11 Tf', '48 780 Td', '16 TL'];
  for (const line of lines.slice(0, 40)) {
    commands.push(`(${pdfText(line)}) Tj`, 'T*');
  }
  commands.push('ET');
  const stream = commands.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n`;
  body += '0000000000 65535 f \n';
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body);
}

function pdfText(value: string) {
  return value.replace(/[^\x20-\x7E]/g, ' ').replace(/[()\\]/g, (char) => `\\${char}`);
}

export const storePages: Record<string, { title: string; content: string }> = {
  about: {
    title: 'About Ade Wire',
    content:
      'Ade Wire sells technology and supplies from the ZemenStock inventory. Prices and availability on this shop come from the online warehouse.',
  },
  returns: {
    title: 'Returns and replacements',
    content:
      'Contact the store with your order reference if an item arrives damaged or incorrect. Orders can be cancelled from your account before they ship.',
  },
  shipping: {
    title: 'Shipping rates',
    content: 'Shipping choices and prices are listed at checkout. Store pickup is available.',
  },
  'privacy-policy': {
    title: 'Privacy policy',
    content:
      'The shop stores your name, phone, email, and orders so it can fulfill purchases. Passwords are stored hashed. We do not sell customer lists.',
  },
  terms: {
    title: 'Terms and conditions',
    content:
      'An order is accepted when you receive an order reference. Stock is reserved at that moment. Payment follows the method you choose at checkout.',
  },
};
