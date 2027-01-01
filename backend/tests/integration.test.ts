import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createCipheriv, createHmac, randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { setDatabaseOverride } from '../src/config/database.js';
import { MockDb } from './mock-db.js';
import './setup.js';

const SECRET_HEX = process.env.PARTNERSHIP_CRM_INTEGRATION_SECRET as string;
const key = Buffer.from(SECRET_HEX, 'hex');
const wireKey = createHmac('sha256', key).update('partnership-wire-v1').digest();

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

type CatId = 'agents-and-companies' | 'software-builders' | 'product-api-integration' | 'agency-partnerships';
type ApplicantType = 'individual' | 'company';

const CATEGORY_FIELDS: Record<CatId, string[]> = {
  'agents-and-companies': ['businessDevelopmentExperience', 'existingClientNetwork', 'targetIndustries', 'targetMarkets', 'servicesOfInterest', 'expectedReferralOpportunities', 'additionalInformation'],
  'software-builders': ['technicalExpertise', 'technologyStack', 'developmentTeamSize', 'existingProducts', 'collaborationAreas', 'preferredEngineeringModel', 'additionalEngineeringInformation'],
  'product-api-integration': ['productOrPlatform', 'technicalExpertise', 'technologyStack', 'existingPlatforms', 'integrationRequirements', 'apiDocumentationUrl', 'preferredTechnicalCollaboration', 'additionalTechnicalInformation'],
  'agency-partnerships': ['servicesRequired', 'existingClientBase', 'currentDevelopmentCapabilities', 'preferredCollaborationModel', 'typicalProjectRequirements', 'expectedProjectOpportunities', 'additionalRequirements'],
};
const CATEGORY_MODEL: Record<CatId, string> = {
  'agents-and-companies': 'Agents & Companies',
  'software-builders': 'Software Builders',
  'product-api-integration': 'Product & API Integration Partners',
  'agency-partnerships': 'Agency Partnerships',
};

function freshNonce(): string {
  return randomBytes(24).toString('hex'); // 48 hex chars
}

function buildPayload(overrides: {
  applicantType?: ApplicantType;
  categoryId?: CatId;
  sourceApplicationId?: string;
  fullName?: string;
  email?: string;
  companyName?: string;
  jobTitle?: string;
  tamperSignature?: boolean;
  expiredTimestamp?: boolean;
  replay?: boolean;
} = {}): { payload: Record<string, any>; timestamp: string; nonce: string; signature: string; raw: Buffer } {
  const applicantType = overrides.applicantType ?? 'company';
  const categoryId = overrides.categoryId ?? 'product-api-integration';
  const sourceApplicationId = overrides.sourceApplicationId ?? randomBytes(12).toString('hex');
  const applicationReference = 'TSW-' + sourceApplicationId.toUpperCase();
  const submittedAt = new Date().toISOString();

  const companyProfile = { industry: 'Technology', companySize: '11-50', legalStructure: 'Ltd' };
  const individualProfile = { occupation: 'Consultant', experience: '5 years' };
  const categoryData: Record<string, string> = {};
  for (const field of CATEGORY_FIELDS[categoryId]) categoryData[field] = 'x';

  const payload: Record<string, any> = {
    sourceApplicationId,
    applicationReference,
    applicantType,
    categoryId,
    partnerModel: CATEGORY_MODEL[categoryId],
    fullName: overrides.fullName ?? 'Test Applicant',
    email: overrides.email ?? 'applicant@example.test',
    phone: '+92 300 0000000',
    country: 'Pakistan',
    submittedAt,
    emailVerified: true,
    emailVerifiedAt: submittedAt,
    website: 'https://example.test',
    ...(applicantType === 'company' ? {
      companyName: overrides.companyName ?? 'Acme Tech Ltd',
      jobTitle: overrides.jobTitle ?? 'Director',
      companyProfile,
    } : { individualProfile }),
    acknowledgements: { acceptsTerms: true, confirmsAuthority: true, acceptsPrivacy: true },
    electronicSignature: { method: 'drawn-signature', imageDataUrl: PNG, signedAt: submittedAt },
    categoryData,
    bankDetails: { bankName: 'Test Bank', accountHolder: 'Test Applicant', accountNumber: 'PK00TEST1234567890', currency: 'PKR' },
  };

  // Encrypt: iv(12) + tag(16) + ciphertext
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', wireKey, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const raw = Buffer.concat([iv, tag, ciphertext]);

  const timestamp = overrides.expiredTimestamp ? String(Date.now() - 600_001) : String(Date.now());
  const nonce = freshNonce();
  const signature = overrides.tamperSignature
    ? '0'.repeat(64)
    : createHmac('sha256', key).update(timestamp + '.' + nonce + '.').update(raw).digest('hex');

  return { payload, timestamp, nonce, signature, raw };
}

