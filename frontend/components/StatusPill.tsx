export function StatusPill({ status }: { status: string }) {
  const value = status.toLowerCase().replaceAll(' ', '_');
  const tone = ['approved', 'active', 'activated', 'paid', 'done', 'completed'].includes(value) ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : ['rejected', 'disabled', 'revoked', 'overdue', 'refunded'].includes(value) ? 'bg-rose-50 text-rose-800 ring-rose-200' : ['suspended', 'expired', 'inactive', 'written_off'].includes(value) ? 'bg-slate-100 text-slate-700 ring-slate-200' : ['more_information', 'information_requested'].includes(value) ? 'bg-blue-50 text-blue-800 ring-blue-200' : 'bg-amber-50 text-amber-900 ring-amber-200';
  return <span className={`inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone}`}>{status.replaceAll('_', ' ')}</span>;
}
