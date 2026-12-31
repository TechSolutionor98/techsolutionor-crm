export const PARTNERSHIP_CATEGORIES = [
  { id: 'agents-and-companies', model: 'Agents & Companies', title: 'Agents & Companies' },
  { id: 'software-builders', model: 'Software Builders', title: 'Software Builders' },
  { id: 'product-api-integration', model: 'Product & API Integration Partners', title: 'Product & API Integration Partners' },
  { id: 'agency-partnerships', model: 'Agency Partnerships', title: 'Agency Partnerships' },
] as const;

export type PartnershipCategoryId = typeof PARTNERSHIP_CATEGORIES[number]['id'];

export const PARTNERSHIP_CATEGORY_BY_ID = Object.fromEntries(
  PARTNERSHIP_CATEGORIES.map((category) => [category.id, category]),
) as Record<PartnershipCategoryId, typeof PARTNERSHIP_CATEGORIES[number]>;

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

export const CATEGORY_LABELS: Record<string, string> = {
  ...Object.fromEntries(PARTNERSHIP_CATEGORIES.map((category) => [category.id, category.title])),
  ...Object.fromEntries(LEGACY_PARTNERSHIP_CATEGORIES.map((category) => [category.id, category.title])),
};

export const NEW_CATEGORY_OPTIONS = PARTNERSHIP_CATEGORIES.map((category) => `${category.id}|${category.title}`);
export const ALL_CATEGORY_OPTIONS = ALL_PARTNERSHIP_CATEGORIES.map((category) => `${category.id}|${category.title}`);

export function categoryLabel(value: string): string {
  return CATEGORY_LABELS[value] || value;
}

export const APPLICANT_TYPES = ['individual', 'company'] as const;
export type ApplicantType = typeof APPLICANT_TYPES[number];
export function isPartnershipCategory(value: string): value is PartnershipCategoryId {
  return PARTNERSHIP_CATEGORIES.some((category) => category.id === value);
}
export function isLegacyPartnershipCategory(value: string): value is LegacyPartnershipCategoryId {
  return LEGACY_PARTNERSHIP_CATEGORIES.some((category) => category.id === value);
}
export function isKnownPartnershipCategory(value: string): value is AnyPartnershipCategoryId {
  return isPartnershipCategory(value) || isLegacyPartnershipCategory(value);
}
export function isApplicantType(value: string): value is ApplicantType {
  return APPLICANT_TYPES.includes(value as ApplicantType);
}
