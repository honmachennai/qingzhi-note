import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Star,
  Plus,
  Search,
  Folder as FolderIcon,
  FolderPlus,
  FolderInput,
  FileUp,
  FileText,
  Infinity as InfinityIcon,
  PenTool,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Pencil,
  Trash2,
  Sun,
  Coffee,
  Moon,
  Globe,
  Cloud,
  Tablet,
  LogIn,
  LogOut,
  X,
  Loader2,
  Sparkles,
  BookMarked,
  LayoutGrid,
  List,
  Clock,
  ArrowDownAZ,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  countTotalStrokes,
  formatRelativeTime,
  hasPdfOrMediaPages,
  MAX_FOLDER_NAME_LEN,
  MAX_NOTEBOOK_NAME_LEN,
  MAX_NOTE_TITLE_LEN,
  NOTEBOOK_COLORS,
  NOTEBOOK_ICONS,
  parseChecklist,
  parsePages,
  type DrawingStroke,
  type Folder,
  type Note,
  type Notebook,
  type NotebookIcon,
  type NoteDraft,
  type ThemeMode,
} from '../types';
import { useI18n } from '../i18n';
import { getAssetDataUrl } from '../utils/assetStore';
import { renderNotebookIcon } from './Sidebar';

export type ShelfLocation =
  | { type: 'all' }
  | { type: 'pdfs' }
  | { type: 'pinned' }
  | { type: 'folder'; id: string }
  | { type: 'notebook'; id: string };

