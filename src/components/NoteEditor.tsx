import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Star,
  Trash2,
  Save,
  ChevronLeft,
  ChevronRight,
  Printer,
  Download,
  FileText,
  PenTool,
  Layers,
  LayoutTemplate,
  Check,
  Loader2,
  Plus,
  FileUp,
  ImagePlus,
  BookCopy,
  Infinity as InfinityIcon,
  WifiOff,
  MoreHorizontal,
  Globe,
  Pencil,
  X,
  MoveVertical,
  MoveHorizontal,
} from 'lucide-react';
import {
  createBlankPage,
  MAX_NOTE_CONTENT_LEN,
  MAX_NOTE_TITLE_LEN,
  MAX_PAGES_PER_NOTE,
  PAPER_COLORS,
  serializePages,
  type DrawingStroke,
  type EditorMode,
  type NoteDraft,
  type Notebook,
  type NotebookPage,
  type PaperStyle,
  type ThemeMode,
} from '../types';
import { useI18n } from '../i18n';
import { listCustomTemplates, type StoredAssetRecord } from '../utils/assetStore';
import {
  exportAnnotatedPdf,
  importImageAsset,
  importPdfFileToPages,
  relinkPdfForPages,
} from '../utils/pdfTools';
import { ChecklistPanel } from './ChecklistPanel';
import { HandwritingCanvas, type PageScrollDirection } from './HandwritingCanvas';
import {
  addCustomColor,
  loadCustomColors,
  normalizeHexColor,
  removeCustomColor,
  sanitizeHexDigits,
} from '../utils/customColors';

const SCROLL_DIR_STORAGE_KEY = 'qingzhi-scroll-dir-v1';

function readStoredScrollDirection(): PageScrollDirection {
  try {
    const raw = window.localStorage.getItem(SCROLL_DIR_STORAGE_KEY);
    if (raw === 'horizontal' || raw === 'vertical') return raw;
  } catch {
    // ignore storage errors
  }
  return 'vertical';
}

