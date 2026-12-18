'use client';

import { alternateLanguageUrl } from '@/lib/public-links';
import { useLocale } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';

export default function LanguageToggle() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const toggle = () => {
    router.push(alternateLanguageUrl(pathname, window.location));
  };

  return (
    <button
      onClick={toggle}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gray-200 text-sm font-medium hover:bg-gray-50 transition-colors"
      aria-label={locale === 'he' ? 'מעבר לאנגלית' : 'Switch to Hebrew'}
    >
      <span>{locale === 'he' ? '🇮🇱 עב' : '🇺🇸 EN'}</span>
      <span className="text-gray-600">→</span>
      <span>{locale === 'he' ? 'EN' : 'עב'}</span>
    </button>
  );
}
