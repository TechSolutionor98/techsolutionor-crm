import { ObjectId, type Db } from 'mongodb';
import { randomBytes } from 'node:crypto';
import {
  COMPENSATION_MODELS,
  type CompensationModel,
  type PartnerReferral,
} from '../../../shared/index.js';
import type { AuthUser } from '../middlewares/auth.js';
import { HttpError } from '../utils/http.js';
import { normalizeEmail } from '../utils/password.js';
import { createLead, type ActorInput } from './crm-service.js';

type Doc = Record<string, any>;

const error = (status: number, code: string, message: string) => new HttpError(status, code, message);

// ---------------------------------------------------------------------------
// Referral codes: NAME-XXXX, where NAME is up to 6 letters from the account
// holder's first name word (uppercase A-Z only, PARTNER when the name has no
// usable letters) and XXXX is 4 uppercase alphanumeric characters. Codes are
// unique across partner_accounts (unique sparse index in config/indexes.ts).
// ---------------------------------------------------------------------------
export const REFERRAL_CODE_PATTERN = /^[A-Z]{2,6}-[A-Z0-9]{4}$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function referralCodePrefix(name: string): string {
  const firstWord = String(name || '').trim().split(/\s+/)[0] || '';
  const letters = firstWord.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
  return letters.length >= 2 ? letters : 'PARTNER';
}

export function generateReferralCode(name: string): string {
  const bytes = randomBytes(4);
  const suffix = [...bytes].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
  return `${referralCodePrefix(name)}-${suffix}`;
}

export async function generateUniqueReferralCode(db: Db, name: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = generateReferralCode(name);
    const clash = await db.collection('partner_accounts').findOne({ referralCode: code } as never);
    if (!clash) return code;
  }
  throw error(503, 'SERVICE_UNAVAILABLE', 'A referral code could not be generated. Try again.');
}

// ---------------------------------------------------------------------------
// Compensation: stored on the account, defaults revenue_share / 50%.
// ---------------------------------------------------------------------------
export function compensationOf(account: Doc): { compensationModel: CompensationModel; commissionPercent: number } {
  const model = (COMPENSATION_MODELS as readonly string[]).includes(account?.compensationModel)
    ? account.compensationModel as CompensationModel
    : 'revenue_share';
  const percent = Number(account?.commissionPercent);
  return {
    compensationModel: model,
    commissionPercent: Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 50,
  };
}

// Validates compensation fields when present in a create/update body.
// Returns only the fields that were provided ({} when neither was).
export function parseCompensationInput(body: Doc): Partial<{ compensationModel: CompensationModel; commissionPercent: number }> {
  const parsed: Partial<{ compensationModel: CompensationModel; commissionPercent: number }> = {};
  if (body.compensationModel !== undefined) {
    if (!(COMPENSATION_MODELS as readonly string[]).includes(body.compensationModel)) {
      throw error(400, 'VALIDATION_ERROR', `Choose a compensation model: ${COMPENSATION_MODELS.join(', ')}.`);
    }
    parsed.compensationModel = body.compensationModel as CompensationModel;
  }
  if (body.commissionPercent !== undefined) {
    const percent = Number(body.commissionPercent);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      throw error(400, 'VALIDATION_ERROR', 'Commission percent must be a number between 0 and 100.');
    }
    parsed.commissionPercent = percent;
  }
  return parsed;
}

// Backfill-on-read: legacy accounts without a code (or compensation fields)
// get them generated/defaulted the first time the partner reads /me or
// /referral. The conditional filter keeps concurrent reads from overwriting
// each other's code; the unique index is the final guard.
export async function ensureReferralCode(db: Db, account: Doc): Promise<string> {
  if (typeof account.referralCode === 'string' && REFERRAL_CODE_PATTERN.test(account.referralCode)) {
    return account.referralCode;
  }
  const accounts = db.collection('partner_accounts');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = await generateUniqueReferralCode(db, String(account.name || ''));
    try {
      const result = await accounts.updateOne(
        {
          _id: account._id,
          $or: [{ referralCode: { $exists: false } }, { referralCode: null }, { referralCode: '' }],
        } as never,
        {
          $set: {
            referralCode: code,
            ...compensationOf(account),
            updatedAt: new Date(),
          },
        } as never,
      );
      if (result.modifiedCount) {
        account.referralCode = code;
        return code;
      }
    } catch (caught) {
      if (!(caught && typeof caught === 'object' && 'code' in caught && (caught as { code: unknown }).code === 11000)) throw caught;
    }
    const fresh = await accounts.findOne({ _id: account._id } as never) as Doc | null;
    if (fresh && typeof fresh.referralCode === 'string' && REFERRAL_CODE_PATTERN.test(fresh.referralCode)) {
      account.referralCode = fresh.referralCode;
      return fresh.referralCode;
    }
  }
  throw error(503, 'SERVICE_UNAVAILABLE', 'A referral code could not be generated. Try again.');
}

