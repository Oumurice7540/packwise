/**
 * Shared safe HTML escaping and resilient localStorage JSON helpers.
 */

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function safeReadJSON(
  key,
  fallback,
  validator = null,
  storage = typeof localStorage !== "undefined" ? localStorage : null,
) {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (raw === null || raw === "") return fallback;
    const parsed = JSON.parse(raw);
    if (validator && !validator(parsed)) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

export function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export function isPositiveRows(v) {
  return (
    Array.isArray(v) &&
    v.every(
      (r) =>
        isPlainObject(r) &&
        typeof r.name === "string" &&
        Array.isArray(r.size) &&
        r.size.length === 3 &&
        r.size.every((n) => typeof n === "number" && Number.isFinite(n) && n > 0) &&
        typeof r.weight === "number" &&
        Number.isFinite(r.weight) &&
        r.weight >= 0 &&
        typeof r.qty === "number" &&
        Number.isInteger(r.qty) &&
        r.qty >= 1,
    )
  );
}