interface LibraryShelfProps {
  user: User | null;
  folders: Folder[];
  notebooks: Notebook[];
  notes: Note[];
  location: ShelfLocation;
  searchQuery: string;
  theme: ThemeMode;
  hasUnsavedDraftContent: boolean;
  unsavedDraft: NoteDraft;
  importingMessage: string | null;
  onNavigate: (loc: ShelfLocation) => void;
  onSearchChange: (q: string) => void;
  onOpenNote: (note: Note) => void;
  onResumeUnsavedDraft: () => void;
  onCreateNewNote: (mode?: 'mixed' | 'whiteboard', notebookId?: string) => Promise<void>;
  onImportPdfFile: (file: File, notebookId?: string) => Promise<void>;
  onCreateFolder: (name: string, parentId: string, color: string) => Promise<void>;
  onRenameFolder: (id: string, name: string) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  onCreateNotebook: (
    name: string,
    color: string,
    icon: NotebookIcon,
    folderId: string
  ) => Promise<void>;
  onRenameNotebook: (id: string, name: string) => Promise<void>;
  onMoveNotebook: (id: string, folderId: string) => Promise<void>;
  onDeleteNotebook: (id: string) => Promise<void>;
  onMoveNote: (noteId: string, notebookId: string) => Promise<void>;
  onRenameNote: (noteId: string, title: string) => Promise<void>;
  onTogglePinNote: (noteId: string, pinned: boolean) => Promise<void>;
  onDeleteNoteById: (noteId: string) => Promise<void>;
  onChangeTheme: (theme: ThemeMode) => void;
  onOpenInstallGuide: () => void;
  onOpenBackupModal: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

/** Miniature vector preview of page 1 strokes for crisp notebook/whiteboard covers. */
const MiniStrokePreview: React.FC<{
  strokes: DrawingStroke[];
  pageWidth: number;
  pageHeight: number;
  isWhiteboard: boolean;
}> = ({ strokes, pageWidth, pageHeight, isWhiteboard }) => {
  if (strokes.length === 0) return null;

  let minX = 0;
  let minY = 0;
  let maxX = pageWidth || 1000;
  let maxY = pageHeight || 1280;

  if (isWhiteboard) {
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
    for (const s of strokes) {
      if (s.shape) {
        minX = Math.min(minX, s.shape.x1, s.shape.x2);
        maxX = Math.max(maxX, s.shape.x1, s.shape.x2);
        minY = Math.min(minY, s.shape.y1, s.shape.y2);
        maxY = Math.max(maxY, s.shape.y1, s.shape.y2);
      }
      for (const [x, y] of s.points) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 800;
      maxY = 1000;
    } else {
      const pad = 48;
      minX -= pad;
      minY -= pad;
      maxX += pad;
      maxY += pad;
    }
  }

  const vw = Math.max(maxX - minX, 120);
  const vh = Math.max(maxY - minY, 120);
  const sample = strokes.slice(0, 60);

  return (
    <svg
      className="cover-stroke-svg"
      viewBox={`${minX} ${minY} ${vw} ${vh}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {sample.map((s) => {
        const isHl = s.tool === 'highlighter';
        const sw = Math.max(isHl ? s.size * 3.2 : s.size * 1.15, vw * 0.004);
        const opacity = isHl ? 0.32 : s.tool === 'pencil' ? 0.78 : 0.92;
        if (s.shape) {
          const { kind, x1, y1, x2, y2 } = s.shape;
          if (kind === 'rect') {
            return (
              <rect
                key={s.id}
                x={Math.min(x1, x2)}
                y={Math.min(y1, y2)}
                width={Math.abs(x2 - x1)}
                height={Math.abs(y2 - y1)}
                fill="none"
                stroke={s.color}
                strokeWidth={sw}
                strokeOpacity={opacity}
              />
            );
          }
          if (kind === 'ellipse') {
            return (
              <ellipse
                key={s.id}
                cx={(x1 + x2) / 2}
                cy={(y1 + y2) / 2}
                rx={Math.abs(x2 - x1) / 2}
                ry={Math.abs(y2 - y1) / 2}
                fill="none"
                stroke={s.color}
                strokeWidth={sw}
                strokeOpacity={opacity}
              />
            );
          }
          return (
            <line
              key={s.id}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={s.color}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeOpacity={opacity}
            />
          );
        }
        if (s.points.length < 2) return null;
        // Decimate dense strokes for lightweight cover rendering
        const step = Math.max(1, Math.floor(s.points.length / 40));
        const pts: string[] = [];
        for (let i = 0; i < s.points.length; i += step) {
          pts.push(`${s.points[i][0]},${s.points[i][1]}`);
        }
        const last = s.points[s.points.length - 1];
        pts.push(`${last[0]},${last[1]}`);
        return (
          <polyline
            key={s.id}
            points={pts.join(' ')}
            fill="none"
            stroke={s.color}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={opacity}
          />
        );
      })}
    </svg>
  );
};

export type ShelfViewMode = 'grid' | 'list';
export type ShelfSortBy = 'recent' | 'name';

const VIEW_STORAGE_KEY = 'qingzhi-shelf-view';
const SORT_STORAGE_KEY = 'qingzhi-shelf-sort';

function readStoredViewMode(): ShelfViewMode {
  try {
    const v = window.localStorage.getItem(VIEW_STORAGE_KEY);
    if (v === 'list' || v === 'grid') return v;
  } catch {
    // ignore storage errors
  }
  return 'grid';
}

function readStoredSortBy(): ShelfSortBy {
  try {
    const v = window.localStorage.getItem(SORT_STORAGE_KEY);
    if (v === 'name' || v === 'recent') return v;
  } catch {
    // ignore storage errors
  }
  return 'recent';
}

function getTimeMs(
  item: { updatedAt?: { toMillis?: () => number } | null; createdAt?: { toMillis?: () => number } | null }
): number {
  if (item.updatedAt && typeof item.updatedAt.toMillis === 'function') {
    return item.updatedAt.toMillis();
  }
  if (item.createdAt && typeof item.createdAt.toMillis === 'function') {
    return item.createdAt.toMillis();
  }
  return 0;
}

interface NoteCoverCardProps {
  note: Note;
  notebook: Notebook | null;
  showNotebookTag: boolean;
  viewMode: ShelfViewMode;
  menuOpen: boolean;
  confirmDelete: boolean;
  onOpen: () => void;
  onToggleMenu: () => void;
  onOpenRenameModal: () => void;
  onTogglePin: () => void;
  onOpenMoveModal: () => void;
  onRequestDelete: () => void;
  onConfirmDelete: () => void;
}

const NoteCoverCard: React.FC<NoteCoverCardProps> = ({
  note,
  notebook,
  showNotebookTag,
  viewMode,
  menuOpen,
  confirmDelete,
  onOpen,
  onToggleMenu,
  onOpenRenameModal,
  onTogglePin,
  onOpenMoveModal,
  onRequestDelete,
  onConfirmDelete,
}) => {
  const { locale, t } = useI18n();
  const pages = useMemo(
    () => parsePages(note.drawingJson, note.paperStyle),
    [note.drawingJson, note.paperStyle]
  );
  const checklist = useMemo(() => parseChecklist(note.checklistJson), [note.checklistJson]);
  const firstPage = pages[0];
  const hasDoc = hasPdfOrMediaPages(pages);
  const isPdf = pages.some((p) => Boolean(p.pdfDocId));
  const isWhiteboard = note.mode === 'whiteboard';
  const strokeCount = countTotalStrokes(pages);

  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const assetId = firstPage?.bgAssetId;
    if (!assetId || isWhiteboard) {
      setThumbUrl(null);
      return;
    }
    void getAssetDataUrl(assetId).then((url) => {
      if (!cancelled) setThumbUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [firstPage?.bgAssetId, isWhiteboard]);

  const textSnippet = note.content.trim().slice(0, 120);
  const paperStyleClass = isWhiteboard
    ? 'cover-paper-whiteboard'
    : `cover-paper-${firstPage?.paperStyle || note.paperStyle || 'lined'}`;

  const menuEl = (
    <div className="shelf-card-menu-anchor">
      <button
        type="button"
        className={`shelf-more-btn ${menuOpen ? 'open' : ''}`}
        aria-label={t.shelfCardMoreAria}
        onClick={(e) => {
          e.stopPropagation();
          onToggleMenu();
        }}
      >
        <MoreHorizontal size={16} />
      </button>

      {menuOpen && (
        <div className="shelf-card-popover" role="menu" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="more-menu-item" onClick={onOpen}>
            <BookOpen size={15} />
            <span>{t.shelfOpen}</span>
          </button>
          <button type="button" className="more-menu-item" onClick={onOpenRenameModal}>
            <Pencil size={15} />
            <span>{t.rename}</span>
          </button>
          <button type="button" className="more-menu-item" onClick={onTogglePin}>
            <Star size={15} fill={note.pinned ? 'currentColor' : 'none'} />
            <span>{note.pinned ? t.unpinNote : t.pinNote}</span>
          </button>
          <button type="button" className="more-menu-item" onClick={onOpenMoveModal}>
            <FolderInput size={15} />
            <span>{t.shelfMoveToNotebook}</span>
          </button>
          <div className="more-menu-divider" />
          {confirmDelete ? (
            <button
              type="button"
              className="more-menu-item danger"
              onClick={onConfirmDelete}
            >
              <Trash2 size={15} />
              <span>{t.shelfConfirmDeleteShort}</span>
            </button>
          ) : (
            <button
              type="button"
              className="more-menu-item danger"
              onClick={onRequestDelete}
            >
              <Trash2 size={15} />
              <span>{t.deleteNote}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (viewMode === 'list') {
    return (
      <div className="shelf-list-item-wrap">
        {menuEl}
        <button type="button" className="shelf-list-row" onClick={onOpen}>
          <div
            className={`list-doc-thumb ${thumbUrl ? '' : paperStyleClass}`}
            style={
              !thumbUrl && firstPage?.paperColor
                ? { backgroundColor: firstPage.paperColor }
                : undefined
            }
          >
            {thumbUrl ? (
              <img src={thumbUrl} alt="" className="list-doc-thumb-img" loading="lazy" />
            ) : isPdf ? (
              <FileText size={17} color="#e5484d" />
            ) : firstPage && firstPage.strokes.length > 0 ? (
              <MiniStrokePreview
                strokes={firstPage.strokes}
                pageWidth={firstPage.width}
                pageHeight={firstPage.height}
                isWhiteboard={isWhiteboard}
              />
            ) : isWhiteboard ? (
              <InfinityIcon size={16} color="#5856d6" />
            ) : null}
          </div>

          <div className="list-row-main">
            <div className="list-row-title-line">
              <strong className="list-row-title">{note.title.trim() || t.untitledNote}</strong>
              {note.pinned && <Star size={13} className="pin-star" fill="currentColor" />}
              {isPdf && <span className="list-inline-badge badge-pdf">PDF</span>}
              {!isPdf && isWhiteboard && (
                <span className="list-inline-badge badge-board">{t.tagWhiteboard}</span>
              )}
            </div>
            <div className="list-row-sub">
              {showNotebookTag && notebook && (
                <span className="caption-nb-chip">
                  <i className="tag-dot" style={{ backgroundColor: notebook.color }} />
                  <span>{notebook.name}</span>
                </span>
              )}
              {pages.length > 1 && <span className="list-inline-pill">{t.tagPages(pages.length)}</span>}
              {strokeCount > 0 && !isWhiteboard && (
                <span className="list-inline-pill">
                  <PenTool size={10} />
                  {t.tagInk}
                </span>
              )}
              {checklist.length > 0 && (
                <span className="list-inline-pill">
                  <CheckSquare size={10} />
                  {checklist.filter((c) => c.done).length}/{checklist.length}
                </span>
              )}
              {textSnippet && !isPdf && (
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 280 }}>
                  {textSnippet}
                </span>
              )}
            </div>
          </div>

          <div className="list-row-right">
            <span className="list-row-time">{formatRelativeTime(note.updatedAt, locale)}</span>
          </div>
        </button>
      </div>
    );
  }

  return (
    <div className="shelf-card-wrap">
      {menuEl}

      <button type="button" className="shelf-card doc-card" onClick={onOpen}>
        <div
          className={`doc-cover ${thumbUrl ? 'has-thumb' : paperStyleClass}`}
          style={!thumbUrl && firstPage?.paperColor ? { backgroundColor: firstPage.paperColor } : undefined}
        >
          {thumbUrl ? (
            <img src={thumbUrl} alt="" className="doc-cover-img" loading="lazy" />
          ) : isPdf ? (
            <div className="pdf-placeholder-art" aria-hidden="true">
              <FileText size={32} strokeWidth={1.6} />
              <span>{t.shelfPdfCoverHint}</span>
            </div>
          ) : (
            <div className="doc-cover-text-layer">
              {textSnippet && <p className="doc-cover-excerpt">{textSnippet}</p>}
              {!textSnippet && checklist.length > 0 && (
                <div className="doc-cover-checklist">
                  {checklist.slice(0, 4).map((item) => (
                    <span key={item.id} className={item.done ? 'done' : ''}>
                      {item.done ? '✓' : '○'} {item.text}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {firstPage && firstPage.strokes.length > 0 && (
            <MiniStrokePreview
              strokes={firstPage.strokes}
              pageWidth={firstPage.width}
              pageHeight={firstPage.height}
              isWhiteboard={isWhiteboard}
            />
          )}

          <div className="cover-badges-top">
            {isPdf ? (
              <span className="cover-badge badge-pdf">PDF</span>
            ) : isWhiteboard ? (
              <span className="cover-badge badge-board">
                <InfinityIcon size={11} />
                {t.tagWhiteboard}
              </span>
            ) : hasDoc ? (
              <span className="cover-badge badge-doc">{t.tagPdf}</span>
            ) : null}

            {note.pinned && (
              <span className="cover-badge badge-pin" aria-label={t.pinnedBadge}>
                <Star size={11} fill="currentColor" />
              </span>
            )}
          </div>

          <div className="cover-badges-bottom">
            {pages.length > 1 && (
              <span className="cover-mini-pill">{t.tagPages(pages.length)}</span>
            )}
            {strokeCount > 0 && !isWhiteboard && (
              <span className="cover-mini-pill">
                <PenTool size={10} />
              </span>
            )}
            {checklist.length > 0 && (
              <span className="cover-mini-pill">
                <CheckSquare size={10} />
                {checklist.filter((c) => c.done).length}/{checklist.length}
              </span>
            )}
          </div>
        </div>

        <div className="shelf-card-caption">
          <strong className="shelf-card-title">{note.title.trim() || t.untitledNote}</strong>
          <div className="shelf-card-sub">
            <span>{formatRelativeTime(note.updatedAt, locale)}</span>
            {showNotebookTag && notebook && (
              <span className="caption-nb-chip">
                <i className="tag-dot" style={{ backgroundColor: notebook.color }} />
                <span>{notebook.name}</span>
              </span>
            )}
          </div>
        </div>
      </button>
    </div>
  );
};

export const LibraryShelf: React.FC<LibraryShelfProps> = ({
  user,
  folders,
  notebooks,
  notes,
  location,
  searchQuery,
  theme,
  hasUnsavedDraftContent,
  unsavedDraft,
  importingMessage,
  onNavigate,
  onSearchChange,
  onOpenNote,
  onResumeUnsavedDraft,
  onCreateNewNote,
  onImportPdfFile,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateNotebook,
  onRenameNotebook,
  onMoveNotebook,
  onDeleteNotebook,
  onMoveNote,
  onRenameNote,
  onTogglePinNote,
  onDeleteNoteById,
  onChangeTheme,
  onOpenInstallGuide,
  onOpenBackupModal,
  onSignIn,
  onSignOut,
}) => {
  const { locale, t, toggleLocale } = useI18n();
  const pdfPickerRef = useRef<HTMLInputElement | null>(null);

  const [viewMode, setViewModeState] = useState<ShelfViewMode>(() => readStoredViewMode());
  const [sortBy, setSortByState] = useState<ShelfSortBy>(() => readStoredSortBy());

  const setViewMode = (next: ShelfViewMode) => {
    setViewModeState(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const setSortBy = (next: ShelfSortBy) => {
    setSortByState(next);
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  // Active card popover menu
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  // Modals: create folder, create notebook, rename, move notebook, move note
  const [folderModal, setFolderModal] = useState<{ parentId: string } | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderParentId, setNewFolderParentId] = useState('');
  const [newFolderColor, setNewFolderColor] = useState<string>(NOTEBOOK_COLORS[0]);

  const [notebookModal, setNotebookModal] = useState<{ folderId: string } | null>(null);
  const [newNbName, setNewNbName] = useState('');
  const [newNbFolderId, setNewNbFolderId] = useState('');
  const [newNbColor, setNewNbColor] = useState<string>(NOTEBOOK_COLORS[0]);
  const [newNbIcon, setNewNbIcon] = useState<NotebookIcon>('book');

  const [renameModal, setRenameModal] = useState<{
    kind: 'folder' | 'notebook' | 'note';
    id: string;
    name: string;
  } | null>(null);

  const [moveNbModal, setMoveNbModal] = useState<Notebook | null>(null);
  const [moveNbTarget, setMoveNbTarget] = useState('');

  const [moveNoteModal, setMoveNoteModal] = useState<Note | null>(null);
  const [moveNoteTarget, setMoveNoteTarget] = useState('');

  const [modalBusy, setModalBusy] = useState(false);

  const foldersById = useMemo(
    () => Object.fromEntries(folders.map((f) => [f.id, f])),
    [folders]
  );
  const notebooksById = useMemo(
    () => Object.fromEntries(notebooks.map((nb) => [nb.id, nb])),
    [notebooks]
  );

  // Flatten folder options with depth for parent/destination dropdowns
  const folderOptions = useMemo(() => {
    const validIds = new Set(folders.map((f) => f.id));
    const byParent = new Map<string, Folder[]>();
    for (const f of folders) {
      const pid = f.parentId && validIds.has(f.parentId) ? f.parentId : '';
      const arr = byParent.get(pid) || [];
      arr.push(f);
      byParent.set(pid, arr);
    }
    const flat: Array<{ id: string; label: string; depth: number }> = [];
    const visited = new Set<string>();
    const walk = (pid: string, prefix: string, depth: number) => {
      if (depth > 3) return;
      for (const child of byParent.get(pid) || []) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        const label = prefix ? `${prefix} / ${child.name}` : child.name;
        flat.push({ id: child.id, label, depth });
        walk(child.id, label, depth + 1);
      }
    };
    walk('', '', 0);
    return flat;
  }, [folders]);

  // Stats per folder & notebook
  const stats = useMemo(() => {
    const validFolderIds = new Set(folders.map((f) => f.id));
    const notesByNotebook: Record<string, number> = {};
    for (const n of notes) {
      if (n.notebookId) {
        notesByNotebook[n.notebookId] = (notesByNotebook[n.notebookId] || 0) + 1;
      }
    }

    const subFoldersByParent: Record<string, Folder[]> = {};
    for (const f of folders) {
      const pid = f.parentId && validFolderIds.has(f.parentId) ? f.parentId : '';
      if (!subFoldersByParent[pid]) subFoldersByParent[pid] = [];
      subFoldersByParent[pid].push(f);
    }

    const notebooksByFolder: Record<string, Notebook[]> = {};
    for (const nb of notebooks) {
      const fid = nb.folderId && validFolderIds.has(nb.folderId) ? nb.folderId : '';
      if (!notebooksByFolder[fid]) notebooksByFolder[fid] = [];
      notebooksByFolder[fid].push(nb);
    }

    const folderStats: Record<string, { subs: number; nbs: number; notes: number }> = {};
    const collectFolderMetrics = (fid: string, seen: Set<string>): { subs: number; nbs: number; notes: number } => {
      if (seen.has(fid)) return { subs: 0, nbs: 0, notes: 0 };
      seen.add(fid);
      const directSubs = subFoldersByParent[fid] || [];
      const directNbs = notebooksByFolder[fid] || [];
      let totalNbs = directNbs.length;
      let totalNotes = directNbs.reduce((acc, nb) => acc + (notesByNotebook[nb.id] || 0), 0);
      for (const sub of directSubs) {
        const child = collectFolderMetrics(sub.id, seen);
        totalNbs += child.nbs;
        totalNotes += child.notes;
      }
      return { subs: directSubs.length, nbs: totalNbs, notes: totalNotes };
    };

    for (const f of folders) {
      folderStats[f.id] = collectFolderMetrics(f.id, new Set());
    }

    return { notesByNotebook, subFoldersByParent, notebooksByFolder, folderStats };
  }, [folders, notebooks, notes]);

  // Breadcrumb trail for current Folder or Notebook
  const breadcrumbs = useMemo(() => {
    const trail: Array<{ label: string; loc: ShelfLocation }> = [
      { label: t.shelfTabAll, loc: { type: 'all' } },
    ];
    const pushFolderChain = (startFolderId: string) => {
      const chain: Folder[] = [];
      let curId = startFolderId;
      const seen = new Set<string>();
      while (curId && foldersById[curId] && !seen.has(curId)) {
        seen.add(curId);
        chain.unshift(foldersById[curId]);
        curId = foldersById[curId].parentId || '';
      }
      for (const f of chain) {
        trail.push({ label: f.name, loc: { type: 'folder', id: f.id } });
      }
    };

    if (location.type === 'folder') {
      pushFolderChain(location.id);
    } else if (location.type === 'notebook') {
      const nb = notebooksById[location.id];
      if (nb?.folderId) pushFolderChain(nb.folderId);
      if (nb) trail.push({ label: nb.name, loc: { type: 'notebook', id: nb.id } });
    }
    return trail;
  }, [foldersById, location, notebooksById, t.shelfTabAll]);

  const currentFolderDepth = useMemo(() => {
    if (location.type !== 'folder') return 0;
    let depth = 0;
    let cur = foldersById[location.id];
    const seen = new Set<string>();
    while (cur && cur.parentId && foldersById[cur.parentId] && !seen.has(cur.id)) {
      seen.add(cur.id);
      depth += 1;
      cur = foldersById[cur.parentId];
    }
    return depth;
  }, [foldersById, location]);

  const stepUpLocation: ShelfLocation | null = useMemo(() => {
    if (breadcrumbs.length <= 1) return null;
    return breadcrumbs[breadcrumbs.length - 2].loc;
  }, [breadcrumbs]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Items visible in current view, sorted by Recent or Name
  const { visibleFolders, visibleNotebooks, visibleNotes } = useMemo(() => {
    let fList: Folder[];
    let nbList: Notebook[];
    let nList: Note[];

    if (normalizedQuery) {
      fList = folders.filter((f) => f.name.toLowerCase().includes(normalizedQuery));
      nbList = notebooks.filter((nb) => nb.name.toLowerCase().includes(normalizedQuery));
      nList = notes.filter(
        (n) =>
          n.title.toLowerCase().includes(normalizedQuery) ||
          n.content.toLowerCase().includes(normalizedQuery) ||
          n.checklistJson.toLowerCase().includes(normalizedQuery)
      );
    } else if (location.type === 'pdfs') {
      fList = [];
      nbList = [];
      nList = notes.filter((n) => hasPdfOrMediaPages(parsePages(n.drawingJson, n.paperStyle)));
    } else if (location.type === 'pinned') {
      fList = [];
      nbList = [];
      nList = notes.filter((n) => n.pinned);
    } else if (location.type === 'folder') {
      fList = stats.subFoldersByParent[location.id] || [];
      nbList = stats.notebooksByFolder[location.id] || [];
      nList = [];
    } else if (location.type === 'notebook') {
      fList = [];
      nbList = [];
      nList = notes.filter((n) => n.notebookId === location.id);
    } else {
      const validNbIds = new Set(notebooks.map((nb) => nb.id));
      fList = stats.subFoldersByParent[''] || [];
      nbList = stats.notebooksByFolder[''] || [];
      nList = notes.filter((n) => !n.notebookId || !validNbIds.has(n.notebookId));
    }

    const collator = new Intl.Collator(locale === 'zh' ? 'zh-Hans-CN' : 'en', {
      numeric: true,
      sensitivity: 'base',
    });

    const sortedFolders = [...fList].sort((a, b) =>
      sortBy === 'name'
        ? collator.compare(a.name, b.name)
        : getTimeMs(b) - getTimeMs(a) || collator.compare(a.name, b.name)
    );

    const sortedNotebooks = [...nbList].sort((a, b) =>
      sortBy === 'name'
        ? collator.compare(a.name, b.name)
        : getTimeMs(b) - getTimeMs(a) || collator.compare(a.name, b.name)
    );

    const sortedNotes = [...nList].sort((a, b) => {
      if (sortBy === 'name') {
        const at = a.title.trim() || t.untitledNote;
        const bt = b.title.trim() || t.untitledNote;
        return collator.compare(at, bt);
      }
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return getTimeMs(b) - getTimeMs(a);
    });

    return {
      visibleFolders: sortedFolders,
      visibleNotebooks: sortedNotebooks,
      visibleNotes: sortedNotes,
    };
  }, [folders, locale, location, normalizedQuery, notebooks, notes, sortBy, stats, t.untitledNote]);

  const currentNotebookId = location.type === 'notebook' ? location.id : '';
  const currentFolderId = location.type === 'folder' ? location.id : '';

  const pdfCountTotal = useMemo(
    () => notes.filter((n) => hasPdfOrMediaPages(parsePages(n.drawingJson, n.paperStyle))).length,
    [notes]
  );
  const pinnedCountTotal = useMemo(() => notes.filter((n) => n.pinned).length, [notes]);

  const openCreateFolderModal = (parentId = currentFolderId) => {
    setOpenMenuKey(null);
    setNewFolderName('');
    setNewFolderParentId(parentId);
    setNewFolderColor(NOTEBOOK_COLORS[0]);
    setFolderModal({ parentId });
  };

  const openCreateNotebookModal = (folderId = currentFolderId) => {
    setOpenMenuKey(null);
    setNewNbName('');
    setNewNbFolderId(folderId);
    setNewNbColor(NOTEBOOK_COLORS[0]);
    setNewNbIcon('book');
    setNotebookModal({ folderId });
  };

  const cycleTheme = () => {
    const next: ThemeMode = theme === 'light' ? 'warm' : theme === 'warm' ? 'dark' : 'light';
    onChangeTheme(next);
  };

  const handleSubmitFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed || modalBusy) return;
    setModalBusy(true);
    try {
      await onCreateFolder(trimmed.slice(0, MAX_FOLDER_NAME_LEN), newFolderParentId, newFolderColor);
      setFolderModal(null);
    } finally {
      setModalBusy(false);
    }
  };

  const handleSubmitNotebook = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNbName.trim();
    if (!trimmed || modalBusy) return;
    setModalBusy(true);
    try {
      await onCreateNotebook(
        trimmed.slice(0, MAX_NOTEBOOK_NAME_LEN),
        newNbColor,
        newNbIcon,
        newNbFolderId
      );
      setNotebookModal(null);
    } finally {
      setModalBusy(false);
    }
  };

  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameModal || modalBusy) return;
    const trimmed = renameModal.name.trim();
    if (!trimmed) return;
    setModalBusy(true);
    try {
      if (renameModal.kind === 'folder') {
        await onRenameFolder(renameModal.id, trimmed.slice(0, MAX_FOLDER_NAME_LEN));
      } else if (renameModal.kind === 'notebook') {
        await onRenameNotebook(renameModal.id, trimmed.slice(0, MAX_NOTEBOOK_NAME_LEN));
      } else {
        await onRenameNote(renameModal.id, trimmed.slice(0, MAX_NOTE_TITLE_LEN));
      }
      setRenameModal(null);
    } finally {
      setModalBusy(false);
    }
  };

  const handleSubmitMoveNotebook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveNbModal || modalBusy) return;
    setModalBusy(true);
    try {
      await onMoveNotebook(moveNbModal.id, moveNbTarget);
      setMoveNbModal(null);
    } finally {
      setModalBusy(false);
    }
  };

  const handleSubmitMoveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveNoteModal || modalBusy) return;
    setModalBusy(true);
    try {
      await onMoveNote(moveNoteModal.id, moveNoteTarget);
      setMoveNoteModal(null);
    } finally {
      setModalBusy(false);
    }
  };

  const closeAllPopovers = () => {
    if (openMenuKey) setOpenMenuKey(null);
    if (confirmDeleteKey) setConfirmDeleteKey(null);
    if (accountMenuOpen) setAccountMenuOpen(false);
  };

  const isCompletelyEmpty =
    visibleFolders.length === 0 &&
    visibleNotebooks.length === 0 &&
    visibleNotes.length === 0 &&
    !(location.type === 'all' && !normalizedQuery && !user && hasUnsavedDraftContent);

  const isRootBookshelf = location.type === 'all' && !normalizedQuery;
  const pageTitle = normalizedQuery
    ? t.shelfSectionSearchResults
    : location.type === 'all'
      ? t.shelfRootTitle
      : location.type === 'pdfs'
        ? t.shelfTabPdfs
        : location.type === 'pinned'
          ? t.shelfTabPinned
          : location.type === 'folder'
            ? foldersById[location.id]?.name || t.folderFallback
            : notebooksById[location.id]?.name || t.notebookFallback;

  const renderFolderCard = (folder: Folder, depth: number) => {
    const key = `f:${folder.id}`;
    const isMenuOpen = openMenuKey === key;
    const isConfirming = confirmDeleteKey === key;
    const st = stats.folderStats[folder.id] || { subs: 0, nbs: 0, notes: 0 };

    return (
      <div
        key={folder.id}
        className={viewMode === 'list' ? 'shelf-list-item-wrap' : 'shelf-card-wrap'}
      >
        <div className="shelf-card-menu-anchor">
          <button
            type="button"
            className={`shelf-more-btn ${isMenuOpen ? 'open' : ''}`}
            aria-label={t.shelfCardMoreAria}
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenuKey(isMenuOpen ? null : key);
              setConfirmDeleteKey(null);
            }}
          >
            <MoreHorizontal size={16} />
          </button>

          {isMenuOpen && (
            <div className="shelf-card-popover" role="menu" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="more-menu-item"
                onClick={() => {
                  setOpenMenuKey(null);
                  onNavigate({ type: 'folder', id: folder.id });
                }}
              >
                <FolderIcon size={15} />
                <span>{t.shelfOpen}</span>
              </button>
              <button
                type="button"
                className="more-menu-item"
                onClick={() => openCreateNotebookModal(folder.id)}
              >
                <Plus size={15} />
                <span>{t.newNotebookInFolderAria}</span>
              </button>
              {depth < 2 && (
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => openCreateFolderModal(folder.id)}
                >
                  <FolderPlus size={15} />
                  <span>{t.newSubfolder}</span>
                </button>
              )}
              <button
                type="button"
                className="more-menu-item"
                onClick={() => {
                  setOpenMenuKey(null);
                  setRenameModal({ kind: 'folder', id: folder.id, name: folder.name });
                }}
              >
                <Pencil size={15} />
                <span>{t.rename}</span>
              </button>
              <div className="more-menu-divider" />
              {isConfirming ? (
                <button
                  type="button"
                  className="more-menu-item danger"
                  onClick={async () => {
                    setOpenMenuKey(null);
                    setConfirmDeleteKey(null);
                    await onDeleteFolder(folder.id);
                  }}
                >
                  <Trash2 size={15} />
                  <span>{t.shelfConfirmDeleteShort}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="more-menu-item danger"
                  onClick={() => setConfirmDeleteKey(key)}
                >
                  <Trash2 size={15} />
                  <span>{t.deleteFolderAria}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {viewMode === 'list' ? (
          <button
            type="button"
            className="shelf-list-row"
            onClick={() => onNavigate({ type: 'folder', id: folder.id })}
          >
            <div
              className="list-folder-thumb"
              style={{ ['--folder-tint' as string]: folder.color }}
              aria-hidden="true"
            >
              <FolderIcon size={20} strokeWidth={1.85} />
            </div>

            <div className="list-row-main">
              <div className="list-row-title-line">
                <strong className="list-row-title">{folder.name}</strong>
              </div>
              <div className="list-row-sub">
                <span>{t.shelfFolderMeta(st.subs, st.nbs, st.notes)}</span>
              </div>
            </div>

            <div className="list-row-right">
              {st.notes > 0 && <span className="list-inline-pill">{st.notes}</span>}
              <ChevronRight size={16} aria-hidden="true" />
            </div>
          </button>
        ) : (
          <button
            type="button"
            className="shelf-card folder-cover-card"
            onClick={() => onNavigate({ type: 'folder', id: folder.id })}
          >
            <div
              className="folder-cover-art"
              style={{ ['--folder-tint' as string]: folder.color }}
            >
              <div className="folder-tab-lip" />
              <div className="folder-body-plate">
                <div className="folder-center-emblem">
                  <FolderIcon size={32} strokeWidth={1.7} />
                </div>
                {st.notes > 0 && <span className="folder-count-pill">{st.notes}</span>}
              </div>
            </div>

            <div className="shelf-card-caption">
              <strong className="shelf-card-title">{folder.name}</strong>
              <span className="shelf-card-sub">
                {t.shelfFolderMeta(st.subs, st.nbs, st.notes)}
              </span>
            </div>
          </button>
        )}
      </div>
    );
  };

  const renderNotebookCard = (nb: Notebook) => {
    const key = `nb:${nb.id}`;
    const isMenuOpen = openMenuKey === key;
    const isConfirming = confirmDeleteKey === key;
    const count = stats.notesByNotebook[nb.id] || 0;
    const parentFolder = nb.folderId ? foldersById[nb.folderId] : null;

    return (
      <div
        key={nb.id}
        className={viewMode === 'list' ? 'shelf-list-item-wrap' : 'shelf-card-wrap'}
      >
        <div className="shelf-card-menu-anchor">
          <button
            type="button"
            className={`shelf-more-btn ${viewMode === 'grid' ? 'on-cover ' : ''}${isMenuOpen ? 'open' : ''}`}
            aria-label={t.shelfCardMoreAria}
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenuKey(isMenuOpen ? null : key);
              setConfirmDeleteKey(null);
            }}
          >
            <MoreHorizontal size={16} />
          </button>

          {isMenuOpen && (
            <div className="shelf-card-popover" role="menu" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="more-menu-item"
                onClick={() => {
                  setOpenMenuKey(null);
                  onNavigate({ type: 'notebook', id: nb.id });
                }}
              >
                <BookOpen size={15} />
                <span>{t.shelfOpen}</span>
              </button>
              <button
                type="button"
                className="more-menu-item"
                onClick={() => {
                  setOpenMenuKey(null);
                  setRenameModal({ kind: 'notebook', id: nb.id, name: nb.name });
                }}
              >
                <Pencil size={15} />
                <span>{t.rename}</span>
              </button>
              {folders.length > 0 && (
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    setOpenMenuKey(null);
                    setMoveNbTarget(nb.folderId || '');
                    setMoveNbModal(nb);
                  }}
                >
                  <FolderInput size={15} />
                  <span>{t.moveToFolder}</span>
                </button>
              )}
              <div className="more-menu-divider" />
              {isConfirming ? (
                <button
                  type="button"
                  className="more-menu-item danger"
                  onClick={async () => {
                    setOpenMenuKey(null);
                    setConfirmDeleteKey(null);
                    await onDeleteNotebook(nb.id);
                  }}
                >
                  <Trash2 size={15} />
                  <span>{t.shelfConfirmDeleteShort}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="more-menu-item danger"
                  onClick={() => setConfirmDeleteKey(key)}
                >
                  <Trash2 size={15} />
                  <span>{t.deleteNotebookAria}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {viewMode === 'list' ? (
          <button
            type="button"
            className="shelf-list-row"
            onClick={() => onNavigate({ type: 'notebook', id: nb.id })}
          >
            <div
              className="list-book-thumb"
              style={{ ['--book-color' as string]: nb.color }}
              aria-hidden="true"
            >
              <span className="list-book-thumb-badge" style={{ color: nb.color }}>
                {renderNotebookIcon(nb.icon, 14)}
              </span>
            </div>

            <div className="list-row-main">
              <div className="list-row-title-line">
                <strong className="list-row-title">{nb.name}</strong>
              </div>
              <div className="list-row-sub">
                <span>
                  {normalizedQuery && parentFolder
                    ? `${parentFolder.name} · ${t.shelfNotebookCount(count)}`
                    : t.shelfNotebookCount(count)}
                </span>
              </div>
            </div>

            <div className="list-row-right">
              <span className="list-inline-pill">{count}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </div>
          </button>
        ) : (
          <button
            type="button"
            className="shelf-card notebook-cover-card"
            onClick={() => onNavigate({ type: 'notebook', id: nb.id })}
          >
            <div
              className="notebook-book-cover"
              style={{ ['--book-color' as string]: nb.color }}
            >
              <div className="book-spine" aria-hidden="true" />
              <div className="book-page-edge" aria-hidden="true" />
              <div className="book-cover-inner">
                <div className="book-label-plaque">
                  <span className="book-emblem" style={{ color: nb.color }}>
                    {renderNotebookIcon(nb.icon, 20)}
                  </span>
                  <span className="book-plaque-title">{nb.name}</span>
                </div>
                <span className="book-cover-count">{count}</span>
              </div>
            </div>

            <div className="shelf-card-caption">
              <strong className="shelf-card-title">{nb.name}</strong>
              <span className="shelf-card-sub">
                {normalizedQuery && parentFolder
                  ? `${parentFolder.name} · ${t.shelfNotebookCount(count)}`
                  : t.shelfNotebookCount(count)}
              </span>
            </div>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="library-shell" onClick={closeAllPopovers} aria-label={t.libraryAria}>
      {/* Hidden PDF importer directly from bookshelf */}
      <input
        ref={pdfPickerRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden-file-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) {
            void onImportPdfFile(file, currentNotebookId);
          }
        }}
      />

      {/* Frosted Apple Top Navigation Bar */}
      <header className="library-topbar">
        <div className="library-topbar-left">
          <button
            type="button"
            className="library-brand-btn"
            onClick={() => {
              onSearchChange('');
              onNavigate({ type: 'all' });
            }}
          >
            <span className="brand-mark small" aria-hidden="true">
              <BookOpen size={17} />
            </span>
            <span className="library-brand-title">{t.appName}</span>
          </button>

          <nav className="shelf-tabs" aria-label={t.quickFiltersAria}>
            <button
              type="button"
              className={`shelf-tab-btn ${
                location.type === 'all' || location.type === 'folder' || location.type === 'notebook'
                  ? 'active'
                  : ''
              }`}
              onClick={() => {
                onSearchChange('');
                onNavigate({ type: 'all' });
              }}
            >
              <BookMarked size={15} />
              <span>{t.shelfTabAll}</span>
            </button>

            <button
              type="button"
              className={`shelf-tab-btn ${location.type === 'pdfs' ? 'active' : ''}`}
              onClick={() => {
                onSearchChange('');
                onNavigate({ type: 'pdfs' });
              }}
            >
              <FileText size={15} />
              <span>{t.shelfTabPdfs}</span>
              {pdfCountTotal > 0 && <em className="tab-pill-count">{pdfCountTotal}</em>}
            </button>

            <button
              type="button"
              className={`shelf-tab-btn ${location.type === 'pinned' ? 'active' : ''}`}
              onClick={() => {
                onSearchChange('');
                onNavigate({ type: 'pinned' });
              }}
            >
              <Star size={15} />
              <span>{t.shelfTabPinned}</span>
              {pinnedCountTotal > 0 && <em className="tab-pill-count">{pinnedCountTotal}</em>}
            </button>
          </nav>
        </div>

        <div className="library-topbar-right">
          <div className="library-search-box">
            <Search size={15} className="library-search-icon" />
            <input
              type="search"
              className="library-search-input"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.shelfSearchPlaceholder}
            />
          </div>

          <button
            type="button"
            className="topbar-pill-btn"
            onClick={cycleTheme}
            title={t.shelfThemeCycleTitle}
            aria-label={t.themeAria}
          >
            {theme === 'light' ? (
              <Sun size={15} />
            ) : theme === 'warm' ? (
              <Coffee size={15} />
            ) : (
              <Moon size={15} />
            )}
            <span className="hide-on-phone">
              {theme === 'light' ? t.themeLight : theme === 'warm' ? t.themeWarm : t.themeDark}
            </span>
          </button>

          <button
            type="button"
            className="topbar-pill-btn"
            onClick={toggleLocale}
            title={t.switchLangLabel}
            aria-label={t.switchLangLabel}
          >
            <Globe size={14} />
            <span>{t.switchLangShort}</span>
          </button>

          <button
            type="button"
            className="topbar-pill-btn"
            onClick={onOpenBackupModal}
            title={t.icloudBackupBtn}
          >
            <Cloud size={15} />
            <span className="hide-on-tablet">{t.shelfIcloudShort}</span>
          </button>

          <button
            type="button"
            className="topbar-pill-btn"
            onClick={onOpenInstallGuide}
            title={t.addToIpadBtn}
          >
            <Tablet size={15} />
            <span className="hide-on-tablet">{t.shelfIpadShort}</span>
          </button>

          {user ? (
            <div className="account-menu-anchor">
              <button
                type="button"
                className="topbar-avatar-btn"
                aria-label={t.shelfAccountAria}
                onClick={(e) => {
                  e.stopPropagation();
                  setAccountMenuOpen((v) => !v);
                  setOpenMenuKey(null);
                }}
              >
                {(user.displayName || user.email || t.defaultAvatarChar).slice(0, 1).toUpperCase()}
              </button>

              {accountMenuOpen && (
                <div
                  className="shelf-card-popover account-popover"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="account-popover-head">
                    <strong>{user.displayName || t.defaultAccountName}</strong>
                    <span>{t.cloudSyncActive}</span>
                  </div>
                  <div className="more-menu-divider" />
                  <button
                    type="button"
                    className="more-menu-item danger"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onSignOut();
                    }}
                  >
                    <LogOut size={15} />
                    <span>{t.signOut}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button type="button" className="topbar-signin-btn" onClick={onSignIn}>
              <LogIn size={14} />
              <span>{t.shelfSignInShort}</span>
            </button>
          )}
        </div>
      </header>

      {/* Importing progress bar */}
      {importingMessage && (
        <div className="editor-status-bar is-busy">
          <Loader2 size={15} className="spin" />
          <span>{importingMessage}</span>
        </div>
      )}

      {/* Main Scrollable Bookshelf Canvas */}
      <main className="library-scroll">
        <div className="library-container">
          {/* Context Header: Back / Breadcrumbs + Action Pills */}
          <div className="library-context-bar">
            <div className="library-title-block">
              {stepUpLocation && !normalizedQuery && (
                <div className="library-breadcrumb-row">
                  <button
                    type="button"
                    className="shelf-back-btn"
                    onClick={() => onNavigate(stepUpLocation)}
                  >
                    <ChevronLeft size={16} />
                    <span>{t.shelfBack}</span>
                  </button>
                  <div className="breadcrumb-trail" aria-label="Breadcrumb">
                    {breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === breadcrumbs.length - 1;
                      return (
                        <React.Fragment key={`${crumb.loc.type}-${idx}`}>
                          {idx > 0 && <ChevronRight size={13} className="crumb-sep" />}
                          {isLast ? (
                            <span className="crumb-current">{crumb.label}</span>
                          ) : (
                            <button
                              type="button"
                              className="crumb-link"
                              onClick={() => onNavigate(crumb.loc)}
                            >
                              {crumb.label}
                            </button>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="library-heading-row">
                <h1>{pageTitle}</h1>
                {!user && isRootBookshelf && (
                  <span className="free-tag-pill">{t.appTagline}</span>
                )}
              </div>
            </div>

            <div className="library-action-pills">
              {(location.type === 'all' || (location.type === 'folder' && currentFolderDepth < 2)) &&
                !normalizedQuery && (
                  <button
                    type="button"
                    className="shelf-action-btn"
                    onClick={() => openCreateFolderModal(currentFolderId)}
                  >
                    <FolderPlus size={16} />
                    <span>{t.shelfNewFolder}</span>
                  </button>
                )}

              {(location.type === 'all' || location.type === 'folder') && !normalizedQuery && (
                <button
                  type="button"
                  className="shelf-action-btn"
                  onClick={() => openCreateNotebookModal(currentFolderId)}
                >
                  <BookOpen size={16} />
                  <span>{t.shelfNewNotebook}</span>
                </button>
              )}

              <button
                type="button"
                className="shelf-action-btn"
                onClick={() => pdfPickerRef.current?.click()}
                disabled={Boolean(importingMessage)}
              >
                <FileUp size={16} />
                <span>{t.shelfImportPdf}</span>
              </button>

              <button
                type="button"
                className="shelf-action-btn"
                onClick={() => void onCreateNewNote('whiteboard', currentNotebookId)}
              >
                <InfinityIcon size={16} />
                <span>{t.shelfNewWhiteboard}</span>
              </button>

              <button
                type="button"
                className="shelf-action-btn primary"
                onClick={() => void onCreateNewNote('mixed', currentNotebookId)}
              >
                <Plus size={17} />
                <span>{t.shelfNewNote}</span>
              </button>
            </div>
          </div>

          {/* Sort & Grid/List View Controls */}
          {!isCompletelyEmpty && (
            <div className="shelf-toolbar-strip">
              <div className="shelf-display-controls">
                <div className="shelf-segmented" role="group" aria-label={t.shelfSortAria}>
                  <button
                    type="button"
                    className={`shelf-seg-btn ${sortBy === 'recent' ? 'active' : ''}`}
                    onClick={() => setSortBy('recent')}
                    aria-pressed={sortBy === 'recent'}
                  >
                    <Clock size={14} />
                    <span>{t.shelfSortRecent}</span>
                  </button>
                  <button
                    type="button"
                    className={`shelf-seg-btn ${sortBy === 'name' ? 'active' : ''}`}
                    onClick={() => setSortBy('name')}
                    aria-pressed={sortBy === 'name'}
                  >
                    <ArrowDownAZ size={14} />
                    <span>{t.shelfSortName}</span>
                  </button>
                </div>

                <div className="shelf-segmented" role="group" aria-label={t.shelfViewAria}>
                  <button
                    type="button"
                    className={`shelf-seg-btn ${viewMode === 'grid' ? 'active' : ''}`}
                    onClick={() => setViewMode('grid')}
                    aria-pressed={viewMode === 'grid'}
                    title={t.shelfViewGrid}
                  >
                    <LayoutGrid size={14} />
                    <span className="hide-on-phone">{t.shelfViewGrid}</span>
                  </button>
                  <button
                    type="button"
                    className={`shelf-seg-btn ${viewMode === 'list' ? 'active' : ''}`}
                    onClick={() => setViewMode('list')}
                    aria-pressed={viewMode === 'list'}
                    title={t.shelfViewList}
                  >
                    <List size={14} />
                    <span className="hide-on-phone">{t.shelfViewList}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Guest unsaved draft banner card so guests never lose work when backing to shelf */}
          {!user && hasUnsavedDraftContent && isRootBookshelf && (
            <section className="shelf-section">
              {viewMode === 'list' ? (
                <div className="shelf-list">
                  <div className="shelf-list-item-wrap">
                    <button
                      type="button"
                      className="shelf-list-row"
                      onClick={onResumeUnsavedDraft}
                    >
                      <div className="list-doc-thumb cover-paper-lined draft-cover-glow">
                        {unsavedDraft.pages[0] && unsavedDraft.pages[0].strokes.length > 0 ? (
                          <MiniStrokePreview
                            strokes={unsavedDraft.pages[0].strokes}
                            pageWidth={unsavedDraft.pages[0].width}
                            pageHeight={unsavedDraft.pages[0].height}
                            isWhiteboard={unsavedDraft.mode === 'whiteboard'}
                          />
                        ) : (
                          <Sparkles size={15} style={{ color: 'var(--accent)' }} />
                        )}
                      </div>
                      <div className="list-row-main">
                        <div className="list-row-title-line">
                          <span className="list-inline-badge badge-draft">
                            <Sparkles size={10} />
                            {t.shelfDraftBadge}
                          </span>
                          <strong className="list-row-title">
                            {unsavedDraft.title.trim() || t.untitledNote}
                          </strong>
                        </div>
                        <div className="list-row-sub">
                          <span>{t.shelfDraftSub}</span>
                        </div>
                      </div>
                      <div className="list-row-right">
                        <ChevronRight size={16} aria-hidden="true" />
                      </div>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="shelf-grid">
                  <button
                    type="button"
                    className="shelf-card draft-cover-card"
                    onClick={onResumeUnsavedDraft}
                  >
                    <div className="doc-cover cover-paper-lined draft-cover-glow">
                      <div className="cover-badges-top">
                        <span className="cover-badge badge-draft">
                          <Sparkles size={11} />
                          {t.shelfDraftBadge}
                        </span>
                      </div>
                      <div className="doc-cover-text-layer">
                        <p className="doc-cover-excerpt">
                          {unsavedDraft.content.trim().slice(0, 110) || t.shelfDraftSub}
                        </p>
                      </div>
                      {unsavedDraft.pages[0] && unsavedDraft.pages[0].strokes.length > 0 && (
                        <MiniStrokePreview
                          strokes={unsavedDraft.pages[0].strokes}
                          pageWidth={unsavedDraft.pages[0].width}
                          pageHeight={unsavedDraft.pages[0].height}
                          isWhiteboard={unsavedDraft.mode === 'whiteboard'}
                        />
                      )}
                    </div>
                    <div className="shelf-card-caption">
                      <strong className="shelf-card-title">
                        {unsavedDraft.title.trim() || t.untitledNote}
                      </strong>
                      <span className="shelf-card-sub">{t.shelfDraftSub}</span>
                    </div>
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Empty state / Friendly visual starter covers */}
          {isCompletelyEmpty ? (
            isRootBookshelf ? (
              <section className="shelf-welcome-panel">
                <div className="shelf-welcome-intro">
                  <h2>{t.shelfWelcomeTitle}</h2>
                  <p>{t.shelfWelcomeSub}</p>
                </div>

                <div className="starter-cover-grid">
                  <button
                    type="button"
                    className="starter-card accent-blue"
                    onClick={() => void onCreateNewNote('mixed', '')}
                  >
                    <span className="starter-icon">
                      <PenTool size={24} />
                    </span>
                    <strong>{t.shelfNewNote}</strong>
                    <span>{t.shelfQuickStartNoteSub}</span>
                  </button>

                  <button
                    type="button"
                    className="starter-card accent-coral"
                    onClick={() => pdfPickerRef.current?.click()}
                  >
                    <span className="starter-icon">
                      <FileUp size={24} />
                    </span>
                    <strong>{t.shelfImportPdf}</strong>
                    <span>{t.shelfQuickStartPdfSub}</span>
                  </button>

                  <button
                    type="button"
                    className="starter-card accent-indigo"
                    onClick={() => void onCreateNewNote('whiteboard', '')}
                  >
                    <span className="starter-icon">
                      <InfinityIcon size={24} />
                    </span>
                    <strong>{t.shelfNewWhiteboard}</strong>
                    <span>{t.shelfQuickStartBoardSub}</span>
                  </button>

                  <button
                    type="button"
                    className="starter-card accent-green"
                    onClick={() => openCreateNotebookModal('')}
                  >
                    <span className="starter-icon">
                      <BookOpen size={24} />
                    </span>
                    <strong>{t.shelfNewNotebook}</strong>
                    <span>{t.shelfQuickStartNotebookSub}</span>
                  </button>

                  <button
                    type="button"
                    className="starter-card accent-amber"
                    onClick={() => openCreateFolderModal('')}
                  >
                    <span className="starter-icon">
                      <FolderPlus size={24} />
                    </span>
                    <strong>{t.shelfNewFolder}</strong>
                    <span>{t.shelfQuickStartFolderSub}</span>
                  </button>
                </div>
              </section>
            ) : (
              <div className="shelf-empty-box">
                <div className="empty-state-icon" aria-hidden="true">
                  {location.type === 'pdfs' ? (
                    <FileText size={24} />
                  ) : location.type === 'pinned' ? (
                    <Star size={24} />
                  ) : location.type === 'folder' ? (
                    <FolderIcon size={24} />
                  ) : (
                    <BookOpen size={24} />
                  )}
                </div>
                <h3>
                  {normalizedQuery
                    ? t.shelfEmptySearchTitle
                    : location.type === 'pdfs'
                      ? t.shelfEmptyPdfsTitle
                      : location.type === 'pinned'
                        ? t.shelfEmptyPinnedTitle
                        : location.type === 'folder'
                          ? t.shelfEmptyFolderTitle
                          : t.shelfEmptyNotebookTitle}
                </h3>
                <p>
                  {normalizedQuery
                    ? t.shelfEmptySearchSub
                    : location.type === 'pdfs'
                      ? t.shelfEmptyPdfsSub
                      : location.type === 'pinned'
                        ? t.shelfEmptyPinnedSub
                        : location.type === 'folder'
                          ? t.shelfEmptyFolderSub
                          : t.shelfEmptyNotebookSub}
                </p>
              </div>
            )
          ) : (
            <>
              {/* Folders Section */}
              {visibleFolders.length > 0 && (
                <section className="shelf-section">
                  <div className="shelf-section-head">
                    <h2>{t.shelfSectionFolders}</h2>
                    <span>{visibleFolders.length}</span>
                  </div>
                  <div className={viewMode === 'list' ? 'shelf-list' : 'shelf-grid'}>
                    {visibleFolders.map((f) =>
                      renderFolderCard(f, location.type === 'folder' ? currentFolderDepth + 1 : 0)
                    )}
                  </div>
                </section>
              )}

              {/* Notebooks Section */}
              {visibleNotebooks.length > 0 && (
                <section className="shelf-section">
                  <div className="shelf-section-head">
                    <h2>{t.shelfSectionNotebooks}</h2>
                    <span>{visibleNotebooks.length}</span>
                  </div>
                  <div className={viewMode === 'list' ? 'shelf-list' : 'shelf-grid'}>
                    {visibleNotebooks.map((nb) => renderNotebookCard(nb))}
                  </div>
                </section>
              )}

              {/* Notes & PDFs Cover Section */}
              {visibleNotes.length > 0 && (
                <section className="shelf-section">
                  {(visibleFolders.length > 0 || visibleNotebooks.length > 0) && (
                    <div className="shelf-section-head">
                      <h2>
                        {location.type === 'notebook'
                          ? t.shelfSectionNotesInNb
                          : t.shelfSectionDocs}
                      </h2>
                      <span>{visibleNotes.length}</span>
                    </div>
                  )}
                  <div className={viewMode === 'list' ? 'shelf-list' : 'shelf-grid'}>
                    {visibleNotes.map((note) => {
                      const key = `n:${note.id}`;
                      const nb = note.notebookId ? notebooksById[note.notebookId] || null : null;
                      return (
                        <NoteCoverCard
                          key={note.id}
                          note={note}
                          notebook={nb}
                          viewMode={viewMode}
                          showNotebookTag={
                            location.type === 'pdfs' ||
                            location.type === 'pinned' ||
                            Boolean(normalizedQuery)
                          }
                          menuOpen={openMenuKey === key}
                          confirmDelete={confirmDeleteKey === key}
                          onOpen={() => {
                            setOpenMenuKey(null);
                            onOpenNote(note);
                          }}
                          onToggleMenu={() => {
                            setOpenMenuKey(openMenuKey === key ? null : key);
                            setConfirmDeleteKey(null);
                          }}
                          onOpenRenameModal={() => {
                            setOpenMenuKey(null);
                            setRenameModal({ kind: 'note', id: note.id, name: note.title || '' });
                          }}
                          onTogglePin={async () => {
                            setOpenMenuKey(null);
                            await onTogglePinNote(note.id, !note.pinned);
                          }}
                          onOpenMoveModal={() => {
                            setOpenMenuKey(null);
                            setMoveNoteTarget(note.notebookId || '');
                            setMoveNoteModal(note);
                          }}
                          onRequestDelete={() => setConfirmDeleteKey(key)}
                          onConfirmDelete={async () => {
                            setOpenMenuKey(null);
                            setConfirmDeleteKey(null);
                            await onDeleteNoteById(note.id);
                          }}
                        />
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </main>

      {/* Modal: Create Folder */}
      {folderModal && (
        <div
          className="modal-backdrop"
          onClick={() => setFolderModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            className="modal-card shelf-form-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitFolder}
          >
            <div className="modal-header">
              <h2>{t.newFolderTitle}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setFolderModal(null)}
                aria-label={t.installClose}
              >
                <X size={20} />
              </button>
            </div>

            <div className="shelf-modal-fields">
              <input
                type="text"
                className="mini-input lg-input"
                placeholder={t.folderNamePlaceholder}
                maxLength={MAX_FOLDER_NAME_LEN}
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                autoFocus
              />

              {folderOptions.filter((o) => o.depth < 2).length > 0 && (
                <select
                  className="mini-select lg-input"
                  value={newFolderParentId}
                  onChange={(e) => setNewFolderParentId(e.target.value)}
                  aria-label={t.parentFolderAria}
                >
                  <option value="">{t.topLevelOption}</option>
                  {folderOptions
                    .filter((o) => o.depth < 2)
                    .map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {t.placeInPrefix}
                        {opt.label}
                      </option>
                    ))}
                </select>
              )}

              <div className="picker-row lg-picker">
                {NOTEBOOK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`mini-color-dot lg-dot ${newFolderColor === c ? 'active' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => setNewFolderColor(c)}
                    aria-label={t.chooseFolderColor}
                  />
                ))}
              </div>
            </div>

