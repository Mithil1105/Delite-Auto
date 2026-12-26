// Website product addresses, kept free of server-only code so every side can use them.

function slugifyName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function buildStableSlug(name: string, odooTemplateId: number): string {
  return `${slugifyName(name)}--${odooTemplateId}`;
}

export function odooIdFromSlug(slug: string): number | null {
  const match = /--(\d+)$/.exec(slug);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isFinite(id) ? id : null;
}