interface NoteEditorProps {
  noteSessionKey?: string;
  draft: NoteDraft;
  isExistingNote: boolean;
  isSignedIn: boolean;
  saveStatus: 'idle' | 'dirty' | 'saving' | 'saved' | 'offline-saved';
  notebooks: Notebook[];
  theme: ThemeMode;
  backLabel: string;
  onChangeDraft: (patch: Partial<NoteDraft>) => void;
  onSaveNow: () => Promise<void>;
  onDeleteNote: () => Promise<void>;
  onBackToList: () => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  noteSessionKey,
  draft,
  isExistingNote,
  isSignedIn,
  saveStatus,
  notebooks,
  theme,
  backLabel,
  onChangeDraft,
  onSaveNow,
  onDeleteNote,
  onBackToList,
}) => {
  const { t, toggleLocale } = useI18n();

  const templateOptions: { value: PaperStyle; label: string; desc: string }[] = [
    { value: 'lined', label: t.tplLined, desc: t.tplLinedDesc },
    { value: 'grid', label: t.tplGrid, desc: t.tplGridDesc },
    { value: 'dotted', label: t.tplDotted, desc: t.tplDottedDesc },
    { value: 'cornell', label: t.tplCornell, desc: t.tplCornellDesc },
    { value: 'blank', label: t.tplBlank, desc: t.tplBlankDesc },
  ];

  const paperColorLabelMap: Record<string, string> = {
    auto: t.paperColorAuto,
    pure: t.paperColorPure,
    snow: t.paperColorSnow,
    cream: t.paperColorCream,
    kraft: t.paperColorKraft,
    blush: t.paperColorBlush,
    peach: t.paperColorPeach,
    sage: t.paperColorSage,
    mist: t.paperColorMist,
    lavender: t.paperColorLavender,
    slate: t.paperColorSlate,
    chalkboard: t.paperColorChalkboard,
  };

  const modeOptions: { value: EditorMode; label: string; icon: React.ReactNode }[] = [
    { value: 'mixed', label: t.modeMixed, icon: <Layers size={15} /> },
    { value: 'text', label: t.modeText, icon: <FileText size={15} /> },
    { value: 'draw', label: t.modeDraw, icon: <PenTool size={15} /> },
    { value: 'whiteboard', label: t.modeWhiteboard, icon: <InfinityIcon size={15} /> },
  ];

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeletePage, setConfirmDeletePage] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameInput, setRenameInput] = useState('');
  const [customPaperColors, setCustomPaperColors] = useState<string[]>(() =>
    loadCustomColors('paper')
  );
  const [paperHexInput, setPaperHexInput] = useState('F7EEDB');
  const [paperHexError, setPaperHexError] = useState(false);
  const [scrollDirection, setScrollDirectionState] = useState<PageScrollDirection>(() =>
    readStoredScrollDirection()
  );
  const [scrollRequest, setScrollRequest] = useState<{ index: number; nonce: number } | null>(null);
  const [customTemplates, setCustomTemplates] = useState<StoredAssetRecord[]>([]);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [swipeToast, setSwipeToast] = useState<string | null>(null);
  const [pullUpState, setPullUpState] = useState<{ ready: boolean } | null>(null);

  const setScrollDirection = (next: PageScrollDirection) => {
    setScrollDirectionState(next);
    try {
      window.localStorage.setItem(SCROLL_DIR_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editorScrollRef = useRef<HTMLDivElement | null>(null);
  const pageStripRef = useRef<HTMLDivElement | null>(null);
  const swipeToastTimerRef = useRef<number | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const photoPageInputRef = useRef<HTMLInputElement | null>(null);
  const customTemplateInputRef = useRef<HTMLInputElement | null>(null);

  const safePages = draft.pages.length > 0 ? draft.pages : [createBlankPage(draft.paperStyle)];
  const safeIndex = Math.min(Math.max(draft.activePageIndex, 0), safePages.length - 1);
  const currentPage = safePages[safeIndex];
  const currentNotebook = notebooks.find((nb) => nb.id === draft.notebookId);
  const isPagedCanvasMode = draft.mode === 'mixed' || draft.mode === 'draw';
  const isLastPage = safeIndex === safePages.length - 1;
  const canAddPage = safePages.length < MAX_PAGES_PER_NOTE;

  const safePagesRef = useRef(safePages);
  safePagesRef.current = safePages;

  const totalEstimatedBytes = useMemo(
    () => serializePages(safePages).length,
    [safePages]
  );

  const showSwipeToast = useCallback((msg: string) => {
    setSwipeToast(msg);
    if (swipeToastTimerRef.current !== null) {
      window.clearTimeout(swipeToastTimerRef.current);
    }
    swipeToastTimerRef.current = window.setTimeout(() => {
      swipeToastTimerRef.current = null;
      setSwipeToast(null);
    }, 1600);
  }, []);

  useEffect(() => {
    return () => {
      if (swipeToastTimerRef.current !== null) {
        window.clearTimeout(swipeToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setConfirmDelete(false);
    setConfirmDeletePage(false);
    setTemplateMenuOpen(false);
    setMoreMenuOpen(false);
    setEditorNotice(null);
    setPullUpState(null);
  }, [isExistingNote]);

  useEffect(() => {
    setConfirmDeletePage(false);
    setPullUpState(null);
  }, [safeIndex]);

  useEffect(() => {
    if (templateMenuOpen) {
      void listCustomTemplates().then(setCustomTemplates);
    }
  }, [templateMenuOpen]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, draft.mode === 'text' ? 420 : 150)}px`;
  }, [draft.content, draft.mode]);

  const updateCurrentPage = (updater: (page: NotebookPage) => NotebookPage, syncTopStyle?: PaperStyle) => {
    const nextPages = safePages.map((p, idx) => (idx === safeIndex ? updater(p) : p));
    onChangeDraft({
      pages: nextPages,
      ...(syncTopStyle ? { paperStyle: syncTopStyle } : {}),
    });
  };

  const handleChangeStrokes = (nextStrokes: DrawingStroke[]) => {
    updateCurrentPage((p) => ({ ...p, strokes: nextStrokes }));
  };

  const handleChangePageStrokes = useCallback(
    (pageId: string, nextStrokes: DrawingStroke[]) => {
      const nextPages = safePagesRef.current.map((p) =>
        p.id === pageId ? { ...p, strokes: nextStrokes } : p
      );
      onChangeDraft({ pages: nextPages });
    },
    [onChangeDraft]
  );

  const handleSelectTemplate = (style: PaperStyle) => {
    updateCurrentPage(
      (p) => ({
        ...p,
        paperStyle: style,
        // Clear custom template background when switching to built-in paper unless page is a PDF slide
        bgAssetId: p.pdfDocId ? p.bgAssetId : undefined,
      }),
      style
    );
  };

  const handleSelectPaperColor = (paperColor: string) => {
    updateCurrentPage((p) => ({ ...p, paperColor }));
  };

  const handleApplyCustomTemplate = (assetId: string) => {
    updateCurrentPage(
      (p) => ({
        ...p,
        paperStyle: 'custom',
        bgAssetId: assetId,
      }),
      'custom'
    );
    setTemplateMenuOpen(false);
  };

  const handleUploadCustomTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyMessage(t.busyMakingTemplate);
    setEditorNotice(null);
    try {
      const { assetId, logicalHeight } = await importImageAsset(file, 'template');
      const templates = await listCustomTemplates();
      setCustomTemplates(templates);
      updateCurrentPage(
        (p) => ({
          ...p,
          paperStyle: 'custom',
          bgAssetId: assetId,
          height: logicalHeight,
        }),
        'custom'
      );
      setTemplateMenuOpen(false);
      setEditorNotice(t.noticeTemplateApplied);
    } catch (err: unknown) {
      setEditorNotice(err instanceof Error ? err.message : t.noticeTemplateFailed);
    } finally {
      setBusyMessage(null);
    }
  };

  const scrollToNewPageTop = useCallback(() => {
    window.requestAnimationFrame(() => {
      const scrollEl = editorScrollRef.current;
      const stripEl = pageStripRef.current;
      if (scrollEl && stripEl) {
        const topOffset = Math.max(0, stripEl.offsetTop - 14);
        scrollEl.scrollTo({ top: topOffset, behavior: 'smooth' });
      } else if (scrollEl) {
        scrollEl.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }, []);

  const jumpToPage = useCallback(
    (targetIdx: number) => {
      const clamped = Math.min(Math.max(targetIdx, 0), safePagesRef.current.length - 1);
      onChangeDraft({ activePageIndex: clamped });
      if (scrollDirection === 'vertical') {
        setScrollRequest((prev) => ({ index: clamped, nonce: (prev?.nonce || 0) + 1 }));
      } else {
        scrollToNewPageTop();
      }
    },
    [onChangeDraft, scrollDirection, scrollToNewPageTop]
  );

  const handleAddBlankPageAfter = (fromSwipe = false, appendToEnd = false) => {
    const pagesNow = safePagesRef.current;
    if (pagesNow.length >= MAX_PAGES_PER_NOTE) {
      setEditorNotice(t.noticeMaxPages(MAX_PAGES_PER_NOTE));
      return;
    }
    const refPage = appendToEnd ? pagesNow[pagesNow.length - 1] : currentPage;
    const baseStyle: PaperStyle = refPage.pdfDocId ? 'lined' : refPage.paperStyle;
    const baseBg = !refPage.pdfDocId && baseStyle === 'custom' ? refPage.bgAssetId : undefined;
    const newPage = createBlankPage(baseStyle, refPage.pdfDocId ? '' : refPage.paperColor, [], {
      ...(baseBg ? { bgAssetId: baseBg, height: refPage.height } : {}),
    });
    const insertAt = appendToEnd ? pagesNow.length : safeIndex + 1;
    const nextPages = [
      ...pagesNow.slice(0, insertAt),
      newPage,
      ...pagesNow.slice(insertAt),
    ];
    onChangeDraft({
      pages: nextPages,
      activePageIndex: insertAt,
    });
    setEditorNotice(null);
    if (scrollDirection === 'vertical') {
      setScrollRequest((prev) => ({ index: insertAt, nonce: (prev?.nonce || 0) + 1 }));
    } else if (fromSwipe) {
      scrollToNewPageTop();
    }
    if (fromSwipe) {
      showSwipeToast(t.swipeAddedPageToast(insertAt + 1));
    }
  };

  const canPullUpAddRef = useRef(false);
  const swipeAddPageRef = useRef<() => void>(() => {});

  useEffect(() => {
    const allowAtBottom = scrollDirection === 'vertical' ? true : isLastPage;
    canPullUpAddRef.current = isPagedCanvasMode && allowAtBottom && canAddPage && !busyMessage;
  }, [busyMessage, canAddPage, isLastPage, isPagedCanvasMode, scrollDirection]);

  useEffect(() => {
    swipeAddPageRef.current = () =>
      handleAddBlankPageAfter(true, scrollDirection === 'vertical');
  });

  // Pull up past the bottom of the last page to seamlessly append a new page
  useEffect(() => {
    const scrollEl = editorScrollRef.current;
    if (!scrollEl) return;

    let tracking = false;
    let armed = false;
    let startX = 0;
    let startY = 0;
    let anchorY = 0;
    let pullReady = false;
    let lastRenderedKey = '';

    const updatePullUi = (next: { ready: boolean } | null) => {
      const key = next ? (next.ready ? 'ready' : 'pull') : '';
      if (key !== lastRenderedKey) {
        lastRenderedKey = key;
        setPullUpState(next);
      }
    };

    const reset = () => {
      tracking = false;
      armed = false;
      pullReady = false;
      updatePullUi(null);
    };

    const isStylus = (touches: TouchList) => {
      for (let i = 0; i < touches.length; i += 1) {
        const touch = touches[i] as Touch & { touchType?: string };
        if (touch.touchType === 'stylus') return true;
      }
      return false;
    };

    const isNearBottom = () =>
      scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 12;

    const onTouchStart = (e: TouchEvent) => {
      if (!canPullUpAddRef.current || e.touches.length !== 1 || isStylus(e.touches)) {
        reset();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('textarea, input, select, canvas[data-finger-draw="true"], canvas[data-canvas-zoomed="true"]')
      ) {
        reset();
        return;
      }

      tracking = true;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      pullReady = false;
      if (isNearBottom()) {
        armed = true;
        anchorY = startY;
      } else {
        armed = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking) return;
      if (!canPullUpAddRef.current || e.touches.length !== 1 || isStylus(e.touches)) {
        reset();
        return;
      }

      const curX = e.touches[0].clientX;
      const curY = e.touches[0].clientY;
      const absX = Math.abs(curX - startX);
      const upDelta = startY - curY;

      // Do not compete with horizontal page-flip/swipe-left gestures
      if (absX > 22 && absX > Math.abs(upDelta) * 1.15) {
        reset();
        return;
      }

      if (!armed) {
        if (upDelta > 16 && isNearBottom()) {
          armed = true;
          anchorY = curY;
        }
        return;
      }

      // If user scrolled back up away from bottom, disarm cleanly
      if (!isNearBottom() && scrollEl.scrollTop + scrollEl.clientHeight < scrollEl.scrollHeight - 24) {
        armed = false;
        pullReady = false;
        updatePullUi(null);
        return;
      }

      const pullDist = anchorY - curY;
      if (pullDist > 26) {
        pullReady = pullDist >= 78;
        updatePullUi({ ready: pullReady });
      } else {
        pullReady = false;
        updatePullUi(null);
      }
    };

    const finish = (cancelled: boolean) => {
      if (!cancelled && tracking && armed && pullReady && canPullUpAddRef.current) {
        swipeAddPageRef.current();
      }
      reset();
    };

    const onTouchEnd = () => finish(false);
    const onTouchCancel = () => finish(true);

    scrollEl.addEventListener('touchstart', onTouchStart, { passive: true });
    scrollEl.addEventListener('touchmove', onTouchMove, { passive: true });
    scrollEl.addEventListener('touchend', onTouchEnd, { passive: true });
    scrollEl.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      scrollEl.removeEventListener('touchstart', onTouchStart);
      scrollEl.removeEventListener('touchmove', onTouchMove);
      scrollEl.removeEventListener('touchend', onTouchEnd);
      scrollEl.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  const handleDeleteCurrentPage = () => {
    if (safePages.length <= 1) return;
    const nextPages = safePages.filter((_, idx) => idx !== safeIndex);
    const nextIndex = Math.min(safeIndex, nextPages.length - 1);
    setConfirmDeletePage(false);
    onChangeDraft({
      pages: nextPages,
      activePageIndex: nextIndex,
      paperStyle: nextPages[nextIndex].paperStyle,
    });
  };

  const handleImportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusyMessage(t.busyOpeningPdf);
    setEditorNotice(null);
    try {
      const result = await importPdfFileToPages(file, (cur, total) => {
        setBusyMessage(t.busyImportingPdfPage(cur, total));
      });

      const isSinglePristineBlank =
        safePages.length === 1 &&
        safePages[0].strokes.length === 0 &&
        !safePages[0].bgAssetId;

      let nextPages: NotebookPage[];
      let nextIndex: number;

      if (isSinglePristineBlank) {
        nextPages = result.pages;
        nextIndex = 0;
      } else {
        const room = Math.max(0, MAX_PAGES_PER_NOTE - safePages.length);
        const toInsert = result.pages.slice(0, room);
        if (toInsert.length === 0) {
          setEditorNotice(t.noticeMaxPagesImport(MAX_PAGES_PER_NOTE));
          return;
        }
        const insertAt = safeIndex + 1;
        nextPages = [
          ...safePages.slice(0, insertAt),
          ...toInsert,
          ...safePages.slice(insertAt),
        ];
        nextIndex = insertAt;
      }

      const defaultTitle = !draft.title.trim()
        ? file.name.replace(/\.pdf$/i, '').slice(0, MAX_NOTE_TITLE_LEN)
        : draft.title;

      onChangeDraft({
        title: defaultTitle,
        pages: nextPages,
        activePageIndex: nextIndex,
        mode: draft.content.trim() ? 'mixed' : 'draw',
      });

      setEditorNotice(
        result.truncated
          ? t.noticePdfTruncated(result.pages.length, result.totalSourcePages)
          : t.noticePdfImported(result.pages.length)
      );
    } catch (err: unknown) {
      setEditorNotice(
        err instanceof Error
          ? t.noticePdfFailedPrefix(err.message)
          : t.noticePdfFailedGeneric
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleInsertPhotoPage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (safePages.length >= MAX_PAGES_PER_NOTE) {
      setEditorNotice(t.noticeMaxPagesPhoto(MAX_PAGES_PER_NOTE));
      return;
    }

    setBusyMessage(t.busyInsertingPhoto);
    setEditorNotice(null);
    try {
      const { assetId, logicalHeight, name } = await importImageAsset(file, 'page-bg');
      const photoPage = createBlankPage('blank', '#FFFFFF', [], {
        height: logicalHeight,
        bgAssetId: assetId,
        label: name,
      });

      const isSinglePristineBlank =
        safePages.length === 1 &&
        safePages[0].strokes.length === 0 &&
        !safePages[0].bgAssetId;

      if (isSinglePristineBlank) {
        onChangeDraft({
          pages: [photoPage],
          activePageIndex: 0,
          mode: draft.content.trim() ? 'mixed' : 'draw',
        });
      } else {
        const insertAt = safeIndex + 1;
        const nextPages = [
          ...safePages.slice(0, insertAt),
          photoPage,
          ...safePages.slice(insertAt),
        ];
        onChangeDraft({
          pages: nextPages,
          activePageIndex: insertAt,
        });
      }
      setEditorNotice(t.noticePhotoInserted);
    } catch (err: unknown) {
      setEditorNotice(err instanceof Error ? err.message : t.noticePhotoFailed);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRelinkPdf = async (file: File, pdfDocId: string) => {
    setBusyMessage(t.busyRelinkingPdf);
    setEditorNotice(null);
    try {
      const refreshedPages = await relinkPdfForPages(file, pdfDocId, safePages, (cur, total) => {
        setBusyMessage(t.busyRelinkingPage(cur, total));
      });
      onChangeDraft({ pages: refreshedPages });
      setEditorNotice(t.noticeRelinkSuccess);
    } catch {
      setEditorNotice(t.noticeRelinkFailed);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportPdf = async () => {
    if (busyMessage) return;
    setBusyMessage(t.busyExportingPdf);
    setEditorNotice(null);
    try {
      const res = await exportAnnotatedPdf(
        draft.title || t.defaultPdfName,
        safePages,
        theme,
        (cur, total) => {
          setBusyMessage(t.busyExportingPage(cur, total));
        }
      );
      if (res === 'shared') {
        setEditorNotice(t.noticePdfShared);
      } else if (res === 'downloaded') {
        setEditorNotice(t.noticePdfDownloaded);
      }
    } catch {
      setEditorNotice(t.noticePdfExportFailed);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportText = () => {
    const title = draft.title.trim() || t.untitledNote;
    const lines: string[] = [title, ''];
    if (draft.content.trim()) {
      lines.push(draft.content.trim(), '');
    }
    if (draft.checklist.length > 0) {
      lines.push(t.txtChecklistHeader);
      for (const item of draft.checklist) {
        lines.push(`${item.done ? t.txtDoneTag : t.txtTodoTag} ${item.text}`);
      }
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[\\/:*?"<>|]/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className={`editor-pane paper-${currentPage.paperStyle}`} aria-label={t.editorAria}>
      <header className="editor-toolbar">
        <div className="toolbar-left">
          <button
            type="button"
            className="editor-back-pill"
            onClick={onBackToList}
            title={t.shelfBackTo(backLabel)}
            aria-label={t.shelfBackTo(backLabel)}
          >
            <ChevronLeft size={17} />
            <span>{backLabel}</span>
          </button>

          <div className="notebook-select-pill">
            <span
              className="notebook-pill-dot"
              style={{ backgroundColor: currentNotebook?.color || 'var(--accent)' }}
            />
            <select
              className="notebook-select"
              value={draft.notebookId}
              onChange={(e) => onChangeDraft({ notebookId: e.target.value })}
              aria-label={t.selectNotebookAria}
            >
              <option value="">{t.quickNotes}</option>
              {notebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mode-segmented" role="group" aria-label={t.writingModeAria}>
          {modeOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`seg-btn ${draft.mode === opt.value ? 'active' : ''}`}
              onClick={() => onChangeDraft({ mode: opt.value })}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        <div className="toolbar-right">
          <div className="template-menu-anchor">
            <button
              type="button"
              className={`toolbar-chip-btn ${templateMenuOpen ? 'active' : ''}`}
              onClick={() => {
                setTemplateMenuOpen((v) => !v);
                setMoreMenuOpen(false);
              }}
              title={t.paperTemplateTitle}
            >
              <LayoutTemplate size={15} />
              <span>{t.paperTemplateBtn}</span>
            </button>

            {templateMenuOpen && (
              <div className="template-popover" role="dialog" aria-label={t.paperPopoverAria}>
                <div className="popover-section">
                  <div className="popover-title">{t.choosePaperTemplate}</div>
                  <div className="template-grid">
                    {templateOptions.map((tpl) => (
                      <button
                        key={tpl.value}
                        type="button"
                        className={`template-choice ${
                          currentPage.paperStyle === tpl.value && !currentPage.pdfDocId
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => handleSelectTemplate(tpl.value)}
                      >
                        <span className={`tpl-thumb thumb-${tpl.value}`} aria-hidden="true" />
                        <strong>{tpl.label}</strong>
                        <span>{tpl.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="popover-section">
                  <div className="popover-title">{t.choosePaperColor}</div>
                  <div className="paper-color-row">
                    {PAPER_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`paper-color-chip ${
                          currentPage.paperColor.toUpperCase() === c.value.toUpperCase()
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => handleSelectPaperColor(c.value)}
                      >
                        <span
                          className="paper-swatch"
                          style={{
                            background:
                              c.value ||
                              'linear-gradient(135deg, #fbf9f4 50%, #262521 50%)',
                          }}
                        />
                        <span>{paperColorLabelMap[c.id] || c.label}</span>
                      </button>
                    ))}
                  </div>

                  {customPaperColors.length > 0 && (
                    <div className="custom-hex-saved-block">
                      <div className="popover-subtitle">{t.hexSavedSection}</div>
                      <div className="paper-color-row">
                        {customPaperColors.map((hex) => {
                          const isActive =
                            currentPage.paperColor.toUpperCase() === hex.toUpperCase();
                          return (
                            <span
                              key={hex}
                              className={`paper-color-chip custom-hex-chip ${
                                isActive ? 'active' : ''
                              }`}
                            >
                              <button
                                type="button"
                                className="custom-hex-select-btn"
                                onClick={() => handleSelectPaperColor(hex)}
                              >
                                <span
                                  className="paper-swatch"
                                  style={{ background: hex }}
                                />
                                <span className="hex-code-text">{hex}</span>
                              </button>
                              <button
                                type="button"
                                className="custom-hex-del-btn"
                                aria-label={t.hexRemoveColorAria}
                                title={t.hexRemoveColorAria}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCustomPaperColors((prev) =>
                                    removeCustomColor('paper', prev, hex)
                                  );
                                }}
                              >
                                <X size={11} />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <form
                    className="hex-adder-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const res = addCustomColor('paper', customPaperColors, paperHexInput);
                      if (!res.hex) {
                        setPaperHexError(true);
                        return;
                      }
                      setPaperHexError(false);
                      setCustomPaperColors(res.next);
                      setPaperHexInput(res.hex.slice(1));
                      handleSelectPaperColor(res.hex);
                    }}
                  >
                    <div className="popover-subtitle">{t.hexCustomSection}</div>
                    <div className="hex-adder-row">
                      <label className="hex-wheel-btn" title={t.hexColorWheelAria}>
                        <input
                          type="color"
                          className="hex-wheel-native"
                          aria-label={t.hexColorWheelAria}
                          value={normalizeHexColor(paperHexInput) || '#F7EEDB'}
                          onChange={(e) => {
                            const digits = sanitizeHexDigits(e.target.value);
                            setPaperHexInput(digits);
                            setPaperHexError(false);
                          }}
                        />
                        <span
                          className="hex-wheel-swatch"
                          style={{
                            backgroundColor: normalizeHexColor(paperHexInput) || '#F7EEDB',
                          }}
                        />
                      </label>

                      <div className="hex-input-box">
                        <span className="hex-hash-prefix" aria-hidden="true">
                          #
                        </span>
                        <input
                          type="text"
                          className="hex-digits-input"
                          value={paperHexInput}
                          maxLength={7}
                          spellCheck={false}
                          autoComplete="off"
                          placeholder={t.hexInputPlaceholder}
                          onChange={(e) => {
                            setPaperHexInput(sanitizeHexDigits(e.target.value));
                            if (paperHexError) setPaperHexError(false);
                          }}
                        />
                      </div>

                      <button
                        type="submit"
                        className="hex-add-submit-btn"
                        disabled={!normalizeHexColor(paperHexInput)}
                      >
                        <Plus size={14} />
                        <span>{t.hexAddBtn}</span>
                      </button>
                    </div>
                    {paperHexError && <p className="hex-error-text">{t.hexInvalidHint}</p>}
                  </form>
                </div>

                <div className="popover-section">
                  <div className="popover-title-row">
                    <span className="popover-title">{t.importCustomTplTitle}</span>
                    <button
                      type="button"
                      className="text-action-btn"
                      onClick={() => customTemplateInputRef.current?.click()}
                    >
                      <ImagePlus size={14} />
                      <span>{t.uploadImage}</span>
                    </button>
                  </div>
                  {customTemplates.length > 0 && (
                    <div className="custom-template-list">
                      {customTemplates.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          className={`custom-tpl-btn ${
                            currentPage.bgAssetId === tpl.id ? 'active' : ''
                          }`}
                          onClick={() => handleApplyCustomTemplate(tpl.id)}
                        >
                          {tpl.name || t.customTplFallback}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="toolbar-chip-btn"
            onClick={() => void handleExportPdf()}
            disabled={Boolean(busyMessage)}
            title={t.exportPdfTitle}
          >
            <BookCopy size={15} />
            <span>{t.exportPdfBtn}</span>
          </button>

          <div className="more-menu-anchor">
            <button
              type="button"
              className={`icon-btn ${moreMenuOpen ? 'pinned-active' : ''}`}
              onClick={() => {
                setMoreMenuOpen((v) => !v);
                setTemplateMenuOpen(false);
                setConfirmDelete(false);
              }}
              title={t.moreActionsTitle}
              aria-label={t.moreActionsAria}
            >
              <MoreHorizontal size={19} />
            </button>

            {moreMenuOpen && (
              <div className="more-popover" role="menu">
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    toggleLocale();
                    setMoreMenuOpen(false);
                  }}
                >
                  <Globe size={16} />
                  <span>{t.switchLangMenu}</span>
                </button>
                <div className="more-menu-divider" />
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    setRenameInput(draft.title || '');
                    setRenameOpen(true);
                    setMoreMenuOpen(false);
                  }}
                >
                  <Pencil size={16} />
                  <span>{t.renameNoteMenu}</span>
                </button>
                <button
                  type="button"
                  className={`more-menu-item ${draft.pinned ? 'pinned' : ''}`}
                  onClick={() => {
                    onChangeDraft({ pinned: !draft.pinned });
                    setMoreMenuOpen(false);
                  }}
                >
                  <Star size={16} fill={draft.pinned ? 'currentColor' : 'none'} />
                  <span>{draft.pinned ? t.unpinNote : t.pinNote}</span>
                </button>
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    handleExportText();
                    setMoreMenuOpen(false);
                  }}
                >
                  <Download size={16} />
                  <span>{t.exportPlainText}</span>
                </button>
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    window.print();
                  }}
                >
                  <Printer size={16} />
                  <span>{t.printPage}</span>
                </button>
                {isExistingNote && (
                  <>
                    <div className="more-menu-divider" />
                    {confirmDelete ? (
                      <button
                        type="button"
                        className="more-menu-item danger"
                        onClick={async () => {
                          setConfirmDelete(false);
                          setMoreMenuOpen(false);
                          await onDeleteNote();
                        }}
                      >
                        <Trash2 size={16} />
                        <span>{t.confirmDeleteNote}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="more-menu-item danger"
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Trash2 size={16} />
                        <span>{t.deleteNote}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className={`save-primary-btn ${
              saveStatus === 'saved' && isSignedIn
                ? 'is-saved'
                : saveStatus === 'offline-saved' && isSignedIn
                  ? 'is-offline'
                  : ''
            }`}
            onClick={() => void onSaveNow()}
            disabled={saveStatus === 'saving'}
          >
            {saveStatus === 'saving' ? (
              <>
                <Loader2 size={15} className="spin" />
                <span>{t.saving}</span>
              </>
            ) : !isSignedIn ? (
              <>
                <Save size={15} />
                <span>{t.signInAndSave}</span>
              </>
            ) : saveStatus === 'offline-saved' ? (
              <>
                <WifiOff size={15} />
                <span>{t.savedOffline}</span>
              </>
            ) : saveStatus === 'saved' ? (
              <>
                <Check size={15} />
                <span>{t.saved}</span>
              </>
            ) : (
              <>
                <Save size={15} />
                <span>{t.save}</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Hidden pickers for PDF import, photo page import, and custom paper template */}
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden-file-input"
        onChange={(e) => void handleImportPdf(e)}
      />
      <input
        ref={photoPageInputRef}
        type="file"
        accept="image/*"
        className="hidden-file-input"
        onChange={(e) => void handleInsertPhotoPage(e)}
      />
      <input
        ref={customTemplateInputRef}
        type="file"
        accept="image/*"
        className="hidden-file-input"
        onChange={(e) => void handleUploadCustomTemplate(e)}
      />

      {(busyMessage || editorNotice) && (
        <div className={`editor-status-bar ${busyMessage ? 'is-busy' : ''}`}>
          {busyMessage ? (
            <>
              <Loader2 size={15} className="spin" />
              <span>{busyMessage}</span>
            </>
          ) : (
            <>
              <span>{editorNotice}</span>
              <button
                type="button"
                className="ghost-small-btn"
                onClick={() => setEditorNotice(null)}
              >
                {t.gotIt}
              </button>
            </>
          )}
        </div>
      )}

      <div
        ref={editorScrollRef}
        className="editor-scroll"
        onClick={() => {
          if (templateMenuOpen) setTemplateMenuOpen(false);
          if (moreMenuOpen) setMoreMenuOpen(false);
        }}
      >
        <div className={`paper-sheet ${draft.mode === 'whiteboard' ? 'whiteboard-wide' : ''}`}>
          {(draft.mode === 'mixed' || draft.mode === 'text') && (
            <div className="writing-card">
              <textarea
                ref={textareaRef}
                className="note-body-textarea"
                value={draft.content}
                maxLength={MAX_NOTE_CONTENT_LEN}
                onChange={(e) => onChangeDraft({ content: e.target.value })}
                placeholder={t.bodyPlaceholder}
              />
              <ChecklistPanel
                items={draft.checklist}
                onChange={(checklist) => onChangeDraft({ checklist })}
              />
            </div>
          )}

          {draft.mode === 'whiteboard' && (
            <HandwritingCanvas
              page={currentPage}
              noteSessionKey={noteSessionKey}
              theme={theme}
              totalEstimatedBytes={totalEstimatedBytes}
              infinite
              onChangeStrokes={handleChangeStrokes}
            />
          )}

          {isPagedCanvasMode && (
            <>
              <div ref={pageStripRef} className="page-strip-bar" aria-label={t.pageBarAria}>
                <div className="page-nav-group">
                  <button
                    type="button"
                    className="page-nav-btn"
                    disabled={safeIndex <= 0}
                    onClick={() => jumpToPage(safeIndex - 1)}
                  >
                    <ChevronLeft size={16} />
                    <span>{t.prevPage}</span>
                  </button>

                  <span className="page-indicator">
                    {t.pageCounter(safeIndex + 1, safePages.length)}
                    {currentPage.label ? ` · ${currentPage.label}` : ''}
                  </span>

                  <button
                    type="button"
                    className="page-nav-btn"
                    disabled={safeIndex >= safePages.length - 1}
                    onClick={() => jumpToPage(safeIndex + 1)}
                  >
                    <span>{t.nextPage}</span>
                    <ChevronRight size={16} />
                  </button>

                  <div className="scroll-dir-segmented" role="group" aria-label={t.scrollDirAria}>
                    <button
                      type="button"
                      className={`scroll-dir-btn ${scrollDirection === 'vertical' ? 'active' : ''}`}
                      onClick={() => setScrollDirection('vertical')}
                      title={t.scrollVerticalTitle}
                      aria-pressed={scrollDirection === 'vertical'}
                    >
                      <MoveVertical size={13} />
                      <span>{t.scrollVertical}</span>
                    </button>
                    <button
                      type="button"
                      className={`scroll-dir-btn ${scrollDirection === 'horizontal' ? 'active' : ''}`}
                      onClick={() => setScrollDirection('horizontal')}
                      title={t.scrollHorizontalTitle}
                      aria-pressed={scrollDirection === 'horizontal'}
                    >
                      <MoveHorizontal size={13} />
                      <span>{t.scrollHorizontal}</span>
                    </button>
                  </div>
                </div>

                <div className="page-actions-group">
                  <button
                    type="button"
                    className="page-action-pill"
                    disabled={Boolean(busyMessage)}
                    onClick={() => pdfInputRef.current?.click()}
                    title={t.importPdfTitle}
                  >
                    <FileUp size={15} />
                    <span>{t.importPdfBtn}</span>
                  </button>

                  <button
                    type="button"
                    className="page-action-pill"
                    disabled={Boolean(busyMessage)}
                    onClick={() => photoPageInputRef.current?.click()}
                    title={t.addPhotoTitle}
                  >
                    <ImagePlus size={15} />
                    <span>{t.addPhotoBtn}</span>
                  </button>

                  <button
                    type="button"
                    className="page-action-pill accent"
                    disabled={Boolean(busyMessage) || !canAddPage}
                    onClick={() => handleAddBlankPageAfter(false, false)}
                    title={t.addPageTitle}
                  >
                    <Plus size={15} />
                    <span>{t.addPageBtn}</span>
                  </button>

                  {safePages.length > 1 &&
                    (confirmDeletePage ? (
                      <button
                        type="button"
                        className="danger-pill-btn"
                        onClick={handleDeleteCurrentPage}
                      >
                        {t.confirmDeletePage}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="icon-btn"
                        title={t.deletePageTitle}
                        aria-label={t.deletePageAria}
                        onClick={() => setConfirmDeletePage(true)}
                      >
                        <Trash2 size={16} />
                      </button>
                    ))}
                </div>
              </div>

              {safePages.length > 1 && (
                <div className="page-jump-strip" aria-label={t.pageJumpAria}>
                  {safePages.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`page-pill ${idx === safeIndex ? 'active' : ''}`}
                      onClick={() => jumpToPage(idx)}
                    >
                      <span>{t.pagePill(idx + 1)}</span>
                      {p.strokes.length > 0 && <i className="ink-dot" />}
                    </button>
                  ))}
                </div>
              )}

              <HandwritingCanvas
                page={currentPage}
                pages={safePages}
                activePageIndex={safeIndex}
                noteSessionKey={noteSessionKey}
                scrollDirection={scrollDirection}
                scrollContainerRef={editorScrollRef}
                scrollRequest={scrollRequest}
                theme={theme}
                totalEstimatedBytes={totalEstimatedBytes}
                canFlipPrev={safeIndex > 0}
                canFlipNext={safeIndex < safePages.length - 1}
                isLastPage={isLastPage}
                canAddPage={canAddPage && !busyMessage}
                onChangeStrokes={handleChangeStrokes}
                onChangePageStrokes={handleChangePageStrokes}
                onActivePageChange={(idx) => onChangeDraft({ activePageIndex: idx })}
                onRelinkPdf={handleRelinkPdf}
                onFlipPrev={() => {
                  if (safeIndex > 0) jumpToPage(safeIndex - 1);
                }}
                onFlipNext={() => {
                  if (safeIndex < safePages.length - 1) jumpToPage(safeIndex + 1);
                }}
                onSwipeAddPage={() =>
                  handleAddBlankPageAfter(true, scrollDirection === 'vertical')
                }
              />

              {canAddPage && (scrollDirection === 'vertical' || isLastPage) && (
                <button
                  type="button"
                  className="last-page-swipe-hint"
                  disabled={Boolean(busyMessage)}
                  onClick={() =>
                    handleAddBlankPageAfter(true, scrollDirection === 'vertical')
                  }
                >
                  <Plus size={15} />
                  <span>
                    {scrollDirection === 'vertical'
                      ? t.swipeBottomAddHintVertical
                      : t.swipeBottomAddHint}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {swipeToast && (
        <div className="swipe-editor-toast" role="status" aria-live="polite">
          <Plus size={14} />
          <span>{swipeToast}</span>
        </div>
      )}

      {pullUpState && (
        <div
          className={`swipe-bottom-pull-pill ${pullUpState.ready ? 'is-ready' : ''}`}
          role="status"
          aria-live="polite"
        >
          <Plus size={16} />
          <span>{pullUpState.ready ? t.swipeAddReady : t.swipePullUpHint}</span>
        </div>
      )}

      {renameOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setRenameOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            className="modal-card shelf-form-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              onChangeDraft({ title: renameInput.trim().slice(0, MAX_NOTE_TITLE_LEN) });
              setRenameOpen(false);
            }}
          >
            <div className="modal-header">
              <h2>{t.shelfRenameTitle}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setRenameOpen(false)}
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
                maxLength={MAX_NOTE_TITLE_LEN}
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                autoFocus
              />
            </div>
            <div className="modal-footer gap-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setRenameOpen(false)}
              >
                {t.cancel}
              </button>
              <button type="submit" className="primary-btn">
                {t.shelfSaveBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
};