            <div className="modal-footer gap-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setFolderModal(null)}
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="primary-btn"
                disabled={!newFolderName.trim() || modalBusy}
              >
                {modalBusy ? t.creating : t.createFolderSubmit}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create Notebook with live tactile cover preview */}
      {notebookModal && (
        <div
          className="modal-backdrop"
          onClick={() => setNotebookModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            className="modal-card shelf-form-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitNotebook}
          >
            <div className="modal-header">
              <h2>{t.newNotebookTitle}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setNotebookModal(null)}
                aria-label={t.installClose}
              >
                <X size={20} />
              </button>
            </div>

            <div className="nb-modal-layout">
              <div className="nb-live-preview-col" aria-label={t.shelfCoverPreviewLabel}>
                <div
                  className="notebook-book-cover preview-mini"
                  style={{ ['--book-color' as string]: newNbColor }}
                >
                  <div className="book-spine" aria-hidden="true" />
                  <div className="book-page-edge" aria-hidden="true" />
                  <div className="book-cover-inner">
                    <div className="book-label-plaque">
                      <span className="book-emblem" style={{ color: newNbColor }}>
                        {renderNotebookIcon(newNbIcon, 18)}
                      </span>
                      <span className="book-plaque-title">
                        {newNbName.trim() || t.notebookFallback}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="shelf-modal-fields flex-1">
                <input
                  type="text"
                  className="mini-input lg-input"
                  placeholder={t.notebookNamePlaceholder}
                  maxLength={MAX_NOTEBOOK_NAME_LEN}
                  value={newNbName}
                  onChange={(e) => setNewNbName(e.target.value)}
                  autoFocus
                />

                {folderOptions.length > 0 && (
                  <select
                    className="mini-select lg-input"
                    value={newNbFolderId}
                    onChange={(e) => setNewNbFolderId(e.target.value)}
                    aria-label={t.targetFolderAria}
                  >
                    <option value="">{t.topLevelOption}</option>
                    {folderOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {t.moveIntoPrefix}
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}

                <div className="picker-row lg-picker">
                  {NOTEBOOK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`mini-color-dot lg-dot ${newNbColor === c ? 'active' : ''}`}
                      style={{ backgroundColor: c }}
                      onClick={() => setNewNbColor(c)}
                      aria-label={t.chooseColor}
                    />
                  ))}
                </div>

                <div className="picker-row lg-picker">
                  {NOTEBOOK_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      className={`mini-icon-choice lg-icon ${newNbIcon === ic ? 'active' : ''}`}
                      onClick={() => setNewNbIcon(ic)}
                      aria-label={t.chooseIcon}
                    >
                      {renderNotebookIcon(ic, 16)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="modal-footer gap-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setNotebookModal(null)}
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="primary-btn"
                disabled={!newNbName.trim() || modalBusy}
              >
                {modalBusy ? t.creating : t.createNotebookSubmit}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Rename Folder / Notebook */}
      {renameModal && (
        <div
          className="modal-backdrop"
          onClick={() => setRenameModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            className="modal-card shelf-form-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitRename}
          >
            <div className="modal-header">
              <h2>{t.shelfRenameTitle}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setRenameModal(null)}
                aria-label={t.installClose}
              >
                <X size={20} />
              </button>
            </div>
            <div className="shelf-modal-fields">
              <input
                type="text"
                className="mini-input lg-input"
                placeholder={t.renameNotePlaceholder}
                maxLength={
                  renameModal.kind === 'folder'
                    ? MAX_FOLDER_NAME_LEN
                    : renameModal.kind === 'notebook'
                      ? MAX_NOTEBOOK_NAME_LEN
                      : MAX_NOTE_TITLE_LEN
                }
                value={renameModal.name}
                onChange={(e) => setRenameModal({ ...renameModal, name: e.target.value })}
                autoFocus
              />
            </div>
            <div className="modal-footer gap-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setRenameModal(null)}
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="primary-btn"
                disabled={!renameModal.name.trim() || modalBusy}
              >
                {t.shelfSaveBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Move Notebook to Folder */}
      {moveNbModal && (
        <div
          className="modal-backdrop"
          onClick={() => setMoveNbModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            className="modal-card shelf-form-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitMoveNotebook}
          >
            <div className="modal-header">
              <h2>{t.shelfMoveNotebookTitle}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMoveNbModal(null)}
                aria-label={t.installClose}
              >
                <X size={20} />
              </button>
            </div>
            <div className="shelf-modal-fields">
              <select
                className="mini-select lg-input"
                value={moveNbTarget}
                onChange={(e) => setMoveNbTarget(e.target.value)}
                aria-label={t.chooseTargetFolder}
              >
                <option value="">{t.topLevelNoFolder}</option>
                {folderOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="modal-footer gap-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setMoveNbModal(null)}
              >
                {t.cancel}
              </button>
              <button type="submit" className="primary-btn" disabled={modalBusy}>
                {t.shelfSaveBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Move Note / PDF to Notebook */}
      {moveNoteModal && (
        <div
          className="modal-backdrop"
          onClick={() => setMoveNoteModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            className="modal-card shelf-form-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitMoveNote}
          >
            <div className="modal-header">
              <h2>{t.shelfMoveNoteTitle}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMoveNoteModal(null)}
                aria-label={t.installClose}
              >
                <X size={20} />
              </button>
            </div>
            <div className="shelf-modal-fields">
              <select
                className="mini-select lg-input"
                value={moveNoteTarget}
                onChange={(e) => setMoveNoteTarget(e.target.value)}
                aria-label={t.selectNotebookAria}
              >
                <option value="">{t.shelfNoNotebookOption}</option>
                {notebooks.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="modal-footer gap-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setMoveNoteModal(null)}
              >
                {t.cancel}
              </button>
              <button type="submit" className="primary-btn" disabled={modalBusy}>
                {t.shelfSaveBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
