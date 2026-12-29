import React from 'react';
import { Plus, Search, Star, PenTool, CheckSquare, Menu, FileText, BookOpen } from 'lucide-react';
import {
  countTotalStrokes,
  formatRelativeTime,
  hasPdfOrMediaPages,
  parseChecklist,
  parsePages,
  type Note,
  type Notebook,
} from '../types';

interface NoteListProps {
  heading: string;
  notes: Note[];
  notebooksById: Record<string, Notebook>;
  selectedNoteId: string | null;
  searchQuery: string;
  isSignedIn: boolean;
  onSearchChange: (q: string) => void;
  onSelectNote: (note: Note) => void;
  onCreateNewNote: () => void;
  onOpenSidebarDrawer: () => void;
}

export const NoteList: React.FC<NoteListProps> = ({
  heading,
  notes,
  notebooksById,
  selectedNoteId,
  searchQuery,
  isSignedIn,
  onSearchChange,
  onSelectNote,
  onCreateNewNote,
  onOpenSidebarDrawer,
}) => {
  return (
    <section className="notelist-pane" aria-label="笔记列表">
      <div className="notelist-header">
        <div className="notelist-title-row">
          <button
            type="button"
            className="icon-btn mobile-only-btn"
            onClick={onOpenSidebarDrawer}
            aria-label="打开笔记本列表"
          >
            <Menu size={20} />
          </button>
          <h2>{heading}</h2>
          <span className="list-badge">{notes.length}</span>
        </div>
        <button type="button" className="new-note-btn" onClick={onCreateNewNote}>
          <Plus size={17} />
          <span>新建笔记</span>
        </button>
      </div>

      <div className="search-wrap">
        <Search size={16} className="search-icon" />
        <input
          type="search"
          className="search-input"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="搜标题或写过的内容…"
        />
      </div>

      <div className="note-cards">
        {!isSignedIn ? (
          <div className="list-empty-state">
            <div className="empty-state-icon" aria-hidden="true">
              <BookOpen size={22} />
            </div>
            <p className="empty-title">可以直接在右边写字或导入讲义</p>
            <p className="empty-sub">
              写完点右上角“登录并保存”，你的所有笔记和批注就会整齐排在这里。
            </p>
          </div>
        ) : notes.length === 0 ? (
          <div className="list-empty-state">
            <div className="empty-state-icon" aria-hidden="true">
              <BookOpen size={22} />
            </div>
            <p className="empty-title">
              {searchQuery ? '没找到相关笔记' : '这里还是空的'}
            </p>
            <p className="empty-sub">
              {searchQuery
                ? '换个词搜搜看，或者清空搜索框。'
                : '点上面的“新建笔记”，马上开始记第一页吧。'}
            </p>
          </div>
        ) : (
          notes.map((note) => {
            const checklist = parseChecklist(note.checklistJson);
            const pages = parsePages(note.drawingJson, note.paperStyle);
            const strokeCount = countTotalStrokes(pages);
            const hasDoc = hasPdfOrMediaPages(pages);
            const doneCount = checklist.filter((c) => c.done).length;
            const notebook = note.notebookId ? notebooksById[note.notebookId] : null;
            const preview =
              note.content.trim().replace(/\s+/g, ' ').slice(0, 72) ||
              (note.mode === 'whiteboard'
                ? strokeCount > 0
                  ? `无限白板 · 共 ${strokeCount} 笔`
                  : '空白无限白板'
                : hasDoc
                  ? `已导入讲义/图片，共 ${pages.length} 页`
                  : strokeCount > 0
                    ? `含手写笔迹，共 ${pages.length} 页`
                    : checklist.length > 0
                      ? `待办清单：${checklist[0]?.text || ''}`
                      : '空白笔记');

            return (
              <button
                key={note.id}
                type="button"
                className={`note-card ${selectedNoteId === note.id ? 'active' : ''}`}
                onClick={() => onSelectNote(note)}
              >
                <div className="note-card-top">
                  <strong className="note-card-title">
                    {note.title.trim() || '未命名笔记'}
                  </strong>
                  {note.pinned && (
                    <Star size={14} className="pin-star" fill="currentColor" />
                  )}
                </div>

                <p className="note-card-preview">{preview}</p>

                <div className="note-card-meta">
                  <span>{formatRelativeTime(note.updatedAt)}</span>
                  <div className="card-tags">
                    {notebook && (
                      <span className="card-tag">
                        <span
                          className="tag-dot"
                          style={{ backgroundColor: notebook.color }}
                        />
                        {notebook.name}
                      </span>
                    )}
                    {note.mode === 'whiteboard' && (
                      <span className="card-tag">白板</span>
                    )}
                    {hasDoc && (
                      <span className="card-tag">
                        <FileText size={11} />
                        讲义
                      </span>
                    )}
                    {pages.length > 1 && (
                      <span className="card-tag">{pages.length}页</span>
                    )}
                    {strokeCount > 0 && (
                      <span className="card-tag">
                        <PenTool size={11} />
                        手写
                      </span>
                    )}
                    {checklist.length > 0 && (
                      <span className="card-tag">
                        <CheckSquare size={11} />
                        {doneCount}/{checklist.length}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
};
