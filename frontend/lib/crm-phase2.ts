// Phase 2 CRM frontend-local contracts (backend built in parallel to the same
// contract). Fields a payload may not carry yet are optional; consumers render
// fallbacks instead of assuming values exist. No fake data anywhere.

export const CURRENCIES = ['USD', 'GBP', 'EUR', 'PKR', 'AED'] as const;

export const INVOICE_STATUSES = ['paid', 'pending', 'overdue', 'refunded', 'written_off'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export function statusLabel(status: string | undefined | null): string {
  if (!status) return '—';
  return status.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatMoney(amount: number | undefined | null, currency = 'USD'): string {
  const value = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD', maximumFractionDigits: value % 1 === 0 ? 0 : 2 }).format(value);
  } catch {
    return `${currency || 'USD'} ${value.toLocaleString()}`;
  }
}

export function errMsg(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

export interface ClientRow {
  id: string; reference?: string; name: string; email: string; phone?: string;
  company?: string; country?: string; address?: string; source?: string;
  status: string; notes?: string; createdAt?: string;
  projectsCount?: number; revenueTotal?: number; revenueCurrency?: string;
  relation?: string;
}

export interface Invoice {
  id: string; clientId: string; clientName?: string; projectId?: string | null;
  projectName?: string; amount: number; currency: string; status: string;
  issuedAt?: string | null; paidAt?: string | null; notes?: string; createdAt?: string;
}

export interface RevenueWindows { today: number; week: number; month: number; allTime: number }
export interface RevenueData {
  cards: RevenueWindows;
  cardsByCurrency?: Record<string, RevenueWindows>;
  currency?: string;
  perClient: Array<{ clientId: string; clientName: string; currency?: string } & RevenueWindows>;
  commission?: { ownEarned: number; overrideEarned: number; totalEarned: number; commissionPercent?: number | null; currency?: string };
}

export interface NetworkItem { id: string; kind: string; name: string; email?: string; status: string; createdAt?: string; detail?: string }
export interface NetworkData { cards: { total: number; clients: number; subAgents: number; affiliates: number }; items: NetworkItem[] }

export interface Affiliate {
  id: string; name: string; email?: string; code: string; commissionPercent: number;
  signups: number; clients: number; status: string; createdAt?: string; notes?: string;
}
export interface AffiliatesData { cards: { totalLinks: number; activeLinks: number; totalSignups: number; totalClients: number }; items: Affiliate[] }

export interface TeamMember { id: string; email: string; role: string; status: string; joinedAt?: string; name?: string }
export interface TeamInviteResult { item?: TeamMember; activationLink?: string; emailSent?: boolean; emailNote?: string }

export interface Salesperson {
  id: string; firstName: string; lastName?: string; email: string; phone?: string;
  commissionPercent?: number; status: string; leads: number; converted: number;
  conversionRate?: number; joinedAt?: string;
}
export interface SalespeopleData { cards: { total: number; active: number; leads: number; converted: number }; items: Salesperson[] }

export interface CrmTask {
  id: string; title: string; status: string; dueDate?: string | null; priority?: string;
  leadId?: string | null; leadName?: string; projectId?: string | null; projectName?: string;
}

export interface BulkResult { updated?: number; skipped?: number; csv?: string; filename?: string; sent?: number; failed?: number }

export interface AnalyticsData {
  kpis: {
    grossRevenue: number; netRevenue: number; invoices: number; proposalWinRate?: number;
    avgDealSize: number; activeClients: number; refunds: number; writeOffs: number; currency?: string;
  };
  trend: Array<{ date: string; amount: number }>;
  breakdowns: {
    byClient?: Array<{ label?: string; clientName?: string; name?: string; amount: number; count?: number }>;
    byProject?: Array<{ label?: string; projectName?: string; name?: string; amount: number; count?: number }>;
    byStatus?: Array<{ label?: string; status?: string; amount: number; count?: number }>;
  };
}
