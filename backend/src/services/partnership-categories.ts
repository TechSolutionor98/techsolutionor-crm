export const PARTNERSHIP_CATEGORIES = [
  { id: 'agency-referral', model: 'Agency & Referral Partner', title: 'Agency & Referral Partner' },
  { id: 'white-label', model: 'White-Label Co-Engineering', title: 'White-Label Co-Engineering' },
  { id: 'technology-cloud', model: 'Technology & Cloud Integration', title: 'Technology & Cloud Integration' },
  { id: 'regional-reseller', model: 'Regional Reseller & Channel Partner', title: 'Regional Reseller & Channel Partner' },
] as const;
export type PartnershipCategoryId = typeof PARTNERSHIP_CATEGORIES[number]['id'];
export const PARTNERSHIP_CATEGORY_BY_ID = Object.fromEntries(
  PARTNERSHIP_CATEGORIES.map((category) => [category.id, category]),
) as Record<PartnershipCategoryId, typeof PARTNERSHIP_CATEGORIES[number]>;
export const APPLICANT_TYPES = ['individual', 'company'] as const;
export type ApplicantType = typeof APPLICANT_TYPES[number];
export function isPartnershipCategory(value: string): value is PartnershipCategoryId { return PARTNERSHIP_CATEGORIES.some((category) => category.id === value); }
export function isApplicantType(value: string): value is ApplicantType { return APPLICANT_TYPES.includes(value as ApplicantType); }
