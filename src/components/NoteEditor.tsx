import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Star,
  Trash2,
  Save,
  Maximize2,
  Minimize2,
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
import { listCustomTemplates, type StoredAssetRecord } from '../utils/assetStore';
import {
  exportAnnotatedPdf,
  importImageAsset,
  importPdfFileToPages,
  relinkPdfForPages,
} from '../utils/pdfTools';
import { ChecklistPanel } from './ChecklistPanel';
import { HandwritingCanvas } from './HandwritingCanvas';

interface NoteEditorProps {
  draft: NoteDraft;
  isExistingNote: boolean;
  isSignedIn: boolean;
  saveStatus: 'idle' | 'dirty' | 'saving' | 'saved' | 'offline-saved';
  notebooks: Notebook[];
  theme: ThemeMode;
  focusMode: boolean;
  onChangeDraft: (patch: Partial<NoteDraft>) => void;
  onSaveNow: () => Promise<void>;
  onDeleteNote: () => Promise<void>;
  onToggleFocusMode: () => void;
  onBackToList: () => void;
}

const TEMPLATE_OPTIONS: { value: PaperStyle; label: string; desc: string }[] = [
  { value: 'lined', label: '横线纸', desc: '经典横线' },
  { value: 'grid', label: '方格纸', desc: '画图对齐' },
  { value: 'dotted', label: '点阵纸', desc: '清爽手账' },
  { value: 'cornell', label: '康奈尔纸', desc: '学习总结' },
  { value: 'blank', label: '空白纸', desc: '自由涂画' },
];

const MODE_OPTIONS: { value: EditorMode; label: string; icon: React.ReactNode }[] = [
  { value: 'mixed', label: '文字+手写', icon: <Layers size={15} /> },
  { value: 'text', label: '专注打字', icon: <FileText size={15} /> },
  { value: 'draw', label: '分页手写', icon: <PenTool size={15} /> },
  { value: 'whiteboard', label: '无限白板', icon: <InfinityIcon size={15} /> },
];

