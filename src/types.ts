import type { Timestamp } from 'firebase/firestore';

export const MAX_FOLDER_NAME_LEN = 50;
export const MAX_NOTEBOOK_NAME_LEN = 50;
export const MAX_NOTE_TITLE_LEN = 120;
export const MAX_NOTE_CONTENT_LEN = 50000;
export const MAX_CHECKLIST_JSON_LEN = 20000;
export const MAX_DRAWING_JSON_LEN = 400000;
export const MAX_PAGES_PER_NOTE = 60;

export const NOTEBOOK_COLORS = [
  '#007AFF',
  '#34C759',
  '#FF9500',
  '#FF3B30',
  '#5856D6',
  '#30B0C7',
] as const;

export const NOTEBOOK_ICONS = [
  'book',
  'leaf',
  'star',
  'lightbulb',
  'check',
  'pen',
  'heart',
  'folder',
] as const;

export type NotebookIcon = (typeof NOTEBOOK_ICONS)[number];

export const PAPER_STYLES = [
  'blank',
  'lined',
  'grid',
  'dotted',
  'cornell',
  'custom',
] as const;
export type PaperStyle = (typeof PAPER_STYLES)[number];

export const PAPER_COLORS = [
  { id: 'auto', label: '跟随主题', value: '' },
  { id: 'pure', label: '纯净冷白', value: '#FFFFFF' },
  { id: 'snow', label: '柔和冰白', value: '#F8FAFC' },
  { id: 'cream', label: '护眼米黄', value: '#F7EEDB' },
  { id: 'kraft', label: '复古牛皮', value: '#EFE2CB' },
  { id: 'blush', label: '樱花淡粉', value: '#FDF2F4' },
  { id: 'peach', label: '柔光蜜桃', value: '#FFF4EB' },
  { id: 'sage', label: '淡青绿', value: '#EEF6F0' },
  { id: 'mist', label: '云朵浅蓝', value: '#EFF5FC' },
  { id: 'lavender', label: '雾感浅紫', value: '#F4F1FA' },
  { id: 'slate', label: '深夜石板', value: '#1F2430' },
  { id: 'chalkboard', label: '黑板深绿', value: '#1D332B' },
] as const;

export const EDITOR_MODES = ['mixed', 'text', 'draw', 'whiteboard'] as const;
export type EditorMode = (typeof EDITOR_MODES)[number];

export type ThemeMode = 'light' | 'warm' | 'dark';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

/** [x, y, pressure] in logical page coordinates (width = 1000). */
export type StrokePoint = [number, number, number];

export type BrushTool = 'fountain' | 'ballpoint' | 'pencil' | 'highlighter' | 'pen';
export type LineStyle = 'solid' | 'dashed' | 'dotted';
export type SnappedShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse';