function expectedReceipt(nonce: string, ref: string, crmId: string): string {
  return createHmac('sha256', key).update('ack.' + nonce + '.' + ref + '.' + crmId).digest('hex');
}

let app: ReturnType<typeof createApp>;
const db = new MockDb();

async function post(signed: ReturnType<typeof buildPayload>, agent = request(app)) {
  return agent
    .post('/api/integrations/partnership/applications')
    .set('content-type', 'application/octet-stream')
    .set('x-partnership-timestamp', signed.timestamp)
    .set('x-partnership-nonce', signed.nonce)
    .set('x-partnership-signature', signed.signature)
    .send(signed.raw);
}

beforeAll(async () => {
  app = createApp();
  setDatabaseOverride(db as unknown as any);
  await db.collection('partner_applications').createIndex(
    { sourceSystem: 1, sourceApplicationId: 1 },
    { unique: true, name: 'uniq_source' },
  );
  await db.collection('partnership_integration_nonces').createIndex({ _id: 1 }, { unique: true });
});

beforeEach(() => {
  db.collection('partner_applications').docs.length = 0;
  db.collection('partnership_integration_nonces').docs.length = 0;
  db.collection('partnership_integration_rate_limits').docs.length = 0;
  db.collection('partnership_audit_events').docs.length = 0;
});

