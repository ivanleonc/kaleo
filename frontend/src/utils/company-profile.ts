import type { CompanyDetail } from '@/types/company';

/** Datos de la empresa que conviene tener para documentos, reportes y correos. */
export const COMPANY_PROFILE_FIELDS: { key: keyof CompanyDetail; label: string }[] = [
  { key: 'tax_id', label: 'NIT' },
  { key: 'logo_url', label: 'logo' },
  { key: 'phone', label: 'teléfono' },
  { key: 'email', label: 'email' },
  { key: 'address', label: 'dirección' },
  { key: 'city', label: 'ciudad' },
  { key: 'country', label: 'país' },
  { key: 'timezone', label: 'zona horaria' },
];

export function missingCompanyFields(company: CompanyDetail | null | undefined) {
  if (!company) return [];
  return COMPANY_PROFILE_FIELDS.filter((field) => !String(company[field.key] ?? '').trim());
}
