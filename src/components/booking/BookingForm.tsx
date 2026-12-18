'use client';

import { RENTAL_DAMAGE_WAIVER_DAILY_PRICE } from '@/lib/pricing';
import { deliveryLocationType, deliveryRateNotice } from '@/lib/delivery-pricing';

import { useState, useEffect, useRef, useId } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Toast } from '@/components/ui/Toast';
import DatePickerInput from '@/components/ui/DatePickerInput';
import BookingNotices from '@/components/booking/BookingNotices';
import { bookingSchema, type BookingInput } from '@/lib/validations';
import { rentalBillableDays } from '@/lib/rental-duration';
import { getSeasonalPrice, getSeasonalPriceRange, rentalDurationDiscount, cappedRentalCoupon } from '@/lib/seasonal';
import { usePricingConfig } from '@/hooks/usePricingConfig';
import type { Vehicle } from '@/types';
import { AvailabilityChecker } from './AvailabilityChecker';
import TurnstileWidget from '@/components/ui/Turnstile';
import PrivacyNotice from '@/components/ui/PrivacyNotice';
import { BRANCHES as ALL_BRANCHES } from '@/lib/branches';
import { numericOrderReference } from '@/lib/order-reference';

const BRANCHES = ALL_BRANCHES.map((b) => ({
  value: b.id,
  label: `${b.nameHe} – ${b.streetHe}`,
}));

function getRentalMileageAllowance(days: number): number {
  if (days <= 7) return 200 * days;
  if (days <= 30) return 220 * days;
  return 2500 * Math.ceil(days / 30);
}

const BRANCHES_EN = ALL_BRANCHES.map((b) => ({
  value: b.id,
  label: b.id === 'airport' ? b.nameEn : `${b.nameEn} – ${b.streetEn}`,
}));

const EXTRAS = [
  {
    id: 'insurance',
    name: 'הפחתה או ביטול השתתפות בנזק',
    nameEn: 'Damage participation reduction or waiver',
    description: 'אפשרות לצמצום החיוב במקרה של נזק מכוסה, בכפוף לתנאי ההצעה, החוזה והחריגים.',
    descriptionEn: 'May reduce the amount payable for covered damage, subject to the quote, agreement and exclusions.',
    price: RENTAL_DAMAGE_WAIVER_DAILY_PRICE,
    priceLabel: `₪${RENTAL_DAMAGE_WAIVER_DAILY_PRICE}/יום`,
    icon: '🛡️',
    popular: true,
  },
  {
    id: 'baby_seat',
    name: 'כיסא בטיחות לילד',
    nameEn: 'Child safety seat',
    description: 'כיסא בטיחות בהתאם לגיל ולמשקל שנמסרו, בכפוף לזמינות ולהתאמת הכיסא לרכב.',
    descriptionEn: 'A child seat based on the age and weight provided, subject to availability and vehicle compatibility.',
    price: 20,
    priceLabel: '₪20/יום',
    icon: '👶',
    popular: false,
  },
  {
    id: 'driver',
    name: 'נהג נוסף',
    nameEn: 'Additional driver',
    description: 'הוספת נהג מורשה לחוזה. הנהג צריך לעמוד בתנאים, להציג רישיון ולהירשם לפני הנהיגה.',
    descriptionEn: 'Adds an authorised driver to the agreement. The driver must meet the requirements, present a valid licence and be registered before driving.',
    price: 25,
    priceLabel: '₪25/יום',
    icon: '👤',
    popular: false,
  },
];

