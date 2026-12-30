import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ExternalLink, AlertCircle, X, WifiOff, RefreshCw } from 'lucide-react';
import {
  auth,
  db,
  getStandaloneUrl,
  handleFirestoreError,
  normalizeLocalhostIfNeeded,
  OperationType,
  signInWithGoogle,
  signOutAccount,
} from './firebase';
import {
  countTotalStrokes,
  createEmptyDraft,
  MAX_FOLDER_NAME_LEN,
  MAX_NOTEBOOK_NAME_LEN,
  MAX_NOTE_CONTENT_LEN,
  MAX_NOTE_TITLE_LEN,
  parseChecklist,
  parsePages,
  serializeChecklist,
  serializePages,
  type Folder,
  type Note,
  type Notebook,
  type NotebookIcon,
  type NoteDraft,
  type ThemeMode,
} from './types';
import { LibraryShelf, type ShelfLocation } from './components/LibraryShelf';
import { NoteEditor } from './components/NoteEditor';
import { IpadInstallModal } from './components/IpadInstallModal';
import { IcloudBackupModal, type RestoreSummary } from './components/IcloudBackupModal';
import {
  buildBackupPackage,
  exportBackupToIcloudOrDevice,
  parseAndSanitizeBackupFile,
} from './utils/backup';
import { importPortableMediaAssets } from './utils/assetStore';
import { importPdfFileToPages } from './utils/pdfTools';
import { getStrings, useI18n } from './i18n';

function noteToDraft(note: Note): NoteDraft {
  const paperStyle = note.paperStyle || 'lined';
  return {
    notebookId: note.notebookId || '',
    title: note.title || '',
    content: note.content || '',
    checklist: parseChecklist(note.checklistJson),
    pages: parsePages(note.drawingJson, paperStyle),
    activePageIndex: 0,
    paperStyle,
    mode: note.mode || 'mixed',
    pinned: Boolean(note.pinned),
  };
}

function sortNotes(list: Note[]): Note[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const at = a.updatedAt && typeof a.updatedAt.toMillis === 'function' ? a.updatedAt.toMillis() : 0;
    const bt = b.updatedAt && typeof b.updatedAt.toMillis === 'function' ? b.updatedAt.toMillis() : 0;
    return bt - at;
  });
}

function sortByCreated<T extends { createdAt?: { toMillis?: () => number } | null }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const at = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const bt = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return at - bt;
  });
}

