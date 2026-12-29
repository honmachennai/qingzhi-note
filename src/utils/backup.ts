import {
  EDITOR_MODES,
  MAX_CHECKLIST_JSON_LEN,
  MAX_FOLDER_NAME_LEN,
  MAX_NOTEBOOK_NAME_LEN,
  MAX_NOTE_CONTENT_LEN,
  MAX_NOTE_TITLE_LEN,
  NOTEBOOK_COLORS,
  NOTEBOOK_ICONS,
  PAPER_STYLES,
  parseChecklist,
  parsePages,
  serializeChecklist,
  serializePages,
  type EditorMode,
  type Folder,
  type Note,
  type Notebook,
  type NotebookIcon,
  type NoteDraft,
  type PaperStyle,
} from '../types';
import {
  exportPortableMediaAssets,
  type PortableMediaEntry,
} from './assetStore';
import { getStrings } from '../i18n';

export interface BackupFolderItem {
  id: string;
  name: string;
  parentId: string;
  color: string;
}

export interface BackupNotebookItem {
  id: string;
  folderId?: string;
  name: string;
  color: string;
  icon: NotebookIcon;
}

export interface BackupNoteItem {
  notebookId: string;
  title: string;
  content: string;
  checklistJson: string;
  drawingJson: string;
  paperStyle: PaperStyle;
  mode: EditorMode;
  pinned: boolean;
}

