'use client';

import { useEffect, useRef } from 'react';

export function AccessibleDialog({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return <dialog ref={dialog} aria-labelledby="admin-dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === dialog.current) onClose(); }} className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/45 ${wide ? 'max-w-3xl' : 'max-w-xl'}`}>
    <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4"><h2 id="admin-dialog-title" className="min-w-0 text-lg font-semibold">{title}</h2><button type="button" onClick={onClose} aria-label="Close dialog" className="focus-ring rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100">×</button></div>
    <div className="p-5">{children}</div>
  </dialog>;
}
