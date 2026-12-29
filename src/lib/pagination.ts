export function pageCountFor(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** Reads a 1-based page number from the URL and clamps it to the data. */
export function pageFromParam(
  value: string | undefined,
  total: number,
  pageSize: number,
): number {
  const parsed = Number(value);
  const page = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  return Math.min(page, pageCountFor(total, pageSize));
}

export function offsetFor(page: number, pageSize: number): number {
  return (page - 1) * pageSize;
}

/** `/cash?page=2`, or the plain path on page one. */
export function pageHref(
  path: string,
  page: number,
  param = "page",
  extra: Record<string, string | undefined> = {},
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(extra)) {
    if (value) params.set(key, value);
  }
  if (page > 1) params.set(param, String(page));
  return params.size ? `${path}?${params.toString()}` : path;
}
