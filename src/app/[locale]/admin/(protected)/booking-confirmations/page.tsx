'use client';

import { useLocale } from 'next-intl';
import { BookingDocumentEntry } from '../rental-quotes/page';

export default function BookingConfirmationsPage() {
  const locale = useLocale();
  return <BookingDocumentEntry adminLocale={locale} confirmationOnly />;
}