describe('Website-to-CRM integration (mock DB, isolated)', () => {
  it('accepts valid Individual application delivery', async () => {
    const signed = buildPayload({ applicantType: 'individual' });
    const res = await post(signed);
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.duplicate).toBe(false);
    expect(res.body.applicationReference).toBe(signed.payload.applicationReference);
    expect(res.body.receipt).toBe(expectedReceipt(signed.nonce, signed.payload.applicationReference, res.body.crmApplicationId));
    expect(db.collection('partner_applications').docs).toHaveLength(1);
    expect(db.collection('partner_applications').docs[0].status).toBe('pending_review');
    expect(db.collection('partner_applications').docs[0].applicantType).toBe('individual');
  });

  it('accepts valid Company application delivery', async () => {
    const signed = buildPayload({ applicantType: 'company' });
    const res = await post(signed);
    expect(res.status).toBe(201);
    expect(res.body.duplicate).toBe(false);
    const doc = db.collection('partner_applications').docs[0];
    expect(doc.applicantType).toBe('company');
    expect(doc.companyName).toBe('Acme Tech Ltd');
    expect(doc.crmIntegration).toBeDefined();
  });

  it('accepts all four partnership categories', async () => {
    for (const categoryId of Object.keys(CATEGORY_FIELDS) as CatId[]) {
      beforeEach_clear();
      const signed = buildPayload({ categoryId, applicantType: 'company' });
      const res = await post(signed);
      expect(res.status, categoryId).toBe(201);
    }
    function beforeEach_clear() {
      // mimic beforeEach clearing between categories (vitest beforeEach already ran)
      db.collection('partner_applications').docs.length = 0;
      db.collection('partnership_integration_nonces').docs.length = 0;
      db.collection('partnership_integration_rate_limits').docs.length = 0;
    }
  });

  it('rejects invalid signature', async () => {
    const signed = buildPayload({ tamperSignature: true });
    const res = await post(signed);
    expect(res.status).toBe(401);
    expect(res.body.error).toContain('authentication failed');
    expect(db.collection('partner_applications').docs).toHaveLength(0);
  });

  it('rejects invalid encrypted payload', async () => {
    const timestamp = String(Date.now());
    const nonce = freshNonce();
    const garbage = Buffer.from('not-an-encrypted-payload');
    const signature = createHmac('sha256', key).update(timestamp + '.' + nonce + '.').update(garbage).digest('hex');
    const res = await request(app)
      .post('/api/integrations/partnership/applications')
      .set('content-type', 'application/octet-stream')
      .set('x-partnership-timestamp', timestamp)
      .set('x-partnership-nonce', nonce)
      .set('x-partnership-signature', signature)
      .send(garbage);
    expect(res.status).toBe(400);
    expect(db.collection('partner_applications').docs).toHaveLength(0);
  });

  it('rejects expired timestamp', async () => {
    const signed = buildPayload({ expiredTimestamp: true });
    const res = await post(signed);
    expect(res.status).toBe(401);
    expect(db.collection('partner_applications').docs).toHaveLength(0);
  });

  it('rejects replay attack (same nonce)', async () => {
    const signed = buildPayload();
    const first = await post(signed);
    expect(first.status).toBe(201);
    const replay = await post(signed);
    expect(replay.status).toBe(409);
    expect(db.collection('partner_applications').docs).toHaveLength(1);
  });

  it('prevents duplicate application (idempotent redelivery)', async () => {
    const sourceApplicationId = randomBytes(12).toString('hex');
    const first = buildPayload({ sourceApplicationId });
    const res1 = await post(first);
    expect(res1.status).toBe(201);
    const second = buildPayload({ sourceApplicationId });
    const res2 = await post(second);
    expect(res2.status).toBe(200);
    expect(res2.body.duplicate).toBe(true);
    expect(res2.body.applicationReference).toBe(res1.body.applicationReference);
    expect(res2.body.crmApplicationId).toBe(res1.body.crmApplicationId);
    expect(db.collection('partner_applications').docs).toHaveLength(1);
  });

  it('issues verifiable signed delivery receipt', async () => {
    const signed = buildPayload();
    const res = await post(signed);
    expect(res.status).toBe(201);
    expect(res.body.receipt).toBe(expectedReceipt(signed.nonce, signed.payload.applicationReference, res.body.crmApplicationId));
  });

  it('rejects unauthorized request (no signature headers)', async () => {
    const signed = buildPayload();
    const res = await request(app)
      .post('/api/integrations/partnership/applications')
      .set('content-type', 'application/octet-stream')
      .send(signed.raw);
    expect(res.status).toBe(401);
    expect(db.collection('partner_applications').docs).toHaveLength(0);
  });

  it('does not automatically create partner accounts (manual onboarding preserved)', async () => {
    const signed = buildPayload();
    const res = await post(signed);
    expect(res.status).toBe(201);
    expect(db.collection('partner_accounts').docs).toHaveLength(0);
    expect(db.collection('partner_sessions').docs).toHaveLength(0);
    expect(db.collection('partner_applications').docs[0].status).toBe('pending_review');
  });

  it('makes the delivered application visible to CRM dashboards (admin query contract)', async () => {
    const signed = buildPayload({ applicantType: 'individual' });
    const res = await post(signed);
    expect(res.status).toBe(201);
    const visible = db.collection('partner_applications').docs.find((d) => d.applicationReference === res.body.applicationReference);
    expect(visible).toBeDefined();
    expect(visible!.status).toBe('pending_review');
    expect(visible!.applicantType).toBe('individual');
    expect(visible!.crmIntegration).toBeDefined();
    expect(visible!.sourceSystem).toBe('techsolutionor-website');
  });

  it('accepts a realistic website submission with empty optional bank fields and omitted category fields', async () => {
    const sourceApplicationId = randomBytes(12).toString('hex');
    const submittedAt = new Date().toISOString();
    const payload = {
      sourceApplicationId,
      applicationReference: 'TSW-' + sourceApplicationId.toUpperCase(),
      applicantType: 'company',
      categoryId: 'agents-and-companies',
      partnerModel: 'Agents & Companies',
      fullName: 'Website Applicant',
      email: 'website.applicant@example.test',
      phone: '+92 300 0000000',
      country: 'Pakistan',
      submittedAt,
      emailVerified: true,
      emailVerifiedAt: submittedAt,
      website: '',
      companyName: 'Website Applicant Ltd',
      jobTitle: 'Owner',
      companyProfile: { companySize: '11\u201350 people', registrationNumber: '', businessAddress: '' },
      acknowledgements: { acceptsTerms: true, confirmsAuthority: true, acceptsPrivacy: true },
      electronicSignature: { method: 'drawn-signature', imageDataUrl: PNG, signedAt: submittedAt },
      categoryData: { existingClientNetwork: 'Regional agencies' },
      bankDetails: { bankName: 'Test Bank', accountHolder: 'Website Applicant', accountNumber: '0011223344', iban: '', swift: '', bankCountry: 'Pakistan', currency: 'PKR' },
    };
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', wireKey, iv);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
    const raw = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    const timestamp = String(Date.now());
    const nonce = freshNonce();
    const signature = createHmac('sha256', key).update(timestamp + '.' + nonce + '.').update(raw).digest('hex');
    const res = await request(app)
      .post('/api/integrations/partnership/applications')
      .set('content-type', 'application/octet-stream')
      .set('x-partnership-timestamp', timestamp)
      .set('x-partnership-nonce', nonce)
      .set('x-partnership-signature', signature)
      .send(raw);
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(db.collection('partner_applications').docs).toHaveLength(1);
    const doc = db.collection('partner_applications').docs[0];
    expect(doc.applicationReference).toBe(payload.applicationReference);
    expect(doc.bankDetails.iban).toBe('');
    expect(doc.categoryData).toEqual({ existingClientNetwork: 'Regional agencies' });
  });
  it('accepts the upgraded Agents & Companies payload and rejects unknown category fields', async () => {
    const makePayload = (categoryData: Record<string, string>, applicantType: 'individual' | 'company') => {
      const sourceApplicationId = randomBytes(12).toString('hex');
      const submittedAt = new Date().toISOString();
      return {
        sourceApplicationId,
        applicationReference: 'TSW-' + sourceApplicationId.toUpperCase(),
        applicantType,
        categoryId: 'agents-and-companies',
        partnerModel: 'Agents & Companies',
        fullName: 'Agent Applicant',
        email: 'agent.applicant@example.test',
        phone: '+92 300 0000000',
        country: 'Pakistan',
        submittedAt,
        emailVerified: true,
        emailVerifiedAt: submittedAt,
        website: applicantType === 'company' ? 'https://agent.example.test' : '',
        ...(applicantType === 'company'
          ? { companyName: 'Agent Partners Ltd', jobTitle: 'Director', companyProfile: { city: 'Karachi', businessType: 'Agency', companySize: '11-50 people', representativeName: 'Agent Applicant', representativeDesignation: 'Director', yearEstablished: '2018' } }
          : { individualProfile: { city: 'Karachi', occupation: 'Sales consultant', professionalProfile: 'https://www.linkedin.com/in/agent', preferredBusinessMarket: 'Retail & E-commerce' } }),
        acknowledgements: { acceptsTerms: true, confirmsAuthority: true, acceptsPrivacy: true },
        electronicSignature: { method: 'drawn-signature', imageDataUrl: PNG, signedAt: submittedAt },
        categoryData,
        bankDetails: { bankName: 'Test Bank', accountHolder: 'Agent Applicant', accountNumber: '0011223344', iban: '', swift: '', bankCountry: 'Pakistan', currency: 'PKR' },
      };
    };
    const postPayload = async (payload: Record<string, unknown>) => {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', wireKey, iv);
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
      const raw = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
      const timestamp = String(Date.now());
      const nonce = freshNonce();
      const signature = createHmac('sha256', key).update(timestamp + '.' + nonce + '.').update(raw).digest('hex');
      return request(app)
        .post('/api/integrations/partnership/applications')
        .set('content-type', 'application/octet-stream')
        .set('x-partnership-timestamp', timestamp)
        .set('x-partnership-nonce', nonce)
        .set('x-partnership-signature', signature)
        .send(raw);
    };

    const upgraded = makePayload({
      city: 'Karachi', stateRegion: 'Sindh', occupation: 'Sales consultant', profileUrl: 'https://www.linkedin.com/in/agent',
      motivation: 'My client network needs reliable technology delivery.',
      professionalBackground: 'Ten years of B2B technology sales across Pakistan.',
      servicesOfInterest: 'Web Development, Lead Generation',
      targetIndustries: 'Retail & E-commerce, Healthcare',
      geographicRegions: 'Pakistan, Middle East',
      acquisitionMethods: 'Direct outreach, Referrals from existing clients',
      expectedMonthlyReferrals: '3-5', expectedAnnualClients: '6-15',
      referralModel: 'Direct client referrals', crmTools: 'HubSpot',
      managesSalesReps: 'Yes', representativeCount: '4',
      hasSubAgentNetwork: 'No', interestedInSubAgentNetwork: 'Not sure yet',
      reference1Name: 'Ali Raza', reference1Company: 'Raza Traders', reference1Contact: 'ali@raza.example.test',
      clientReferences: 'Retail client project 2023',
    }, 'individual');
    const upgradedRes = await postPayload(upgraded);
    expect(upgradedRes.status).toBe(201);
    expect(db.collection('partner_applications').docs).toHaveLength(1);
    expect(db.collection('partner_applications').docs[0].categoryData.servicesOfInterest).toBe('Web Development, Lead Generation');
    expect(db.collection('partner_applications').docs[0].categoryData.reference1Name).toBe('Ali Raza');

    db.collection('partner_applications').docs.length = 0;
    db.collection('partnership_integration_nonces').docs.length = 0;
    db.collection('partnership_integration_rate_limits').docs.length = 0;

    const legacy = makePayload({
      businessDevelopmentExperience: 'Legacy value',
      existingClientNetwork: 'Regional agencies',
      targetIndustries: 'Retail',
      targetMarkets: 'Pakistan',
      servicesOfInterest: 'Web Development',
      expectedReferralOpportunities: '2-3',
      additionalInformation: 'Legacy note',
    }, 'company');
    const legacyRes = await postPayload(legacy);
    expect(legacyRes.status).toBe(201);

    db.collection('partner_applications').docs.length = 0;
    db.collection('partnership_integration_nonces').docs.length = 0;
    db.collection('partnership_integration_rate_limits').docs.length = 0;

    const unexpected = makePayload({ motivation: 'x', unknownField: 'should be rejected' }, 'individual');
    const unexpectedRes = await postPayload(unexpected);
    expect(unexpectedRes.status).toBe(400);
  });

  it('writes audit event for successful delivery', async () => {
    const signed = buildPayload();
    const res = await post(signed);
    expect(res.status).toBe(201);
    const audits = db.collection('partnership_audit_events').docs;
    expect(audits).toHaveLength(1);
    expect(audits[0].action).toBe('website_application_received');
  });
});
