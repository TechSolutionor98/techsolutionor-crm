import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { createHash, randomBytes } from 'node:crypto';
import { HttpError } from '../utils/http.js';
import { hashPassword, normalizeEmail } from '../utils/password.js';
import { loadEnv } from '../config/env.js';
import { isEmailConfigured, sendEmail } from './mail-service.js';
import { generateUniqueReferralCode } from './referral-service.js';
import {
  NOT_DELETED,
  assertSalespersonInScope,
  assertVisible,
  clientRelation,
  isVisible,
  recordAudit,
  recordLeadActivity,
  reference,
  scopeFilter,
  type ActorInput,
} from './crm-service.js';
import {
  INVOICE_STATUSES,
  normalizeLeadStage,
  type Invoice,
  type RevenueWindows,
} from '../../../shared/index.js';

// Phase 2 CRM modules. Scoping follows crm-service conventions: records carry
// ownerId (= assignedSubAgentId || assignedAgentId where applicable) and are
// visible when ownerId/assignedAgentId/assignedSubAgentId is inside the
// caller's dataScope (self + own Sub-Agents); Super Admin (no scope) sees all.

type Doc = Record<string, any>;

const objectId = (value: unknown) => (/^[a-f\d]{24}$/i.test(String(value || ''))
  ? new ObjectId(String(value))
  : null);
const iso = (value: unknown): string | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const num = (value: unknown) => Math.max(0, Number(value) || 0);
const money = (value: number) => Math.round(value * 100) / 100;
const dateValue = (value: unknown): Date | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
};
const error = (status: number, code: string, message: string) => new HttpError(status, code, message);

async function scopedDocs(
  db: Db,
  collection: string,
  actor: ActorInput,
  extra: Doc[] = [],
  limit = 5000,
): Promise<Doc[]> {
  const filters: Doc[] = [{ ...NOT_DELETED }, ...extra];
  if (actor.dataScope) filters.push(scopeFilter(actor.dataScope));
  return db.collection(collection).find({ $and: filters } as never)
    .sort({ createdAt: -1 }).limit(limit).toArray() as Promise<Doc[]>;
}

async function visibleDoc(db: Db, collection: string, id: string, actor: ActorInput, noun: string): Promise<Doc> {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', `${noun} not found.`);
  const doc = await db.collection(collection).findOne({ _id: oid } as never) as Doc | null;
  if (!doc || doc.deletedAt) throw error(404, 'NOT_FOUND', `${noun} not found.`);
  assertVisible(doc, actor);
  return doc;
}

