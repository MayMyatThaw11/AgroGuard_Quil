import { useLang } from '../lib/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { PanelLeft, PanelRight } from 'lucide-react';

export function useCompactLayout(query: string) {
  const [compact, setCompact] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return compact;
}

interface PanelProps {
  side: 'left' | 'right';
  overlay: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export function WorkPanel({ side, overlay, onClose, children }: PanelProps) {
  const my = useLang() === 'my';
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!overlay || !element) return;
    element.showModal();
    return () => element.close();
  }, [overlay]);
  if (!overlay) return <div className="wb-panel" data-side={side}>{children}</div>;
  return (
    <dialog ref={dialog} className="wb-panel" data-side={side} onCancel={onClose}
      aria-label={side === 'left' ? (my ? 'မီနူး' : 'Page options') : (my ? 'လယ်ကွက်အသေးစိတ်' : 'Parcel details')}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      {children}
    </dialog>
  );
}

interface ToolbarProps {
  title: string;
  sidebar: boolean;
  inspector: boolean;
  toggleSidebar?: () => void;
  toggleInspector: () => void;
}

export function ContextToolbar({ title, sidebar, inspector, toggleSidebar, toggleInspector }: ToolbarProps) {
  const my = useLang() === 'my';
  return (
    <div className="wb-bar" role="toolbar" aria-label="Contextual workbench toolbar">
      {toggleSidebar && <button className="wb-icon" aria-label={my ? 'မီနူး' : 'Page options'} title="Page options (Ctrl + B)"
        aria-expanded={sidebar} onClick={toggleSidebar}><PanelLeft size={18} /></button>}
      <strong>{title}</strong>
      <button className="wb-button" aria-expanded={inspector} onClick={toggleInspector} title="Parcel inspector (Ctrl + I)">
        <PanelRight size={16} /> {my ? 'အသေးစိတ်' : 'Inspector'}
      </button>
    </div>
  );
}