export async function getPartnerReferral(db: Db, actor: AuthUser): Promise<PartnerReferral> {
  const accountId = actor.kind === 'partner' ? actor.accountId : actor.id;
  if (!/^[a-f\d]{24}$/i.test(accountId)) throw error(404, 'NOT_FOUND', 'Partner account not found.');
  const account = await db.collection('partner_accounts')
    .findOne({ _id: new ObjectId(accountId) } as never) as Doc | null;
  if (!account) throw error(404, 'NOT_FOUND', 'Partner account not found.');
  const code = await ensureReferralCode(db, account);
  return {
    code,
    referralCode: code,
    clientPath: `/referral/${code}`,
    subAgentPath: `/join/${code}`,
    ...compensationOf(account),
  };
}

// ---------------------------------------------------------------------------
// Public referral intake (no auth; rate-limited at the route). An unknown
// code, or a code whose owner is not an active partner, is a plain 404 so
// codes cannot be probed for account state.
// ---------------------------------------------------------------------------
async function findReferralOwner(db: Db, codeInput: string): Promise<Doc> {
  const code = String(codeInput || '').trim().toUpperCase();
  if (!REFERRAL_CODE_PATTERN.test(code)) throw error(404, 'NOT_FOUND', 'Referral link not found.');
  const owner = await db.collection('partner_accounts')
    .findOne({ referralCode: code } as never) as Doc | null;
  if (!owner || owner.status !== 'active' || !['agent', 'sub_agent'].includes(owner.role)) {
    throw error(404, 'NOT_FOUND', 'Referral link not found.');
  }
  return owner;
}

export const AFFILIATE_CODE_PATTERN = /^AFF-[A-Z0-9]{6}$/;

// Phase 2: an affiliate code (AFF-XXXXXX) works on the same /referral/[code]
// landing. The lead is attributed to the affiliate (source 'affiliate',
// affiliateId recorded) and assigned to the affiliate's owner. A disabled or
// unknown code, or an owner who is not an active partner, is a plain 404.
async function findAffiliate(db: Db, codeInput: string): Promise<{ affiliate: Doc; owner: Doc } | null> {
  const code = String(codeInput || '').trim().toUpperCase();
  if (!AFFILIATE_CODE_PATTERN.test(code)) return null;
  const affiliate = await db.collection('crm_affiliates')
    .findOne({ code } as never) as Doc | null;
  if (!affiliate || affiliate.deletedAt || affiliate.status !== 'active') {
    throw error(404, 'NOT_FOUND', 'Referral link not found.');
  }
  const ownerId = String(affiliate.ownerId || '');
  const owner = /^[a-f\d]{24}$/i.test(ownerId)
    ? await db.collection('partner_accounts').findOne({ _id: new ObjectId(ownerId) } as never) as Doc | null
    : null;
  if (!owner || owner.status !== 'active' || !['agent', 'sub_agent'].includes(owner.role)) {
    throw error(404, 'NOT_FOUND', 'Referral link not found.');
  }
  return { affiliate, owner };
}