function IsraelAddressInput({
  value,
  onChange,
  locale = 'he',
}: {
  value: string;
  onChange: (address: string, isValid: boolean) => void;
  locale?: string;
}) {
  const isHe = locale === 'he';
  const [inputValue, setInputValue] = useState(value);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isValid, setIsValid] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  // Stable id so the input's aria-controls can reference the listbox even
  // when several address inputs are on the page (pickup and drop-off).
  const listboxId = useId();

  const searchAddress = async (query: string) => {
    if (query.length < 3) { setSuggestions([]); return; }
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&countrycodes=il&format=json&addressdetails=1&limit=6`,
        { headers: { 'Accept-Language': isHe ? 'he' : 'en' } }
      );
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data: any[] = await res.json();
      setSuggestions(data.map(item => item.display_name));
      setShowDropdown(true);
    } catch {
      setSuggestions([]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    setIsValid(false);
    onChange(val, false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => searchAddress(val), 400);
  };

  const handleSelect = (address: string) => {
    setInputValue(address);
    setIsValid(true);
    setShowDropdown(false);
    setSuggestions([]);
    onChange(address, true);
  };

  return (
    <div className="relative">
      <input
        type="text"
        value={inputValue}
        onChange={handleChange}
        onFocus={() => suggestions.length > 0 && setShowDropdown(true)}
        onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
        placeholder={isHe ? 'הקלד רחוב ועיר...' : 'Type street and city...'}
        autoComplete="off"
        aria-label={isHe ? 'כתובת' : 'Address'}
        // aria-expanded / aria-autocomplete are only valid on a combobox;
        // on a plain textbox assistive tech ignores them, so the suggestion
        // list was announced to nobody. role + aria-controls tie the input
        // to the listbox below it (WAI-ARIA APG combobox pattern).
        role="combobox"
        aria-autocomplete="list"
        aria-controls={listboxId}
        aria-expanded={showDropdown}
        className={`w-full h-10 rounded-lg border-2 px-3 pe-9 text-sm outline-none transition-colors ${
          isValid ? 'border-green-500 bg-green-50' : 'border-[#B64916] focus:border-[#2D5F5F]'
        }`}
      />
      <span className="absolute end-3 top-2 text-base pointer-events-none" aria-hidden="true">
        {isValid ? '✅' : '📍'}
      </span>

      {showDropdown && suggestions.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-50 w-full bg-white border border-gray-200 rounded-xl shadow-lg mt-1 max-h-56 overflow-y-auto"
        >
          {suggestions.map((addr, i) => (
            <li
              key={i}
              role="option"
              aria-selected={false}
              onMouseDown={() => handleSelect(addr)}
              className="p-3 text-start text-xs hover:bg-orange-50 cursor-pointer border-b border-gray-100 last:border-0"
            >
              📍 {addr}
            </li>
          ))}
        </ul>
      )}

      {isValid && (
        <p className="text-green-600 text-xs mt-1">
          {isHe ? '✓ כתובת אומתה' : '✓ Address verified'}
        </p>
      )}
      {!isValid && inputValue.length > 2 && (
        <p className="text-gray-600 text-xs mt-1">
          {isHe ? 'יש לבחור כתובת מתוך הרשימה.' : 'Please select an address from the list.'}
        </p>
      )}
      <p className="text-gray-300 text-xs mt-0.5">
        {isHe
          ? 'חיפוש כתובות: © OpenStreetMap contributors'
          : 'Address search: © OpenStreetMap contributors'}
      </p>
    </div>
  );
}

function LocationSelector({
  id,
  label,
  value,
  onChange,
  locale,
  error,
}: {
  // Without this the label floated free of the control and both selects
  // reached screen readers as an unnamed combobox — a customer using one
  // could not tell pickup from drop-off.
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  locale: string;
  error?: string;
}) {
  const isHe = locale === 'he';
  const branches = isHe ? BRANCHES : BRANCHES_EN;
  const isBranch = branches.some(b => b.value === value);
  const isCustom = value !== '' && !isBranch;

  // Whether the free-text address panel is open is derived from `value`,
  // except for the one thing `value` cannot express: the customer having
  // just picked "other address" but not typed anything yet, which looks
  // exactly like nothing selected. That single choice is the only state
  // kept, and a real branch value always overrides it.
  //
  // This replaces an effect that recomputed the flag from `value` on every
  // change and, in doing so, closed the panel the moment it opened: picking
  // a branch and then "other address" cleared the value, the effect saw an
  // empty value, and hid the input again.
  const [customChosen, setCustomChosen] = useState(isCustom);
  const showCustom = !isBranch && (value !== '' || customChosen);

  const handleSelect = (val: string) => {
    if (val === 'custom') {
      setCustomChosen(true);
      onChange('');
    } else {
      setCustomChosen(false);
      onChange(val);
    }
  };

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">{label}</label>
      <select
        id={id}
        value={showCustom ? 'custom' : value}
        onChange={(e) => handleSelect(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`w-full h-10 rounded-lg border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F] ${error ? 'border-red-400' : 'border-gray-200'}`}
      >
        <option value="">{isHe ? '-- בחר מיקום --' : '-- Select location --'}</option>
        {branches.map(b => (
          <option key={b.value} value={b.value}>{b.label}</option>
        ))}
        <option value="custom">{isHe ? '📍 כתובת אחרת בישראל...' : '📍 Other address in Israel...'}</option>
      </select>

      {showCustom && (
        <IsraelAddressInput
          value={isCustom ? value : ''}
          locale={locale}
          onChange={(addr, valid) => onChange(valid ? addr : '')}
        />
      )}
      {/* A valid address is written straight back into `value`, so an empty
          value is already the complete "nothing usable picked yet" signal —
          the separate validity flag this used to also check could never be
          true here. */}
      {showCustom && value === '' && (
        <p className="text-xs text-amber-600">{isHe ? 'יש לבחור כתובת מתוך הרשימה.' : 'Please select an address from the list.'}</p>
      )}
      {/* id matches aria-describedby above, so the message is read out with
          the field rather than being colour-only. role="alert" announces it
          when validation fails after a submit attempt. */}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

interface BookingFormProps {
  vehicle: Vehicle;
  initialPickupDate?: string;
  initialReturnDate?: string;
  initialLocation?: string;
  initialReturnLocation?: string;
}

const DRAFT_KEY = (vehicleId: string, locale: string) => `booking_draft_${vehicleId}_${locale}`;

export default function BookingForm({ vehicle, initialPickupDate = '', initialReturnDate = '', initialLocation = '', initialReturnLocation = '' }: BookingFormProps) {
  const t = useTranslations('booking');
  const locale = useLocale();
  const router = useRouter();
  const isHe = locale === 'he';
  const [step, setStep] = useState(0);
  const [stepMessage, setStepMessage] = useState('');
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const stepNavRef = useRef<HTMLElement>(null);
  const stepNames = isHe ? ['פרטי ההשכרה', 'פרטים אישיים', 'תוספות וסיכום'] : ['Rental details', 'Your details', 'Extras & review'];
  const changeStep = (next: number) => {
    if (next !== 2) { setTurnstileToken(null); setTurnstileFailed(false); }
    setStep(next);
    setStepMessage('');
    requestAnimationFrame(() => {
      stepNavRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
      stepHeadingRef.current?.focus({ preventScroll: true });
    });
  };
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);
  const [pickupTime, setPickupTime] = useState('09:00');
  const [returnTime, setReturnTime] = useState('09:00');
  const submittingRef = useRef(false);
  const honeypotRef = useRef<HTMLInputElement>(null);
  const today = new Date().toISOString().split('T')[0];
  const [draftSaved, setDraftSaved] = useState(false);
  // true when the online catalogue reported no match for these dates —
  // the request is still submitted, and staff check the full fleet.
  const [availabilityUnmatched, setAvailabilityUnmatched] = useState(false);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileFailed, setTurnstileFailed] = useState(false);
  const [challengeVersion, setChallengeVersion] = useState(0);

  const [additionalDriverName, setAdditionalDriverName] = useState('');

  const [couponCode, setCouponCode] = useState('');
  const [couponState, setCouponState] = useState<{
    status: 'idle' | 'loading' | 'valid' | 'invalid';
    type?: 'percent' | 'fixed';
    value?: number;
    labelHe?: string;
    labelEn?: string;
  }>({ status: 'idle' });

  const validateCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponState({ status: 'loading' });
    try {
      const res = await fetch('/api/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode }),
      });
      const data = await res.json();
      if (data.valid) {
        setCouponState({ status: 'valid', type: data.type, value: data.value, labelHe: data.labelHe, labelEn: data.labelEn });
      } else {
        setCouponState({ status: 'invalid' });
      }
    } catch {
      setCouponState({ status: 'invalid' });
    }
  };

  const timeSlots = Array.from({ length: 48 }, (_, i) => {
    const hours = Math.floor(i / 2).toString().padStart(2, '0');
    const minutes = i % 2 === 0 ? '00' : '30';
    return `${hours}:${minutes}`;
  });

  const toggleExtra = (id: string) => {
    setSelectedExtras(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const savedDraft = typeof window !== 'undefined'
    ? (() => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY(vehicle.id, locale)) ?? 'null'); } catch { return null; } })()
    : null;

  // The vehicle page is served pre-rendered from the CDN, so the search
  // dates/locations carried over from the rental search arrive in the URL
  // and are read here in the browser rather than on the server. Props still
  // win when a caller passes them explicitly.
  const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const fromUrl = (...keys: string[]) => {
    for (const k of keys) { const v = urlParams?.get(k); if (v) return v; }
    return '';
  };
  const startPickupDate = initialPickupDate || fromUrl('pickup');
  const startReturnDate = initialReturnDate || fromUrl('return');
  const startLocation = initialLocation || fromUrl('pickupLocation', 'location');
  const startReturnLocation = initialReturnLocation || fromUrl('returnLocation', 'pickupLocation', 'location');

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    trigger,
    formState: { errors },
  } = useForm<BookingInput>({
    resolver: zodResolver(bookingSchema),
    defaultValues: {
      vehicleId:        vehicle.id,
      pickupDate:       savedDraft?.pickupDate ?? startPickupDate,
      dropoffDate:      savedDraft?.dropoffDate ?? startReturnDate,
      pickupLocation:   savedDraft?.pickupLocation ?? startLocation,
      dropoffLocation:  savedDraft?.dropoffLocation ?? startReturnLocation,
      customerName:     '',
      customerEmail:    '',
      customerPhone:    '',
      customerIdNumber: '',
      notes:            '',
    },
  });

  // Restore non-form state from draft (booking preferences only — no PII)
  useEffect(() => {
    if (!savedDraft) return;
    if (savedDraft.pickupTime) setPickupTime(savedDraft.pickupTime);
    if (savedDraft.returnTime) setReturnTime(savedDraft.returnTime);
    if (savedDraft.selectedExtras) setSelectedExtras(savedDraft.selectedExtras);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickupDate      = watch('pickupDate');
  const dropoffDate     = watch('dropoffDate');
  const pickupLocation  = watch('pickupLocation');
  const dropoffLocation = watch('dropoffLocation');

  // Auto-save draft on every change (debounced 800ms)
  useEffect(() => {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => {
      try {
        // Only persist non-personal booking preferences — never PII
        // (name/email/phone/ID/notes/additional-driver details) to
        // browser storage.
        localStorage.setItem(DRAFT_KEY(vehicle.id, locale), JSON.stringify({
          pickupDate,
          dropoffDate,
          pickupLocation,
          dropoffLocation,
          pickupTime,
          returnTime,
          selectedExtras,
          savedAt: new Date().toISOString(),
        }));
        setDraftSaved(true);
        setTimeout(() => setDraftSaved(false), 2000);
      } catch { /* storage full or private mode */ }
    }, 800);
    return () => { if (draftTimer.current) clearTimeout(draftTimer.current); };
  }, [vehicle.id, locale, pickupDate, dropoffDate, pickupLocation, dropoffLocation, pickupTime, returnTime, selectedExtras]);

  const totalDays =
    pickupDate && dropoffDate && dropoffDate > pickupDate
      ? rentalBillableDays(pickupDate, dropoffDate, pickupTime, returnTime)
      : 0;

  const { config: pricingConfig } = usePricingConfig();

  // Priced per-day across the full range so a rental crossing a season
  // boundary (e.g. June → July) shows the correct total, not just the
  // pickup day's rate applied to every night.
  const { subtotal, avgPricePerDay: pricePerDay } =
    totalDays > 0
      ? getSeasonalPriceRange(vehicle, pricingConfig, new Date(pickupDate), new Date(dropoffDate), { pickupTime, returnTime })
      : { subtotal: 0, avgPricePerDay: getSeasonalPrice(vehicle, pricingConfig, pickupDate ? new Date(pickupDate) : undefined) };
  const discountPct = totalDays >= 60 ? 15 : totalDays >= 30 ? 10 : totalDays >= 14 ? 7 : 0;
  const discount = rentalDurationDiscount(vehicle, subtotal, totalDays, discountPct);
  const vehicleTotal = subtotal - discount;

  const extrasTotal = selectedExtras.reduce((sum, id) => {
    const extra = EXTRAS.find(e => e.id === id);
    if (!extra) return sum;
    return sum + ((extra as { fixed?: boolean }).fixed ? extra.price : extra.price * totalDays);
  }, 0);

  const preDiscountTotal = vehicleTotal + extrasTotal;
  const requestedCouponDiscount = couponState.status === 'valid' && couponState.value
    ? couponState.type === 'percent'
      ? Math.round(preDiscountTotal * couponState.value / 100)
      : Math.min(couponState.value, preDiscountTotal)
    : 0;
  const couponDiscount = cappedRentalCoupon(vehicle, preDiscountTotal, totalDays, requestedCouponDiscount);
  const grandTotal = preDiscountTotal - couponDiscount;
  const nextStep = async () => {
    if (step === 0 && pickupDate && dropoffDate && dropoffDate <= pickupDate) {
      setError('dropoffDate', { type: 'manual', message: isHe ? 'תאריך ההחזרה חייב להיות אחרי תאריך האיסוף.' : 'Return date must be after pickup.' });
      setStepMessage(isHe ? 'בדקו את תאריך ההחזרה כדי להמשיך.' : 'Check the return date to continue.');
      return;
    }
    const fields: (keyof BookingInput)[] = step === 0
      ? ['pickupDate', 'dropoffDate', 'pickupLocation', 'dropoffLocation']
      : ['customerName', 'customerEmail', 'customerPhone', 'customerIdNumber', 'driverAgeRange'];
    const valid = await trigger(fields, { shouldFocus: true });
    if (!valid || (step === 0 && totalDays <= 0)) {
      setStepMessage(isHe ? 'יש להשלים את השדות המסומנים כדי להמשיך.' : 'Complete the highlighted fields to continue.');
      return;
    }
    changeStep(Math.min(step + 1, 2));
  };

  const onSubmit = async (data: BookingInput) => {
    if (submittingRef.current) return;
    if (!turnstileToken) {
      setTurnstileFailed(false);
      setChallengeVersion(v => v + 1);
      setToast({ message: isHe ? 'מחדשים את אימות השליחה. נסו שוב לאחר השלמתו.' : 'Refreshing verification. Try again once it completes.', type: 'error' });
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          totalPrice: grandTotal || totalDays * pricePerDay,
          pricePerDay,
          extras: selectedExtras,
          couponCode: couponState.status === 'valid' ? couponCode : undefined,
          couponDiscount: couponDiscount || undefined,
          pickup_time: pickupTime,
          return_time: returnTime,
          locale,
          // Marketing attribution only (no PII) — read from the URL.
          attribution: (() => {
            if (typeof window === 'undefined') return undefined;
            const q = new URLSearchParams(window.location.search);
            const keys = ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','gclid','fbclid'];
            const out: Record<string,string> = {};
            for (const k of keys) { const v = q.get(k); if (v) out[k] = v; }
            if (document.referrer) out.referrer = document.referrer;
            return Object.keys(out).length ? out : undefined;
          })(),
          // The online catalogue is only part of the fleet — flag requests
          // where it showed no match so staff check the full fleet.
          manualMatchRequired: availabilityUnmatched,
          additionalDriverName: selectedExtras.includes('driver') ? additionalDriverName : undefined,
          turnstileToken,
          // Read straight off the DOM rather than through react-hook-form:
          // the field is deliberately unregistered so it never becomes a
          // controlled value, but that also meant handleSubmit's data never
          // carried whatever a bot filled in here, and the server-side
          // honeypot check never had anything to see.
          _website: honeypotRef.current?.value || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? 'Booking failed');
      }

      const result = await res.json();
      const bookingId = result.data?.id ?? result.id ?? '';
      // The "request received" email is sent server-side by the API,
      // exactly once per created booking — the client no longer sends it.
      const emailSent = result.emailSent !== false;

      localStorage.removeItem(DRAFT_KEY(vehicle.id, locale));

      // The details go through sessionStorage, not the query string. The URL
      // used to carry the full booking id, the vehicle and both dates, which
      // then sat in browser history, referrer headers and anything that logs
      // URLs. A short confirmation number is all the page needs to show, and
      // sessionStorage dies with the tab.
      try {
        sessionStorage.setItem(
          'smartcar:last-request',
          JSON.stringify({
            ref: numericOrderReference(String(bookingId)),
            vehicle: `${vehicle.make} ${vehicle.model}`,
            start: pickupDate,
            end: dropoffDate,
            emailSent,
          }),
        );
      } catch {
        // Private mode or a full quota — the page falls back to a generic
        // confirmation rather than failing the submission.
      }

      router.push(`/${locale}/booking-confirmation`);
    } catch {
      setTurnstileToken(null);
      setTurnstileFailed(false);
      setChallengeVersion(v => v + 1);
      setToast({
        message: isHe
              ? 'לא הצלחנו לשלוח את הבקשה. נסו שוב או התקשרו אלינו בטלפון 09-9509757.'
              : 'We could not send the request. Please try again or call us on 09-9509757.',
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
      submittingRef.current = false;
    }
  };

  const clearDraft = () => {
    localStorage.removeItem(DRAFT_KEY(vehicle.id, locale));
    window.location.reload();
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        if (step < 2) { event.preventDefault(); void nextStep(); return; }
        void handleSubmit(onSubmit, (invalid) => {
          if (invalid.pickupDate || invalid.dropoffDate || invalid.pickupLocation || invalid.dropoffLocation) changeStep(0);
          else if (invalid.customerName || invalid.customerEmail || invalid.customerPhone || invalid.customerIdNumber || invalid.driverAgeRange) changeStep(1);
          setStepMessage(isHe ? 'יש להשלים את השדות המסומנים לפני שליחת הבקשה.' : 'Complete the highlighted fields before sending your request.');
        })(event);
      }}
      className="space-y-5 [&_input:not([type=checkbox])]:min-h-12 [&_input:not([type=checkbox])]:text-base [&_select]:min-h-12 [&_select]:text-base [&_textarea]:text-base"
    >
      <input type="hidden" {...register('vehicleId')} />
      {/* Honeypot — hidden from real users, bots fill it */}
      <input ref={honeypotRef} type="text" name="_website" tabIndex={-1} autoComplete="off" style={{ display: 'none' }} aria-hidden="true" />

      {/* Draft indicator */}
      <div className="flex min-h-11 items-center justify-between text-xs text-gray-600">
        <span className={`transition-opacity duration-500 ${draftSaved ? 'opacity-100' : 'opacity-0'}`}>
          {isHe ? '✓ טיוטה נשמרה' : '✓ Draft saved'}
        </span>
        {savedDraft && (
          <button type="button" onClick={clearDraft} className="min-h-11 px-2 text-gray-600 hover:text-red-400 transition-colors underline">
            {isHe ? 'נקה טיוטה' : 'Clear draft'}
          </button>
        )}
      </div>
      <nav ref={stepNavRef} aria-label={isHe ? 'שלבי בקשת ההשכרה' : 'Rental request steps'} className="scroll-mt-24 grid grid-cols-3 gap-2">
        {stepNames.map((name, i) => (
          <button key={name} type="button" disabled={i > step || isSubmitting} onClick={() => changeStep(i)} aria-current={i === step ? 'step' : undefined} className={`min-h-14 rounded-xl border px-1 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[#2D5F5F] ${i === step ? 'border-[#2D5F5F] bg-[#eef6f6] text-[#0D2B2B]' : 'border-gray-200 text-gray-600 disabled:opacity-60'}`}>
            <span className="mb-1 block text-sm font-bold" aria-hidden="true">{i < step ? '✓' : i + 1}</span>{name}
          </button>
        ))}
      </nav>
      <h3 ref={stepHeadingRef} tabIndex={-1} className="scroll-mt-6 text-lg font-bold text-[#0D2B2B] outline-none">{stepNames[step]}</h3>
      {stepMessage && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{stepMessage}</p>}
      {totalDays > 0 && step !== 2 && (
        <div className="rounded-xl border border-[#B8D8D8] bg-[#eef6f6] p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#0D2B2B]">{isHe ? 'מחיר משוער בלבד' : 'Estimate only'}</span>
            <span className="text-xl font-bold tabular-nums text-[#0D2B2B]">₪{grandTotal.toLocaleString()}</span>
          </div>
          <p className="mt-2 text-sm font-semibold text-[#0D2B2B]">{isHe ? 'זה אינו המחיר הסופי. המחיר הסופי והתנאים יאושרו בכתב על ידי הנציג.' : 'This is not the final price. Your representative will confirm the final price and terms in writing.'}</p>
        </div>
      )}
      {/* Keep sections mounted so navigating backwards never loses form values. */}
      <section hidden={step !== 0} aria-label={stepNames[0]} className="space-y-5">
      {/* The timestamped amber banner that used to sit here is gone. It was a
          second, louder announcement of something the line above already
          says, and a date and time is not information the customer needs to
          fill in a form — it read like a warning about their own draft. The
          quiet "draft saved" text and the Clear draft control remain, so the
          restored values are still explained and still removable. */}

      {(!pickupDate || !dropoffDate) ? (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
          <p className="text-gray-700 text-sm">
            {isHe ? 'בחרו תאריכים לקבלת מחיר משוער בלבד — לא מחיר סופי.' : 'Select dates for an estimate only — not a final price.'}
          </p>
        </div>
      ) : (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
          <p className="text-gray-700 text-sm">
            {isHe ? 'בחרו שעות ומיקומים להמשך הבקשה.' : 'Choose pickup and return times and locations to continue.'}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Pickup date */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('pickup_date')}</label>
          <div className={`min-h-12 rounded-lg border-2 px-3 flex items-center [&_button]:min-h-11 [&_button_span]:text-base ${errors.pickupDate ? 'border-red-400' : 'border-gray-200'}`}>
            <DatePickerInput
              fieldLabel={t('pickup_date')}
              value={pickupDate}
              onChange={(date) => {
                setValue('pickupDate', date, { shouldValidate: true });
                if (dropoffDate && dropoffDate <= date) {
                  setValue('dropoffDate', '', { shouldValidate: false });
                }
              }}
              minDate={today}
              placeholder={isHe ? 'בחר תאריך' : 'Select date'}
              isHe={isHe}
              className="w-full"
            />
          </div>
          {errors.pickupDate && <p className="text-xs text-red-700 mt-1">{isHe ? 'בחרו תאריך איסוף.' : 'Select a pickup date.'}</p>}
        </div>
        {/* Return date */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('dropoff_date')}</label>
          <div className={`min-h-12 rounded-lg border-2 px-3 flex items-center [&_button]:min-h-11 [&_button_span]:text-base ${errors.dropoffDate ? 'border-red-400' : 'border-gray-200'}`}>
            <DatePickerInput
              fieldLabel={t('dropoff_date')}
              value={dropoffDate}
              onChange={(date) => setValue('dropoffDate', date, { shouldValidate: true })}
              minDate={pickupDate || today}
              placeholder={isHe ? 'בחר תאריך' : 'Select date'}
              isHe={isHe}
              className="w-full"
            />
          </div>
          {errors.dropoffDate && <p className="text-xs text-red-700 mt-1">{errors.dropoffDate.type === 'manual' ? errors.dropoffDate.message : isHe ? 'בחרו תאריך החזרה אחרי תאריך האיסוף.' : 'Select a return date after pickup.'}</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="pickup-time" className="block text-sm font-medium text-gray-700 mb-1">
            {isHe ? 'שעת איסוף' : 'Pickup time'}
          </label>
          <select
            id="pickup-time"
            value={pickupTime}
            onChange={(e) => setPickupTime(e.target.value)}
            className="w-full h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F]"
          >
            {timeSlots.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="return-time" className="block text-sm font-medium text-gray-700 mb-1">
            {isHe ? 'שעת החזרה' : 'Return time'}
          </label>
          <select
            id="return-time"
            value={returnTime}
            onChange={(e) => setReturnTime(e.target.value)}
            className="w-full h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F]"
          >
            {timeSlots.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <LocationSelector
          id="pickup-location"
          label={t('pickup_location')}
          value={pickupLocation}
          onChange={(val) => setValue('pickupLocation', val, { shouldValidate: true })}
          locale={locale}
          error={errors.pickupLocation ? (isHe ? 'בחרו מקום איסוף.' : 'Choose a pickup location.') : undefined}
        />
        <LocationSelector
          id="dropoff-location"
          label={t('dropoff_location')}
          value={dropoffLocation}
          onChange={(val) => setValue('dropoffLocation', val, { shouldValidate: true })}
          locale={locale}
          error={errors.dropoffLocation ? (isHe ? 'בחרו מקום החזרה.' : 'Choose a return location.') : undefined}
        />
      </div>

      {step === 0 && (
        <BookingNotices
          isHe={isHe}
          pickupDate={pickupDate}
          returnDate={dropoffDate}
          pickupLocation={pickupLocation}
          returnLocation={dropoffLocation}
        />
      )}

      {pickupDate && dropoffDate && totalDays > 0 && (
        <AvailabilityChecker
          vehicleId={vehicle.id}
          pickupDate={pickupDate}
          dropoffDate={dropoffDate}
          onResult={(available) => setAvailabilityUnmatched(available === false)}
        />
      )}

      </section>
      <section hidden={step !== 1} aria-label={stepNames[1]} className="space-y-5">

      <div className="border-t border-gray-100 pt-4">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">
          {isHe ? 'פרטי לקוח' : 'Customer Details'}
        </h3>
        <div className="space-y-3">
          <Input
            label={t('customer_name')}
            autoComplete="name"
            placeholder="John Doe"
            error={errors.customerName ? (isHe ? 'הזינו שם באורך 2 עד 100 תווים.' : 'Enter a name between 2 and 100 characters.') : undefined}
            {...register('customerName')}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={t('customer_email')}
              type="email"
              autoComplete="email"
              placeholder="john@example.com"
              error={errors.customerEmail ? (isHe ? 'הזינו כתובת אימייל תקינה.' : 'Enter a valid email address.') : undefined}
              {...register('customerEmail')}
            />
            <Input
              label={t('customer_phone')}
              type="tel"
              autoComplete="tel"
              placeholder={isHe ? '+972-50-0000000' : '+1-555-0000'}
              error={errors.customerPhone ? (isHe ? 'הזינו מספר טלפון תקין כולל קידומת מדינה.' : 'Enter a valid phone number with country code, e.g. +1, +44 or +972.') : undefined}
              {...register('customerPhone')}
            />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-gray-700">{isHe ? 'גיל הנהג' : 'Driver age'}</legend>
            <div className="grid grid-cols-2 gap-3">
              {(['21-23', '24-plus'] as const).map((range) => (
                <label key={range} className="flex min-h-12 items-center justify-center rounded-lg border border-gray-200 px-3 text-base font-semibold text-gray-800 has-[:checked]:border-[#2D5F5F] has-[:checked]:bg-[#E8F1F1] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#2D5F5F]">
                  <input className="sr-only" type="radio" value={range} {...register('driverAgeRange')} />
                  {range === '21-23' ? '21–23' : '24+'}
                </label>
              ))}
            </div>
            {errors.driverAgeRange && <p className="mt-1 text-xs text-red-700" role="alert">{isHe ? 'בחרו את קבוצת הגיל של הנהג.' : 'Select the driver’s age group.'}</p>}
          </fieldset>
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <label htmlFor="customer-id-number" className="text-sm font-medium text-gray-700">{t('id_number')}</label>
              <span className="text-xs text-gray-600" title={isHe ? 'לתיירים — מספר דרכון' : 'Tourists — passport number'}>
                {isHe ? '(לתיירים: מספר דרכון)' : '(Tourists: passport number)'}
              </span>
            </div>
            <input
              id="customer-id-number"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              placeholder={isHe ? 'עד 9 אותיות או ספרות' : 'Up to 9 letters or digits'}
              maxLength={9}
              className={`w-full h-10 rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F] ${errors.customerIdNumber ? 'border-red-400' : 'border-gray-200'}`}
              {...register('customerIdNumber')}
            />
            {errors.customerIdNumber && <p className="text-xs text-red-700 mt-1">{isHe ? 'הזינו עד 9 אותיות באנגלית או ספרות.' : 'Enter up to 9 letters (A–Z) or digits for the ID or passport.'}</p>}
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="booking-notes" className="block text-sm font-medium text-gray-700 mb-1.5">
          {t('notes')}
        </label>
        <textarea
          id="booking-notes"
          {...register('notes')}
          rows={3}
          className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
        />
      </div>

      </section>
      <section hidden={step !== 2} aria-label={stepNames[2]} className="space-y-5">
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm leading-relaxed text-gray-700">
        <p className="font-semibold text-[#0D2B2B]">{vehicle.make} {vehicle.model}</p>
        <p>{isHe ? 'איסוף' : 'Pickup'}: {pickupDate} · {pickupTime} · {(isHe ? BRANCHES : BRANCHES_EN).find(b => b.value === pickupLocation)?.label ?? pickupLocation}</p>
        <p>{isHe ? 'החזרה' : 'Return'}: {dropoffDate} · {returnTime} · {(isHe ? BRANCHES : BRANCHES_EN).find(b => b.value === dropoffLocation)?.label ?? dropoffLocation}</p>
        <button type="button" onClick={() => changeStep(0)} className="mt-1 min-h-11 font-semibold text-[#2D5F5F] underline">{isHe ? 'עריכת פרטי ההשכרה' : 'Edit rental details'}</button>
      </div>
      {/* Extras upsell */}
      {totalDays > 0 && (
        <div className="border-2 border-[#2D5F5F] rounded-2xl p-5 text-start">
          <h3 className="font-bold text-lg mb-3">{isHe ? 'תוספות לבחירה · לא חובה' : 'Optional extras'}</h3>
          <div className="grid grid-cols-1 gap-2.5">
            {EXTRAS.map(extra => (
              <label
                key={extra.id}
                className={`flex items-center justify-between p-3 rounded-xl border-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-[#2D5F5F] focus-within:ring-offset-2 ${
                  selectedExtras.includes(extra.id)
                    ? 'border-[#B64916] bg-orange-50'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                {/* sr-only (not `hidden`) so the control stays keyboard
                    focusable and reachable by screen readers while the
                    styled label remains the visual affordance. */}
                <input
                  type="checkbox"
                  checked={selectedExtras.includes(extra.id)}
                  onChange={() => toggleExtra(extra.id)}
                  className="sr-only"
                />
                <div className="flex-1 text-start">
                  <div className="flex flex-wrap items-center gap-2 justify-start">
                    <span className="font-semibold">{extra.icon} {isHe ? extra.name : (extra as { nameEn?: string }).nameEn ?? extra.name}</span>
                    {extra.popular && (
                      <span className="text-xs bg-orange-100 text-orange-600 px-2 py-0.5 rounded-full">{isHe ? 'פופולרי' : 'Popular'}</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-600">{isHe ? extra.description : (extra as { descriptionEn?: string }).descriptionEn ?? extra.description}</p>
                </div>
                <span className="font-bold text-[#B64916] shrink-0 text-end">{extra.priceLabel}</span>
              </label>
            ))}
          </div>

          <a
            href={`/${locale}/insurance`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block mt-2 text-xs text-[#2D5F5F] hover:text-[#B64916] underline transition-colors"
          >
            {isHe ? 'מה כלול בביטוח שלנו? ←' : 'What does our insurance cover? →'}
          </a>

          {/* Additional driver fields */}
          {selectedExtras.includes('driver') && (
            <div className="mt-3 p-3 bg-orange-50 border border-orange-200 rounded-xl space-y-2">
              <p className="text-sm font-semibold text-gray-700">
                {isHe ? '👤 פרטי הנהג הנוסף' : '👤 Additional Driver Details'}
              </p>
              <label htmlFor="additional-driver-name" className="sr-only">
                {isHe ? 'שם מלא של הנהג הנוסף' : 'Full name of additional driver'}
              </label>
              <input
                id="additional-driver-name"
                type="text"
                value={additionalDriverName}
                onChange={e => setAdditionalDriverName(e.target.value)}
                placeholder={isHe ? 'שם מלא של הנהג הנוסף' : 'Full name of additional driver'}
                className="w-full h-10 rounded-lg border border-gray-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F]"
              />
              <p className="text-xs text-gray-600">
                {isHe
                  ? 'מספר זהות ורישיון הנהג הנוסף יימסרו במעמד האיסוף, לא בשלב זה.'
                  : "The additional driver's ID and licence are provided at pickup, not now."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Coupon code */}
      {totalDays > 0 && (
        <div className="text-start">
          <label htmlFor="coupon-code" className="block text-sm font-medium text-gray-700 mb-1.5">
            {isHe ? 'קוד קופון בלעדי — מועדון הלקוחות של SmartCar' : 'SmartCar Members-Only Coupon Code'}
          </label>
          <div className="flex gap-2">
            <input
              id="coupon-code"
              type="text"
              value={couponCode}
              onChange={(e) => {
                setCouponCode(e.target.value.toUpperCase());
                if (couponState.status !== 'idle') setCouponState({ status: 'idle' });
              }}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), validateCoupon())}
              // "קוד בלעדי" / "members-only" implied a club scheme that does
              // not exist. Coupon logic and discount values are unchanged.
              placeholder={isHe ? 'הזינו קוד קופון' : 'Enter a coupon code'}
              className={`min-w-0 flex-1 h-12 rounded-lg border-2 px-3 text-base uppercase tracking-widest outline-none transition-colors ${
                couponState.status === 'valid'   ? 'border-green-500 bg-green-50 text-green-700' :
                couponState.status === 'invalid' ? 'border-red-400 bg-red-50'                    :
                'border-gray-200 focus:border-[#2D5F5F]'
              }`}
            />
            <button
              type="button"
              onClick={validateCoupon}
              disabled={couponState.status === 'loading' || !couponCode.trim()}
              className="px-4 h-12 rounded-lg bg-[#2D5F5F] text-white text-sm font-bold hover:bg-[#1A3A3A] disabled:opacity-40 transition-colors"
            >
              {couponState.status === 'loading' ? '...' : (isHe ? 'אשר' : 'Apply')}
            </button>
          </div>
          {couponState.status === 'valid' && (
            <p className="text-green-600 text-xs mt-1">
              ✓ {isHe ? couponState.labelHe : couponState.labelEn} {isHe ? 'הוחלה בהצלחה' : 'applied'}
            </p>
          )}
          {couponState.status === 'invalid' && (
            <p className="text-red-700 text-xs mt-1">{isHe ? 'קוד קופון לא תקין' : 'Invalid coupon code'}</p>
          )}
        </div>
      )}

      {/* Price breakdown */}
      {totalDays > 0 && (
        <div className="bg-[#eef6f6] rounded-xl p-4 border border-[#B8D8D8] space-y-2 text-start">
          <div className="flex justify-between text-sm text-gray-600">
            <span>{isHe ? 'מחיר בסיס' : 'Base price'}</span>
            <span className="font-medium">
              {isHe ? `${totalDays} ימים × ₪${pricePerDay}` : `₪${pricePerDay} × ${totalDays} days`}
            </span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-sm text-green-600">
              <span>{discount === Math.round(subtotal * discountPct / 100) ? (isHe ? `הנחה ${discountPct}%` : `${discountPct}% discount`) : (isHe ? 'הנחה להשכרה ארוכה' : 'Long-rental discount')}</span>
              <span className="font-medium">-₪{discount}</span>
            </div>
          )}
          {selectedExtras.map(id => {
            const extra = EXTRAS.find(e => e.id === id);
            if (!extra) return null;
            const isFixed = (extra as { fixed?: boolean }).fixed;
            const lineTotal = isFixed ? extra.price : extra.price * totalDays;
            return (
              <div key={id} className="flex justify-between text-sm text-gray-600">
                <span>{extra.icon} {isHe ? extra.name : (extra as { nameEn?: string }).nameEn ?? extra.name}</span>
                <span className="font-medium">₪{lineTotal}</span>
              </div>
            );
          })}
          {couponDiscount > 0 && (
            <div className="flex justify-between text-sm text-green-600">
              <span>🎟️ {isHe ? couponState.labelHe : couponState.labelEn}</span>
              <span className="font-medium">-₪{couponDiscount}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-lg border-t border-[#B8D8D8] pt-2">
            <span>{isHe ? 'מחיר משוער בלבד' : 'Estimate only'}</span>
            <span className="text-[#B64916]">₪{grandTotal.toLocaleString()}</span>
          </div>
          <p className="rounded-lg border border-[#B8D8D8] bg-white p-3 text-sm font-bold text-[#0D2B2B]">{isHe ? 'זה אינו המחיר הסופי. נציג יאשר בכתב את המחיר הסופי והתנאים.' : 'This is not the final price. A representative will confirm the final price and terms in writing.'}</p>
          {[pickupLocation, dropoffLocation].some(location => deliveryLocationType(location) === 'address') && (
            <p className="rounded-lg bg-white p-3 text-xs leading-relaxed text-gray-700">{deliveryRateNotice(isHe)}</p>
          )}
          <p className="text-xs text-gray-600 text-center pt-1">
            {isHe
              ? `כולל מע"מ 18% • עד ${getRentalMileageAllowance(totalDays).toLocaleString()} ק"מ • דלק מלא`
              : `Incl. 18% VAT • Up to ${getRentalMileageAllowance(totalDays).toLocaleString()} km • Full tank`}
          </p>
          <p className="text-xs text-gray-600 text-center leading-relaxed">
            {isHe
              ? 'המחיר מבוסס על הפרטים שנבחרו ויאושר סופית בכתב לאחר בדיקת הזמינות והתנאים. תוספות או שינויים עשויים להשפיע על המחיר.'
              : 'The price is based on the selected details and will be confirmed in writing after availability and terms are checked. Add-ons or changes may affect the final price.'}
          </p>
        </div>
      )}

      {/* ── Turnstile anti-bot ─────────────────────────── */}
      <div className="flex justify-center">
        {step === 2 && (
        <TurnstileWidget
          key={challengeVersion}
          onSuccess={(token) => { setTurnstileToken(token); setTurnstileFailed(false); }}
          onError={() => { setTurnstileToken(null); setTurnstileFailed(true); }}
          onExpire={() => setTurnstileToken(null)}
        />
        )}
      </div>

      {/* ── Consent checkboxes ─────────────────────────── */}
      <div className="space-y-3 pt-2">
        <label className="flex min-h-12 items-start gap-3 cursor-pointer group py-2">
          <input
            type="checkbox"
            {...register('agreeTerms')}
            className="mt-0.5 w-4 h-4 accent-[#2D5F5F] shrink-0"
          />
          <span className="text-xs text-gray-600 leading-relaxed">
            {isHe ? (
              <>
                קראתי ואני מסכים/ה ל
                <a href={`/${locale}/terms`} target="_blank" rel="noopener noreferrer" className="text-[#2D5F5F] underline font-medium">תנאי השימוש</a>
                {' '}ול
                <a href={`/${locale}/privacy`} target="_blank" rel="noopener noreferrer" className="text-[#2D5F5F] underline font-medium">מדיניות הפרטיות</a>
                {' '}של SmartCar. <span className="text-red-700">*</span>
              </>
            ) : (
              <>
                I have read and agree to SmartCar&apos;s{' '}
                <a href={`/${locale}/terms`} target="_blank" rel="noopener noreferrer" className="text-[#2D5F5F] underline font-medium">Terms of Use</a>
                {' '}and{' '}
                <a href={`/${locale}/privacy`} target="_blank" rel="noopener noreferrer" className="text-[#2D5F5F] underline font-medium">Privacy Policy</a>.{' '}
                <span className="text-red-700">*</span>
              </>
            )}
          </span>
        </label>
        {errors.agreeTerms && (
          <p className="text-xs text-red-700 me-7">{isHe ? 'יש לאשר את תנאי השימוש ומדיניות הפרטיות כדי להמשיך.' : 'Please accept the terms and privacy policy to continue.'}</p>
        )}

        <label className="flex min-h-12 items-start gap-3 cursor-pointer group py-2">
          <input
            type="checkbox"
            {...register('marketingConsent')}
            className="mt-0.5 w-4 h-4 accent-[#2D5F5F] shrink-0"
          />
          <span className="text-xs text-gray-600 leading-relaxed">
            {isHe
              ? 'אני מאשר/ת לקבל מ־SmartCar עדכונים והצעות בדוא״ל. אפשר לבטל את ההרשמה בכל עת.'
              : 'I agree to receive updates and offers from SmartCar by email. I can unsubscribe at any time.'}
          </span>
        </label>
      </div>

      {/* Required disclosures: contract status, plus the short
          point-of-collection privacy notice. */}
      <div className="rounded-xl bg-gray-50 border border-gray-200 p-3 text-xs text-gray-600 leading-relaxed space-y-2">
        <p>
          {isHe
            ? 'שליחת הטופס היא בקשת השכרה בלבד. היא אינה מבטיחה זמינות ואינה יוצרת חוזה. נציג SmartCar יבדוק את הצי המלא ויאשר בכתב את הרכב או הקבוצה, המחיר והתנאים המהותיים.'
            : 'Submitting this form sends a rental request only. It does not guarantee availability or create a rental agreement. A SmartCar representative will check the full fleet and confirm the vehicle or group, price and material terms in writing.'}
        </p>
        <PrivacyNotice locale={locale} />
      </div>

      <Button
        type="submit"
        size="lg"
        className="w-full min-h-14"
        disabled={isSubmitting || totalDays <= 0 || (!turnstileToken && !turnstileFailed)}
      >
        {isSubmitting ? (
          <span className="flex items-center justify-center gap-2">
            <svg aria-hidden="true" focusable="false" className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
            </svg>
            {isHe ? 'שולח...' : 'Sending...'}
          </span>
        ) : t('submit')}
      </Button>
      </section>

      <div className="flex gap-3 border-t border-gray-100 pt-4">
        {step > 0 && <button type="button" disabled={isSubmitting} onClick={() => changeStep(step - 1)} className="min-h-14 rounded-xl border border-gray-300 px-5 text-sm font-semibold text-[#0D2B2B] disabled:opacity-50">{isHe ? 'חזרה' : 'Back'}</button>}
        {step < 2 && <Button type="button" size="lg" onClick={() => { void nextStep(); }} className="min-h-14 flex-1">{isHe ? (step === 0 ? 'המשך לפרטים אישיים' : 'המשך לתוספות וסיכום') : (step === 0 ? 'Continue to your details' : 'Continue to extras & review')}</Button>}
      </div>

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </form>
  );
}
