export type CustomPaletteKind = 'paper' | 'ink' | 'highlighter';

const STORAGE_KEYS: Record<CustomPaletteKind, string> = {
  paper: 'qingzhi-custom-paper-colors-v1',
  ink: 'qingzhi-custom-ink-colors-v1',
  highlighter: 'qingzhi-custom-highlighter-colors-v1',
};

const MAX_CUSTOM_COLORS = 18;
const SIX_HEX_RE = /^[0-9A-F]{6}$/;

/**
 * Cleans user input while typing a 6-digit hex color (strips optional leading # and non-hex chars).
 */
export function sanitizeHexDigits(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[^0-9a-fA-F]/g, '')
    .toUpperCase()
    .slice(0, 6);
}

/**
 * Normalizes a 6-digit hex color (with or without leading '#') into '#RRGGBB', or returns null if incomplete/invalid.
 */
export function normalizeHexColor(raw: string): string | null {
  const digits = raw.trim().replace(/^#+/, '').toUpperCase();
  if (!SIX_HEX_RE.test(digits)) return null;
  return `#${digits}`;
}

/**
 * Returns true if a '#RRGGBB' color is perceptually dark (sRGB ITU-R BT.601 luminance < 130).
 */
export function isHexColorDark(hex: string): boolean {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return false;
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 130;
}

export function loadCustomColors(kind: CustomPaletteKind): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS[kind]);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const norm = normalizeHexColor(item);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        out.push(norm);
      }
      if (out.length >= MAX_CUSTOM_COLORS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function saveCustomColors(kind: CustomPaletteKind, colors: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const c of colors) {
    const norm = normalizeHexColor(c);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
    if (out.length >= MAX_CUSTOM_COLORS) break;
  }
  try {
    window.localStorage.setItem(STORAGE_KEYS[kind], JSON.stringify(out));
  } catch {
    // ignore storage quota errors
  }
  return out;
}

export function addCustomColor(
  kind: CustomPaletteKind,
  existing: string[],
  rawHex: string
): { hex: string | null; next: string[] } {
  const norm = normalizeHexColor(rawHex);
  if (!norm) return { hex: null, next: existing };
  const withoutDup = existing.filter((c) => c.toUpperCase() !== norm);
  const next = saveCustomColors(kind, [norm, ...withoutDup]);
  return { hex: norm, next };
}

export function removeCustomColor(
  kind: CustomPaletteKind,
  existing: string[],
  targetHex: string
): string[] {
  const upper = targetHex.toUpperCase();
  return saveCustomColors(
    kind,
    existing.filter((c) => c.toUpperCase() !== upper)
  );
}
