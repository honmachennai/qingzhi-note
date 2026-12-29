import React from 'react';
import { X, Share, PlusSquare, Check } from 'lucide-react';

interface IpadInstallModalProps {
  open: boolean;
  onClose: () => void;
}

export const IpadInstallModal: React.FC<IpadInstallModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>放到平板桌面，像普通软件一样点开</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={20} />
          </button>
        </div>

        <p className="modal-desc">
          不用去商店花钱买，也不用包月订阅。在平板上只需要点三下，桌面上就会多出一个「轻纸本」图标，点开直接全屏记笔记：
        </p>

        <ol className="install-steps">
          <li>
            <span className="step-icon">
              <Share size={18} />
            </span>
            <div>
              <strong>第一步：点屏幕顶部的“分享”按钮</strong>
              <p>用平板自带浏览器打开本页后，点地址栏旁边那个“方框带向上箭头”的小图标。</p>
            </div>
          </li>
          <li>
            <span className="step-icon">
              <PlusSquare size={18} />
            </span>
            <div>
              <strong>第二步：选择“添加到主屏幕”</strong>
              <p>在弹出的菜单里往下滑一点，找到带加号的“添加到主屏幕”点一下。</p>
            </div>
          </li>
          <li>
            <span className="step-icon">
              <Check size={18} />
            </span>
            <div>
              <strong>第三步：点右上角“添加”就完成啦</strong>
              <p>回到平板桌面就能看到绿色本子图标，以后点它直接全屏打开，干干净净没有多余按钮。</p>
            </div>
          </li>
        </ol>

        <div className="modal-footer">
          <button type="button" className="primary-btn" onClick={onClose}>
            我知道啦
          </button>
        </div>
      </div>
    </div>
  );
};