function pagination(query: { page?: number; limit?: number }) {
  const page = Math.min(10000, Math.max(1, Number(query.page) || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

// ---------------------------------------------------------------------------
// Invoices (crm_invoices). ownerId/assignment copied from the client, so an
// invoice is visible exactly where its client is.
// ---------------------------------------------------------------------------

function mapInvoice(doc: Doc, clientName = '', projectName = ''): Invoice {
  return {
    id: String(doc._id),
    reference: String(doc.reference || ''),
    clientId: String(doc.clientId || ''),
    clientName: clientName || text(doc.clientName),
    projectId: doc.projectId ? String(doc.projectId) : null,
    projectName: projectName || text(doc.projectName),
    amount: money(num(doc.amount)),
    currency: text(doc.currency) || 'USD',
    status: (INVOICE_STATUSES as readonly string[]).includes(doc.status) ? doc.status : 'pending',
    issuedAt: iso(doc.issuedAt) || iso(doc.createdAt),
    paidAt: iso(doc.paidAt),
    notes: text(doc.notes),
    ownerId: doc.ownerId ? String(doc.ownerId) : null,
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
  };
}

async function invoiceNames(db: Db, docs: Doc[]) {
  const clientIds = [...new Set(docs.map((doc) => String(doc.clientId || '')).filter(Boolean))];
  const projectIds = [...new Set(docs.map((doc) => String(doc.projectId || '')).filter(Boolean))];
  const [clients, projects] = await Promise.all([
    clientIds.length
      ? db.collection('crm_clients').find({ _id: { $in: clientIds.map(objectId).filter(Boolean) } } as never).toArray() as Promise<Doc[]>
      : Promise.resolve([] as Doc[]),
    projectIds.length
      ? db.collection('crm_projects').find({ _id: { $in: projectIds.map(objectId).filter(Boolean) } } as never).toArray() as Promise<Doc[]>
      : Promise.resolve([] as Doc[]),
  ]);
  return {
    clientName: new Map(clients.map((doc) => [String(doc._id), text(doc.name)])),
    projectName: new Map(projects.map((doc) => [String(doc._id), text(doc.name)])),
  };
}

export async function listInvoices(
  db: Db,
  query: { clientId?: string; status?: string; search?: string; page?: number; limit?: number },
  actor: ActorInput,
) {
  const extra: Doc[] = [];
  if (query.clientId && objectId(query.clientId)) extra.push({ clientId: query.clientId });
  if (query.status && (INVOICE_STATUSES as readonly string[]).includes(query.status)) {
    extra.push({ status: query.status });
  }
  const docs = await scopedDocs(db, 'crm_invoices', actor, extra);
  const names = await invoiceNames(db, docs);
  let items = docs.map((doc) => mapInvoice(
    doc,
    names.clientName.get(String(doc.clientId)),
    names.projectName.get(String(doc.projectId || '')),
  ));
  const search = text(query.search).toLowerCase();
  if (search) {
    items = items.filter((item) => [item.reference, item.clientName, item.projectName, item.notes]
      .some((value) => value.toLowerCase().includes(search)));
  }
  items.sort((a, b) => String(b.issuedAt || '').localeCompare(String(a.issuedAt || '')));
  const { page, limit, skip } = pagination(query);
  return {
    items: items.slice(skip, skip + limit),
    total: items.length,
    page,
    limit,
    pages: Math.max(1, Math.ceil(items.length / limit)),
  };
}

export async function createInvoice(db: Db, input: Doc, actor: ActorInput) {
  const client = await visibleDoc(db, 'crm_clients', String(input.clientId || ''), actor, 'Client');
  let project: Doc | null = null;
  if (input.projectId) {
    project = await visibleDoc(db, 'crm_projects', String(input.projectId), actor, 'Project');
    if (String(project.clientId || '') !== String(client._id)) {
      throw error(400, 'VALIDATION_ERROR', 'Project does not belong to the selected client.');
    }
  }
  const now = new Date();
  const status = (INVOICE_STATUSES as readonly string[]).includes(input.status) ? input.status : 'pending';
  const doc = {
    reference: reference('INV'),
    clientId: String(client._id),
    clientName: text(client.name),
    projectId: project ? String(project._id) : null,
    projectName: project ? text(project.name) : '',
    amount: money(num(input.amount)),
    currency: text(input.currency).toUpperCase() || 'USD',
    status,
    issuedAt: dateValue(input.issuedAt) || now,
    paidAt: dateValue(input.paidAt) || (status === 'paid' ? now : null),
    refundedAt: status === 'refunded' ? now : null,
    writtenOffAt: status === 'written_off' ? now : null,
    notes: text(input.notes),
    assignedAgentId: client.assignedAgentId ? String(client.assignedAgentId) : null,
    assignedSubAgentId: client.assignedSubAgentId ? String(client.assignedSubAgentId) : null,
    ownerId: client.ownerId
      ? String(client.ownerId)
      : (client.assignedSubAgentId ? String(client.assignedSubAgentId)
        : client.assignedAgentId ? String(client.assignedAgentId) : null),
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_invoices').insertOne(doc as never);
  await recordAudit(db, actor, 'invoice_created', `invoice:${result.insertedId}`, { clientId: doc.clientId, amount: doc.amount, currency: doc.currency, status });
  return mapInvoice({ ...doc, _id: result.insertedId });
}

export async function updateInvoice(db: Db, id: string, input: Doc, actor: ActorInput) {
  const existing = await visibleDoc(db, 'crm_invoices', id, actor, 'Invoice');
  const allowed: Doc = {};
  const now = new Date();
  if (input.status && (INVOICE_STATUSES as readonly string[]).includes(input.status)) {
    allowed.status = input.status;
    if (input.status === 'paid' && !input.paidAt && !existing.paidAt) allowed.paidAt = now;
    if (input.status === 'refunded' && existing.status !== 'refunded') allowed.refundedAt = now;
    if (input.status === 'written_off' && existing.status !== 'written_off') allowed.writtenOffAt = now;
  }
  if (input.paidAt !== undefined) allowed.paidAt = dateValue(input.paidAt);
  if (input.issuedAt !== undefined) allowed.issuedAt = dateValue(input.issuedAt) || existing.issuedAt;
  if (input.amount !== undefined) allowed.amount = money(num(input.amount));
  if (input.currency !== undefined) allowed.currency = text(input.currency).toUpperCase() || 'USD';
  if (input.notes !== undefined) allowed.notes = text(input.notes);
  if (input.projectId !== undefined) {
    if (input.projectId) {
      const project = await visibleDoc(db, 'crm_projects', String(input.projectId), actor, 'Project');
      if (String(project.clientId || '') !== String(existing.clientId)) {
        throw error(400, 'VALIDATION_ERROR', 'Project does not belong to the invoice client.');
      }
      allowed.projectId = String(project._id);
      allowed.projectName = text(project.name);
    } else {
      allowed.projectId = null;
      allowed.projectName = '';
    }
  }
  await db.collection('crm_invoices').updateOne(
    { _id: objectId(id) } as never,
    { $set: { ...allowed, updatedAt: now } } as never,
  );
  await recordAudit(db, actor, 'invoice_updated', `invoice:${id}`, { status: allowed.status || existing.status });
  const updated = await db.collection('crm_invoices').findOne({ _id: objectId(id) } as never) as Doc;
  const names = await invoiceNames(db, [updated]);
  return mapInvoice(updated, names.clientName.get(String(updated.clientId)), names.projectName.get(String(updated.projectId || '')));
}

export async function deleteInvoice(db: Db, id: string, actor: ActorInput) {
  await visibleDoc(db, 'crm_invoices', id, actor, 'Invoice');
  const now = new Date();
  await db.collection('crm_invoices').updateOne(
    { _id: objectId(id) } as never,
    { $set: { deletedAt: now, updatedAt: now } } as never,
  );
  await recordAudit(db, actor, 'invoice_deleted', `invoice:${id}`, {});
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Revenue + commission. Paid invoices only, bucketed by paidAt || issuedAt in
// server-local time (today / week starting Monday / calendar month).
// `cards` and commission are USD only; every currency also appears in
// cardsByCurrency/totalsByCurrency. No FX conversion is invented.
//
// Commission formula (USD paid invoices):
//   ownEarned      = paid total on clients owned by me x my commissionPercent
//   overrideEarned = per Sub-Agent: paid total on that Sub-Agent's clients
//                    x max(0, my commissionPercent - sub commissionPercent)
// commissionPercent is the partner_accounts field; absent means 0 (per the
// Phase 2 contract, not the Phase 1 referral default of 50). Super Admin
// earns no commission (0) and sees all revenue.
// ---------------------------------------------------------------------------

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}
function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}
function mondayStart(date: Date) {
  const day = startOfDay(date);
  const offset = (day.getDay() + 6) % 7; // Monday = 0
  return addDays(day, -offset);
}
function monthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}
function emptyWindows(): RevenueWindows {
  return { today: 0, week: 0, month: 0, allTime: 0 };
}
function addToWindows(windows: RevenueWindows, amount: number, when: Date, now: Date) {
  windows.allTime = money(windows.allTime + amount);
  const today = startOfDay(now);
  if (when >= today && when < addDays(today, 1)) windows.today = money(windows.today + amount);
  const week = mondayStart(now);
  if (when >= week && when < addDays(week, 7)) windows.week = money(windows.week + amount);
  const month = monthStart(now);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  if (when >= month && when < nextMonth) windows.month = money(windows.month + amount);
}
function invoiceDate(doc: Doc): Date {
  return dateValue(doc.paidAt) || dateValue(doc.issuedAt) || dateValue(doc.createdAt) || new Date(0);
}
function commissionPercentOf(account: Doc | null | undefined): number {
  const percent = Number(account?.commissionPercent);
  return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
}

export async function getRevenue(db: Db, actor: ActorInput) {
  const now = new Date();
  const [invoices, clients] = await Promise.all([
    scopedDocs(db, 'crm_invoices', actor, [{ status: 'paid' }]),
    scopedDocs(db, 'crm_clients', actor),
  ]);
  const clientById = new Map(clients.map((doc) => [String(doc._id), doc]));

  const cardsByCurrency: Record<string, RevenueWindows> = {};
  const perClientMap = new Map<string, { clientId: string; clientName: string; currency: string } & RevenueWindows>();
  for (const invoice of invoices) {
    const currency = text(invoice.currency) || 'USD';
    const amount = money(num(invoice.amount));
    const when = invoiceDate(invoice);
    if (!cardsByCurrency[currency]) cardsByCurrency[currency] = emptyWindows();
    addToWindows(cardsByCurrency[currency], amount, when, now);
    const clientId = String(invoice.clientId || '');
    const key = `${clientId}|${currency}`;
    if (!perClientMap.has(key)) {
      perClientMap.set(key, {
        clientId,
        clientName: text(clientById.get(clientId)?.name) || text(invoice.clientName),
        currency,
        ...emptyWindows(),
      });
    }
    addToWindows(perClientMap.get(key)!, amount, when, now);
  }
  // Clients with no paid invoices still list, at zero in USD.
  for (const client of clients) {
    const id = String(client._id);
    if (![...perClientMap.keys()].some((key) => key.startsWith(`${id}|`))) {
      perClientMap.set(`${id}|USD`, {
        clientId: id, clientName: text(client.name), currency: 'USD', ...emptyWindows(),
      });
    }
  }
  const perClient = [...perClientMap.values()]
    .sort((a, b) => (b.allTime - a.allTime) || a.clientName.localeCompare(b.clientName));
  const totalsByCurrency: Record<string, number> = {};
  for (const [currency, windows] of Object.entries(cardsByCurrency)) {
    totalsByCurrency[currency] = windows.allTime;
  }

  let commission = { ownEarned: 0, overrideEarned: 0, totalEarned: 0, commissionPercent: 0, currency: 'USD' };
  if (actor.dataScope) {
    const scopeIds = actor.dataScope.agentIds;
    const subIds = scopeIds.filter((id) => id !== actor.id);
    const accounts = await db.collection('partner_accounts')
      .find({ _id: { $in: scopeIds.map(objectId).filter(Boolean) } } as never).toArray() as Doc[];
    const accountById = new Map(accounts.map((doc) => [String(doc._id), doc]));
    const myPercent = commissionPercentOf(accountById.get(actor.id));
    let ownBase = 0;
    const subBase = new Map<string, number>();
    for (const invoice of invoices) {
      if ((text(invoice.currency) || 'USD') !== 'USD') continue;
      const amount = money(num(invoice.amount));
      const client = clientById.get(String(invoice.clientId || ''));
      const ownerId = client
        ? String(client.ownerId || client.assignedSubAgentId || client.assignedAgentId || '')
        : String(invoice.ownerId || '');
      const assignedSub = client?.assignedSubAgentId ? String(client.assignedSubAgentId) : null;
      const assignedAgent = client?.assignedAgentId ? String(client.assignedAgentId) : null;
      if (ownerId === actor.id || (assignedAgent === actor.id && !assignedSub)) {
        ownBase += amount;
      } else {
        const subId = subIds.includes(ownerId) ? ownerId
          : assignedSub && subIds.includes(assignedSub) ? assignedSub : null;
        if (subId) subBase.set(subId, (subBase.get(subId) || 0) + amount);
      }
    }
    const ownEarned = money(ownBase * myPercent / 100);
    let overrideEarned = 0;
    for (const [subId, base] of subBase) {
      const subPercent = commissionPercentOf(accountById.get(subId));
      overrideEarned += base * Math.max(0, myPercent - subPercent) / 100;
    }
    overrideEarned = money(overrideEarned);
    commission = {
      ownEarned,
      overrideEarned,
      totalEarned: money(ownEarned + overrideEarned),
      commissionPercent: myPercent,
      currency: 'USD',
    };
  }

  return {
    currency: 'USD',
    cards: cardsByCurrency.USD || emptyWindows(),
    cardsByCurrency,
    totalsByCurrency,
    perClient,
    commission,
  };
}

// ---------------------------------------------------------------------------
// Affiliates (crm_affiliates, ownerId = creator). Public code AFF-XXXXXX
// works on the same /referral/[code] landing (see referral-service).
// signups = leads with affiliateId; clients = clients with affiliateId or
// converted from one of those leads.
// ---------------------------------------------------------------------------

export const AFFILIATE_CODE_PATTERN = /^AFF-[A-Z0-9]{6}$/;
const AFFILIATE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

async function generateAffiliateCode(db: Db): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const suffix = [...randomBytes(6)]
      .map((byte) => AFFILIATE_ALPHABET[byte % AFFILIATE_ALPHABET.length]).join('');
    const code = `AFF-${suffix}`;
    const clash = await db.collection('crm_affiliates').findOne({ code } as never);
    if (!clash) return code;
  }
  throw error(503, 'SERVICE_UNAVAILABLE', 'An affiliate code could not be generated. Try again.');
}

