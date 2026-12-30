import { createDecipheriv, createHmac, createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import { getDb } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import { verifyIntegrationSignature } from '../utils/integration-signature.js';
import { integrationRequestSchema } from '../validators/integration-validators.js';
import { createLogger } from '../config/logger.js';
import { PARTNERSHIP_CATEGORY_BY_ID } from '../../../shared/index.js';

const WINDOW = 60_000;
const MAX_BYTES = 512_000;
const categoryFields: Record<string, string[]> = {
  'agency-referral': ['businessDevelopmentExperience','existingClientNetwork','targetIndustries','targetMarkets','servicesOfInterest','expectedReferralOpportunities','additionalInformation'],
  'white-label': ['servicesRequired','existingClientBase','currentDevelopmentCapabilities','preferredCollaborationModel','typicalProjectRequirements','expectedProjectOpportunities','additionalRequirements'],
  'technology-cloud': ['technicalExpertise','technologyStack','existingPlatforms','integrationRequirements','cloudExperience','preferredTechnicalCollaboration','additionalTechnicalInformation'],
  'regional-reseller': ['targetRegion','salesDistributionExperience','targetIndustries','existingBusinessNetwork','servicesOfInterest','regionalBusinessOpportunities','additionalDistributionRequirements'],
};

export type IntegrationResult = { status: number; body: Record<string, unknown> };

function reply(status: number, body: Record<string, unknown>): IntegrationResult { return { status, body }; }
function badRequest(): IntegrationResult { return reply(400, { error: 'Application data is incomplete or invalid.' }); }

function safeText(value: unknown, max: number): string { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function validUrl(value: unknown): boolean {
  if (!value) return true;
  try { return ['https:','http:'].includes(new URL(String(value)).protocol) && String(value).length <= 500; } catch { return false; }
}

export class IntegrationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}


const requestLogger = createLogger();

export async function processPartnershipApplication(input: {
  raw: Buffer; timestamp: string; nonce: string; signature: string;
}): Promise<IntegrationResult> {
  const env = loadEnv();
  const secret = env.PARTNERSHIP_CRM_INTEGRATION_SECRET;
  if (env.PARTNERSHIP_CRM_INTEGRATION_ENABLED !== 'true' || !/^[a-f\d]{64}$/i.test(secret) || env.PARTNERSHIP_DB_NAME !== 'techsolutionor_partnership_dev') {
    return reply(503, { error: 'Application intake is not configured.' });
  }
  const key = Buffer.from(secret, 'hex');
  const clientKey = createHash('sha256').update(key).digest('hex');
  const { raw, timestamp, nonce, signature } = input;
  if (!verifyIntegrationSignature(raw, timestamp, nonce, signature, secret)) return reply(401, { error: 'Integration authentication failed.' });
  let parsed: unknown;
  try {
    const wireKey = createHmac('sha256', key).update('partnership-wire-v1').digest();
    const decoder = createDecipheriv('aes-256-gcm', wireKey, raw.subarray(0, 12));
    decoder.setAuthTag(raw.subarray(12, 28));
    parsed = JSON.parse(Buffer.concat([decoder.update(raw.subarray(28)), decoder.final()]).toString('utf8'));
  } catch { return badRequest(); }
  const result = integrationRequestSchema.safeParse(parsed);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))].join(',');
    requestLogger.warn({ event: 'integration_validation_rejected', fields }, 'Integration payload rejected');
    return badRequest();
  }
  const data = result.data;
  const category = PARTNERSHIP_CATEGORY_BY_ID[data.categoryId as keyof typeof PARTNERSHIP_CATEGORY_BY_ID];
  if (!category || data.partnerModel !== category.model) return badRequest();
  if (data.emailVerified !== true || !validUrl(data.website)) return badRequest();
  const submittedAt = new Date(data.submittedAt);
  if (!Number.isFinite(submittedAt.getTime()) || submittedAt.getTime() > Date.now() + 300_000) return badRequest();
  if (data.applicantType === 'company' && (!data.companyName || !data.jobTitle)) return badRequest();
  if (data.applicantType === 'individual' && data.companyName) return badRequest();
  if (!data.acknowledgements.acceptsTerms || !data.acknowledgements.confirmsAuthority || !data.acknowledgements.acceptsPrivacy) return badRequest();
  if (!data.bankDetails.bankName || !data.bankDetails.accountHolder || !data.bankDetails.accountNumber || !data.bankDetails.currency) return badRequest();
  const allowed = new Set(categoryFields[data.categoryId]);
  if (!Object.entries(data.categoryData).every(([field, value]) => allowed.has(field) && typeof value === 'string' && value.length <= 1600)) return badRequest();
  if (data.electronicSignature.imageDataUrl.length > 400_000) return badRequest();

  const db: Db = await getDb();
  const now = new Date();
  const rateLimits = db.collection<{ _id: string; windowAt: Date; count: number }>('partnership_integration_rate_limits');
  const expired = { $lte: [{ $ifNull: ['$windowAt', new Date(0)] }, new Date(now.getTime() - WINDOW)] };
  const hits = await rateLimits.findOneAndUpdate({ _id: clientKey }, [{ $set: { windowAt: { $cond: [expired, now, '$windowAt'] }, count: { $cond: [expired, 1, { $add: ['$count', 1] }] } } }], { upsert: true, returnDocument: 'after' });
  if (!hits || hits.count > 60) return reply(429, { error: 'Integration request rate is limited.' });

  const nonces = db.collection<{ _id: string; createdAt: Date; expiresAt: Date }>('partnership_integration_nonces');
  try { await nonces.insertOne({ _id: nonce, createdAt: now, expiresAt: new Date(now.getTime() + 600_000) }); }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && (error as { code?: number }).code === 11000) return reply(409, { error: 'Signed request was already processed.' });
    throw error;
  }

  const apps = db.collection('partner_applications');
  const source = { sourceSystem: 'techsolutionor-website', sourceApplicationId: data.sourceApplicationId };
  const existing = await apps.findOne(source);
  if (existing) {
    const crmApplicationId = String(existing._id);
    return reply(200, { ok: true, duplicate: true, applicationReference: data.applicationReference, crmApplicationId, receipt: createHmac('sha256', key).update('ack.' + nonce + '.' + data.applicationReference + '.' + crmApplicationId).digest('hex') });
  }

  const doc = {
    applicationReference: data.applicationReference,
    sourceSystem: 'techsolutionor-website',
    sourceApplicationId: data.sourceApplicationId,
    applicantType: data.applicantType,
    partnershipCategory: data.categoryId,
    categoryId: data.categoryId,
    partnerModel: category.model,
    applicantName: data.fullName,
    fullName: data.fullName,
    email: data.email.toLowerCase(),
    phone: data.phone,
    country: data.country,
    emailVerified: true,
    emailVerifiedAt: safeText(data.emailVerifiedAt, 60),
    ...(data.applicantType === 'company' ? { companyName: safeText(data.companyName, 180), jobTitle: safeText(data.jobTitle, 120), website: safeText(data.website, 500), companyProfile: data.companyProfile } : { individualProfile: data.individualProfile }),
    categoryData: data.categoryData,
    bankDetails: {
      bankName: safeText(data.bankDetails.bankName, 150),
      accountHolder: safeText(data.bankDetails.accountHolder, 180),
      accountNumber: safeText(data.bankDetails.accountNumber, 64),
      iban: safeText(data.bankDetails.iban, 64),
      swift: safeText(data.bankDetails.swift, 20),
      bankCountry: safeText(data.bankDetails.bankCountry, 100),
      currency: safeText(data.bankDetails.currency, 8).toUpperCase(),
    },
    payoutInformation: { method: 'bank transfer', bankName: safeText(data.bankDetails.bankName, 150), accountName: safeText(data.bankDetails.accountHolder, 180), accountNumber: safeText(data.bankDetails.accountNumber, 64), iban: safeText(data.bankDetails.iban, 64), swift: safeText(data.bankDetails.swift, 20), country: safeText(data.bankDetails.bankCountry, 100), currency: safeText(data.bankDetails.currency, 8).toUpperCase() },
    acknowledgements: { acceptsTerms: true, confirmsAuthority: true, acceptsPrivacy: true },
    agreementAccepted: true,
    agreementAcknowledgements: { terms: true, authority: true, privacy: true },
    electronicSignature: { imageDataUrl: data.electronicSignature.imageDataUrl, method: 'drawn-signature', signedAt: safeText(data.electronicSignature.signedAt, 60) },
    signatureName: data.fullName,
    signatureDate: safeText(data.electronicSignature.signedAt, 60),
    status: 'pending_review',
    createdAt: submittedAt,
    updatedAt: now,
    crmIntegration: { managed: true, sourceSystem: 'techsolutionor-website', receivedAt: now },
  };
  try {
    const inserted = await apps.insertOne(doc);
    await db.collection('partnership_audit_events').insertOne({ action: 'website_application_received', actorId: null, target: data.applicationReference, details: { sourceSystem: 'techsolutionor-website', applicantType: data.applicantType, category: data.categoryId, status: 'pending_review' }, ipAddress: null, createdAt: now });
    const crmApplicationId = inserted.insertedId.toString();
    return reply(201, { ok: true, duplicate: false, applicationReference: data.applicationReference, crmApplicationId, receipt: createHmac('sha256', key).update('ack.' + nonce + '.' + data.applicationReference + '.' + crmApplicationId).digest('hex') });
  } catch (error) {
    const duplicate = await apps.findOne(source);
    if (duplicate) {
      const crmApplicationId = String(duplicate._id);
      return reply(200, { ok: true, duplicate: true, applicationReference: data.applicationReference, crmApplicationId, receipt: createHmac('sha256', key).update('ack.' + nonce + '.' + data.applicationReference + '.' + crmApplicationId).digest('hex') });
    }
    return reply(503, { error: 'Application receipt could not be confirmed.' });
  }
}