export interface SnappedShape {
  kind: SnappedShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DrawingStroke {
  id: string;
  tool: BrushTool;
  color: string;
  size: number;
  lineStyle?: LineStyle;
  points: StrokePoint[];
  shape?: SnappedShape;
}

export interface NotebookPage {
  id: string;
  paperStyle: PaperStyle;
  /** '' means follow app theme; otherwise '#RRGGBB'. */
  paperColor: string;
  width: number;
  height: number;
  strokes: DrawingStroke[];
  /** Local IndexedDB asset ID for PDF page image, imported photo, or custom template. */
  bgAssetId?: string;
  /** Original PDF file asset ID in IndexedDB for lossless vector PDF export. */
  pdfDocId?: string;
  /** 1-based page number inside pdfDocId. */
  pdfPageNum?: number;
  /** Optional short page label, e.g. '讲义第 1 页'. */
  label?: string;
}

export interface DrawingDocumentV2 {
  v: 2;
  pages: NotebookPage[];
}

export interface Folder {
  id: string;
  ownerId: string;
  name: string;
  parentId: string;
  color: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Notebook {
  id: string;
  ownerId: string;
  folderId?: string;
  name: string;
  color: string;
  icon: NotebookIcon;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Note {
  id: string;
  ownerId: string;
  notebookId: string;
  title: string;
  content: string;
  checklistJson: string;
  drawingJson: string;
  paperStyle: PaperStyle;
  mode: EditorMode;
  pinned: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface NoteDraft {
  notebookId: string;
  title: string;
  content: string;
  checklist: ChecklistItem[];
  pages: NotebookPage[];
  activePageIndex: number;
  paperStyle: PaperStyle;
  mode: EditorMode;
  pinned: boolean;
}

export const DEFAULT_PAGE_WIDTH = 1000;
export const DEFAULT_PAGE_HEIGHT = 1280;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const VALID_BRUSH_TOOLS = new Set<string>([
  'fountain',
  'ballpoint',
  'pencil',
  'highlighter',
  'pen',
]);

const VALID_LINE_STYLES = new Set<string>(['solid', 'dashed', 'dotted']);
const VALID_SHAPE_KINDS = new Set<string>(['line', 'arrow', 'rect', 'ellipse']);

export function makePageId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createBlankPage(
  paperStyle: PaperStyle = 'lined',
  paperColor = '',
  strokes: DrawingStroke[] = [],
  options?: {
    height?: number;
    bgAssetId?: string;
    pdfDocId?: string;
    pdfPageNum?: number;
    label?: string;
  }
): NotebookPage {
  return {
    id: makePageId(),
    paperStyle,
    paperColor: paperColor && HEX_COLOR_RE.test(paperColor) ? paperColor : '',
    width: DEFAULT_PAGE_WIDTH,
    height: options?.height || DEFAULT_PAGE_HEIGHT,
    strokes,
    ...(options?.bgAssetId ? { bgAssetId: options.bgAssetId } : {}),
    ...(options?.pdfDocId ? { pdfDocId: options.pdfDocId } : {}),
    ...(typeof options?.pdfPageNum === 'number' ? { pdfPageNum: options.pdfPageNum } : {}),
    ...(options?.label ? { label: options.label } : {}),
  };
}

export function createEmptyDraft(notebookId = ''): NoteDraft {
  return {
    notebookId,
    title: '',
    content: '',
    checklist: [],
    pages: [createBlankPage('lined')],
    activePageIndex: 0,
    paperStyle: 'lined',
    mode: 'mixed',
    pinned: false,
  };
}

export function parseChecklist(raw: string): ChecklistItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.text === 'string')
      .map((item) => ({
        id: item.id,
        text: item.text,
        done: Boolean(item.done),
      }));
  } catch {
    return [];
  }
}

function sanitizeShape(raw: unknown): SnappedShape | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.kind === 'string' &&
    VALID_SHAPE_KINDS.has(r.kind) &&
    typeof r.x1 === 'number' &&
    typeof r.y1 === 'number' &&
    typeof r.x2 === 'number' &&
    typeof r.y2 === 'number'
  ) {
    return {
      kind: r.kind as SnappedShapeKind,
      x1: Math.round(r.x1 * 10) / 10,
      y1: Math.round(r.y1 * 10) / 10,
      x2: Math.round(r.x2 * 10) / 10,
      y2: Math.round(r.y2 * 10) / 10,
    };
  }
  return undefined;
}

function sanitizeStrokeList(raw: unknown): DrawingStroke[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s) => {
      if (!s || typeof s !== 'object') return false;
      const rec = s as Record<string, unknown>;
      return (
        typeof rec.id === 'string' &&
        typeof rec.tool === 'string' &&
        VALID_BRUSH_TOOLS.has(rec.tool) &&
        typeof rec.color === 'string' &&
        typeof rec.size === 'number' &&
        Array.isArray(rec.points)
      );
    })
    .map((s) => {
      const rec = s as Record<string, unknown>;
      const lineStyle =
        typeof rec.lineStyle === 'string' && VALID_LINE_STYLES.has(rec.lineStyle)
          ? (rec.lineStyle as LineStyle)
          : undefined;
      const shape = sanitizeShape(rec.shape);
      return {
        id: String(rec.id),
        tool: rec.tool as BrushTool,
        color: String(rec.color),
        size: Number(rec.size),
        ...(lineStyle && lineStyle !== 'solid' ? { lineStyle } : {}),
        points: rec.points as StrokePoint[],
        ...(shape ? { shape } : {}),
      };
    });
}

function isValidPaperStyleValue(v: unknown): v is PaperStyle {
  return typeof v === 'string' && (PAPER_STYLES as readonly string[]).includes(v);
}

/**
 * Parses both legacy v1 stroke arrays and v2 multi-page notebook documents.
 */
