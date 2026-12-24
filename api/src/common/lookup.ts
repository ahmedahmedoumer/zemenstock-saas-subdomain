/** Rows by id, so finding one does not walk the list. */
export function asMap<T extends { id: string }>(rows: T[]) {
  return new Map(rows.map((row) => [row.id, row]));
}

/** A LIKE pattern for "contains this text", with the text's own wildcards taken literally. */
export function contains(text: string) {
  return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}

export function groupBy<T, K>(rows: T[], key: (row: T) => K) {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const list = groups.get(key(row));
    if (list) list.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}
