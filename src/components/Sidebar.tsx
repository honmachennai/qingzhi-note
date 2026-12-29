import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Star,
  Inbox,
  Plus,
  Trash2,
  Sun,
  Coffee,
  Moon,
  Tablet,
  Cloud,
  LogIn,
  LogOut,
  Check,
  X,
  Leaf,
  Lightbulb,
  CheckSquare,
  PenTool,
  Heart,
  Folder as FolderIcon,
  FolderPlus,
  FolderInput,
  ChevronRight,
  ChevronDown,
  Pencil,
  Globe,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  MAX_FOLDER_NAME_LEN,
  MAX_NOTEBOOK_NAME_LEN,
  NOTEBOOK_COLORS,
  NOTEBOOK_ICONS,
  type Folder,
  type Notebook,
  type NotebookIcon,
  type ThemeMode,
} from '../types';
import { useI18n } from '../i18n';

export type FilterKey =
  | { type: 'all' }
  | { type: 'pinned' }
  | { type: 'unfiled' }
  | { type: 'folder'; id: string }
  | { type: 'notebook'; id: string };

interface SidebarProps {
  user: User | null;
  folders: Folder[];
  notebooks: Notebook[];
  noteCounts: {
    all: number;
    pinned: number;
    unfiled: number;
    byNotebook: Record<string, number>;
    byFolder: Record<string, number>;
  };
  activeFilter: FilterKey;
  theme: ThemeMode;
  onSelectFilter: (filter: FilterKey) => void;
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
  onChangeTheme: (theme: ThemeMode) => void;
  onOpenInstallGuide: () => void;
  onOpenBackupModal: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  closeMobileDrawer?: () => void;
}

