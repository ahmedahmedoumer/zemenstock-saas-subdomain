import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

export type Found = { text: string; where: string };

/** The assistant answers with fixed samples until it is connected, so its wording waits for that. */
const SKIPPED = ["assistant.tsx", "+html.tsx", "locales"];

export function sourceFiles(folder: string, only = /\.tsx?$/): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name);
    if (SKIPPED.includes(entry.name) || entry.name === "node_modules") return [];
    if (entry.isDirectory()) return sourceFiles(file, only);
    return only.test(entry.name) && !/\.(spec|test|e2e)\./.test(entry.name) ? [file] : [];
  });
}

function parse(file: string) {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

function place(source: ts.SourceFile, node: ts.Node) {
  return `${source.fileName}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
}

/** The fixed sentences an expression can give. A value inside one shows as {name}. */
function sentences(node: ts.Node): string[] {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    let index = 0;
    return [node.head.text + node.templateSpans.map((span) => `{v${(index += 1)}}${span.literal.text}`).join("")];
  }
  if (ts.isConditionalExpression(node)) return [...sentences(node.whenTrue), ...sentences(node.whenFalse)];
  if (ts.isBinaryExpression(node)) return [...sentences(node.left), ...sentences(node.right)];
  if (ts.isParenthesizedExpression(node)) return sentences(node.expression);
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.flatMap((item) => (ts.isPropertyAssignment(item) && item.name.getText() === "message" ? sentences(item.initializer) : []));
  }
  return [];
}

const ERRORS = /(Exception|^Error|ApiError|NetworkError|setError|setExportError|^fail)$/;

/** Every text given to `tr`, and every error message, in these files. */
export function textsIn(files: string[]): { labels: Found[]; errors: Found[] } {
  const labels: Found[] = [];
  const errors: Found[] = [];
  for (const file of files) {
    const source = parse(file);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const name = node.expression.getText();
        const argument = node.arguments?.[0];
        if (argument && name === "tr") labels.push(...sentences(argument).map((text) => ({ text, where: place(source, node) })));
        const shown = name === "fail" ? node.arguments?.[2] : argument;
        if (shown && ERRORS.test(name.split(".").pop() ?? "")) {
          errors.push(...sentences(shown).filter((text) => /[A-Za-z]{3}/.test(text)).map((text) => ({ text, where: place(source, node) })));
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { labels, errors };
}

const SHOWN = /^(label|title|placeholder|accessibilityLabel|detail|text|hint|subtitle|leftLabel|rightLabel|headerBackTitle)$/;

/** English that a screen shows without going through `tr`. */
export function untranslated(files: string[]): Found[] {
  const found: Found[] = [];
  const reads = (text: string) => /[A-Za-z]{2}/.test(text) && !/^(Abebe Shop|owner@abebe\.et|\+2519|English|PDF|Excel)/.test(text.trim());
  for (const file of files) {
    const source = parse(file);
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node) && reads(node.text)) found.push({ text: node.text.trim(), where: place(source, node) });
      if (ts.isJsxExpression(node) && node.expression && ts.isJsxElement(node.parent)) {
        for (const text of sentences(node.expression)) if (reads(text.replace(/\{v\d+\}/g, ""))) found.push({ text, where: place(source, node) });
      }
      if ((ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) && SHOWN.test(node.name.getText()) && node.initializer) {
        const value = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
        for (const text of value ? sentences(value) : []) if (reads(text.replace(/\{v\d+\}/g, ""))) found.push({ text, where: place(source, node) });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}
