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
        setStatus({
          type: 'success',
          text: '备份包已经交给系统分享窗口啦，选“存储到文件 → iCloud 云盘”就稳妥存好了！',
        });
      } else if (result === 'downloaded') {
        setStatus({
          type: 'success',
          text: '完整备份包已经下载好啦！在平板“文件 → 下载项”里长按它，选“移动 → iCloud 云盘”就能存进苹果云盘。',
        });
      }
    } catch (err: unknown) {
      setStatus({
        type: 'error',
        text: err instanceof Error ? err.message : '打包备份时遇到一点小问题，请再试一次。',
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
      const parts: string[] = [];
      if (summary.addedNotebooks > 0) parts.push(`${summary.addedNotebooks} 个笔记本`);
      parts.push(`${summary.addedNotes} 篇笔记`);
      const skipNote =
        summary.skippedDuplicates > 0
          ? `（已自动跳过 ${summary.skippedDuplicates} 篇原本就有的重复笔记）`
          : '';
      setStatus({
        type: 'success',
        text: `恢复完成！已导回 ${parts.join('、')}${skipNote}。`,
      });
    } catch (err: unknown) {
      setStatus({
        type: 'error',
        text: err instanceof Error ? err.message : '读取备份文件没成功，请换个文件再试。',
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card backup-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>iCloud 云盘备份与恢复</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={20} />
          </button>
        </div>

        <p className="modal-desc">
          平时记的笔记都会自动保存；如果想在自己的苹果 iCloud 云盘里再留一份底，或者换新平板时整套搬过去，直接用下面两个按钮就行，完全免费。
        </p>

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
                <h3>第一步：存进 iCloud 云盘</h3>
                <p>
                  会把当前 {notebookCount} 个笔记本、{totalNotesToExport} 篇笔记（连同待办清单和手写笔迹）全部原样打成一个备份包。
                </p>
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
                    <span>正在打包…</span>
                  </>
                ) : (
                  <>
                    <CloudUpload size={17} />
                    <span>
                      {totalNotesToExport === 0
                        ? '还没有笔记可备份'
                        : '一键打包存进 iCloud'}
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
                  <span>或者只导出纯文字方便直接看</span>
                </button>
              )}
            </div>
            <p className="backup-micro-tip">
              在平板上点完后，选弹出来的“存储到文件 → iCloud 云盘 → 存储”就行。
            </p>
          </div>

          <div className="backup-card">
            <div className="backup-card-head">
              <span className="step-icon">
                <CloudDownload size={19} />
              </span>
              <div>
                <h3>第二步：从 iCloud 云盘导回</h3>
                <p>
                  打开平板“文件 → iCloud 云盘”选中之前存好的备份包，所有文字和手写笔迹都会原样回来，不会覆盖你现有的笔记。
                </p>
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
                  <span>正在恢复笔记和手写笔迹…</span>
                </>
              ) : (
                <>
                  <CloudDownload size={17} />
                  <span>从 iCloud 云盘选文件恢复</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