export const NoteEditor: React.FC<NoteEditorProps> = ({
  draft,
  isExistingNote,
  isSignedIn,
  saveStatus,
  notebooks,
  theme,
  focusMode,
  onChangeDraft,
  onSaveNow,
  onDeleteNote,
  onToggleFocusMode,
  onBackToList,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeletePage, setConfirmDeletePage] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [customTemplates, setCustomTemplates] = useState<StoredAssetRecord[]>([]);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const photoPageInputRef = useRef<HTMLInputElement | null>(null);
  const customTemplateInputRef = useRef<HTMLInputElement | null>(null);

  const safePages = draft.pages.length > 0 ? draft.pages : [createBlankPage(draft.paperStyle)];
  const safeIndex = Math.min(Math.max(draft.activePageIndex, 0), safePages.length - 1);
  const currentPage = safePages[safeIndex];
  const currentNotebook = notebooks.find((nb) => nb.id === draft.notebookId);

  const totalEstimatedBytes = useMemo(
    () => serializePages(safePages).length,
    [safePages]
  );

  useEffect(() => {
    setConfirmDelete(false);
    setConfirmDeletePage(false);
    setTemplateMenuOpen(false);
    setMoreMenuOpen(false);
    setEditorNotice(null);
  }, [isExistingNote]);

  useEffect(() => {
    setConfirmDeletePage(false);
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
    setBusyMessage('正在制作你的专属纸张模板…');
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
      setEditorNotice('已换上你的自选纸张模板，以后新建页面也能直接套用！');
    } catch (err: unknown) {
      setEditorNotice(err instanceof Error ? err.message : '导入模板图片失败，请换一张图再试。');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleAddBlankPageAfter = () => {
    if (safePages.length >= MAX_PAGES_PER_NOTE) {
      setEditorNotice(`一本笔记最多放 ${MAX_PAGES_PER_NOTE} 页，可以新建一本继续写哦。`);
      return;
    }
    const baseStyle: PaperStyle = currentPage.pdfDocId ? 'lined' : currentPage.paperStyle;
    const baseBg = !currentPage.pdfDocId && baseStyle === 'custom' ? currentPage.bgAssetId : undefined;
    const newPage = createBlankPage(baseStyle, currentPage.pdfDocId ? '' : currentPage.paperColor, [], {
      ...(baseBg ? { bgAssetId: baseBg, height: currentPage.height } : {}),
    });
    const insertAt = safeIndex + 1;
    const nextPages = [
      ...safePages.slice(0, insertAt),
      newPage,
      ...safePages.slice(insertAt),
    ];
    onChangeDraft({
      pages: nextPages,
      activePageIndex: insertAt,
    });
    setEditorNotice(null);
  };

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

    setBusyMessage('正在打开电子讲义…');
    setEditorNotice(null);
    try {
      const result = await importPdfFileToPages(file, (cur, total) => {
        setBusyMessage(`正在导入讲义第 ${cur} / ${total} 页…`);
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
          setEditorNotice(`这本笔记已经满 ${MAX_PAGES_PER_NOTE} 页啦，请先新建一本再导入新讲义。`);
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
          ? `已导入前 ${result.pages.length} 页（原文档共 ${result.totalSourcePages} 页），可以直接拿笔在上面画重点和批注啦！`
          : `已成功导入 ${result.pages.length} 页讲义！可以直接拿笔批注，写完点顶部导出就能带走。`
      );
    } catch (err: unknown) {
      setEditorNotice(
        err instanceof Error
          ? `导入文档时遇到问题：${err.message}`
          : '没能打开这个文档，请确认文件没有加密损坏。'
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
      setEditorNotice(`这本笔记已经满 ${MAX_PAGES_PER_NOTE} 页啦，可以新建一本继续放。`);
      return;
    }

    setBusyMessage('正在插入图片页…');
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
      setEditorNotice('图片页已插好，现在可以直接在图片上圈画和写字啦！');
    } catch (err: unknown) {
      setEditorNotice(err instanceof Error ? err.message : '插入图片失败，请再试一次。');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRelinkPdf = async (file: File, pdfDocId: string) => {
    setBusyMessage('正在重新对齐讲义底图…');
    setEditorNotice(null);
    try {
      const refreshedPages = await relinkPdfForPages(file, pdfDocId, safePages, (cur, total) => {
        setBusyMessage(`正在对齐第 ${cur} / ${total} 页…`);
      });
      onChangeDraft({ pages: refreshedPages });
      setEditorNotice('讲义底图已经重新对齐回来啦！');
    } catch {
      setEditorNotice('对齐原讲义没有成功，请确认选的是原来那份文件。');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportPdf = async () => {
    if (busyMessage) return;
    setBusyMessage('正在生成带批注的整本电子文档…');
    setEditorNotice(null);
    try {
      const res = await exportAnnotatedPdf(
        draft.title || '轻纸本笔记',
        safePages,
        theme,
        (cur, total) => {
          setBusyMessage(`正在整理第 ${cur} / ${total} 页…`);
        }
      );
      if (res === 'shared') {
        setEditorNotice('已打开平板分享窗口，选“存储到文件 → iCloud 云盘”就能永久保存啦！');
      } else if (res === 'downloaded') {
        setEditorNotice('整本带批注的电子文档已经下载好啦！');
      }
    } catch {
      setEditorNotice('导出电子文档时遇到一点小问题，请再试一次。');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportText = () => {
    const title = draft.title.trim() || '未命名笔记';
    const lines: string[] = [title, ''];
    if (draft.content.trim()) {
      lines.push(draft.content.trim(), '');
    }
    if (draft.checklist.length > 0) {
      lines.push('待办清单：');
      for (const item of draft.checklist) {
        lines.push(`${item.done ? '[已完成]' : '[未完成]'} ${item.text}`);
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
    <main className={`editor-pane paper-${currentPage.paperStyle}`} aria-label="笔记编辑区">
      <header className="editor-toolbar">
        <div className="toolbar-left">
          <button
            type="button"
            className="icon-btn back-list-btn"
            onClick={onBackToList}
            aria-label="返回笔记列表"
          >
            <ChevronLeft size={20} />
          </button>

          <button
            type="button"
            className="icon-btn desktop-focus-btn"
            onClick={onToggleFocusMode}
            title={focusMode ? '显示侧边栏' : '全屏专注书写'}
            aria-label={focusMode ? '显示侧边栏' : '全屏专注书写'}
          >
            {focusMode ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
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
              aria-label="选择所属笔记本"
            >
              <option value="">随手记</option>
              {notebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mode-segmented" role="group" aria-label="书写模式">
          {MODE_OPTIONS.map((opt) => (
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
              title="切换康奈尔、横线、方格、纸色或导入自定义纸张模板"
            >
              <LayoutTemplate size={15} />
              <span>纸张模板</span>
            </button>

            {templateMenuOpen && (
              <div className="template-popover" role="dialog" aria-label="纸张模板与底色">
                <div className="popover-section">
                  <div className="popover-title">选择纸张模板</div>
                  <div className="template-grid">
                    {TEMPLATE_OPTIONS.map((tpl) => (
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
                  <div className="popover-title">选择纸张底色</div>
                  <div className="paper-color-row">
                    {PAPER_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`paper-color-chip ${
                          currentPage.paperColor === c.value ? 'active' : ''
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
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="popover-section">
                  <div className="popover-title-row">
                    <span className="popover-title">导入自己的纸张图片模板</span>
                    <button
                      type="button"
                      className="text-action-btn"
                      onClick={() => customTemplateInputRef.current?.click()}
                    >
                      <ImagePlus size={14} />
                      <span>上传图片</span>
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
                          {tpl.name || '自选模板'}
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
            title="把所有页面和手写批注一起导出为电子文档"
          >
            <BookCopy size={15} />
            <span>导出文档</span>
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
              title="更多操作（置顶、导出文字、打印、删除）"
              aria-label="更多操作"
            >
              <MoreHorizontal size={19} />
            </button>

            {moreMenuOpen && (
              <div className="more-popover" role="menu">
                <button
                  type="button"
                  className={`more-menu-item ${draft.pinned ? 'pinned' : ''}`}
                  onClick={() => {
                    onChangeDraft({ pinned: !draft.pinned });
                    setMoreMenuOpen(false);
                  }}
                >
                  <Star size={16} fill={draft.pinned ? 'currentColor' : 'none'} />
                  <span>{draft.pinned ? '取消置顶' : '置顶这篇笔记'}</span>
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
                  <span>导出纯文字稿</span>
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
                  <span>打印本页</span>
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
                        <span>再次点击确认删除</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="more-menu-item danger"
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Trash2 size={16} />
                        <span>删除这篇笔记</span>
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
                <span>保存中</span>
              </>
            ) : !isSignedIn ? (
              <>
                <Save size={15} />
                <span>登录并保存</span>
              </>
            ) : saveStatus === 'offline-saved' ? (
              <>
                <WifiOff size={15} />
                <span>已离线存好</span>
              </>
            ) : saveStatus === 'saved' ? (
              <>
                <Check size={15} />
                <span>已保存</span>
              </>
            ) : (
              <>
                <Save size={15} />
                <span>保存</span>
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
                知道了
              </button>
            </>
          )}
        </div>
      )}

      <div
        className="editor-scroll"
        onClick={() => {
          if (templateMenuOpen) setTemplateMenuOpen(false);
          if (moreMenuOpen) setMoreMenuOpen(false);
        }}
      >
        <div className={`paper-sheet ${draft.mode === 'whiteboard' ? 'whiteboard-wide' : ''}`}>
          <div className="writing-card">
            <div className="title-row-inline">
              <input
                type="text"
                className="note-title-input"
                value={draft.title}
                maxLength={MAX_NOTE_TITLE_LEN}
                onChange={(e) => onChangeDraft({ title: e.target.value })}
                placeholder={
                  draft.mode === 'whiteboard'
                    ? '给这张无限白板起个名字…'
                    : '给这一本笔记起个标题…'
                }
              />
              {draft.pinned && (
                <span className="pinned-badge-inline">
                  <Star size={12} fill="currentColor" />
                  <span>已置顶</span>
                </span>
              )}
            </div>

            {(draft.mode === 'mixed' || draft.mode === 'text') && (
              <>
                <textarea
                  ref={textareaRef}
                  className="note-body-textarea"
                  value={draft.content}
                  maxLength={MAX_NOTE_CONTENT_LEN}
                  onChange={(e) => onChangeDraft({ content: e.target.value })}
                  placeholder="想到什么就写下来，哪怕只有几个零碎词也没关系…"
                />
                <ChecklistPanel
                  items={draft.checklist}
                  onChange={(checklist) => onChangeDraft({ checklist })}
                />
              </>
            )}
          </div>

          {draft.mode === 'whiteboard' && (
            <HandwritingCanvas
              page={currentPage}
              theme={theme}
              totalEstimatedBytes={totalEstimatedBytes}
              infinite
              onChangeStrokes={handleChangeStrokes}
            />
          )}

          {(draft.mode === 'mixed' || draft.mode === 'draw') && (
            <>
              <div className="page-strip-bar" aria-label="多页翻页与导入工具栏">
                <div className="page-nav-group">
                  <button
                    type="button"
                    className="page-nav-btn"
                    disabled={safeIndex <= 0}
                    onClick={() => onChangeDraft({ activePageIndex: safeIndex - 1 })}
                  >
                    <ChevronLeft size={16} />
                    <span>上一页</span>
                  </button>

                  <span className="page-indicator">
                    第 <strong>{safeIndex + 1}</strong> / {safePages.length} 页
                    {currentPage.label ? ` · ${currentPage.label}` : ''}
                  </span>

                  <button
                    type="button"
                    className="page-nav-btn"
                    disabled={safeIndex >= safePages.length - 1}
                    onClick={() => onChangeDraft({ activePageIndex: safeIndex + 1 })}
                  >
                    <span>下一页</span>
                    <ChevronRight size={16} />
                  </button>
                </div>

                <div className="page-actions-group">
                  <button
                    type="button"
                    className="page-action-pill"
                    disabled={Boolean(busyMessage)}
                    onClick={() => pdfInputRef.current?.click()}
                    title="导入平板或云盘里的电子讲义直接批注"
                  >
                    <FileUp size={15} />
                    <span>导入讲义</span>
                  </button>

                  <button
                    type="button"
                    className="page-action-pill"
                    disabled={Boolean(busyMessage)}
                    onClick={() => photoPageInputRef.current?.click()}
                    title="插入一张图片，在图片上圈画批注"
                  >
                    <ImagePlus size={15} />
                    <span>插图页</span>
                  </button>

                  <button
                    type="button"
                    className="page-action-pill accent"
                    disabled={Boolean(busyMessage) || safePages.length >= MAX_PAGES_PER_NOTE}
                    onClick={handleAddBlankPageAfter}
                    title="在当前页后面插入一张新纸"
                  >
                    <Plus size={15} />
                    <span>加一页</span>
                  </button>

                  {safePages.length > 1 &&
                    (confirmDeletePage ? (
                      <button
                        type="button"
                        className="danger-pill-btn"
                        onClick={handleDeleteCurrentPage}
                      >
                        确认删这页
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="icon-btn"
                        title="删掉当前这一页"
                        aria-label="删掉当前页"
                        onClick={() => setConfirmDeletePage(true)}
                      >
                        <Trash2 size={16} />
                      </button>
                    ))}
                </div>
              </div>

              {safePages.length > 1 && (
                <div className="page-jump-strip" aria-label="快速跳页">
                  {safePages.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`page-pill ${idx === safeIndex ? 'active' : ''}`}
                      onClick={() => onChangeDraft({ activePageIndex: idx })}
                    >
                      <span>第 {idx + 1} 页</span>
                      {p.strokes.length > 0 && <i className="ink-dot" />}
                    </button>
                  ))}
                </div>
              )}

              <HandwritingCanvas
                page={currentPage}
                theme={theme}
                totalEstimatedBytes={totalEstimatedBytes}
                onChangeStrokes={handleChangeStrokes}
                onRelinkPdf={handleRelinkPdf}
              />
            </>
          )}
        </div>
      </div>
    </main>
  );
};
