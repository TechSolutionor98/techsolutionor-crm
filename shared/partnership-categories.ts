export const PARTNERSHIP_CATEGORIES = [
  { id: 'agency-referral', model: 'Agency & Referral Partner', title: 'Agency & Referral Partner' },
  { id: 'white-label', model: 'White-Label Co-Engineering', title: 'White-Label Co-Engineering' },
  { id: 'technology-cloud', model: 'Technology & Cloud Integration', title: 'Technology & Cloud Integration' },
  { id: 'regional-reseller', model: 'Regional Reseller & Channel Partner', title: 'Regional Reseller & Channel Partner' },
] as const;

export type PartnershipCategoryId = typeof PARTNERSHIP_CATEGORIES[number]['id'];
export type ApplicantType = 'individual' | 'company';

export const PARTNERSHIP_CATEGORY_BY_ID = Object.fromEntries(
  PARTNERSHIP_CATEGORIES.map((category) => [category.id, category]),
) as Record<PartnershipCategoryId, typeof PARTNERSHIP_CATEGORIES[number]>;
