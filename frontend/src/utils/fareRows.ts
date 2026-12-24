/** Missing information is still relevant when another platform supplies it. */
export function fareRows<T extends Record<string, string | null | undefined>>(rows: T[]) {
  const labels = Object.keys(rows[0] ?? {}) as (keyof T & string)[];
  return labels.flatMap((label) => {
    const values = rows.map((row) => row[label] || '未提供');
    const distinct = new Set(values);
    if (distinct.size === 1 && distinct.has('未提供')) return [];
    return [{ label, values, identical: distinct.size === 1 }];
  });
}
