import React, { useRef, useState } from 'react';
import {
  X,
  CloudUpload,
  CloudDownload,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useI18n } from '../i18n';

export interface RestoreSummary {
  addedNotebooks: number;
  addedNotes: number;
  skippedDuplicates: number;
}

interface IcloudBackupModalProps {
  open: boolean;
  notebookCount: number;
  noteCount: number;
  hasUnsavedDraftContent: boolean;
  onClose: () => void;
  onExportFullBackup: () => Promise<'shared' | 'downloaded' | 'cancelled'>;
  onExportPlainText: () => void;
  onRestoreBackupFile: (file: File) => Promise<RestoreSummary | null>;
}

export const IcloudBackupModal: React.FC<IcloudBackupModalProps> = ({
  open,
  notebookCount,
  noteCount,
  hasUnsavedDraftContent,
  onClose,
  onExportFullBackup,
  onExportPlainText,
  onRestoreBackupFile,
}) => {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busyAction, setBusyAction] = useState<'export' | 'restore' | null>(null);
  const [status, setStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!open) return null;

  const totalNotesToExport = noteCount + (hasUnsavedDraftContent ? 1 : 0);

  const handleExportClick = async () => {
    if (busyAction) return;
    setBusyAction('export');
    setStatus(null);
    try {
      const result = await onExportFullBackup();
      if (result === 'shared') {
        setStatus({ type: 'success', text: t.backupSharedMsg });
      } else if (result === 'downloaded') {
        setStatus({ type: 'success', text: t.backupDownloadedMsg });
      }
    } catch (err: unknown) {
      setStatus({
        type: 'error',
        text: err instanceof Error ? err.message : t.backupExportErr,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busyAction) return;

    setBusyAction('restore');
    setStatus(null);
    try {
      const summary = await onRestoreBackupFile(file);
      if (!summary) return;
      setStatus({
        type: 'success',
        text: t.backupRestoreSuccess(
          summary.addedNotebooks,
          summary.addedNotes,
          summary.skippedDuplicates
        ),
      });
    } catch (err: unknown) {
      setStatus({
        type: 'error',
        text: err instanceof Error ? err.message : t.backupRestoreErr,
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card backup-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t.backupTitle}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.installClose}>
            <X size={20} />
          </button>
        </div>

        <p className="modal-desc">{t.backupDesc}</p>

        {status && (
          <div className={`backup-status ${status.type}`} role="status">
            {status.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            <span>{status.text}</span>
          </div>
        )}

        <div className="backup-cards">
          <div className="backup-card">
            <div className="backup-card-head">
              <span className="step-icon">
                <CloudUpload size={19} />
              </span>
              <div>
                <h3>{t.backupStep1Title}</h3>
                <p>{t.backupStep1Desc(notebookCount, totalNotesToExport)}</p>
              </div>
            </div>

            <div className="backup-card-actions">
              <button
                type="button"
                className="primary-btn full-width-btn"
                disabled={busyAction !== null || totalNotesToExport === 0}
                onClick={() => void handleExportClick()}
              >
                {busyAction === 'export' ? (
                  <>
                    <Loader2 size={17} className="spin" />
                    <span>{t.backupPacking}</span>
                  </>
                ) : (
                  <>
                    <CloudUpload size={17} />
                    <span>
                      {totalNotesToExport === 0 ? t.backupNoNotes : t.backupExportBtn}
                    </span>
                  </>
                )}
              </button>

              {noteCount > 0 && (
                <button
                  type="button"
                  className="subtle-link-btn"
                  disabled={busyAction !== null}
                  onClick={onExportPlainText}
                >
                  <FileText size={14} />
                  <span>{t.backupPlainTextLink}</span>
                </button>
              )}
            </div>
            <p className="backup-micro-tip">{t.backupMicroTip}</p>
          </div>

          <div className="backup-card">
            <div className="backup-card-head">
              <span className="step-icon">
                <CloudDownload size={19} />
              </span>
              <div>
                <h3>{t.backupStep2Title}</h3>
                <p>{t.backupStep2Desc}</p>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              className="hidden-file-input"
              onChange={(e) => void handleFileChange(e)}
            />

            <button
              type="button"
              className="secondary-btn full-width-btn"
              disabled={busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
            >
              {busyAction === 'restore' ? (
                <>
                  <Loader2 size={17} className="spin" />
                  <span>{t.backupRestoring}</span>
                </>
              ) : (
                <>
                  <CloudDownload size={17} />
                  <span>{t.backupRestoreBtn}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
