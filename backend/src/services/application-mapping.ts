import type { Db } from 'mongodb';
import { ALL_PARTNERSHIP_CATEGORIES, type AnyPartnershipCategoryId } from './partnership-categories.js';
export type ApplicationStatus = 'pending_review' | 'approved' | 'rejected' | 'more_information';

export function normalizeApplicationStatus(value: unknown): 'pending_review' | 'approved' | 'rejected' | 'more_information' {
  const status = String(value ?? '').trim().toLowerCase().replace(/[ -]+/g, '_');
  if (['approved', 'accepted'].includes(status)) return 'approved';
  if (['rejected', 'declined'].includes(status)) return 'rejected';
  if (['more_information', 'information_requested', 'needs_information'].includes(status)) return 'more_information';
  return 'pending_review';
}

function read(value: Record<string, unknown>, ...paths: string[]): unknown {
  for (const path of paths) {
    let current: unknown = value;
    for (const key of path.split('.')) current = current && typeof current === 'object' ? (current as Record<string, unknown>)[key] : undefined;
    if (current !== undefined && current !== null && current !== '') return current;
  }
  return undefined;
}

function text(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function object(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }

export function mapApplication(doc: Record<string, unknown>) {
  const company = text(read(doc, 'companyName', 'businessName', 'company.name', 'organizationName'));
  const first = text(read(doc, 'firstName', 'contact.firstName'));
  const last = text(read(doc, 'lastName', 'contact.lastName'));
  const applicantName = text(read(doc, 'applicantName', 'fullName', 'contactName', 'name')) || [first, last].filter(Boolean).join(' ') || company || 'Unnamed applicant';
  const categoryRaw = text(read(doc, 'partnershipCategory', 'categoryId', 'partnerModel', 'partnershipType', 'category', 'partnership.category'));
  const category = ALL_PARTNERSHIP_CATEGORIES.find((entry) => entry.id === categoryRaw || entry.title.toLowerCase() === categoryRaw.toLowerCase() || entry.model.toLowerCase() === categoryRaw.toLowerCase());
  const payout = object(read(doc, 'payoutInformation', 'payout', 'paymentDetails'));
  const payoutAccount = text(payout.accountNumber || payout.iban || payout.account || read(doc, 'payoutAccount', 'bankAccount'));
  const payoutInfo = Object.keys(payout).length ? {
    method: text(payout.method || payout.type),
    accountName: text(payout.accountName || payout.beneficiaryName),
    bankName: text(payout.bankName || payout.bank),
    accountReference: payoutAccount ? '•'.repeat(Math.max(0, Math.min(8, payoutAccount.length - 4))) + payoutAccount.slice(-4) : '',
    country: text(payout.country),
  } : undefined;
  const id = String(doc._id);
  const rawType = text(read(doc, 'applicantType', 'applicant.type', 'entityType')).toLowerCase();
  const applicantType = rawType === 'company' || Boolean(company) ? 'company' : 'individual';
  const submittedAt = read(doc, 'createdAt', 'submittedAt', 'applicationDate');
  return {
    id,
    reference: text(read(doc, 'applicationReference', 'reference', 'applicationId')) || id.slice(-8).toUpperCase(),
    applicationReference: text(read(doc, 'applicationReference', 'reference', 'applicationId')) || id.slice(-8).toUpperCase(),
    applicantName,
    companyName: company,
    applicantType,
    email: text(read(doc, 'email', 'contact.email', 'primaryEmail')),
    phone: text(read(doc, 'phone', 'phoneNumber', 'contact.phone')),
    category: category?.id || categoryRaw,
    categoryLabel: category?.title || categoryRaw || 'Not specified',
    status: normalizeApplicationStatus(read(doc, 'status', 'applicationStatus')),
    statusLabel: normalizeApplicationStatus(read(doc, 'status', 'applicationStatus')).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace('Pending Review', 'Pending review').replace('More Information', 'More information'),
    submittedAt: submittedAt instanceof Date ? submittedAt.toISOString() : submittedAt ? new Date(String(submittedAt)).toISOString() : null,
    country: text(read(doc, 'country', 'address.country', 'companyCountry')),
    website: text(read(doc, 'website', 'companyWebsite', 'company.website')),
    address: text(read(doc, 'address.full', 'address', 'companyAddress')),
    businessDescription: text(read(doc, 'businessDescription', 'companyDescription', 'description', 'partnershipDetails.businessDescription')),
    partnerExperience: text(read(doc, 'partnerExperience', 'experience', 'partnershipDetails.experience')),
    expectedVolume: text(read(doc, 'expectedVolume', 'monthlyVolume', 'partnershipDetails.expectedVolume')),
    individualProfile: object(read(doc, 'individualProfile')),
    // Agents & Companies: normalised view of the upgraded application fields.
    // Historical records may not have these keys, so every value falls back to ''.
    agentProfile: (() => {
      const data = object(read(doc, 'categoryData'));
      const get = (key: string) => text(data[key]);
      const references = [
        { name: get('reference1Name'), company: get('reference1Company'), contact: get('reference1Contact') },
        { name: get('reference2Name'), company: get('reference2Company'), contact: get('reference2Contact') },
        { name: get('reference3Name'), company: get('reference3Company'), contact: get('reference3Contact') },
      ].filter((reference) => reference.name || reference.company || reference.contact);
      return {
        city: get('city'),
        stateRegion: get('stateRegion'),
        businessAddress: get('businessAddress'),
        occupation: get('occupation'),
        profileUrl: get('profileUrl'),
        companyName: get('companyName'),
        businessType: get('businessType'),
        companySize: get('companySize'),
        representativeName: get('representativeName'),
        representativeDesignation: get('representativeDesignation'),
        website: get('website'),
        yearEstablished: get('yearEstablished'),
        registrationNumber: get('registrationNumber'),
        motivation: get('motivation'),
        professionalBackground: get('professionalBackground'),
        salesExperience: get('salesExperience'),
        referralExperience: get('referralExperience'),
        currentIndustry: get('currentIndustry'),
        clientNetwork: get('clientNetwork'),
        previousPartnerships: get('previousPartnerships'),
        technologySalesExperience: get('technologySalesExperience'),
        portfolioUrl: get('portfolioUrl'),
        servicesOfInterest: get('servicesOfInterest'),
        targetIndustries: get('targetIndustries'),
        geographicRegions: get('geographicRegions'),
        expectedMonthlyReferrals: get('expectedMonthlyReferrals'),
        expectedAnnualClients: get('expectedAnnualClients'),
        acquisitionMethods: get('acquisitionMethods'),
        marketingChannels: get('marketingChannels'),
        crmTools: get('crmTools'),
        referralModel: get('referralModel'),
        additionalBusinessPlans: get('additionalBusinessPlans'),
        managesSalesReps: get('managesSalesReps'),
        representativeCount: get('representativeCount'),
        hasSubAgentNetwork: get('hasSubAgentNetwork'),
        subAgentCount: get('subAgentCount'),
        interestedInSubAgentNetwork: get('interestedInSubAgentNetwork'),
        references,
        clientReferences: get('clientReferences'),
      };
    })(),
    companyProfile: object(read(doc, 'companyProfile')),
    categoryData: object(read(doc, 'categoryData')),
    emailVerified: Boolean(read(doc, 'emailVerified')),
    emailVerifiedAt: text(read(doc, 'emailVerifiedAt')),
    bankDetails: (() => {
      const bank = object(read(doc, 'bankDetails'));
      const accountNumber = text(bank.accountNumber);
      const iban = text(bank.iban);
      const swift = text(bank.swift);
      return Object.keys(bank).length ? {
        bankName: text(bank.bankName), accountHolder: text(bank.accountHolder),
        accountReference: accountNumber ? `••••${accountNumber.slice(-4)}` : '',
        ibanReference: iban ? `••••${iban.slice(-4)}` : '',
        swiftReference: swift ? `••••${swift.slice(-4)}` : '',
        bankCountry: text(bank.bankCountry), currency: text(bank.currency),
      } : undefined;
    })(),
    electronicSignature: (() => {
      const signature = object(read(doc, 'electronicSignature'));
      return typeof signature.imageDataUrl === 'string' && signature.imageDataUrl.startsWith('data:image/png;base64,')
        ? { imageDataUrl: signature.imageDataUrl, method: text(signature.method), signedAt: text(signature.signedAt) }
        : undefined;
    })(),
    sourceSystem: text(read(doc, 'sourceSystem')),
    payoutInfo,
    agreementAccepted: Boolean(read(doc, 'agreementAccepted', 'termsAccepted', 'agreement.accepted')),
    signatureName: text(read(doc, 'signatureName', 'signature.name', 'signedBy')),
    signatureDate: text(read(doc, 'signatureDate', 'signature.date', 'signedAt')),
    rejectionReason: text(doc.rejectionReason),
    internalNotes: text(doc.internalNotes),
  };
}

export function escapeRegex(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
export type { AnyPartnershipCategoryId };
