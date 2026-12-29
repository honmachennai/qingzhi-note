import React from 'react';
import { X, Share, PlusSquare, Check } from 'lucide-react';
import { useI18n } from '../i18n';

interface IpadInstallModalProps {
  open: boolean;
  onClose: () => void;
}

export const IpadInstallModal: React.FC<IpadInstallModalProps> = ({ open, onClose }) => {
  const { t } = useI18n();
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t.installTitle}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.installClose}>
            <X size={20} />
          </button>
        </div>

        <p className="modal-desc">{t.installDesc}</p>

        <ol className="install-steps">
          <li>
            <span className="step-icon">
              <Share size={18} />
            </span>
            <div>
              <strong>{t.installStep1Title}</strong>
              <p>{t.installStep1Desc}</p>
            </div>
          </li>
          <li>
            <span className="step-icon">
              <PlusSquare size={18} />
            </span>
            <div>
              <strong>{t.installStep2Title}</strong>
              <p>{t.installStep2Desc}</p>
            </div>
          </li>
          <li>
            <span className="step-icon">
              <Check size={18} />
            </span>
            <div>
              <strong>{t.installStep3Title}</strong>
              <p>{t.installStep3Desc}</p>
            </div>
          </li>
        </ol>

        <div className="modal-footer">
          <button type="button" className="primary-btn" onClick={onClose}>
            {t.installConfirm}
          </button>
        </div>
      </div>
    </div>
  );
};
