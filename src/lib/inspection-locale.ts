export type InspectionLocale = 'he' | 'en';

export function inspectionLocale(booking: unknown): InspectionLocale {
  const row = Array.isArray(booking) ? booking[0] : booking;
  return row?.consent_locale === 'en' ? 'en' : 'he';
}

export function inspectionTypeLabel(type: string, locale: InspectionLocale) {
  if (locale === 'en') return type === 'pickup' ? 'vehicle handover' : 'vehicle return';
  return type === 'pickup' ? 'מסירת הרכב' : 'החזרת הרכב';
}