async function affiliateCounts(db: Db, affiliateIds: string[]) {
  const signups = new Map<string, number>();
  const clients = new Map<string, number>();
  if (!affiliateIds.length) return { signups, clients };
  const leads = await db.collection('crm_leads')
    .find({ affiliateId: { $in: affiliateIds } } as never).toArray() as Doc[];
  const leadToAffiliate = new Map<string, string>();
  for (const lead of leads) {
    if (lead.deletedAt) continue;
    const affiliateId = String(lead.affiliateId);
    signups.set(affiliateId, (signups.get(affiliateId) || 0) + 1);
    leadToAffiliate.set(String(lead._id), affiliateId);
  }
  const clientDocs = await db.collection('crm_clients').find({
    $or: [
      { affiliateId: { $in: affiliateIds } },
      ...(leadToAffiliate.size ? [{ convertedFromLeadId: { $in: [...leadToAffiliate.keys()] } }] : []),
    ],
  } as never).toArray() as Doc[];
  const counted = new Set<string>();
  for (const client of clientDocs) {
    if (client.deletedAt || counted.has(String(client._id))) continue;
    const affiliateId = client.affiliateId
      ? String(client.affiliateId)
      : leadToAffiliate.get(String(client.convertedFromLeadId || ''));
    if (!affiliateId || !affiliateIds.includes(affiliateId)) continue;
    counted.add(String(client._id));
    clients.set(affiliateId, (clients.get(affiliateId) || 0) + 1);
  }
  return { signups, clients };
}

function mapAffiliate(doc: Doc, signups = 0, clients = 0) {
  return {
    id: String(doc._id),
    name: text(doc.name),
    email: text(doc.email),
    code: String(doc.code || ''),
    commissionPercent: num(doc.commissionPercent),
    notes: text(doc.notes),
    signups,
    clients,
    status: doc.status === 'disabled' ? 'disabled' as const : 'active' as const,
    ownerId: doc.ownerId ? String(doc.ownerId) : null,
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
  };
}

export async function listAffiliates(db: Db, actor: ActorInput) {
  const docs = await scopedDocs(db, 'crm_affiliates', actor, [], 1000);
  const counts = await affiliateCounts(db, docs.map((doc) => String(doc._id)));
  const items = docs.map((doc) => mapAffiliate(
    doc,
    counts.signups.get(String(doc._id)) || 0,
    counts.clients.get(String(doc._id)) || 0,
  ));
  return {
    cards: {
      totalLinks: items.length,
      activeLinks: items.filter((item) => item.status === 'active').length,
      totalSignups: items.reduce((sum, item) => sum + item.signups, 0),
      totalClients: items.reduce((sum, item) => sum + item.clients, 0),
    },
    items,
  };
}