export function renderNotebookIcon(icon: NotebookIcon, size = 15) {
  switch (icon) {
    case 'leaf':
      return <Leaf size={size} />;
    case 'star':
      return <Star size={size} />;
    case 'lightbulb':
      return <Lightbulb size={size} />;
    case 'check':
      return <CheckSquare size={size} />;
    case 'pen':
      return <PenTool size={size} />;
    case 'heart':
      return <Heart size={size} />;
    case 'folder':
      return <FolderIcon size={size} />;
    default:
      return <BookOpen size={size} />;
  }
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  folders,
  notebooks,
  noteCounts,
  activeFilter,
  theme,
  onSelectFilter,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateNotebook,
  onRenameNotebook,
  onMoveNotebook,
  onDeleteNotebook,
  onChangeTheme,
  onOpenInstallGuide,
  onOpenBackupModal,
  onSignIn,
  onSignOut,
  closeMobileDrawer,
}) => {
  const { t, toggleLocale } = useI18n();

  // Expand/collapse folder state (all folders default expanded)
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => new Set());

  // Create Folder form state
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderParentId, setNewFolderParentId] = useState('');
  const [newFolderColor, setNewFolderColor] = useState<string>(NOTEBOOK_COLORS[0]);

  // Create Notebook form state
  const [creatingNotebook, setCreatingNotebook] = useState(false);
  const [newNbName, setNewNbName] = useState('');
  const [newNbFolderId, setNewNbFolderId] = useState('');
  const [newNbColor, setNewNbColor] = useState<string>(NOTEBOOK_COLORS[0]);
  const [newNbIcon, setNewNbIcon] = useState<NotebookIcon>('book');

  const [busy, setBusy] = useState(false);

  // Inline edit / delete / move state
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);

  const [editingNbId, setEditingNbId] = useState<string | null>(null);
  const [editingNbName, setEditingNbName] = useState('');
  const [confirmDeleteNbId, setConfirmDeleteNbId] = useState<string | null>(null);
  const [movingNbId, setMovingNbId] = useState<string | null>(null);

  const folderOptions = useMemo(() => {
    const byParent = new Map<string, Folder[]>();
    const validIds = new Set(folders.map((f) => f.id));
    for (const f of folders) {
      const pid = f.parentId && validIds.has(f.parentId) ? f.parentId : '';
      const arr = byParent.get(pid) || [];
      arr.push(f);
      byParent.set(pid, arr);
    }
    const flat: Array<{ id: string; label: string; depth: number }> = [];
    const visited = new Set<string>();
    const walk = (parentId: string, prefix: string, depth: number) => {
      if (depth > 3) return;
      const children = byParent.get(parentId) || [];
      for (const child of children) {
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

  const { childFoldersByParent, notebooksByFolder } = useMemo(() => {
    const validFolderIds = new Set(folders.map((f) => f.id));
    const fMap = new Map<string, Folder[]>();
    for (const f of folders) {
      const pid = f.parentId && validFolderIds.has(f.parentId) ? f.parentId : '';
      const list = fMap.get(pid) || [];
      list.push(f);
      fMap.set(pid, list);
    }

    const nMap = new Map<string, Notebook[]>();
    for (const nb of notebooks) {
      const fid = nb.folderId && validFolderIds.has(nb.folderId) ? nb.folderId : '';
      const list = nMap.get(fid) || [];
      list.push(nb);
      nMap.set(fid, list);
    }

    return { childFoldersByParent: fMap, notebooksByFolder: nMap };
  }, [folders, notebooks]);

  const toggleFolderExpanded = (id: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelect = (filter: FilterKey) => {
    onSelectFilter(filter);
    closeMobileDrawer?.();
  };

  const openCreateFolder = (parentId = '') => {
    setCreatingNotebook(false);
    setNewFolderParentId(parentId);
    setNewFolderName('');
    setCreatingFolder(true);
  };

  const openCreateNotebook = (folderId = '') => {
    setCreatingFolder(false);
    setNewNbFolderId(folderId);
    setNewNbName('');
    setCreatingNotebook(true);
  };

  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onCreateFolder(
        trimmed.slice(0, MAX_FOLDER_NAME_LEN),
        newFolderParentId,
        newFolderColor
      );
      if (newFolderParentId) {
        setCollapsedFolders((prev) => {
          const next = new Set(prev);
          next.delete(newFolderParentId);
          return next;
        });
      }
      setNewFolderName('');
      setCreatingFolder(false);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNotebookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNbName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onCreateNotebook(
        trimmed.slice(0, MAX_NOTEBOOK_NAME_LEN),
        newNbColor,
        newNbIcon,
        newNbFolderId
      );
      if (newNbFolderId) {
        setCollapsedFolders((prev) => {
          const next = new Set(prev);
          next.delete(newNbFolderId);
          return next;
        });
      }
      setNewNbName('');
      setCreatingNotebook(false);
    } finally {
      setBusy(false);
    }
  };

  const handleRenameFolderSubmit = async (id: string) => {
    const trimmed = editingFolderName.trim();
    if (!trimmed || busy) {
      setEditingFolderId(null);
      return;
    }
    setBusy(true);
    try {
      await onRenameFolder(id, trimmed.slice(0, MAX_FOLDER_NAME_LEN));
      setEditingFolderId(null);
    } finally {
      setBusy(false);
    }
  };

  const handleRenameNbSubmit = async (id: string) => {
    const trimmed = editingNbName.trim();
    if (!trimmed || busy) {
      setEditingNbId(null);
      return;
    }
    setBusy(true);
    try {
      await onRenameNotebook(id, trimmed.slice(0, MAX_NOTEBOOK_NAME_LEN));
      setEditingNbId(null);
    } finally {
      setBusy(false);
    }
  };

  const renderNotebookItem = (nb: Notebook, depth = 0) => {
    const isActive = activeFilter.type === 'notebook' && activeFilter.id === nb.id;
    const isEditing = editingNbId === nb.id;
    const isConfirming = confirmDeleteNbId === nb.id;
    const isMoving = movingNbId === nb.id;

    if (isEditing) {
      return (
        <div
          key={nb.id}
          className="notebook-edit-row"
          style={{ paddingLeft: `${depth * 14 + 4}px` }}
        >
          <input
            type="text"
            className="mini-input"
            value={editingNbName}
            maxLength={MAX_NOTEBOOK_NAME_LEN}
            onChange={(e) => setEditingNbName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleRenameNbSubmit(nb.id);
              if (e.key === 'Escape') setEditingNbId(null);
            }}
            autoFocus
          />
          <button
            type="button"
            className="icon-tiny-btn"
            onClick={() => void handleRenameNbSubmit(nb.id)}
            aria-label={t.saveNewName}
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            className="icon-tiny-btn"
            onClick={() => setEditingNbId(null)}
            aria-label={t.cancelRename}
          >
            <X size={14} />
          </button>
        </div>
      );
    }

    return (
      <div key={nb.id} className="tree-item-wrap">
        <div
          className={`notebook-row ${isActive ? 'active' : ''}`}
          style={{ paddingLeft: `${depth * 14}px` }}
        >
          <button
            type="button"
            className="notebook-main-btn"
            onClick={() => handleSelect({ type: 'notebook', id: nb.id })}
          >
            <span className="nb-badge" style={{ color: nb.color }}>
              {renderNotebookIcon(nb.icon, 15)}
            </span>
            <span className="nav-label">{nb.name}</span>
            <span className="nav-count">{noteCounts.byNotebook[nb.id] || 0}</span>
          </button>

          {isConfirming ? (
            <div className="nb-confirm-actions">
              <button
                type="button"
                className="danger-tiny-btn"
                onClick={async () => {
                  setConfirmDeleteNbId(null);
                  await onDeleteNotebook(nb.id);
                }}
              >
                {t.deleteShort}
              </button>
              <button
                type="button"
                className="icon-tiny-btn"
                onClick={() => setConfirmDeleteNbId(null)}
                aria-label={t.cancelDelete}
              >
                <X size={13} />
              </button>
            </div>
          ) : (
            <div className="nb-hover-actions">
              {folders.length > 0 && (
                <button
                  type="button"
                  className="icon-tiny-btn"
                  title={t.moveToFolder}
                  aria-label={t.moveToFolder}
                  onClick={() => {
                    setMovingNbId(isMoving ? null : nb.id);
                    setConfirmDeleteNbId(null);
                  }}
                >
                  <FolderInput size={13} />
                </button>
              )}
              <button
                type="button"
                className="icon-tiny-btn"
                title={t.rename}
                aria-label={t.rename}
                onClick={() => {
                  setEditingNbId(nb.id);
                  setEditingNbName(nb.name);
                  setConfirmDeleteNbId(null);
                  setMovingNbId(null);
                }}
              >
                <Pencil size={13} />
              </button>
              <button
                type="button"
                className="icon-tiny-btn"
                title={t.deleteNotebookTitle}
                aria-label={t.deleteNotebookAria}
                onClick={() => {
                  setConfirmDeleteNbId(nb.id);
                  setMovingNbId(null);
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </div>

        {isMoving && (
          <div className="move-folder-bar" style={{ marginLeft: `${depth * 14 + 12}px` }}>
            <span className="move-label">{t.moveIntoPrefix}</span>
            <select
              className="move-folder-select"
              value={nb.folderId || ''}
              onChange={async (e) => {
                const targetFolderId = e.target.value;
                setMovingNbId(null);
                await onMoveNotebook(nb.id, targetFolderId);
              }}
              aria-label={t.chooseTargetFolder}
            >
              <option value="">{t.topLevelNoFolder}</option>
              {folderOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => setMovingNbId(null)}
              aria-label={t.closeMove}
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderFolderBranch = (folder: Folder, depth: number, visited: Set<string>): React.ReactNode => {
    if (depth > 3 || visited.has(folder.id)) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(folder.id);

    const isExpanded = !collapsedFolders.has(folder.id);
    const isActive = activeFilter.type === 'folder' && activeFilter.id === folder.id;
    const isEditing = editingFolderId === folder.id;
    const isConfirming = confirmDeleteFolderId === folder.id;
    const subFolders = childFoldersByParent.get(folder.id) || [];
    const childNotebooks = notebooksByFolder.get(folder.id) || [];

    return (
      <div key={folder.id} className="folder-branch">
        {isEditing ? (
          <div
            className="notebook-edit-row"
            style={{ paddingLeft: `${depth * 14 + 4}px` }}
          >
            <input
              type="text"
              className="mini-input"
              value={editingFolderName}
              maxLength={MAX_FOLDER_NAME_LEN}
              onChange={(e) => setEditingFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleRenameFolderSubmit(folder.id);
                if (e.key === 'Escape') setEditingFolderId(null);
              }}
              autoFocus
            />
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => void handleRenameFolderSubmit(folder.id)}
              aria-label={t.saveFolderName}
            >
              <Check size={14} />
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => setEditingFolderId(null)}
              aria-label={t.cancelRename}
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <div
            className={`folder-row ${isActive ? 'active' : ''}`}
            style={{ paddingLeft: `${depth * 14}px` }}
          >
            <button
              type="button"
              className="folder-chevron"
              onClick={() => toggleFolderExpanded(folder.id)}
              aria-label={isExpanded ? t.collapseFolder : t.expandFolder}
            >
              {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            <button
              type="button"
              className="folder-main-btn"
              onClick={() => handleSelect({ type: 'folder', id: folder.id })}
            >
              <span className="folder-icon-wrap" style={{ color: folder.color }}>
                <FolderIcon size={16} fill="currentColor" fillOpacity={0.16} />
              </span>
              <span className="nav-label">{folder.name}</span>
              <span className="nav-count">{noteCounts.byFolder[folder.id] || 0}</span>
            </button>

            {isConfirming ? (
              <div className="nb-confirm-actions">
                <button
                  type="button"
                  className="danger-tiny-btn"
                  onClick={async () => {
                    setConfirmDeleteFolderId(null);
                    await onDeleteFolder(folder.id);
                  }}
                >
                  {t.deleteShort}
                </button>
                <button
                  type="button"
                  className="icon-tiny-btn"
                  onClick={() => setConfirmDeleteFolderId(null)}
                  aria-label={t.cancelDelete}
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <div className="nb-hover-actions">
                <button
                  type="button"
                  className="icon-tiny-btn"
                  title={t.newNotebookInFolderTitle}
                  aria-label={t.newNotebookInFolderAria}
                  onClick={() => openCreateNotebook(folder.id)}
                >
                  <Plus size={13} />
                </button>
                {depth < 2 && (
                  <button
                    type="button"
                    className="icon-tiny-btn"
                    title={t.newSubfolder}
                    aria-label={t.newSubfolder}
                    onClick={() => openCreateFolder(folder.id)}
                  >
                    <FolderPlus size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-tiny-btn"
                  title={t.renameFolder}
                  aria-label={t.renameFolder}
                  onClick={() => {
                    setEditingFolderId(folder.id);
                    setEditingFolderName(folder.name);
                    setConfirmDeleteFolderId(null);
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className="icon-tiny-btn"
                  title={t.deleteFolderTitle}
                  aria-label={t.deleteFolderAria}
                  onClick={() => setConfirmDeleteFolderId(folder.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )}
          </div>
        )}

        {isExpanded && (
          <div className="folder-children">
            {subFolders.map((sub) => renderFolderBranch(sub, depth + 1, nextVisited))}
            {childNotebooks.map((nb) => renderNotebookItem(nb, depth + 1))}
            {subFolders.length === 0 && childNotebooks.length === 0 && (
              <div
                className="empty-folder-hint"
                style={{ paddingLeft: `${(depth + 1) * 14 + 24}px` }}
              >
                {t.emptyFolderHint}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const rootFolders = childFoldersByParent.get('') || [];
  const rootNotebooks = notebooksByFolder.get('') || [];

  return (
    <aside className="sidebar" aria-label={t.sidebarAria}>
      <div className="sidebar-brand">
        <div className="brand-mark" aria-hidden="true">
          <BookOpen size={19} />
        </div>
        <div className="brand-text">
          <h1>{t.appName}</h1>
          <span>{t.appTagline}</span>
        </div>
        <button
          type="button"
          className="lang-toggle-pill"
          onClick={toggleLocale}
          title={t.switchLangLabel}
          aria-label={t.switchLangLabel}
        >
          <Globe size={13} />
          <span>{t.switchLangShort}</span>
        </button>
      </div>

      <nav className="nav-section" aria-label={t.quickFiltersAria}>
        <button
          type="button"
          className={`nav-item ${activeFilter.type === 'all' ? 'active' : ''}`}
          onClick={() => handleSelect({ type: 'all' })}
        >
          <BookOpen size={16} />
          <span className="nav-label">{t.allNotes}</span>
          <span className="nav-count">{noteCounts.all}</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeFilter.type === 'pinned' ? 'active' : ''}`}
          onClick={() => handleSelect({ type: 'pinned' })}
        >
          <Star size={16} />
          <span className="nav-label">{t.pinnedNotes}</span>
          <span className="nav-count">{noteCounts.pinned}</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeFilter.type === 'unfiled' ? 'active' : ''}`}
          onClick={() => handleSelect({ type: 'unfiled' })}
        >
          <Inbox size={16} />
          <span className="nav-label">{t.quickNotes}</span>
          <span className="nav-count">{noteCounts.unfiled}</span>
        </button>
      </nav>

      <div className="notebooks-section">
        <div className="section-heading">
          <span>{t.foldersAndNotebooks}</span>
          <div className="heading-actions">
            <button
              type="button"
              className="text-action-btn"
              onClick={() =>
                creatingFolder
                  ? setCreatingFolder(false)
                  : openCreateFolder(activeFilter.type === 'folder' ? activeFilter.id : '')
              }
              title={t.newFolderTitle}
            >
              <FolderPlus size={14} />
              <span>{t.newFolderBtn}</span>
            </button>
            <button
              type="button"
              className="text-action-btn"
              onClick={() =>
                creatingNotebook
                  ? setCreatingNotebook(false)
                  : openCreateNotebook(activeFilter.type === 'folder' ? activeFilter.id : '')
              }
              title={t.newNotebookTitle}
            >
              <Plus size={14} />
              <span>{t.newNotebookBtn}</span>
            </button>
          </div>
        </div>

        {creatingFolder && (
          <form className="notebook-create-card" onSubmit={handleCreateFolderSubmit}>
            <input
              type="text"
              className="mini-input"
              placeholder={t.folderNamePlaceholder}
              maxLength={MAX_FOLDER_NAME_LEN}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              autoFocus
            />
            {folderOptions.filter((o) => o.depth < 2).length > 0 && (
              <select
                className="mini-select"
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
            <div className="picker-row">
              {NOTEBOOK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`mini-color-dot ${newFolderColor === c ? 'active' : ''}`}
                  style={{ backgroundColor: c }}
                  onClick={() => setNewFolderColor(c)}
                  aria-label={t.chooseFolderColor}
                />
              ))}
            </div>
            <div className="create-card-actions">
              <button
                type="button"
                className="ghost-small-btn"
                onClick={() => setCreatingFolder(false)}
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="solid-small-btn"
                disabled={!newFolderName.trim() || busy}
              >
                {busy ? t.creating : t.createFolderSubmit}
              </button>
            </div>
          </form>
        )}

        {creatingNotebook && (
          <form className="notebook-create-card" onSubmit={handleCreateNotebookSubmit}>
            <input
              type="text"
              className="mini-input"
              placeholder={t.notebookNamePlaceholder}
              maxLength={MAX_NOTEBOOK_NAME_LEN}
              value={newNbName}
              onChange={(e) => setNewNbName(e.target.value)}
              autoFocus
            />
            {folderOptions.length > 0 && (
              <select
                className="mini-select"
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
            <div className="picker-row">
              {NOTEBOOK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`mini-color-dot ${newNbColor === c ? 'active' : ''}`}
                  style={{ backgroundColor: c }}
                  onClick={() => setNewNbColor(c)}
                  aria-label={t.chooseColor}
                />
              ))}
            </div>
            <div className="picker-row">
              {NOTEBOOK_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  className={`mini-icon-choice ${newNbIcon === ic ? 'active' : ''}`}
                  onClick={() => setNewNbIcon(ic)}
                  aria-label={t.chooseIcon}
                >
                  {renderNotebookIcon(ic, 14)}
                </button>
              ))}
            </div>
            <div className="create-card-actions">
              <button
                type="button"
                className="ghost-small-btn"
                onClick={() => setCreatingNotebook(false)}
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="solid-small-btn"
                disabled={!newNbName.trim() || busy}
              >
                {busy ? t.creating : t.createNotebookSubmit}
              </button>
            </div>
          </form>
        )}

        <div className="notebook-list">
          {rootFolders.length === 0 && rootNotebooks.length === 0 ? (
            <p className="empty-sidebar-tip">{t.emptySidebarTip}</p>
          ) : (
            <>
              {rootFolders.map((f) => renderFolderBranch(f, 0, new Set()))}
              {rootNotebooks.map((nb) => renderNotebookItem(nb, 0))}
            </>
          )}
        </div>
      </div>

      <div className="sidebar-footer">
        <div className="theme-switcher" role="group" aria-label={t.themeAria}>
          <button
            type="button"
            className={`theme-btn ${theme === 'light' ? 'active' : ''}`}
            onClick={() => onChangeTheme('light')}
          >
            <Sun size={14} />
            <span>{t.themeLight}</span>
          </button>
          <button
            type="button"
            className={`theme-btn ${theme === 'warm' ? 'active' : ''}`}
            onClick={() => onChangeTheme('warm')}
          >
            <Coffee size={14} />
            <span>{t.themeWarm}</span>
          </button>
          <button
            type="button"
            className={`theme-btn ${theme === 'dark' ? 'active' : ''}`}
            onClick={() => onChangeTheme('dark')}
          >
            <Moon size={14} />
            <span>{t.themeDark}</span>
          </button>
        </div>

        <div className="utility-links">
          <button
            type="button"
            className="utility-btn"
            onClick={() => {
              closeMobileDrawer?.();
              onOpenBackupModal();
            }}
          >
            <Cloud size={16} />
            <span>{t.icloudBackupBtn}</span>
          </button>
          <button
            type="button"
            className="utility-btn"
            onClick={() => {
              closeMobileDrawer?.();
              onOpenInstallGuide();
            }}
          >
            <Tablet size={16} />
            <span>{t.addToIpadBtn}</span>
          </button>
        </div>

        <div className="account-box">
          {user ? (
            <div className="account-signed-in">
              <div className="account-meta">
                <div className="account-avatar">
                  {(user.displayName || user.email || t.defaultAvatarChar).slice(0, 1).toUpperCase()}
                </div>
                <div className="account-info">
                  <strong className="account-name">{user.displayName || t.defaultAccountName}</strong>
                  <span className="account-sub">{t.cloudSyncActive}</span>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={onSignOut}
                title={t.signOut}
                aria-label={t.signOut}
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <div className="account-guest">
              <p>{t.guestSignInTip}</p>
              <button type="button" className="google-signin-btn" onClick={onSignIn}>
                <LogIn size={16} />
                <span>{t.signInWithGoogle}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
