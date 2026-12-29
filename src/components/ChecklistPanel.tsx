import React, { useState } from 'react';
import { CheckCircle2, Circle, Plus, X, ListTodo } from 'lucide-react';
import type { ChecklistItem } from '../types';

interface ChecklistPanelProps {
  items: ChecklistItem[];
  onChange: (next: ChecklistItem[]) => void;
}

export const ChecklistPanel: React.FC<ChecklistPanelProps> = ({ items, onChange }) => {
  const [newText, setNewText] = useState('');
  const [expanded, setExpanded] = useState(items.length > 0);

  const completedCount = items.filter((item) => item.done).length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) return;
    const item: ChecklistItem = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed.slice(0, 200),
      done: false,
    };
    onChange([...items, item]);
    setNewText('');
    setExpanded(true);
  };

  const handleToggle = (id: string) => {
    onChange(
      items.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      )
    );
  };

  const handleEdit = (id: string, text: string) => {
    onChange(
      items.map((item) =>
        item.id === id ? { ...item, text: text.slice(0, 200) } : item
      )
    );
  };

  const handleDelete = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  if (!expanded && items.length === 0) {
    return (
      <div className="checklist-collapsed">
        <button
          type="button"
          className="ghost-pill-btn"
          onClick={() => setExpanded(true)}
        >
          <ListTodo size={16} />
          <span>加一条待办清单</span>
        </button>
      </div>
    );
  }

  return (
    <section className="checklist-panel" aria-label="待办清单">
      <div className="checklist-header">
        <div className="checklist-title">
          <ListTodo size={16} />
          <span>待办清单</span>
          {items.length > 0 && (
            <span className="checklist-count">
              已完成 {completedCount} / {items.length}
            </span>
          )}
        </div>
      </div>

      <ul className="checklist-list">
        {items.map((item) => (
          <li key={item.id} className={`checklist-row ${item.done ? 'done' : ''}`}>
            <button
              type="button"
              className="check-toggle"
              onClick={() => handleToggle(item.id)}
              aria-label={item.done ? '取消完成' : '标记完成'}
            >
              {item.done ? <CheckCircle2 size={21} /> : <Circle size={21} />}
            </button>
            <input
              type="text"
              className="check-input"
              value={item.text}
              onChange={(e) => handleEdit(item.id, e.target.value)}
              placeholder="待办事项…"
            />
            <button
              type="button"
              className="check-remove"
              onClick={() => handleDelete(item.id)}
              aria-label="删除这一项"
            >
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>

      <form className="checklist-add-form" onSubmit={handleAdd}>
        <input
          type="text"
          className="checklist-new-input"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="写一条要做的事，按回车添加…"
        />
        <button type="submit" className="checklist-add-btn" disabled={!newText.trim()}>
          <Plus size={18} />
          <span>添加</span>
        </button>
      </form>
    </section>
  );
};
