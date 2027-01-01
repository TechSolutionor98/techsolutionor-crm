export const PARTNERSHIP_CATEGORIES = [
  { id: 'agents-and-companies', model: 'Agents & Companies', title: 'Agents & Companies' },
  { id: 'software-builders', model: 'Software Builders', title: 'Software Builders' },
  { id: 'product-api-integration', model: 'Product & API Integration Partners', title: 'Product & API Integration Partners' },
  { id: 'agency-partnerships', model: 'Agency Partnerships', title: 'Agency Partnerships' },
] as const;

export type PartnershipCategoryId = typeof PARTNERSHIP_CATEGORIES[number]['id'];
export const APPLICANT_TYPES = ['individual', 'company'] as const;
export type ApplicantType = typeof APPLICANT_TYPES[number];

export const PARTNERSHIP_CATEGORY_BY_ID = Object.fromEntries(
  PARTNERSHIP_CATEGORIES.map((category) => [category.id, category]),
) as Record<PartnershipCategoryId, typeof PARTNERSHIP_CATEGORIES[number]>;

// Legacy categories remain readable so historical records are never remapped or lost.
export const LEGACY_PARTNERSHIP_CATEGORIES = [
  { id: 'agency-referral', model: 'Agency & Referral Partner', title: 'Agency & Referral Partner' },
  { id: 'white-label', model: 'White-Label Co-Engineering', title: 'White-Label Co-Engineering' },
  { id: 'technology-cloud', model: 'Technology & Cloud Integration', title: 'Technology & Cloud Integration' },
  { id: 'regional-reseller', model: 'Regional Reseller & Channel Partner', title: 'Regional Reseller & Channel Partner' },
] as const;

export type LegacyPartnershipCategoryId = typeof LEGACY_PARTNERSHIP_CATEGORIES[number]['id'];
export type AnyPartnershipCategoryId = PartnershipCategoryId | LegacyPartnershipCategoryId;

export const LEGACY_PARTNERSHIP_CATEGORY_BY_ID = Object.fromEntries(
  LEGACY_PARTNERSHIP_CATEGORIES.map((category) => [category.id, category]),
) as Record<LegacyPartnershipCategoryId, typeof LEGACY_PARTNERSHIP_CATEGORIES[number]>;

export const ALL_PARTNERSHIP_CATEGORIES = [...PARTNERSHIP_CATEGORIES, ...LEGACY_PARTNERSHIP_CATEGORIES] as const;
export const ALL_PARTNERSHIP_CATEGORY_BY_ID = {
  ...PARTNERSHIP_CATEGORY_BY_ID,
  ...LEGACY_PARTNERSHIP_CATEGORY_BY_ID,
} as Record<AnyPartnershipCategoryId, { id: string; model: string; title: string }>;

export const CATEGORY_FIELD_IDS: Record<string, string[]> = {
  // Agents & Companies: the upgraded multi-step application fields plus the
  // legacy field ids, which stay readable for historical records.
  'agents-and-companies': [
    'city', 'stateRegion', 'businessAddress', 'occupation', 'profileUrl',
    'companyName', 'businessType', 'companySize', 'representativeName', 'representativeDesignation',
    'website', 'yearEstablished', 'registrationNumber',
    'motivation', 'professionalBackground', 'salesExperience', 'referralExperience', 'currentIndustry',
    'clientNetwork', 'previousPartnerships', 'technologySalesExperience', 'portfolioUrl',
    'servicesOfInterest', 'targetIndustries', 'geographicRegions', 'expectedMonthlyReferrals',
    'expectedAnnualClients', 'acquisitionMethods', 'marketingChannels', 'crmTools', 'referralModel',
    'additionalBusinessPlans',
    'managesSalesReps', 'representativeCount', 'hasSubAgentNetwork', 'subAgentCount',
    'interestedInSubAgentNetwork',
    'reference1Name', 'reference1Company', 'reference1Contact',
    'reference2Name', 'reference2Company', 'reference2Contact',
    'reference3Name', 'reference3Company', 'reference3Contact',
    'clientReferences',
    // Legacy Agents & Companies field ids (historical records).
    'businessDevelopmentExperience', 'existingClientNetwork', 'targetMarkets',
    'expectedReferralOpportunities', 'additionalInformation',
  ],
  'software-builders': ['technicalExpertise', 'technologyStack', 'developmentTeamSize', 'existingProducts', 'collaborationAreas', 'preferredEngineeringModel', 'additionalEngineeringInformation'],
  'product-api-integration': ['productOrPlatform', 'technicalExpertise', 'technologyStack', 'existingPlatforms', 'integrationRequirements', 'apiDocumentationUrl', 'preferredTechnicalCollaboration', 'additionalTechnicalInformation'],
  'agency-partnerships': ['servicesRequired', 'existingClientBase', 'currentDevelopmentCapabilities', 'preferredCollaborationModel', 'typicalProjectRequirements', 'expectedProjectOpportunities', 'additionalRequirements'],
  'agency-referral': ['businessDevelopmentExperience', 'existingClientNetwork', 'targetIndustries', 'targetMarkets', 'servicesOfInterest', 'expectedReferralOpportunities', 'additionalInformation'],
  'white-label': ['servicesRequired', 'existingClientBase', 'currentDevelopmentCapabilities', 'preferredCollaborationModel', 'typicalProjectRequirements', 'expectedProjectOpportunities', 'additionalRequirements'],
  'technology-cloud': ['technicalExpertise', 'technologyStack', 'existingPlatforms', 'integrationRequirements', 'cloudExperience', 'preferredTechnicalCollaboration', 'additionalTechnicalInformation'],
  'regional-reseller': ['targetRegion', 'salesDistributionExperience', 'targetIndustries', 'existingBusinessNetwork', 'servicesOfInterest', 'regionalBusinessOpportunities', 'additionalDistributionRequirements'],
};

export function isPartnershipCategory(value: string): value is PartnershipCategoryId {
  return PARTNERSHIP_CATEGORIES.some((category) => category.id === value);
}
export function isLegacyPartnershipCategory(value: string): value is LegacyPartnershipCategoryId {
  return LEGACY_PARTNERSHIP_CATEGORIES.some((category) => category.id === value);
}
export function isKnownPartnershipCategory(value: string): value is AnyPartnershipCategoryId {
  return isPartnershipCategory(value) || isLegacyPartnershipCategory(value);
}
export function getPartnershipCategory(value: string) {
  return ALL_PARTNERSHIP_CATEGORY_BY_ID[value as AnyPartnershipCategoryId] || null;
}
export function isApplicantType(value: string): value is ApplicantType { return (APPLICANT_TYPES as readonly string[]).includes(value); }
