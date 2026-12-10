'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle } from 'lucide-react';
import { useAvailability } from '@/hooks/useAvailability';

interface AvailabilityCheckerProps {
  vehicleId: string;
  pickupDate: string;
  dropoffDate: string;
  /** Reports whether the ONLINE catalogue found a match, so the request
   *  can be flagged for a manual check against the full fleet. */
  onResult?: (available: boolean | null) => void;
}

export function AvailabilityChecker({
  vehicleId,
  pickupDate,
  dropoffDate,
  onResult,
}: AvailabilityCheckerProps) {
  const t = useTranslations('booking');
  const { available, isChecking, checkAvailability } = useAvailability();

  useEffect(() => {
    if (vehicleId && pickupDate && dropoffDate) {
      checkAvailability(vehicleId, pickupDate, dropoffDate);
    }
  }, [vehicleId, pickupDate, dropoffDate, checkAvailability]);

  useEffect(() => {
    if (!isChecking) onResult?.(available);
  }, [available, isChecking, onResult]);

  // The website is a sample of the fleet. Show the same positive request
  // message for every result, including an exhausted online allocation or
  // a failed lookup. The internal match flag is still reported above.
  return (
    <div className="flex items-center gap-2 text-sm rounded-lg px-4 py-3 bg-[#EEF6F2] text-[#2D5F5F]" role="status">
      <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{t('available_message')}</span>
    </div>
  );
}