export async function createPublicReferralLead(db: Db, codeInput: string, input: Doc) {
  const affiliateMatch = await findAffiliate(db, codeInput);
  const owner = affiliateMatch ? affiliateMatch.owner : await findReferralOwner(db, codeInput);
  const ownerId = String(owner._id);
  const parentAgentId = owner.role === 'sub_agent' && owner.parentAgentId
    ? String(owner.parentAgentId)
    : null;
  // Synthetic actor = the code owner, scoped to the owner (plus parent Agent
  // for a Sub-Agent owner) so the normal assignment guards apply unchanged.
  const actor: ActorInput = {
    id: ownerId,
    name: String(owner.name || 'Referral partner'),
    role: owner.role,
    dataScope: { agentIds: [ownerId, ...(parentAgentId ? [parentAgentId] : [])] },
  };
  const lead = await createLead(db, {
    ...input,
    source: affiliateMatch ? 'affiliate' : 'referral',
    referralCode: affiliateMatch ? String(affiliateMatch.affiliate.code) : String(owner.referralCode),
    ...(affiliateMatch ? { affiliateId: String(affiliateMatch.affiliate._id) } : {}),
    assignedAgentId: owner.role === 'agent' ? ownerId : (parentAgentId || undefined),
    assignedSubAgentId: owner.role === 'sub_agent' ? ownerId : undefined,
  }, actor);
  // Public response echoes only the submitter's own details, never internal
  // assignment or activity data.
  return {
    id: lead.id,
    reference: lead.reference,
    name: lead.name,
    email: lead.email,
    businessName: lead.businessName,
    stage: lead.stage,
    status: lead.status,
    source: lead.source,
    referralCode: lead.referralCode,
  };
}

export async function createPublicReferralSubAgent(db: Db, codeInput: string, input: Doc) {
  const owner = await findReferralOwner(db, codeInput);
  if (owner.role !== 'agent') {
    throw error(
      403,
      'REFERRAL_OWNER_NOT_AGENT',
      'This referral link belongs to a Sub-Agent and cannot be used to join as a Sub-Agent. Ask the Agent who invited you for their join link.',
    );
  }
  const email = normalizeEmail(String(input.email || ''));
  const name = [String(input.firstName || '').trim(), String(input.lastName || '').trim()]
    .filter(Boolean).join(' ').slice(0, 160);
  const [existingPartner, existingAdmin] = await Promise.all([
    db.collection('partner_accounts').findOne({ normalizedEmail: email } as never),
    db.collection('partnership_admin_users').findOne({ normalizedEmail: email } as never),
  ]);
  if (existingPartner || existingAdmin) {
    throw error(409, 'DUPLICATE', 'An account already exists for this email.');
  }
  const now = new Date();
  const referralCode = await generateUniqueReferralCode(db, name);
  const account = {
    accountReference: `TS-${randomBytes(5).toString('hex').toUpperCase()}`,
    name,
    email,
    normalizedEmail: email,
    phone: String(input.phone || '').trim().slice(0, 40),
    applicantType: String(input.businessName || '').trim() ? 'company' : 'individual',
    // Public join has no category picker; the Agent/Admin can correct the
    // category before activation. Never auto-activated.
    partnershipCategory: 'agents-and-companies',
    role: 'sub_agent',
    status: 'pending_activation',
    parentAgentId: new ObjectId(String(owner._id)),
    companyName: String(input.businessName || '').trim().slice(0, 180),
    referralCode,
    referredByAccountId: String(owner._id),
    referralNotes: String(input.notes || '').trim().slice(0, 2000),
    compensationModel: 'revenue_share',
    commissionPercent: 50,
    createdAt: now,
    updatedAt: now,
    createdBy: `referral:${String(owner.referralCode)}`,
    statusHistory: [{ from: null, to: 'pending_activation', actorId: `referral:${String(owner.referralCode)}`, createdAt: now }],
    demoRecord: false,
  };
  let insertedId: unknown;
  try {
    const inserted = await db.collection('partner_accounts').insertOne(account as never);
    insertedId = inserted.insertedId;
  } catch (caught) {
    if (caught && typeof caught === 'object' && 'code' in caught && (caught as { code: unknown }).code === 11000) {
      throw error(409, 'DUPLICATE', 'An account already exists for this email.');
    }
    throw caught;
  }
  await db.collection('partnership_audit_events').insertOne({
    action: 'referral_sub_agent_applied',
    actorId: `referral:${String(owner.referralCode)}`,
    target: `account:${String(insertedId)}`,
    details: { parentAgentId: String(owner._id) },
    createdAt: now,
  } as never);
  return {
    id: String(insertedId),
    name,
    email,
    status: 'pending_activation' as const,
    message: 'Your application has been received. Your account will be activated after review.',
  };
}