export const App: React.FC = () => {
  const { locale, t } = useI18n();
  const [user, setUser] = useState<User | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);

  // Two-view drill-down navigation: Bookshelf cover library <-> Full-screen editor
  const [view, setView] = useState<'library' | 'editor'>('library');
  const [shelfLocation, setShelfLocation] = useState<ShelfLocation>({ type: 'all' });
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [draft, setDraft] = useState<NoteDraft>(() => createEmptyDraft());
  const [saveStatus, setSaveStatus] = useState<
    'idle' | 'dirty' | 'saving' | 'saved' | 'offline-saved'
  >('idle');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [hasPendingSync, setHasPendingSync] = useState<boolean>(false);
  const [importingMessage, setImportingMessage] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemeMode>('light');
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);

  const [banner, setBanner] = useState<{
    message: string;
    showExternalLink?: boolean;
  } | null>(null);

  const draftRef = useRef<NoteDraft>(draft);
  const selectedNoteIdRef = useRef<string | null>(selectedNoteId);
  const saveTimerRef = useRef<number | null>(null);
  const userRef = useRef<User | null>(user);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    selectedNoteIdRef.current = selectedNoteId;
  }, [selectedNoteId]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    normalizeLocalhostIfNeeded();
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    let unsubFolders: Unsubscribe | null = null;
    let unsubNotebooks: Unsubscribe | null = null;
    let unsubNotes: Unsubscribe | null = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubFolders?.();
      unsubNotebooks?.();
      unsubNotes?.();
      unsubFolders = null;
      unsubNotebooks = null;
      unsubNotes = null;

      setUser(currentUser);
      userRef.current = currentUser;

      if (!currentUser) {
        setFolders([]);
        setNotebooks([]);
        setNotes([]);
        setSelectedNoteId(null);
        setHasPendingSync(false);
        setShelfLocation({ type: 'all' });
        return;
      }

      const foldersQuery = query(
        collection(db, 'folders'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubFolders = onSnapshot(
        foldersQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const items: Folder[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Folder, 'id'>),
          }));
          setFolders(sortByCreated(items));
        },
        (err) => {
          setBanner({ message: getStrings().errReadFolders });
          handleFirestoreError(err, OperationType.LIST, 'folders');
        }
      );

      const notebooksQuery = query(
        collection(db, 'notebooks'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubNotebooks = onSnapshot(
        notebooksQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const items: Notebook[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Notebook, 'id'>),
          }));
          setNotebooks(sortByCreated(items));
        },
        (err) => {
          setBanner({ message: getStrings().errReadNotebooks });
          handleFirestoreError(err, OperationType.LIST, 'notebooks');
        }
      );

      const notesQuery = query(
        collection(db, 'notes'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubNotes = onSnapshot(
        notesQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const items: Note[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Note, 'id'>),
          }));
          setNotes(sortNotes(items));
          setHasPendingSync(snap.metadata.hasPendingWrites);
          if (!snap.metadata.hasPendingWrites && navigator.onLine) {
            setSaveStatus((prev) => (prev === 'offline-saved' ? 'saved' : prev));
          }
        },
        (err) => {
          setBanner({ message: getStrings().errReadNotes });
          handleFirestoreError(err, OperationType.LIST, 'notes');
        }
      );
    });

    return () => {
      unsubFolders?.();
      unsubNotebooks?.();
      unsubNotes?.();
      unsubAuth();
    };
  }, []);

  const ensureSignedInUser = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const outcome = await signInWithGoogle();
    if (outcome.user) {
      setBanner(null);
      return outcome.user;
    }
    if (outcome.errorMessage) {
      setBanner({
        message: outcome.errorMessage,
        showExternalLink: outcome.needsExternalWindow,
      });
    }
    return null;
  }, []);

  const persistDraftToFirestore = useCallback(
    async (targetUser: User, targetNoteId: string | null, currentDraft: NoteDraft) => {
      setSaveStatus('saving');
      const payload = {
        notebookId: currentDraft.notebookId.slice(0, 64),
        title: currentDraft.title.slice(0, MAX_NOTE_TITLE_LEN),
        content: currentDraft.content.slice(0, MAX_NOTE_CONTENT_LEN),
        checklistJson: serializeChecklist(currentDraft.checklist),
        drawingJson: serializePages(currentDraft.pages),
        paperStyle: currentDraft.paperStyle,
        mode: currentDraft.mode,
        pinned: Boolean(currentDraft.pinned),
        updatedAt: serverTimestamp(),
      };

      const opType = targetNoteId ? OperationType.UPDATE : OperationType.CREATE;
      let docPath = targetNoteId ? `notes/${targetNoteId}` : 'notes';

      let writePromise: Promise<void>;
      if (targetNoteId) {
        writePromise = updateDoc(doc(db, 'notes', targetNoteId), payload);
      } else {
        const newRef = doc(collection(db, 'notes'));
        docPath = `notes/${newRef.id}`;
        setSelectedNoteId(newRef.id);
        selectedNoteIdRef.current = newRef.id;
        writePromise = setDoc(newRef, {
          ...payload,
          ownerId: targetUser.uid,
          createdAt: serverTimestamp(),
        });
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSaveStatus('offline-saved');
        writePromise
          .then(() => {
            if (navigator.onLine) setSaveStatus('saved');
          })
          .catch((err) => {
            setSaveStatus('dirty');
            setBanner({ message: getStrings().errSyncSave });
            handleFirestoreError(err, opType, docPath);
          });
        return;
      }

      try {
        await writePromise;
        setSaveStatus('saved');
      } catch (err) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setSaveStatus('offline-saved');
          return;
        }
        setSaveStatus('dirty');
        setBanner({ message: getStrings().errSaveNote });
        handleFirestoreError(err, opType, docPath);
      }
    },
    []
  );

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (userRef.current && selectedNoteIdRef.current) {
        void persistDraftToFirestore(
          userRef.current,
          selectedNoteIdRef.current,
          draftRef.current
        );
      }
    }
  }, [persistDraftToFirestore]);

  const scheduleAutoSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    if (!userRef.current || !selectedNoteIdRef.current) return;
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const u = userRef.current;
      const noteId = selectedNoteIdRef.current;
      if (u && noteId) {
        void persistDraftToFirestore(u, noteId, draftRef.current);
      }
    }, 900);
  }, [persistDraftToFirestore]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const handleChangeDraft = useCallback(
    (patch: Partial<NoteDraft>) => {
      setDraft((prev) => {
        const next = { ...prev, ...patch };
        draftRef.current = next;
        return next;
      });
      const patchKeys = Object.keys(patch);
      if (patchKeys.length === 1 && patchKeys[0] === 'activePageIndex') {
        return;
      }
      setSaveStatus('dirty');
      scheduleAutoSave();
    },
    [scheduleAutoSave]
  );

  const handleSaveNow = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const activeUser = await ensureSignedInUser();
    if (!activeUser) return;
    await persistDraftToFirestore(activeUser, selectedNoteIdRef.current, draftRef.current);
  }, [ensureSignedInUser, persistDraftToFirestore]);

  const handleBackToLibrary = useCallback(() => {
    flushPendingSave();
    setView('library');
  }, [flushPendingSave]);

  const handleCreateNewNote = useCallback(
    async (mode: 'mixed' | 'whiteboard' = 'mixed', notebookId = '') => {
      flushPendingSave();
      const safeNbId =
        notebookId && notebooks.some((nb) => nb.id === notebookId) ? notebookId : '';
      const freshDraft: NoteDraft = {
        ...createEmptyDraft(safeNbId),
        mode,
        paperStyle: mode === 'whiteboard' ? 'dotted' : 'lined',
      };

      setDraft(freshDraft);
      draftRef.current = freshDraft;
      setSelectedNoteId(null);
      selectedNoteIdRef.current = null;
      setSaveStatus('idle');
      setView('editor');

      // Guests can write immediately without a login wall; signed-in users persist immediately
      if (auth.currentUser) {
        await persistDraftToFirestore(auth.currentUser, null, freshDraft);
      }
    },
    [flushPendingSave, notebooks, persistDraftToFirestore]
  );

  const handleImportPdfFromLibrary = useCallback(
    async (file: File, notebookId = '') => {
      const s = getStrings();
      setImportingMessage(s.busyOpeningPdf);
      setBanner(null);
      try {
        const result = await importPdfFileToPages(file, (cur, total) => {
          setImportingMessage(getStrings().busyImportingPdfPage(cur, total));
        });
        const safeNbId =
          notebookId && notebooks.some((nb) => nb.id === notebookId) ? notebookId : '';
        const title = file.name.replace(/\.pdf$/i, '').slice(0, MAX_NOTE_TITLE_LEN);
        const freshDraft: NoteDraft = {
          notebookId: safeNbId,
          title,
          content: '',
          checklist: [],
          pages: result.pages,
          activePageIndex: 0,
          paperStyle: 'blank',
          mode: 'draw',
          pinned: false,
        };

        setDraft(freshDraft);
        draftRef.current = freshDraft;
        setSelectedNoteId(null);
        selectedNoteIdRef.current = null;
        setSaveStatus('dirty');
        setView('editor');

        if (auth.currentUser) {
          await persistDraftToFirestore(auth.currentUser, null, freshDraft);
        }
      } catch (err: unknown) {
        setBanner({
          message:
            err instanceof Error
              ? getStrings().noticePdfFailedPrefix(err.message)
              : getStrings().noticePdfFailedGeneric,
        });
      } finally {
        setImportingMessage(null);
      }
    },
    [notebooks, persistDraftToFirestore]
  );

  const handleOpenNote = useCallback(
    (note: Note) => {
      flushPendingSave();
      setSelectedNoteId(note.id);
      selectedNoteIdRef.current = note.id;
      const loaded = noteToDraft(note);
      setDraft(loaded);
      draftRef.current = loaded;
      setSaveStatus('saved');
      setView('editor');
    },
    [flushPendingSave]
  );

  const handleDeleteNoteById = useCallback(
    async (idToDelete: string) => {
      if (!idToDelete || !auth.currentUser) return;
      if (selectedNoteIdRef.current === idToDelete && saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const delPromise = deleteDoc(doc(db, 'notes', idToDelete));
      const cleanupLocal = () => {
        if (selectedNoteIdRef.current === idToDelete) {
          setSelectedNoteId(null);
          selectedNoteIdRef.current = null;
          const fresh = createEmptyDraft();
          setDraft(fresh);
          draftRef.current = fresh;
          setSaveStatus('idle');
          setView('library');
        }
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        cleanupLocal();
        delPromise.catch((err) => {
          setBanner({ message: getStrings().errSyncDeleteNote });
          handleFirestoreError(err, OperationType.DELETE, `notes/${idToDelete}`);
        });
        return;
      }

      try {
        await delPromise;
        cleanupLocal();
      } catch (err) {
        setBanner({ message: getStrings().errDeleteNote });
        handleFirestoreError(err, OperationType.DELETE, `notes/${idToDelete}`);
      }
    },
    []
  );

  const handleDeleteCurrentNote = useCallback(async () => {
    const id = selectedNoteIdRef.current;
    if (!id) return;
    await handleDeleteNoteById(id);
  }, [handleDeleteNoteById]);

  const handleMoveNote = useCallback(
    async (noteId: string, targetNotebookId: string) => {
      if (!auth.currentUser) return;
      const safeNbId =
        targetNotebookId && notebooks.some((nb) => nb.id === targetNotebookId)
          ? targetNotebookId
          : '';
      if (selectedNoteIdRef.current === noteId) {
        const updated = { ...draftRef.current, notebookId: safeNbId };
        draftRef.current = updated;
        setDraft(updated);
      }
      const writePromise = updateDoc(doc(db, 'notes', noteId), {
        notebookId: safeNbId,
        updatedAt: serverTimestamp(),
      });
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        writePromise.catch((err) => {
          setBanner({ message: getStrings().errSyncMoveNote });
          handleFirestoreError(err, OperationType.UPDATE, `notes/${noteId}`);
        });
        return;
      }
      try {
        await writePromise;
      } catch (err) {
        setBanner({ message: getStrings().errMoveNote });
        handleFirestoreError(err, OperationType.UPDATE, `notes/${noteId}`);
      }
    },
    [notebooks]
  );

  const handleTogglePinNote = useCallback(async (noteId: string, pinned: boolean) => {
    if (!auth.currentUser) return;
    if (selectedNoteIdRef.current === noteId) {
      const updated = { ...draftRef.current, pinned };
      draftRef.current = updated;
      setDraft(updated);
    }
    const writePromise = updateDoc(doc(db, 'notes', noteId), {
      pinned,
      updatedAt: serverTimestamp(),
    });
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      writePromise.catch((err) => {
        setBanner({ message: getStrings().errSyncTogglePin });
        handleFirestoreError(err, OperationType.UPDATE, `notes/${noteId}`);
      });
      return;
    }
    try {
      await writePromise;
    } catch (err) {
      setBanner({ message: getStrings().errTogglePin });
      handleFirestoreError(err, OperationType.UPDATE, `notes/${noteId}`);
    }
  }, []);

  const handleRenameNote = useCallback(async (noteId: string, title: string) => {
    if (!auth.currentUser) return;
    const safeTitle = title.slice(0, MAX_NOTE_TITLE_LEN);
    if (selectedNoteIdRef.current === noteId) {
      const updated = { ...draftRef.current, title: safeTitle };
      draftRef.current = updated;
      setDraft(updated);
    }
    const writePromise = updateDoc(doc(db, 'notes', noteId), {
      title: safeTitle,
      updatedAt: serverTimestamp(),
    });
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      writePromise.catch((err) => {
        setBanner({ message: getStrings().errSyncRenameNote });
        handleFirestoreError(err, OperationType.UPDATE, `notes/${noteId}`);
      });
      return;
    }
    try {
      await writePromise;
    } catch (err) {
      setBanner({ message: getStrings().errRenameNote });
      handleFirestoreError(err, OperationType.UPDATE, `notes/${noteId}`);
    }
  }, []);

  // Folder CRUD
  const handleCreateFolder = useCallback(
    async (name: string, parentId: string, color: string) => {
      const activeUser = await ensureSignedInUser();
      if (!activeUser) return;
      const safeParent =
        parentId && folders.some((f) => f.id === parentId) ? parentId : '';
      const newRef = doc(collection(db, 'folders'));
      const writePromise = setDoc(newRef, {
        ownerId: activeUser.uid,
        name: name.slice(0, MAX_FOLDER_NAME_LEN),
        parentId: safeParent,
        color,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        writePromise.catch((err) => {
          setBanner({ message: getStrings().errSyncCreateFolder });
          handleFirestoreError(err, OperationType.CREATE, `folders/${newRef.id}`);
        });
        return;
      }

      try {
        await writePromise;
      } catch (err) {
        setBanner({ message: getStrings().errCreateFolder });
        handleFirestoreError(err, OperationType.CREATE, `folders/${newRef.id}`);
      }
    },
    [ensureSignedInUser, folders]
  );

  const handleRenameFolder = useCallback(async (id: string, name: string) => {
    if (!auth.currentUser) return;
    const writePromise = updateDoc(doc(db, 'folders', id), {
      name: name.slice(0, MAX_FOLDER_NAME_LEN),
      updatedAt: serverTimestamp(),
    });
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      writePromise.catch((err) => {
        setBanner({ message: getStrings().errSyncRenameFolder });
        handleFirestoreError(err, OperationType.UPDATE, `folders/${id}`);
      });
      return;
    }
    try {
      await writePromise;
    } catch (err) {
      setBanner({ message: getStrings().errRenameFolder });
      handleFirestoreError(err, OperationType.UPDATE, `folders/${id}`);
    }
  }, []);

  const handleDeleteFolder = useCallback(
    async (id: string) => {
      if (!auth.currentUser) return;
      const target = folders.find((f) => f.id === id);
      const fallbackParent =
        target?.parentId && folders.some((f) => f.id === target.parentId && f.id !== id)
          ? target.parentId
          : '';

      if (shelfLocation.type === 'folder' && shelfLocation.id === id) {
        setShelfLocation(
          fallbackParent ? { type: 'folder', id: fallbackParent } : { type: 'all' }
        );
      }

      const batch = writeBatch(db);
      for (const child of folders) {
        if (child.parentId === id && child.id !== fallbackParent) {
          batch.update(doc(db, 'folders', child.id), {
            parentId: fallbackParent,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const nb of notebooks) {
        if (nb.folderId === id) {
          batch.update(doc(db, 'notebooks', nb.id), {
            folderId: fallbackParent,
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.delete(doc(db, 'folders', id));
      const commitPromise = batch.commit();

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        commitPromise.catch((err) => {
          setBanner({ message: getStrings().errSyncDeleteFolder });
          handleFirestoreError(err, OperationType.DELETE, `folders/${id}`);
        });
        return;
      }

      try {
        await commitPromise;
      } catch (err) {
        setBanner({ message: getStrings().errDeleteFolder });
        handleFirestoreError(err, OperationType.DELETE, `folders/${id}`);
      }
    },
    [folders, notebooks, shelfLocation]
  );

  // Notebook CRUD
  const handleCreateNotebook = useCallback(
    async (name: string, color: string, icon: NotebookIcon, folderId = '') => {
      const activeUser = await ensureSignedInUser();
      if (!activeUser) return;
      const safeFolderId =
        folderId && folders.some((f) => f.id === folderId) ? folderId : '';
      const newNbRef = doc(collection(db, 'notebooks'));
      const writePromise = setDoc(newNbRef, {
        ownerId: activeUser.uid,
        folderId: safeFolderId,
        name: name.slice(0, MAX_NOTEBOOK_NAME_LEN),
        color,
        icon,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        writePromise.catch((err) => {
          setBanner({ message: getStrings().errSyncCreateNotebook });
          handleFirestoreError(err, OperationType.CREATE, `notebooks/${newNbRef.id}`);
        });
        return;
      }

      try {
        await writePromise;
      } catch (err) {
        setBanner({ message: getStrings().errCreateNotebook });
        handleFirestoreError(err, OperationType.CREATE, `notebooks/${newNbRef.id}`);
      }
    },
    [ensureSignedInUser, folders]
  );

  const handleRenameNotebook = useCallback(async (id: string, name: string) => {
    if (!auth.currentUser) return;
    const writePromise = updateDoc(doc(db, 'notebooks', id), {
      name: name.slice(0, MAX_NOTEBOOK_NAME_LEN),
      updatedAt: serverTimestamp(),
    });
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      writePromise.catch((err) => {
        setBanner({ message: getStrings().errSyncRenameNotebook });
        handleFirestoreError(err, OperationType.UPDATE, `notebooks/${id}`);
      });
      return;
    }
    try {
      await writePromise;
    } catch (err) {
      setBanner({ message: getStrings().errRenameNotebook });
      handleFirestoreError(err, OperationType.UPDATE, `notebooks/${id}`);
    }
  }, []);

  const handleMoveNotebook = useCallback(
    async (id: string, folderId: string) => {
      if (!auth.currentUser) return;
      const safeFolderId =
        folderId && folders.some((f) => f.id === folderId) ? folderId : '';
      const writePromise = updateDoc(doc(db, 'notebooks', id), {
        folderId: safeFolderId,
        updatedAt: serverTimestamp(),
      });
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        writePromise.catch((err) => {
          setBanner({ message: getStrings().errSyncMoveNotebook });
          handleFirestoreError(err, OperationType.UPDATE, `notebooks/${id}`);
        });
        return;
      }
      try {
        await writePromise;
      } catch (err) {
        setBanner({ message: getStrings().errMoveNotebook });
        handleFirestoreError(err, OperationType.UPDATE, `notebooks/${id}`);
      }
    },
    [folders]
  );

  const handleDeleteNotebook = useCallback(
    async (id: string) => {
      if (!auth.currentUser) return;

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (draftRef.current.notebookId === id) {
        const cleanedDraft: NoteDraft = { ...draftRef.current, notebookId: '' };
        draftRef.current = cleanedDraft;
        setDraft(cleanedDraft);
      }
      if (shelfLocation.type === 'notebook' && shelfLocation.id === id) {
        const nb = notebooks.find((item) => item.id === id);
        setShelfLocation(
          nb?.folderId && folders.some((f) => f.id === nb.folderId)
            ? { type: 'folder', id: nb.folderId }
            : { type: 'all' }
        );
      }

      const batch = writeBatch(db);
      const affected = notes.filter((n) => n.notebookId === id);
      for (const n of affected) {
        batch.update(doc(db, 'notes', n.id), {
          notebookId: '',
          updatedAt: serverTimestamp(),
        });
      }
      batch.delete(doc(db, 'notebooks', id));
      const commitPromise = batch.commit();

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        commitPromise.catch((err) => {
          setBanner({ message: getStrings().errSyncDeleteNotebook });
          handleFirestoreError(err, OperationType.DELETE, `notebooks/${id}`);
        });
        return;
      }

      try {
        await commitPromise;
      } catch (err) {
        setBanner({ message: getStrings().errDeleteNotebook });
        handleFirestoreError(err, OperationType.DELETE, `notebooks/${id}`);
      }
    },
    [folders, notebooks, notes, shelfLocation]
  );

  // Backup & Restore
  const handleBackupAll = useCallback(() => {
    const s = getStrings();
    const notebooksMap = Object.fromEntries(notebooks.map((nb) => [nb.id, nb.name]));
    const sections = notes.map((note, idx) => {
      const nbName = note.notebookId
        ? notebooksMap[note.notebookId] || s.txtUncategorized
        : s.quickNotes;
      const checklist = parseChecklist(note.checklistJson);
      const pages = parsePages(note.drawingJson, note.paperStyle);
      const strokeTotal = countTotalStrokes(pages);
      const lines = [
        s.txtNoteHeader(idx + 1, note.title || s.untitledNote),
        s.txtNotebookLine(nbName, note.pinned),
        '',
        note.content || s.txtNoBody,
      ];
      if (checklist.length > 0) {
        lines.push('', s.txtChecklistHeader);
        checklist.forEach((c) => lines.push(`${c.done ? s.txtDoneTag : s.txtTodoTag} ${c.text}`));
      }
      if (strokeTotal > 0 || pages.length > 1) {
        lines.push('', s.txtStrokesSummary(pages.length, strokeTotal));
      }
      return lines.join('\n');
    });
    const dateStr = new Date().toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN');
    const text = `${s.txtExportBanner(notes.length, dateStr)}\n\n${sections.join('\n\n')}\n`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.txtExportFilenamePrefix}-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }, [locale, notebooks, notes]);

  const handleExportFullBackup = useCallback(async () => {
    const pkg = await buildBackupPackage(folders, notebooks, notes, {
      selectedNoteId: selectedNoteIdRef.current,
      draft: draftRef.current,
    });
    return exportBackupToIcloudOrDevice(pkg);
  }, [folders, notebooks, notes]);

  const handleRestoreBackupFile = useCallback(
    async (file: File): Promise<RestoreSummary | null> => {
      const rawText = await file.text();
      const pkg = parseAndSanitizeBackupFile(rawText);
      if (
        (pkg.folders?.length || 0) === 0 &&
        pkg.notebooks.length === 0 &&
        pkg.notes.length === 0
      ) {
        throw new Error(getStrings().backupEmptyPkgErr);
      }

      const activeUser = await ensureSignedInUser();
      if (!activeUser) return null;

      if (pkg.mediaAssets && pkg.mediaAssets.length > 0) {
        await importPortableMediaAssets(pkg.mediaAssets);
      }

      // 1. Restore folders first in topological order (parents before children)
      const existingFolderByKey = new Map<string, string>();
      for (const f of folders) {
        existingFolderByKey.set(`${f.parentId || ''}|${f.name.trim().toLowerCase()}`, f.id);
      }
      const folderIdMap = new Map<string, string>();
      const remainingFolders = [...(pkg.folders || [])];

      try {
        for (let pass = 0; pass < 5 && remainingFolders.length > 0; pass += 1) {
          let progressed = false;
          for (let i = remainingFolders.length - 1; i >= 0; i -= 1) {
            const f = remainingFolders[i];
            const parentReady = !f.parentId || folderIdMap.has(f.parentId);
            if (!parentReady && pass < 4) continue;

            const mappedParentId = f.parentId ? folderIdMap.get(f.parentId) || '' : '';
            const key = `${mappedParentId}|${f.name.trim().toLowerCase()}`;
            const existingId = existingFolderByKey.get(key);
            if (existingId) {
              folderIdMap.set(f.id, existingId);
            } else {
              const ref = await addDoc(collection(db, 'folders'), {
                ownerId: activeUser.uid,
                name: f.name,
                parentId: mappedParentId,
                color: f.color,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              folderIdMap.set(f.id, ref.id);
              existingFolderByKey.set(key, ref.id);
            }
            remainingFolders.splice(i, 1);
            progressed = true;
          }
          if (!progressed) break;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'folders');
      }

      // 2. Restore notebooks next (mapping folderId via folderIdMap)
      const existingNotebookByName = new Map<string, string>();
      for (const nb of notebooks) {
        existingNotebookByName.set(nb.name.trim().toLowerCase(), nb.id);
      }
      const notebookIdMap = new Map<string, string>();
      let addedNotebooks = 0;

      try {
        for (const nb of pkg.notebooks) {
          const key = nb.name.trim().toLowerCase();
          const existingId = existingNotebookByName.get(key);
          if (existingId) {
            notebookIdMap.set(nb.id, existingId);
          } else {
            const mappedFolderId = nb.folderId ? folderIdMap.get(nb.folderId) || '' : '';
            const ref = await addDoc(collection(db, 'notebooks'), {
              ownerId: activeUser.uid,
              folderId: mappedFolderId,
              name: nb.name,
              color: nb.color,
              icon: nb.icon,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            notebookIdMap.set(nb.id, ref.id);
            existingNotebookByName.set(key, ref.id);
            addedNotebooks += 1;
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'notebooks');
      }

      // 3. Restore notes last, chunked to <= 8 distinct non-empty notebookIds per batch
      const existingFingerprints = new Set<string>(
        notes.map(
          (n) =>
            `${n.notebookId}|${n.title}|${n.content}|${n.checklistJson}|${n.drawingJson}`
        )
      );

      let addedNotes = 0;
      let skippedDuplicates = 0;
      const toCreate: Array<{
        notebookId: string;
        title: string;
        content: string;
        checklistJson: string;
        drawingJson: string;
        paperStyle: Note['paperStyle'];
        mode: Note['mode'];
        pinned: boolean;
      }> = [];

      for (const item of pkg.notes) {
        const mappedNotebookId = item.notebookId
          ? notebookIdMap.get(item.notebookId) || ''
          : '';
        const fp = `${mappedNotebookId}|${item.title}|${item.content}|${item.checklistJson}|${item.drawingJson}`;
        if (existingFingerprints.has(fp)) {
          skippedDuplicates += 1;
          continue;
        }
        existingFingerprints.add(fp);
        toCreate.push({ ...item, notebookId: mappedNotebookId });
      }

      const MAX_OPS_PER_BATCH = 400;
      const MAX_DISTINCT_NOTEBOOKS_PER_BATCH = 8;
      const sortedToCreate = [...toCreate].sort((a, b) =>
        a.notebookId.localeCompare(b.notebookId)
      );

      try {
        let batch = writeBatch(db);
        let opsInBatch = 0;
        const nbIdsInBatch = new Set<string>();

        const flushBatch = async () => {
          if (opsInBatch === 0) return;
          await batch.commit();
          addedNotes += opsInBatch;
          batch = writeBatch(db);
          opsInBatch = 0;
          nbIdsInBatch.clear();
        };

        for (const item of sortedToCreate) {
          const needsNewNbLookup =
            Boolean(item.notebookId) && !nbIdsInBatch.has(item.notebookId);
          if (
            opsInBatch >= MAX_OPS_PER_BATCH ||
            (needsNewNbLookup && nbIdsInBatch.size >= MAX_DISTINCT_NOTEBOOKS_PER_BATCH)
          ) {
            await flushBatch();
          }

          if (item.notebookId) nbIdsInBatch.add(item.notebookId);
          const noteRef = doc(collection(db, 'notes'));
          batch.set(noteRef, {
            ownerId: activeUser.uid,
            notebookId: item.notebookId,
            title: item.title,
            content: item.content,
            checklistJson: item.checklistJson,
            drawingJson: item.drawingJson,
            paperStyle: item.paperStyle,
            mode: item.mode,
            pinned: item.pinned,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          opsInBatch += 1;
        }
        await flushBatch();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'notes');
      }

      return { addedNotebooks, addedNotes, skippedDuplicates };
    },
    [ensureSignedInUser, folders, notebooks, notes]
  );

  const hasUnsavedDraftContent =
    !selectedNoteId &&
    (Boolean(draft.title.trim()) ||
      Boolean(draft.content.trim()) ||
      draft.checklist.length > 0 ||
      draft.pages.length > 1 ||
      draft.pages.some((p) => p.strokes.length > 0 || Boolean(p.bgAssetId)));

  const editorBackLabel = useMemo(() => {
    if (shelfLocation.type === 'notebook') {
      const nb = notebooks.find((n) => n.id === shelfLocation.id);
      return nb ? nb.name : t.shelfTabAll;
    }
    if (shelfLocation.type === 'folder') {
      const fl = folders.find((f) => f.id === shelfLocation.id);
      return fl ? fl.name : t.shelfTabAll;
    }
    if (shelfLocation.type === 'pdfs') return t.shelfTabPdfs;
    if (shelfLocation.type === 'pinned') return t.shelfTabPinned;
    return t.shelfTabAll;
  }, [folders, notebooks, shelfLocation, t]);

  return (
    <div className="app-shell">
      {(!isOnline || (user && hasPendingSync)) && (
        <div className={`offline-status-banner ${isOnline ? 'syncing' : ''}`} role="status">
          {!isOnline ? (
            <>
              <WifiOff size={15} />
              <span>{user ? t.offlineSignedIn : t.offlineGuest}</span>
            </>
          ) : (
            <>
              <RefreshCw size={15} className="spin" />
              <span>{t.syncingBack}</span>
            </>
          )}
        </div>
      )}

      {banner && (
        <div className="top-banner" role="alert">
          <div className="banner-content">
            <AlertCircle size={17} />
            <span>{banner.message}</span>
            {banner.showExternalLink && (
              <a
                href={getStandaloneUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="banner-link"
              >
                <span>{t.openInNewWindow}</span>
                <ExternalLink size={14} />
              </a>
            )}
          </div>
          <button
            type="button"
            className="icon-tiny-btn"
            onClick={() => setBanner(null)}
            aria-label={t.closeNotice}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="single-view-stage">
        {view === 'library' ? (
          <LibraryShelf
            user={user}
            folders={folders}
            notebooks={notebooks}
            notes={notes}
            location={shelfLocation}
            searchQuery={searchQuery}
            theme={theme}
            hasUnsavedDraftContent={hasUnsavedDraftContent}
            unsavedDraft={draft}
            importingMessage={importingMessage}
            onNavigate={setShelfLocation}
            onSearchChange={setSearchQuery}
            onOpenNote={handleOpenNote}
            onResumeUnsavedDraft={() => setView('editor')}
            onCreateNewNote={handleCreateNewNote}
            onImportPdfFile={handleImportPdfFromLibrary}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={handleDeleteFolder}
            onCreateNotebook={handleCreateNotebook}
            onRenameNotebook={handleRenameNotebook}
            onMoveNotebook={handleMoveNotebook}
            onDeleteNotebook={handleDeleteNotebook}
            onMoveNote={handleMoveNote}
            onRenameNote={handleRenameNote}
            onTogglePinNote={handleTogglePinNote}
            onDeleteNoteById={handleDeleteNoteById}
            onChangeTheme={setTheme}
            onOpenInstallGuide={() => setInstallModalOpen(true)}
            onOpenBackupModal={() => setBackupModalOpen(true)}
            onSignIn={() => void ensureSignedInUser()}
            onSignOut={() => void signOutAccount()}
          />
        ) : (
          <NoteEditor
            noteSessionKey={selectedNoteId || 'new'}
            draft={draft}
            isExistingNote={Boolean(selectedNoteId)}
            isSignedIn={Boolean(user)}
            saveStatus={saveStatus}
            notebooks={notebooks}
            theme={theme}
            backLabel={editorBackLabel}
            onChangeDraft={handleChangeDraft}
            onSaveNow={handleSaveNow}
            onDeleteNote={handleDeleteCurrentNote}
            onBackToList={handleBackToLibrary}
          />
        )}
      </div>

      <IpadInstallModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
      />

      <IcloudBackupModal
        open={backupModalOpen}
        notebookCount={notebooks.length}
        noteCount={notes.length}
        hasUnsavedDraftContent={hasUnsavedDraftContent}
        onClose={() => setBackupModalOpen(false)}
        onExportFullBackup={handleExportFullBackup}
        onExportPlainText={handleBackupAll}
        onRestoreBackupFile={handleRestoreBackupFile}
      />
    </div>
  );
};

export default App;
