import {
  AGENCY_TEMPLATES,
  STOREFRONT_LAYOUT_IDS,
  instantiateTemplateAst,
  type AgencyTemplate,
  type StorefrontLayoutId,
} from './presets';

export {
  AGENCY_TEMPLATES,
  STOREFRONT_LAYOUT_IDS,
  instantiateTemplateAst,
  type AgencyTemplate,
  type StorefrontLayoutId,
};

export function getTemplateById(templateId: string): AgencyTemplate | undefined {
  return AGENCY_TEMPLATES.find((t) => t.id === templateId);
}

export function getTemplatesForCategory(
  categoryId?: string,
  subcategoryId?: string
): AgencyTemplate[] {
  if (!categoryId) return AGENCY_TEMPLATES;
  const primary = AGENCY_TEMPLATES.filter((t) => {
    if (t.categoryId !== categoryId) return false;
    if (subcategoryId && t.subcategoryIds.length > 0) {
      return t.subcategoryIds.includes(subcategoryId);
    }
    return true;
  });
  if (primary.length > 0) return primary;
  return AGENCY_TEMPLATES.filter((t) => t.categoryId === 'other-general');
}