export async function createAffiliate(db: Db, input: Doc, actor: ActorInput) {
  const now = new Date();
  const doc = {
    name: text(input.name),
    email: text(input.email).toLowerCase(),
    code: await generateAffiliateCode(db),
    commissionPercent: input.commissionPercent === undefined ? 10 : num(input.commissionPercent),
    notes: text(input.notes),
    status: 'active',
    ownerId: actor.id,
    assignedAgentId: actor.role === 'agent' ? actor.id : null,
    assignedSubAgentId: actor.role === 'sub_agent' ? actor.id : null,
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_affiliates').insertOne(doc as never);
  await recordAudit(db, actor, 'affiliate_created', `affiliate:${result.insertedId}`, { code: doc.code });
  return mapAffiliate({ ...doc, _id: result.insertedId });
}

export async function updateAffiliate(db: Db, id: string, input: Doc, actor: ActorInput) {
  const existing = await visibleDoc(db, 'crm_affiliates', id, actor, 'Affiliate');
  const allowed: Doc = {};
  if (input.status === 'active' || input.status === 'disabled') allowed.status = input.status;
  if (input.name !== undefined) allowed.name = text(input.name);
  if (input.email !== undefined) allowed.email = text(input.email).toLowerCase();
  if (input.commissionPercent !== undefined) allowed.commissionPercent = num(input.commissionPercent);
  if (input.notes !== undefined) allowed.notes = text(input.notes);
  await db.collection('crm_affiliates').updateOne(
    { _id: objectId(id) } as never,
    { $set: { ...allowed, updatedAt: new Date() } } as never,
  );
  await recordAudit(db, actor, 'affiliate_updated', `affiliate:${id}`, { status: allowed.status || existing.status });
  const updated = await db.collection('crm_affiliates').findOne({ _id: objectId(id) } as never) as Doc;
  const counts = await affiliateCounts(db, [id]);
  return mapAffiliate(updated, counts.signups.get(id) || 0, counts.clients.get(id) || 0);
}

// ---------------------------------------------------------------------------
// Network: clients + Sub-Agents + affiliates connected to the caller.
// ---------------------------------------------------------------------------

export async function getNetwork(
  db: Db,
  query: { search?: string; tab?: string },
  actor: ActorInput,
) {
  const [clients, affiliates] = await Promise.all([
    scopedDocs(db, 'crm_clients', actor, [], 1000),
    scopedDocs(db, 'crm_affiliates', actor, [], 1000),
  ]);
  let subAgents: Doc[] = [];
  if (!actor.dataScope) {
    subAgents = await db.collection('partner_accounts')
      .find({ role: 'sub_agent' } as never).sort({ createdAt: -1 }).limit(1000).toArray() as Doc[];
  } else if (actor.role === 'agent') {
    const parentValues: unknown[] = [actor.id];
    const oid = objectId(actor.id);
    if (oid) parentValues.push(oid);
    subAgents = await db.collection('partner_accounts')
      .find({ role: 'sub_agent', parentAgentId: { $in: parentValues } } as never)
      .sort({ createdAt: -1 }).limit(1000).toArray() as Doc[];
  } else {
    const self = await db.collection('partner_accounts')
      .findOne({ _id: objectId(actor.id) } as never) as Doc | null;
    subAgents = self ? [self] : [];
  }
  const counts = await affiliateCounts(db, affiliates.map((doc) => String(doc._id)));
  const relationLabel = { direct: 'Direct client', sub_agent: 'Sub-Agent client', affiliate: 'Affiliate client' };
  const items = [
    ...clients.map((doc) => ({
      id: String(doc._id),
      kind: 'client' as const,
      name: text(doc.name),
      email: text(doc.email),
      status: doc.status === 'inactive' ? 'inactive' : 'active',
      createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
      detail: [relationLabel[clientRelation(doc, actor)], text(doc.company)].filter(Boolean).join(' · '),
    })),
    ...subAgents.map((doc) => ({
      id: String(doc._id),
      kind: 'sub_agent' as const,
      name: text(doc.name),
      email: text(doc.email),
      status: String(doc.status || 'active'),
      createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
      detail: doc.commissionPercent === undefined || doc.commissionPercent === null
        ? 'Sub-Agent'
        : `Sub-Agent · ${num(doc.commissionPercent)}% commission`,
    })),
    ...affiliates.map((doc) => ({
      id: String(doc._id),
      kind: 'affiliate' as const,
      name: text(doc.name),
      email: text(doc.email),
      status: doc.status === 'disabled' ? 'disabled' : 'active',
      createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
      detail: `Affiliate · ${String(doc.code || '')} · ${counts.signups.get(String(doc._id)) || 0} signups · ${counts.clients.get(String(doc._id)) || 0} clients`,
    })),
  ];
  const cards = {
    total: items.length,
    clients: clients.length,
    subAgents: subAgents.length,
    affiliates: affiliates.length,
  };
  const tab = ['clients', 'sub_agents', 'affiliates'].includes(String(query.tab || ''))
    ? String(query.tab)
    : 'all';
  const kindForTab: Record<string, string> = { clients: 'client', sub_agents: 'sub_agent', affiliates: 'affiliate' };
  const search = text(query.search).toLowerCase();
  const filtered = items
    .filter((item) => tab === 'all' || item.kind === kindForTab[tab])
    .filter((item) => !search
      || item.name.toLowerCase().includes(search)
      || item.email.toLowerCase().includes(search)
      || item.detail.toLowerCase().includes(search))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { cards, items: filtered };
}

// ---------------------------------------------------------------------------
// Team (crm_team_members, ownerId = inviter). Invite stores only the sha256
// hash of the activation token (7-day expiry). Activation creates a
// partner_account (role sub_agent, parentAgentId = owner, teamRole stored).
// ---------------------------------------------------------------------------

const TEAM_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function mapTeamMember(doc: Doc) {
  const expired = doc.status === 'invited'
    && dateValue(doc.expiresAt) !== null
    && dateValue(doc.expiresAt)!.getTime() <= Date.now();
  return {
    id: String(doc._id),
    email: text(doc.email),
    name: text(doc.name),
    role: String(doc.role || 'Member'),
    status: expired ? 'expired' : String(doc.status || 'invited'),
    joinedAt: iso(doc.activatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
    expiresAt: iso(doc.expiresAt),
    accountId: doc.accountId ? String(doc.accountId) : null,
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
  };
}

export async function listTeam(db: Db, actor: ActorInput) {
  const docs = await scopedDocs(db, 'crm_team_members', actor, [], 1000);
  return { items: docs.map(mapTeamMember) };
}

export async function inviteTeamMember(db: Db, input: Doc, actor: ActorInput) {
  const email = normalizeEmail(String(input.email || ''));
  const [existingPartner, existingAdmin] = await Promise.all([
    db.collection('partner_accounts').findOne({ normalizedEmail: email } as never),
    db.collection('partnership_admin_users').findOne({ normalizedEmail: email } as never),
  ]);
  if (existingPartner || existingAdmin) {
    throw error(409, 'DUPLICATE', 'An account already exists for this email.');
  }
  const pending = await db.collection('crm_team_members').findOne({
    ownerId: actor.id, email, status: 'invited',
  } as never) as Doc | null;
  if (pending && !pending.deletedAt
    && (!dateValue(pending.expiresAt) || dateValue(pending.expiresAt)!.getTime() > Date.now())) {
    throw error(409, 'DUPLICATE', 'A pending invitation already exists for this email.');
  }
  const now = new Date();
  const rawToken = randomBytes(32).toString('hex');
  const expiresAt = new Date(now.getTime() + TEAM_TOKEN_TTL_MS);
  const doc = {
    email,
    name: text(input.name),
    role: String(input.role || 'Member'),
    status: 'invited',
    tokenHash: hashToken(rawToken),
    expiresAt,
    accountId: null,
    ownerId: actor.id,
    assignedAgentId: actor.role === 'agent' ? actor.id : null,
    assignedSubAgentId: actor.role === 'sub_agent' ? actor.id : null,
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_team_members').insertOne(doc as never);
  const activationLink = `${loadEnv().CRM_FRONTEND_ORIGIN.replace(/\/+$/, '')}/team-activate?token=${rawToken}`;
  let emailSent = false;
  let emailNote = 'Email is not configured on the server. Share the activation link with them directly.';
  if (isEmailConfigured()) {
    const delivery = await sendEmail(
      email,
      'You are invited to join a Tech Solutionor CRM workspace',
      [
        'You have been invited to join a Tech Solutionor Partnership CRM workspace.',
        '',
        `Use this link to set your password and activate your account: ${activationLink}`,
        '',
        `This single-use link expires at ${expiresAt.toISOString()}.`,
      ].join('\n'),
    );
    emailSent = delivery === 'sent';
    emailNote = emailSent
      ? 'Invitation email sent.'
      : 'Invitation recorded but email delivery failed. Share the activation link with them directly.';
  }
  await recordAudit(db, actor, 'team_member_invited', `team_member:${result.insertedId}`, { email, role: doc.role, emailSent });
  return {
    item: mapTeamMember({ ...doc, _id: result.insertedId }),
    activationLink,
    emailSent,
    emailNote,
  };
}

export async function deleteTeamMember(db: Db, id: string, actor: ActorInput) {
  const member = await visibleDoc(db, 'crm_team_members', id, actor, 'Team member');
  const now = new Date();
  await db.collection('crm_team_members').updateOne(
    { _id: objectId(id) } as never,
    { $set: { status: 'removed', deletedAt: now, updatedAt: now } } as never,
  );
  // Removing an activated member also disables the account created for them.
  if (member.accountId && objectId(member.accountId)) {
    await db.collection('partner_accounts').updateOne(
      { _id: objectId(member.accountId) } as never,
      { $set: { status: 'disabled', updatedAt: now } } as never,
    );
  }
  await recordAudit(db, actor, 'team_member_removed', `team_member:${id}`, { email: text(member.email) });
  return { ok: true };
}

export async function activateTeamMember(db: Db, tokenInput: string, password: string) {
  const token = String(tokenInput || '').trim();
  if (!token) throw error(400, 'INVALID_TOKEN', 'This activation link is invalid or has already been used.');
  const member = await db.collection('crm_team_members')
    .findOne({ tokenHash: hashToken(token) } as never) as Doc | null;
  if (!member || member.deletedAt || member.status !== 'invited') {
    throw error(400, 'INVALID_TOKEN', 'This activation link is invalid or has already been used.');
  }
  if (dateValue(member.expiresAt) && dateValue(member.expiresAt)!.getTime() <= Date.now()) {
    throw error(400, 'TOKEN_EXPIRED', 'This activation link has expired. Ask for a new invitation.');
  }
  const email = normalizeEmail(String(member.email || ''));
  const [existingPartner, existingAdmin] = await Promise.all([
    db.collection('partner_accounts').findOne({ normalizedEmail: email } as never),
    db.collection('partnership_admin_users').findOne({ normalizedEmail: email } as never),
  ]);
  if (existingPartner || existingAdmin) {
    throw error(409, 'DUPLICATE', 'An account already exists for this email.');
  }
  let passwordHash: string;
  try {
    passwordHash = await hashPassword(String(password || ''));
  } catch {
    throw error(400, 'VALIDATION_ERROR', 'Password must be at least 12 characters with an uppercase letter, a lowercase letter, and a number.');
  }
  const ownerId = String(member.ownerId || '');
  const owner = objectId(ownerId)
    ? await db.collection('partner_accounts').findOne({ _id: objectId(ownerId) } as never) as Doc | null
    : null;
  const name = text(member.name)
    || email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()).slice(0, 160)
    || 'Team Member';
  const now = new Date();
  const account = {
    accountReference: `TS-${randomBytes(5).toString('hex').toUpperCase()}`,
    name,
    email,
    normalizedEmail: email,
    phone: '',
    applicantType: 'individual',
    partnershipCategory: 'agents-and-companies',
    role: 'sub_agent',
    status: 'active',
    parentAgentId: objectId(ownerId) || ownerId,
    companyName: '',
    referralCode: await generateUniqueReferralCode(db, name),
    compensationModel: 'revenue_share',
    // Team members start at the owner's rate when set, else the Phase 1
    // referral default of 50; the owner/admin can change it afterwards.
    commissionPercent: owner && Number.isFinite(Number(owner.commissionPercent))
      ? Math.min(100, Math.max(0, Number(owner.commissionPercent)))
      : 50,
    teamRole: String(member.role || 'Member'),
    teamOwnerId: ownerId,
    passwordHash,
    createdAt: now,
    updatedAt: now,
    createdBy: `team:${ownerId}`,
    statusHistory: [{ from: null, to: 'active', actorId: `team:${ownerId}`, createdAt: now }],
    demoRecord: false,
  };
  let insertedId: unknown;
  try {
    const inserted = await db.collection('partner_accounts').insertOne(account as never);
    insertedId = inserted.insertedId;
  } catch (caught) {
    if (caught && typeof caught === 'object' && 'code' in caught
      && (caught as { code: unknown }).code === 11000) {
      throw error(409, 'DUPLICATE', 'An account already exists for this email.');
    }
    throw caught;
  }
  await db.collection('crm_team_members').updateOne(
    { _id: member._id, status: 'invited' } as never,
    {
      $set: {
        status: 'active',
        accountId: String(insertedId),
        activatedAt: now,
        updatedAt: now,
      },
      $unset: { tokenHash: '' },
    } as never,
  );
  await db.collection('partnership_audit_events').insertOne({
    action: 'team_member_activated',
    actorId: String(insertedId),
    target: `team_member:${String(member._id)}`,
    details: { ownerId, role: account.teamRole },
    createdAt: now,
  } as never);
  return { ok: true, loginPath: '/sub-agent/login' };
}

// ---------------------------------------------------------------------------
// Salespeople (crm_salespeople, ownerId = creator). Conversion: assigned
// leads at project_started/in_delivery (incl. legacy won), with a
// convertedClientId, or with a client converted from them.
// ---------------------------------------------------------------------------

export async function listSalespeople(db: Db, actor: ActorInput) {
  const docs = await scopedDocs(db, 'crm_salespeople', actor, [], 1000);
  const ids = docs.map((doc) => String(doc._id));
  const leads = ids.length
    ? await db.collection('crm_leads').find({ salespersonId: { $in: ids } } as never).toArray() as Doc[]
    : [];
  const visibleLeads = leads.filter((lead) => !lead.deletedAt && isVisible(lead, actor));
  const leadIds = visibleLeads.map((lead) => String(lead._id));
  const convertedClients = leadIds.length
    ? await db.collection('crm_clients')
      .find({ convertedFromLeadId: { $in: leadIds } } as never).toArray() as Doc[]
    : [];
  const convertedLeadIds = new Set(
    convertedClients.filter((client) => !client.deletedAt)
      .map((client) => String(client.convertedFromLeadId)),
  );
  const stats = new Map<string, { leads: number; converted: number }>();
  for (const lead of visibleLeads) {
    const salespersonId = String(lead.salespersonId);
    const entry = stats.get(salespersonId) || { leads: 0, converted: 0 };
    entry.leads += 1;
    const stage = normalizeLeadStage(lead.status) || normalizeLeadStage(lead.stage);
    if (stage === 'project_started' || stage === 'in_delivery'
      || lead.convertedClientId || convertedLeadIds.has(String(lead._id))) {
      entry.converted += 1;
    }
    stats.set(salespersonId, entry);
  }
  const items = docs.map((doc) => {
    const entry = stats.get(String(doc._id)) || { leads: 0, converted: 0 };
    const firstName = text(doc.firstName);
    const lastName = text(doc.lastName);
    return {
      id: String(doc._id),
      firstName,
      lastName,
      name: [firstName, lastName].filter(Boolean).join(' '),
      email: text(doc.email),
      phone: text(doc.phone),
      commissionPercent: num(doc.commissionPercent),
      status: String(doc.status || 'active'),
      leads: entry.leads,
      converted: entry.converted,
      conversionRate: entry.leads ? Math.round((entry.converted / entry.leads) * 1000) / 10 : 0,
      joinedAt: iso(doc.createdAt) || new Date(0).toISOString(),
      createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    };
  });
  return {
    cards: {
      total: items.length,
      active: items.filter((item) => item.status === 'active').length,
      leads: items.reduce((sum, item) => sum + item.leads, 0),
      converted: items.reduce((sum, item) => sum + item.converted, 0),
    },
    items,
  };
}

export async function createSalesperson(db: Db, input: Doc, actor: ActorInput) {
  const now = new Date();
  const doc = {
    firstName: text(input.firstName),
    lastName: text(input.lastName),
    email: text(input.email).toLowerCase(),
    phone: text(input.phone),
    commissionPercent: input.commissionPercent === undefined ? 0 : num(input.commissionPercent),
    status: ['active', 'inactive', 'disabled'].includes(input.status) ? input.status : 'active',
    ownerId: actor.id,
    assignedAgentId: actor.role === 'agent' ? actor.id : null,
    assignedSubAgentId: actor.role === 'sub_agent' ? actor.id : null,
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_salespeople').insertOne(doc as never);
  await recordAudit(db, actor, 'salesperson_created', `salesperson:${result.insertedId}`, { email: doc.email });
  const { items } = await listSalespeople(db, actor);
  return items.find((item) => item.id === String(result.insertedId))!;
}

export async function updateSalesperson(db: Db, id: string, input: Doc, actor: ActorInput) {
  await visibleDoc(db, 'crm_salespeople', id, actor, 'Salesperson');
  const allowed: Doc = {};
  if (['active', 'inactive', 'disabled'].includes(input.status)) allowed.status = input.status;
  if (input.firstName !== undefined) allowed.firstName = text(input.firstName);
  if (input.lastName !== undefined) allowed.lastName = text(input.lastName);
  if (input.email !== undefined) allowed.email = text(input.email).toLowerCase();
  if (input.phone !== undefined) allowed.phone = text(input.phone);
  if (input.commissionPercent !== undefined) allowed.commissionPercent = num(input.commissionPercent);
  await db.collection('crm_salespeople').updateOne(
    { _id: objectId(id) } as never,
    { $set: { ...allowed, updatedAt: new Date() } } as never,
  );
  await recordAudit(db, actor, 'salesperson_updated', `salesperson:${id}`, { status: allowed.status });
  const { items } = await listSalespeople(db, actor);
  return items.find((item) => item.id === id)!;
}

// ---------------------------------------------------------------------------
// Tasks list. Scope via owner/assignment on the task, or via its linked
// project/lead being in scope (covers legacy project-only tasks).
// ---------------------------------------------------------------------------

export async function listTasks(
  db: Db,
  query: { tab?: string; search?: string; sort?: string },
  actor: ActorInput,
) {
  const [projects, leads] = await Promise.all([
    scopedDocs(db, 'crm_projects', actor, [], 2000),
    scopedDocs(db, 'crm_leads', actor, [], 2000),
  ]);
  const projectName = new Map(projects.map((doc) => [String(doc._id), text(doc.name)]));
  const leadName = new Map(leads.map((doc) => [
    String(doc._id),
    text(doc.name) || [text(doc.firstName), text(doc.lastName)].filter(Boolean).join(' '),
  ]));
  let docs: Doc[];
  if (!actor.dataScope) {
    docs = await db.collection('crm_tasks').find({ ...NOT_DELETED } as never)
      .sort({ createdAt: -1 }).limit(5000).toArray() as Doc[];
  } else {
    const scopeIds = actor.dataScope.agentIds;
    docs = await db.collection('crm_tasks').find({
      $and: [
        { ...NOT_DELETED },
        {
          $or: [
            { ownerId: { $in: scopeIds } },
            { assigneeId: { $in: scopeIds } },
            { assignedAgentId: { $in: scopeIds } },
            { assignedSubAgentId: { $in: scopeIds } },
            ...(projectName.size ? [{ projectId: { $in: [...projectName.keys()] } }] : []),
            ...(leadName.size ? [{ leadId: { $in: [...leadName.keys()] } }] : []),
          ],
        },
      ],
    } as never).sort({ createdAt: -1 }).limit(5000).toArray() as Doc[];
  }
  // Names for linked records outside the scoped maps (Super Admin path, or a
  // task owned by the caller but linked outside their project/lead scope).
  const missingProjects = [...new Set(docs.map((doc) => String(doc.projectId || ''))
    .filter((id) => id && !projectName.has(id)))];
  const missingLeads = [...new Set(docs.map((doc) => String(doc.leadId || ''))
    .filter((id) => id && !leadName.has(id)))];
  const [extraProjects, extraLeads] = await Promise.all([
    missingProjects.length
      ? db.collection('crm_projects').find({ _id: { $in: missingProjects.map(objectId).filter(Boolean) } } as never).toArray() as Promise<Doc[]>
      : Promise.resolve([] as Doc[]),
    missingLeads.length
      ? db.collection('crm_leads').find({ _id: { $in: missingLeads.map(objectId).filter(Boolean) } } as never).toArray() as Promise<Doc[]>
      : Promise.resolve([] as Doc[]),
  ]);
  for (const doc of extraProjects) if (!doc.deletedAt) projectName.set(String(doc._id), text(doc.name));
  for (const doc of extraLeads) {
    if (!doc.deletedAt) {
      leadName.set(String(doc._id), text(doc.name)
        || [text(doc.firstName), text(doc.lastName)].filter(Boolean).join(' '));
    }
  }

  const today = startOfDay(new Date());
  let items = docs.map((doc) => {
    const status = ['todo', 'in_progress', 'blocked', 'done'].includes(doc.status) ? doc.status : 'todo';
    return {
      id: String(doc._id),
      title: text(doc.title),
      status,
      completed: status === 'done',
      dueDate: iso(doc.dueDate),
      priority: ['low', 'medium', 'high'].includes(doc.priority) ? doc.priority : 'medium',
      leadId: doc.leadId ? String(doc.leadId) : null,
      leadName: doc.leadId ? (leadName.get(String(doc.leadId)) || '') : '',
      projectId: doc.projectId ? String(doc.projectId) : null,
      projectName: doc.projectId ? (projectName.get(String(doc.projectId)) || '') : '',
      createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
      updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
    };
  });
  const tab = ['open', 'completed', 'overdue'].includes(String(query.tab || ''))
    ? String(query.tab)
    : 'all';
  if (tab === 'open') items = items.filter((item) => !item.completed);
  if (tab === 'completed') items = items.filter((item) => item.completed);
  if (tab === 'overdue') {
    items = items.filter((item) => !item.completed
      && item.dueDate !== null && new Date(item.dueDate).getTime() < today.getTime());
  }
  const search = text(query.search).toLowerCase();
  if (search) {
    items = items.filter((item) => [item.title, item.leadName, item.projectName]
      .some((value) => value.toLowerCase().includes(search)));
  }
  const priorityRank: Record<string, number> = { high: 0, medium: 1, low: 2 };
  if (query.sort === 'priority') {
    items.sort((a, b) => (priorityRank[a.priority] - priorityRank[b.priority])
      || String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));
  } else if (query.sort === 'title') {
    items.sort((a, b) => a.title.localeCompare(b.title));
  } else {
    // due (default): soonest first, undated last.
    items.sort((a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31'))
      || b.createdAt.localeCompare(a.createdAt));
  }
  return { items };
}

// ---------------------------------------------------------------------------
// Bulk lead operations. Only in-scope, non-deleted leads are affected;
// everything else counts as skipped.
// ---------------------------------------------------------------------------

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

export async function bulkLeads(db: Db, input: Doc, actor: ActorInput) {
  const action = String(input.action || '');
  const leadIds = [...new Set((Array.isArray(input.leadIds) ? input.leadIds : []).map(String))];
  const docs = leadIds.length
    ? await db.collection('crm_leads')
      .find({ _id: { $in: leadIds.map(objectId).filter(Boolean) } } as never).toArray() as Doc[]
    : [];
  const inScope = docs.filter((doc) => !doc.deletedAt && isVisible(doc, actor));
  const skipped = leadIds.length - inScope.length;
  const now = new Date();

  if (action === 'stage') {
    const stage = normalizeLeadStage(input.stage);
    if (!stage) throw error(400, 'VALIDATION_ERROR', 'Choose a valid pipeline stage.');
    for (const lead of inScope) {
      await db.collection('crm_leads').updateOne(
        { _id: lead._id } as never,
        { $set: { status: stage, updatedAt: now, lastActivityAt: now } } as never,
      );
      await recordLeadActivity(db, String(lead._id), 'status', `Lead moved to ${stage} (bulk update).`, actor);
    }
    await recordAudit(db, actor, 'leads_bulk_stage', 'leads:bulk', { stage, updated: inScope.length, skipped });
    return { updated: inScope.length, skipped };
  }

  if (action === 'assign_salesperson') {
    const salespersonId = input.salespersonId ? String(input.salespersonId) : null;
    await assertSalespersonInScope(db, salespersonId, actor);
    for (const lead of inScope) {
      await db.collection('crm_leads').updateOne(
        { _id: lead._id } as never,
        { $set: { salespersonId, updatedAt: now, lastActivityAt: now } } as never,
      );
      await recordLeadActivity(db, String(lead._id), 'assignment', salespersonId
        ? 'Lead assigned to a salesperson (bulk update).'
        : 'Salesperson assignment removed (bulk update).', actor);
    }
    await recordAudit(db, actor, 'leads_bulk_assign_salesperson', 'leads:bulk', { salespersonId, updated: inScope.length, skipped });
    return { updated: inScope.length, skipped };
  }

  if (action === 'export') {
    const headers = [
      'id', 'reference', 'firstName', 'lastName', 'name', 'email', 'phone',
      'businessName', 'company', 'stage', 'source', 'country', 'website',
      'estimatedBudget', 'currency', 'salespersonId', 'affiliateId', 'createdAt',
    ];
    const rows = inScope.map((lead) => {
      const stage = normalizeLeadStage(lead.status) || normalizeLeadStage(lead.stage) || 'new';
      const values: Record<string, unknown> = {
        id: String(lead._id),
        reference: text(lead.reference),
        firstName: text(lead.firstName),
        lastName: text(lead.lastName),
        name: text(lead.name),
        email: text(lead.email),
        phone: text(lead.phone),
        businessName: text(lead.businessName) || text(lead.company),
        company: text(lead.company) || text(lead.businessName),
        stage,
        source: text(lead.source) || 'manual',
        country: text(lead.country),
        website: text(lead.website),
        estimatedBudget: num(lead.estimatedBudget ?? lead.estimatedValue),
        currency: text(lead.currency) || 'USD',
        salespersonId: lead.salespersonId ? String(lead.salespersonId) : '',
        affiliateId: lead.affiliateId ? String(lead.affiliateId) : '',
        createdAt: iso(lead.createdAt) || '',
      };
      return headers.map((header) => csvCell(values[header])).join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    await recordAudit(db, actor, 'leads_bulk_export', 'leads:bulk', { exported: inScope.length, skipped });
    return {
      csv,
      filename: `leads-export-${now.toISOString().slice(0, 10)}.csv`,
      exported: inScope.length,
      skipped,
    };
  }

  if (action === 'email') {
    if (!isEmailConfigured()) {
      throw error(503, 'EMAIL_NOT_CONFIGURED', 'Email is not configured on the server. Configure SMTP before sending bulk email.');
    }
    const subject = text(input.subject);
    const message = text(input.message);
    let sent = 0;
    let failed = 0;
    // Small concurrency so a 500-lead send does not open 500 SMTP sessions.
    for (let index = 0; index < inScope.length; index += 5) {
      const chunk = inScope.slice(index, index + 5);
      const results = await Promise.all(chunk.map(async (lead) => {
        const email = text(lead.email);
        if (!email) return 'failed' as const;
        return sendEmail(email, subject, message);
      }));
      for (const result of results) {
        if (result === 'sent') sent += 1;
        else failed += 1;
      }
    }
    await recordAudit(db, actor, 'leads_bulk_email', 'leads:bulk', { sent, failed, skipped });
    return { sent, failed, skipped };
  }

  throw error(400, 'VALIDATION_ERROR', 'Choose a valid bulk action.');
}

// ---------------------------------------------------------------------------
// Overview analytics. Money KPIs/breakdowns/trend are USD (see revenue);
// totalsByCurrency carries every currency. Invoice date: paidAt || issuedAt,
// except refunds/write-offs which use refundedAt/writtenOffAt when present.
// proposalWinRate = accepted / (accepted + rejected) among proposals created
// in the period, as a percentage (0 when none were decided).
// ---------------------------------------------------------------------------

export const ANALYTICS_PRESETS = ['today', 'yesterday', '7d', '30d', '90d', 'mtd', 'ytd', 'all'] as const;

function presetRange(preset: string, now: Date): { start: Date; end: Date } {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  switch (preset) {
    case 'today': return { start: today, end: tomorrow };
    case 'yesterday': return { start: addDays(today, -1), end: today };
    case '7d': return { start: addDays(today, -6), end: tomorrow };
    case '30d': return { start: addDays(today, -29), end: tomorrow };
    case '90d': return { start: addDays(today, -89), end: tomorrow };
    case 'mtd': return { start: monthStart(now), end: tomorrow };
    case 'ytd': return { start: new Date(now.getFullYear(), 0, 1), end: tomorrow };
    default: return { start: new Date(0), end: tomorrow };
  }
}

function analyticsInvoiceDate(doc: Doc): Date {
  if (doc.status === 'refunded' && dateValue(doc.refundedAt)) return dateValue(doc.refundedAt)!;
  if (doc.status === 'written_off' && dateValue(doc.writtenOffAt)) return dateValue(doc.writtenOffAt)!;
  return invoiceDate(doc);
}

function dateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export async function getOverviewAnalytics(db: Db, presetInput: string, actor: ActorInput) {
  const preset = (ANALYTICS_PRESETS as readonly string[]).includes(presetInput) ? presetInput : '30d';
  const now = new Date();
  const { start, end } = presetRange(preset, now);
  const inPeriod = (date: Date) => date >= start && date < end;

  const [invoices, proposals, clients] = await Promise.all([
    scopedDocs(db, 'crm_invoices', actor),
    scopedDocs(db, 'crm_proposals', actor),
    scopedDocs(db, 'crm_clients', actor),
  ]);
  const periodInvoices = invoices.filter((doc) => inPeriod(analyticsInvoiceDate(doc)));
  const usd = (doc: Doc) => (text(doc.currency) || 'USD') === 'USD';
  const paid = periodInvoices.filter((doc) => doc.status === 'paid' && usd(doc));
  const grossRevenue = money(paid.reduce((sum, doc) => sum + num(doc.amount), 0));
  const refunds = money(periodInvoices
    .filter((doc) => doc.status === 'refunded' && usd(doc))
    .reduce((sum, doc) => sum + num(doc.amount), 0));
  const writeOffs = money(periodInvoices
    .filter((doc) => doc.status === 'written_off' && usd(doc))
    .reduce((sum, doc) => sum + num(doc.amount), 0));
  const totalsByCurrency: Record<string, number> = {};
  for (const doc of periodInvoices.filter((item) => item.status === 'paid')) {
    const currency = text(doc.currency) || 'USD';
    totalsByCurrency[currency] = money((totalsByCurrency[currency] || 0) + num(doc.amount));
  }

  const periodProposals = proposals.filter((doc) => {
    const created = dateValue(doc.createdAt);
    return created !== null && inPeriod(created);
  });
  const accepted = periodProposals.filter((doc) => doc.status === 'accepted').length;
  const rejected = periodProposals.filter((doc) => doc.status === 'rejected').length;
  const proposalWinRate = accepted + rejected
    ? Math.round((accepted / (accepted + rejected)) * 1000) / 10
    : 0;

  // Daily trend of paid USD revenue, zero-filled. 'all' starts at the first
  // paid invoice; ranges longer than a year show the most recent 366 days.
  const trendByDate = new Map<string, number>();
  for (const doc of paid) {
    const key = dateKey(analyticsInvoiceDate(doc));
    trendByDate.set(key, money((trendByDate.get(key) || 0) + num(doc.amount)));
  }
  let trendStart = startOfDay(start);
  if (preset === 'all') {
    const firstPaid = paid.map((doc) => analyticsInvoiceDate(doc)).sort((a, b) => a.getTime() - b.getTime())[0];
    trendStart = firstPaid ? startOfDay(firstPaid) : startOfDay(now);
  }
  const trendEnd = addDays(startOfDay(end), -1);
  if ((trendEnd.getTime() - trendStart.getTime()) / (24 * 60 * 60 * 1000) > 365) {
    trendStart = addDays(trendEnd, -365);
  }
  const trend: Array<{ date: string; amount: number }> = [];
  for (let day = trendStart; day <= trendEnd; day = addDays(day, 1)) {
    const key = dateKey(day);
    trend.push({ date: key, amount: trendByDate.get(key) || 0 });
  }

  const clientName = new Map(clients.map((doc) => [String(doc._id), text(doc.name)]));
  const byClientMap = new Map<string, { clientId: string; name: string; amount: number; count: number }>();
  const byProjectMap = new Map<string, { projectId: string | null; name: string; amount: number; count: number }>();
  for (const doc of paid) {
    const clientId = String(doc.clientId || '');
    const clientEntry = byClientMap.get(clientId) || {
      clientId,
      name: clientName.get(clientId) || text(doc.clientName),
      amount: 0,
      count: 0,
    };
    clientEntry.amount = money(clientEntry.amount + num(doc.amount));
    clientEntry.count += 1;
    byClientMap.set(clientId, clientEntry);
    const projectId = doc.projectId ? String(doc.projectId) : null;
    const projectKey = projectId || 'none';
    const projectEntry = byProjectMap.get(projectKey) || {
      projectId,
      name: text(doc.projectName) || (projectId ? 'Project' : 'No project'),
      amount: 0,
      count: 0,
    };
    projectEntry.amount = money(projectEntry.amount + num(doc.amount));
    projectEntry.count += 1;
    byProjectMap.set(projectKey, projectEntry);
  }
  const byStatusMap = new Map<string, { status: string; amount: number; count: number }>();
  for (const doc of periodInvoices.filter(usd)) {
    const status = String(doc.status || 'pending');
    const entry = byStatusMap.get(status) || { status, amount: 0, count: 0 };
    entry.amount = money(entry.amount + num(doc.amount));
    entry.count += 1;
    byStatusMap.set(status, entry);
  }

  return {
    preset,
    currency: 'USD',
    totalsByCurrency,
    kpis: {
      grossRevenue,
      netRevenue: money(grossRevenue - refunds),
      invoices: paid.length,
      proposalWinRate,
      avgDealSize: paid.length ? money(grossRevenue / paid.length) : 0,
      activeClients: clients.filter((doc) => doc.status !== 'inactive').length,
      refunds,
      writeOffs,
      currency: 'USD',
    },
    trend,
    breakdowns: {
      byClient: [...byClientMap.values()].sort((a, b) => b.amount - a.amount).slice(0, 10),
      byProject: [...byProjectMap.values()].sort((a, b) => b.amount - a.amount).slice(0, 10),
      byStatus: [...byStatusMap.values()].sort((a, b) => b.amount - a.amount),
    },
  };
}
