import { createDecipheriv, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { isApplicantType, isPartnershipCategory } from '@/lib/partnership-domain/categories';
import { PARTNERSHIP_CATEGORY_BY_ID } from '@/lib/partnership-domain/categories';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const WINDOW = 60_000;
const MAX_BYTES = 512_000;
const categoryFields = {
  'agency-referral': ['businessDevelopmentExperience', 'existingClientNetwork', 'targetIndustries', 'targetMarkets', 'servicesOfInterest', 'expectedReferralOpportunities', 'additionalInformation'],
  'white-label': ['servicesRequired', 'existingClientBase', 'currentDevelopmentCapabilities', 'preferredCollaborationModel', 'typicalProjectRequirements', 'expectedProjectOpportunities', 'additionalRequirements'],
  'technology-cloud': ['technicalExpertise', 'technologyStack', 'existingPlatforms', 'integrationRequirements', 'cloudExperience', 'preferredTechnicalCollaboration', 'additionalTechnicalInformation'],
  'regional-reseller': ['targetRegion', 'salesDistributionExperience', 'targetIndustries', 'existingBusinessNetwork', 'servicesOfInterest', 'regionalBusinessOpportunities', 'additionalDistributionRequirements'],
};
function reply(status: number, result: Record<string, unknown>) {
  return NextResponse.json(result, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
function sameHex(a: string, b: string) {
  if (!/^[a-f\d]{64}$/i.test(a) || !/^[a-f\d]{64}$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}
function safeText(value: unknown, max: number) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function validUrl(value: unknown) {
  if (!value) return true;
  try { return ['https:', 'http:'].includes(new URL(String(value)).protocol) && String(value).length <= 500; }
  catch { return false; }
}
function badRequest(message = 'Application data is incomplete or invalid.') { return reply(400, { error: message }); }

export async function POST(request: NextRequest) {
  const secret = process.env.PARTNERSHIP_CRM_INTEGRATION_SECRET || '';
  if (process.env.NODE_ENV !== 'development' || process.env.PARTNERSHIP_DB_NAME !== 'techsolutionor_partnership_dev' ||
      process.env.PARTNERSHIP_CRM_INTEGRATION_ENABLED !== 'true' || !/^[a-f\d]{64}$/i.test(secret)) {
    return reply(503, { error: 'Application intake is not configured.' });
  }
  const key = Buffer.from(secret, 'hex');
  const clientKey = createHash('sha256').update(key).digest('hex');
  try {
    if (request.headers.get('content-type') !== 'application/octet-stream' || !request.body) return badRequest();
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        return reply(413, { error: 'Request exceeds the accepted size.' });
      }
      chunks.push(value);
    }
    const raw = Buffer.concat(chunks);
    const time = request.headers.get('x-partnership-timestamp') || '';
    const nonce = request.headers.get('x-partnership-nonce') || '';
    const signature = request.headers.get('x-partnership-signature') || '';
    if (!/^\d{13}$/.test(time) || !/^[a-f\d]{48}$/i.test(nonce) || Math.abs(Date.now() - Number(time)) > 300_000) {
      return reply(401, { error: 'Integration authentication failed.' });
    }
    const expected = createHmac('sha256', key).update(time + '.' + nonce + '.').update(raw).digest('hex');
    if (!sameHex(signature, expected)) return reply(401, { error: 'Integration authentication failed.' });
    let input: Record<string, any>;
    try {
      const wireKey = createHmac('sha256', key).update('partnership-wire-v1').digest();
      const decoder = createDecipheriv('aes-256-gcm', wireKey, raw.subarray(0, 12));
      decoder.setAuthTag(raw.subarray(12, 28));
      input = JSON.parse(Buffer.concat([decoder.update(raw.subarray(28)), decoder.final()]).toString('utf8'));
    } catch { return badRequest(); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return badRequest();
    const sourceId = safeText(input.sourceApplicationId, 40);
    const reference = safeText(input.applicationReference, 64);
    const type = input.applicantType;
    const categoryId = safeText(input.categoryId, 40);
    const category = PARTNERSHIP_CATEGORY_BY_ID[categoryId as keyof typeof PARTNERSHIP_CATEGORY_BY_ID];
    const email = safeText(input.email, 254).toLowerCase();
    const fullName = safeText(input.fullName, 120);
    const phone = safeText(input.phone, 60);
    const country = safeText(input.country, 100);
    const submittedAt = new Date(input.submittedAt);
    const bank = input.bankDetails && typeof input.bankDetails === 'object' && !Array.isArray(input.bankDetails) ? input.bankDetails : {};
    const ack = input.acknowledgements && typeof input.acknowledgements === 'object' ? input.acknowledgements : {};
    const signatureInfo = input.electronicSignature && typeof input.electronicSignature === 'object' ? input.electronicSignature : {};
    const profileKey = type === 'company' ? 'companyProfile' : 'individualProfile';
    if (!/^[a-f\d]{24}$/i.test(sourceId) || reference !== 'TSW-' + sourceId.toUpperCase() || !isApplicantType(type) || !isPartnershipCategory(categoryId) || !category || input.partnerModel !== category.model || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || fullName.length < 2 || phone.length < 5 || !country || !Number.isFinite(submittedAt.getTime()) || submittedAt.getTime() > Date.now() + 300_000 || input.emailVerified !== true || !validUrl(input.website) || typeof input.companyName !== 'string' && type === 'company' || (type === 'company' && (!safeText(input.companyName, 180) || !safeText(input.jobTitle, 120))) || (type === 'individual' && input.companyName) || ![ack.acceptsTerms, ack.confirmsAuthority, ack.acceptsPrivacy].every((value) => value === true) || signatureInfo.method !== 'drawn-signature' || typeof signatureInfo.imageDataUrl !== 'string' || signatureInfo.imageDataUrl.length > 400_000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(signatureInfo.imageDataUrl) || !input.categoryData || typeof input.categoryData !== 'object' || Array.isArray(input.categoryData) || !input[profileKey] || typeof input[profileKey] !== 'object' || Array.isArray(input[profileKey]) || !bank.bankName || !bank.accountHolder || !bank.accountNumber || !bank.currency) {
      return badRequest();
    }
    const allowed = new Set(categoryFields[categoryId]);
    if (Object.entries(input.categoryData as Record<string, unknown>).some(([field, value]) => !allowed.has(field) || typeof value !== 'string' || value.length > 1600)) return badRequest();
    if (typeof bank.iban === 'string' && bank.iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(bank.iban)) return badRequest();
    if (typeof bank.swift === 'string' && bank.swift && !/^[A-Z0-9]{8}(?:[A-Z0-9]{3})?$/.test(bank.swift)) return badRequest();
    function receipt(id: unknown, duplicate: boolean) {
      const crmApplicationId = String(id);
      const receipt = createHmac('sha256', key).update('ack.' + nonce + '.' + reference + '.' + crmApplicationId).digest('hex');
      return reply(duplicate ? 200 : 201, { ok: true, duplicate, applicationReference: reference, crmApplicationId, receipt });
    }
    const db = await getDb();
    const apps = db.collection('partner_applications');
    const source = { sourceSystem: 'techsolutionor-website', sourceApplicationId: sourceId };
    const now = new Date();
    const rateLimits = db.collection<{ _id: string; windowAt: Date; count: number }>('partnership_integration_rate_limits');
    const expired = { $lte: [{ $ifNull: ['$windowAt', new Date(0)] }, new Date(now.getTime() - WINDOW)] };
    const hits = await rateLimits.findOneAndUpdate({ _id: clientKey }, [
      { $set: {
        windowAt: { $cond: [expired, now, '$windowAt'] },
        count: { $cond: [expired, 1, { $add: ['$count', 1] }] },
      } },
    ], { upsert: true, returnDocument: 'after' });
    if (!hits || hits.count > 60) return reply(429, { error: 'Integration request rate is limited.' });
    const nonces = db.collection<{ _id: string; createdAt: Date; expiresAt: Date }>('partnership_integration_nonces');
    try { await nonces.insertOne({ _id: nonce, createdAt: now, expiresAt: new Date(now.getTime() + 10 * 60_000) }); }
    catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return reply(409, { error: 'Signed request was already processed.' });
      throw error;
    }
    const existing = await apps.findOne(source, { projection: { _id: 1 } });
    if (existing) return receipt(existing._id, true);
    const crmDoc = {
      applicationReference: reference, sourceSystem: 'techsolutionor-website', sourceApplicationId: sourceId,
      applicantType: type, partnershipCategory: categoryId, categoryId, partnerModel: category.model,
      applicantName: fullName, fullName, email, phone, country, emailVerified: true,
      emailVerifiedAt: safeText(input.emailVerifiedAt, 60), ...(type === 'company' ? {
        companyName: safeText(input.companyName, 180), jobTitle: safeText(input.jobTitle, 120), website: safeText(input.website, 500),
        companyProfile: input.companyProfile,
      } : { individualProfile: input.individualProfile }),
      categoryData: input.categoryData, bankDetails: {
        bankName: safeText(bank.bankName, 150), accountHolder: safeText(bank.accountHolder, 180),
        accountNumber: safeText(bank.accountNumber, 64), iban: safeText(bank.iban, 64), swift: safeText(bank.swift, 20),
        bankCountry: safeText(bank.bankCountry, 100), currency: safeText(bank.currency, 8).toUpperCase(),
      },
      payoutInformation: { method: 'bank transfer', bankName: safeText(bank.bankName, 150), accountName: safeText(bank.accountHolder, 180), accountNumber: safeText(bank.accountNumber, 64), iban: safeText(bank.iban, 64), swift: safeText(bank.swift, 20), country: safeText(bank.bankCountry, 100), currency: safeText(bank.currency, 8).toUpperCase() },
      acknowledgements: { acceptsTerms: true, confirmsAuthority: true, acceptsPrivacy: true },
      agreementAccepted: true, agreementAcknowledgements: { terms: true, authority: true, privacy: true },
      electronicSignature: { imageDataUrl: signatureInfo.imageDataUrl, method: 'drawn-signature', signedAt: safeText(signatureInfo.signedAt, 60) },
      signatureName: fullName, signatureDate: safeText(signatureInfo.signedAt, 60),
      status: 'pending_review', createdAt: submittedAt, updatedAt: now,
      crmIntegration: { managed: true, sourceSystem: 'techsolutionor-website', receivedAt: now },
    };
    try {
      const inserted = await apps.insertOne(crmDoc);
      await db.collection('partnership_audit_events').insertOne({ action: 'website_application_received', actorId: null, target: reference, details: { sourceSystem: 'techsolutionor-website', applicantType: type, category: categoryId, status: 'pending_review' }, ipAddress: null, createdAt: now });
      return receipt(inserted.insertedId, false);
    } catch (error) {
      const duplicate = await apps.findOne(source, { projection: { _id: 1 } });
      if (duplicate) return receipt(duplicate._id, true);
      return reply(503, { error: 'Application receipt could not be confirmed.' });
    }
  } catch {
    return reply(503, { error: 'Application intake is temporarily unavailable.' });
  }
}
