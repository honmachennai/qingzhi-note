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
import { useI18n } from '../i18n';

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
  const { locale, t } = useI18n();

  return (
    <section className="notelist-pane" aria-label={t.noteListAria}>
      <div className="notelist-header">
        <div className="notelist-title-row">
          <button
            type="button"
            className="icon-btn mobile-only-btn"
            onClick={onOpenSidebarDrawer}
            aria-label={t.openSidebarAria}
          >
            <Menu size={20} />
          </button>
          <h2>{heading}</h2>
          <span className="list-badge">{notes.length}</span>
        </div>
        <button type="button" className="new-note-btn" onClick={onCreateNewNote}>
          <Plus size={17} />
          <span>{t.newNote}</span>
        </button>
      </div>

      <div className="search-wrap">
        <Search size={16} className="search-icon" />
        <input
          type="search"
          className="search-input"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t.searchPlaceholder}
        />
      </div>

      <div className="note-cards">
        {!isSignedIn ? (
          <div className="list-empty-state">
            <div className="empty-state-icon" aria-hidden="true">
              <BookOpen size={22} />
            </div>
            <p className="empty-title">{t.guestEmptyTitle}</p>
            <p className="empty-sub">{t.guestEmptySub}</p>
          </div>
        ) : notes.length === 0 ? (
          <div className="list-empty-state">
            <div className="empty-state-icon" aria-hidden="true">
              <BookOpen size={22} />
            </div>
            <p className="empty-title">
              {searchQuery ? t.searchEmptyTitle : t.listEmptyTitle}
            </p>
            <p className="empty-sub">
              {searchQuery ? t.searchEmptySub : t.listEmptySub}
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
                  ? t.previewWhiteboardStrokes(strokeCount)
                  : t.previewWhiteboardBlank
                : hasDoc
                  ? t.previewPdfPages(pages.length)
                  : strokeCount > 0
                    ? t.previewInkPages(pages.length)
                    : checklist.length > 0
                      ? t.previewChecklist(checklist[0]?.text || '')
                      : t.previewEmpty);

            return (
              <button
                key={note.id}
                type="button"
                className={`note-card ${selectedNoteId === note.id ? 'active' : ''}`}
                onClick={() => onSelectNote(note)}
              >
                <div className="note-card-top">
                  <strong className="note-card-title">
                    {note.title.trim() || t.untitledNote}
                  </strong>
                  {note.pinned && (
                    <Star size={14} className="pin-star" fill="currentColor" />
                  )}
                </div>

                <p className="note-card-preview">{preview}</p>

                <div className="note-card-meta">
                  <span>{formatRelativeTime(note.updatedAt, locale)}</span>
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
                      <span className="card-tag">{t.tagWhiteboard}</span>
                    )}
                    {hasDoc && (
                      <span className="card-tag">
                        <FileText size={11} />
                        {t.tagPdf}
                      </span>
                    )}
                    {pages.length > 1 && (
                      <span className="card-tag">{t.tagPages(pages.length)}</span>
                    )}
                    {strokeCount > 0 && (
                      <span className="card-tag">
                        <PenTool size={11} />
                        {t.tagInk}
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