export interface QingzhiBackupPackage {
  app: 'qingzhi-note';
  version: 1 | 2;
  exportedAt: string;
  folders?: BackupFolderItem[];
  notebooks: BackupNotebookItem[];
  notes: BackupNoteItem[];
  mediaAssets?: PortableMediaEntry[];
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_RESTORE_FOLDERS = 100;
const MAX_RESTORE_NOTEBOOKS = 100;
const MAX_RESTORE_NOTES = 500;

function isValidIcon(v: unknown): v is NotebookIcon {
  return typeof v === 'string' && (NOTEBOOK_ICONS as readonly string[]).includes(v);
}

function isValidPaperStyle(v: unknown): v is PaperStyle {
  return typeof v === 'string' && (PAPER_STYLES as readonly string[]).includes(v);
}

function isValidEditorMode(v: unknown): v is EditorMode {
  return typeof v === 'string' && (EDITOR_MODES as readonly string[]).includes(v);
}

export async function buildBackupPackage(
  folders: Folder[],
  notebooks: Notebook[],
  notes: Note[],
  currentDraft?: { selectedNoteId: string | null; draft: NoteDraft }
): Promise<QingzhiBackupPackage> {
  const backupFolders: BackupFolderItem[] = folders.map((f) => ({
    id: f.id,
    name: f.name.slice(0, MAX_FOLDER_NAME_LEN),
    parentId: f.parentId || '',
    color: HEX_COLOR_RE.test(f.color) ? f.color : NOTEBOOK_COLORS[0],
  }));

  const backupNotebooks: BackupNotebookItem[] = notebooks.map((nb) => ({
    id: nb.id,
    folderId: nb.folderId || '',
    name: nb.name.slice(0, MAX_NOTEBOOK_NAME_LEN),
    color: HEX_COLOR_RE.test(nb.color) ? nb.color : NOTEBOOK_COLORS[0],
    icon: isValidIcon(nb.icon) ? nb.icon : 'book',
  }));

  const referencedAssetIds: string[] = [];

  const collectAssets = (drawingJson: string, fallbackStyle: PaperStyle) => {
    const pages = parsePages(drawingJson, fallbackStyle);
    for (const p of pages) {
      if (p.bgAssetId) referencedAssetIds.push(p.bgAssetId);
      if (p.pdfDocId) referencedAssetIds.push(p.pdfDocId);
    }
  };

  const backupNotes: BackupNoteItem[] = notes.map((n) => {
    if (currentDraft && currentDraft.selectedNoteId === n.id) {
      const d = currentDraft.draft;
      const drawingJson = serializePages(d.pages);
      collectAssets(drawingJson, d.paperStyle);
      return {
        notebookId: d.notebookId || '',
        title: d.title.slice(0, MAX_NOTE_TITLE_LEN),
        content: d.content.slice(0, MAX_NOTE_CONTENT_LEN),
        checklistJson: serializeChecklist(d.checklist),
        drawingJson,
        paperStyle: d.paperStyle,
        mode: d.mode,
        pinned: Boolean(d.pinned),
      };
    }
    const style = isValidPaperStyle(n.paperStyle) ? n.paperStyle : 'lined';
    const drawingJson = serializePages(parsePages(n.drawingJson, style));
    collectAssets(drawingJson, style);
    return {
      notebookId: n.notebookId || '',
      title: (n.title || '').slice(0, MAX_NOTE_TITLE_LEN),
      content: (n.content || '').slice(0, MAX_NOTE_CONTENT_LEN),
      checklistJson: (n.checklistJson || '[]').slice(0, MAX_CHECKLIST_JSON_LEN),
      drawingJson,
      paperStyle: style,
      mode: isValidEditorMode(n.mode) ? n.mode : 'mixed',
      pinned: Boolean(n.pinned),
    };
  });

  if (currentDraft && !currentDraft.selectedNoteId) {
    const d = currentDraft.draft;
    const hasStrokesOrBg = d.pages.some(
      (p) => p.strokes.length > 0 || Boolean(p.bgAssetId) || d.pages.length > 1
    );
    const hasContent =
      Boolean(d.title.trim()) ||
      Boolean(d.content.trim()) ||
      d.checklist.length > 0 ||
      hasStrokesOrBg;
    if (hasContent) {
      const drawingJson = serializePages(d.pages);
      collectAssets(drawingJson, d.paperStyle);
      backupNotes.unshift({
        notebookId: d.notebookId || '',
        title: d.title.slice(0, MAX_NOTE_TITLE_LEN),
        content: d.content.slice(0, MAX_NOTE_CONTENT_LEN),
        checklistJson: serializeChecklist(d.checklist),
        drawingJson,
        paperStyle: d.paperStyle,
        mode: d.mode,
        pinned: Boolean(d.pinned),
      });
    }
  }

  const mediaAssets =
    referencedAssetIds.length > 0
      ? await exportPortableMediaAssets(referencedAssetIds)
      : [];

  return {
    app: 'qingzhi-note',
    version: 2,
    exportedAt: new Date().toISOString(),
    ...(backupFolders.length > 0 ? { folders: backupFolders } : {}),
    notebooks: backupNotebooks,
    notes: backupNotes,
    ...(mediaAssets.length > 0 ? { mediaAssets } : {}),
  };
}

export async function exportBackupToIcloudOrDevice(
  pkg: QingzhiBackupPackage
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const s = getStrings();
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${s.backupFilePrefix}-${stamp}.json`;
  const jsonText = JSON.stringify(pkg);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });

  if (
    typeof File !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: s.backupShareTitle,
          files: [file],
        });
        return 'shared';
      }
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'name' in err &&
        String((err as { name?: unknown }).name) === 'AbortError'
      ) {
        return 'cancelled';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

export function parseAndSanitizeBackupFile(rawText: string): QingzhiBackupPackage {
  const s = getStrings();
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(s.backupErrNotJson);
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(s.backupErrInvalidFormat);
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'qingzhi-note' || !Array.isArray(obj.notes)) {
    throw new Error(s.backupErrNoNotes);
  }

  const rawFolders = Array.isArray(obj.folders) ? obj.folders : [];
  const folders: BackupFolderItem[] = rawFolders
    .slice(0, MAX_RESTORE_FOLDERS)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((f, idx) => {
      const rawName = typeof f.name === 'string' ? f.name.trim() : '';
      const name = (rawName || s.backupDefaultFolder(idx + 1)).slice(0, MAX_FOLDER_NAME_LEN);
      const rawColor = typeof f.color === 'string' ? f.color : '';
      const color = HEX_COLOR_RE.test(rawColor) ? rawColor : NOTEBOOK_COLORS[idx % NOTEBOOK_COLORS.length];
      const id = typeof f.id === 'string' && f.id.trim() ? f.id.trim().slice(0, 64) : `fld-${idx}`;
      const rawParent = typeof f.parentId === 'string' ? f.parentId.trim().slice(0, 64) : '';
      return { id, name, parentId: rawParent === id ? '' : rawParent, color };
    });

  const validFolderIds = new Set(folders.map((f) => f.id));
  for (const f of folders) {
    if (f.parentId && !validFolderIds.has(f.parentId)) {
      f.parentId = '';
    }
  }

  const rawNotebooks = Array.isArray(obj.notebooks) ? obj.notebooks : [];
  const notebooks: BackupNotebookItem[] = rawNotebooks
    .slice(0, MAX_RESTORE_NOTEBOOKS)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((nb, idx) => {
      const rawName = typeof nb.name === 'string' ? nb.name.trim() : '';
      const name = (rawName || s.backupDefaultNotebook(idx + 1)).slice(0, MAX_NOTEBOOK_NAME_LEN);
      const rawColor = typeof nb.color === 'string' ? nb.color : '';
      const color = HEX_COLOR_RE.test(rawColor) ? rawColor : NOTEBOOK_COLORS[idx % NOTEBOOK_COLORS.length];
      const icon: NotebookIcon = isValidIcon(nb.icon) ? nb.icon : 'book';
      const id = typeof nb.id === 'string' && nb.id.trim() ? nb.id.trim().slice(0, 64) : `nb-${idx}`;
      const rawFolder = typeof nb.folderId === 'string' ? nb.folderId.trim().slice(0, 64) : '';
      return {
        id,
        folderId: validFolderIds.has(rawFolder) ? rawFolder : '',
        name,
        color,
        icon,
      };
    });

  const validNbIds = new Set(notebooks.map((nb) => nb.id));

  const notes: BackupNoteItem[] = obj.notes
    .slice(0, MAX_RESTORE_NOTES)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((n) => {
      const rawNbId = typeof n.notebookId === 'string' ? n.notebookId.trim() : '';
      const notebookId = validNbIds.has(rawNbId) ? rawNbId : '';
      const title = (typeof n.title === 'string' ? n.title : '').slice(0, MAX_NOTE_TITLE_LEN);
      const content = (typeof n.content === 'string' ? n.content : '').slice(0, MAX_NOTE_CONTENT_LEN);
      const paperStyle: PaperStyle = isValidPaperStyle(n.paperStyle) ? n.paperStyle : 'lined';

      const checklistItems =
        typeof n.checklistJson === 'string' ? parseChecklist(n.checklistJson) : [];
      const pages =
        typeof n.drawingJson === 'string'
          ? parsePages(n.drawingJson, paperStyle)
          : parsePages('', paperStyle);

      return {
        notebookId,
        title,
        content,
        checklistJson: serializeChecklist(checklistItems),
        drawingJson: serializePages(pages),
        paperStyle,
        mode: isValidEditorMode(n.mode) ? n.mode : 'mixed',
        pinned: Boolean(n.pinned),
      };
    });

  const mediaAssets: PortableMediaEntry[] = Array.isArray(obj.mediaAssets)
    ? obj.mediaAssets
        .filter(
          (m): m is PortableMediaEntry =>
            Boolean(
              m &&
                typeof m === 'object' &&
                typeof (m as Record<string, unknown>).id === 'string' &&
                typeof (m as Record<string, unknown>).dataUrl === 'string'
            )
        )
        .slice(0, 120)
    : [];

  return {
    app: 'qingzhi-note',
    version: 2,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    ...(folders.length > 0 ? { folders } : {}),
    notebooks,
    notes,
    ...(mediaAssets.length > 0 ? { mediaAssets } : {}),
  };
}