export function parsePages(raw: string, fallbackPaperStyle: PaperStyle = 'lined'): NotebookPage[] {
  const safeFallback = isValidPaperStyleValue(fallbackPaperStyle) ? fallbackPaperStyle : 'lined';
  if (!raw) return [createBlankPage(safeFallback)];

  try {
    const parsed: unknown = JSON.parse(raw);

    if (Array.isArray(parsed)) {
      const legacyStrokes = sanitizeStrokeList(parsed);
      return [createBlankPage(safeFallback, '', legacyStrokes, { height: 760 })];
    }

    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).v === 2 &&
      Array.isArray((parsed as Record<string, unknown>).pages)
    ) {
      const rawPages = (parsed as { pages: unknown[] }).pages.slice(0, MAX_PAGES_PER_NOTE);
      const result: NotebookPage[] = rawPages
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p) => {
          const ps = isValidPaperStyleValue(p.paperStyle) ? p.paperStyle : safeFallback;
          const pc =
            typeof p.paperColor === 'string' && HEX_COLOR_RE.test(p.paperColor)
              ? p.paperColor
              : '';
          const w =
            typeof p.width === 'number' && p.width >= 300 && p.width <= 3000
              ? Math.round(p.width)
              : DEFAULT_PAGE_WIDTH;
          const h =
            typeof p.height === 'number' && p.height >= 300 && p.height <= 4000
              ? Math.round(p.height)
              : DEFAULT_PAGE_HEIGHT;
          return {
            id: typeof p.id === 'string' && p.id ? p.id.slice(0, 64) : makePageId(),
            paperStyle: ps,
            paperColor: pc,
            width: w,
            height: h,
            strokes: sanitizeStrokeList(p.strokes),
            ...(typeof p.bgAssetId === 'string' && p.bgAssetId
              ? { bgAssetId: p.bgAssetId.slice(0, 80) }
              : {}),
            ...(typeof p.pdfDocId === 'string' && p.pdfDocId
              ? { pdfDocId: p.pdfDocId.slice(0, 80) }
              : {}),
            ...(typeof p.pdfPageNum === 'number' && p.pdfPageNum >= 1
              ? { pdfPageNum: Math.round(p.pdfPageNum) }
              : {}),
            ...(typeof p.label === 'string' && p.label
              ? { label: p.label.slice(0, 40) }
              : {}),
          };
        });

      return result.length > 0 ? result : [createBlankPage(safeFallback)];
    }
  } catch {
    // fall back safely
  }

  return [createBlankPage(safeFallback)];
}

export function countTotalStrokes(pages: NotebookPage[]): number {
  return pages.reduce((sum, p) => sum + p.strokes.length, 0);
}

export function hasPdfOrMediaPages(pages: NotebookPage[]): boolean {
  return pages.some((p) => Boolean(p.pdfDocId || p.bgAssetId));
}

export function serializeChecklist(items: ChecklistItem[]): string {
  const json = JSON.stringify(items);
  if (json.length <= MAX_CHECKLIST_JSON_LEN) return json;
  const trimmed = [...items];
  while (trimmed.length > 0 && JSON.stringify(trimmed).length > MAX_CHECKLIST_JSON_LEN) {
    trimmed.pop();
  }
  return JSON.stringify(trimmed);
}

export function serializePages(pages: NotebookPage[]): string {
  const safePages = pages.length > 0 ? pages.slice(0, MAX_PAGES_PER_NOTE) : [createBlankPage('lined')];
  const docObj: DrawingDocumentV2 = { v: 2, pages: safePages };
  const json = JSON.stringify(docObj);
  if (json.length <= MAX_DRAWING_JSON_LEN) return json;

  const clone: NotebookPage[] = safePages.map((p) => ({ ...p, strokes: [...p.strokes] }));
  while (JSON.stringify({ v: 2, pages: clone }).length > MAX_DRAWING_JSON_LEN) {
    let heaviestIdx = -1;
    let maxLen = 0;
    for (let i = 0; i < clone.length; i += 1) {
      if (clone[i].strokes.length > maxLen) {
        maxLen = clone[i].strokes.length;
        heaviestIdx = i;
      }
    }
    if (heaviestIdx === -1) break;
    clone[heaviestIdx].strokes.shift();
  }
  return JSON.stringify({ v: 2, pages: clone });
}

export function formatRelativeTime(ts?: Timestamp | null, locale?: 'zh' | 'en'): string {
  const isEn = locale === 'en';
  if (!ts || typeof ts.toDate !== 'function') return isEn ? 'Just now' : '刚刚';
  const date = ts.toDate();
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return isEn ? 'Just now' : '刚刚';
  if (diffMin < 60) return isEn ? `${diffMin}m ago` : `${diffMin} 分钟前`;
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  if (isToday) return isEn ? `Today ${hh}:${mm}` : `今天 ${hh}:${mm}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return isEn ? `Yesterday ${hh}:${mm}` : `昨天 ${hh}:${mm}`;
  if (isEn) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[date.getMonth()]} ${date.getDate()}`;
  }
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}
