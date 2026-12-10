'use client';
/* eslint-disable @next/next/no-img-element -- inventory images are dynamic admin-managed URLs. */

import {
  Check,
  ChevronDown,
  Download,
  Eye,
  MessageCircle,
  Mail,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useLocale } from 'next-intl';
import {
  Suspense,
  useEffect,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BRANCHES } from '@/lib/branches';
import { deliveryFeeForDistance, deliveryLocationType, mapsDeliveryDirections } from '@/lib/delivery-pricing';
import { AIRPORT_SURCHARGE_ILS } from '@/lib/booking-notices';
import {
  RENTAL_EXTRA_PRESETS,
  addIsoDays,
  calculateRentalQuoteTotals,
  emptyRentalVehicle,
  fitRentalQuoteToPage,
  isoToday,
  rentalQuoteBodyHTML,
  rentalQuoteHeadHTML,
  rentalQuoteNumber,
  rentalVehicleImageUrl,
  type ExtraBilling,
  type RentalDocumentMode,
  type RentalQuoteData,
  type RentalQuoteExtra,
  type RentalQuoteLocale,
  type RentalQuoteVehicle,
  type VatMode,
} from '@/lib/rental-quote';
import { rentalDraftSchema } from '@/lib/quote-drafts';
import { useQuoteDraft } from '@/lib/use-quote-draft';
import QuoteDraftControls from '@/components/admin/QuoteDraftControls';
import { useSearchParams } from 'next/navigation';
import AdminSheet from '@/components/admin/AdminSheet';

const A4_WIDTH = 794;
const A4_HEIGHT = 1123;
const MAX_VEHICLES = 4;
const MAX_EXTRAS = 12;
const MANUAL_VEHICLE = '__manual__';

// The coverage the representative agreed with the customer is printed word for
// word, so these are suggestions in the document's own language — never a
// closed list, and never a silent default.
const INSURANCE_SUGGESTIONS: Record<RentalQuoteLocale, readonly string[]> = {
  he: [
    'כיסוי ביטוחי בסיסי',
    'כיסוי ביטוחי מורחב',
    'הפחתת השתתפות עצמית',
    'ביטול השתתפות עצמית',
  ],
  en: [
    'Basic insurance coverage',
    'Extended insurance coverage',
    'Reduced deductible',
    'Deductible waiver',
  ],
};

interface InventoryVehicle {
  id: string;
  make: string;
  model: string;
  year: number;
  category: string;
  price_per_day: number | null;
  deposit_amount: number | null;
  mileage_limit: number | null;
  image_urls: string[] | null;
}

const TEXT = {
  he: {
    pageTitle: 'הצעת מחיר להשכרה',
    outputLanguage: 'שפת ההצעה',
    hebrew: 'עברית',
    english: 'אנגלית',
    download: 'הורדת PDF',
    downloading: 'מכין PDF...',
    whatsapp: 'שליחה ב־WhatsApp',
    preparingWhatsapp: 'מכין קישור...',
    quoteDetails: 'פרטי ההצעה',
    quoteNumber: 'מספר הצעה',
    quoteDate: 'תאריך ההצעה',
    validUntil: 'בתוקף עד',
    confirmationToggle: 'הפוך לאישור הזמנה וסיכום עסקה',
    confirmationHint:
      'המסמך ייצא בכותרת „אישור הזמנה וסיכום עסקה” ללא ההסתייגות של הצעת מחיר.',
    customer: 'פרטי הלקוח',
    customerName: 'שם הלקוח',
    customerPhone: 'טלפון ל־WhatsApp',
    customerEmail: 'דוא״ל (אופציונלי)',
    rental: 'פרטי ההשכרה',
    pickupDate: 'תאריך איסוף',
    returnDate: 'תאריך החזרה',
    pickupTime: 'שעת איסוף',
    returnTime: 'שעת החזרה',
    pickupLocation: 'מקום איסוף',
    returnLocation: 'מקום החזרה',
    locationPlaceholder: 'בחר סניף או הקלד כתובת מלאה',
    vehicles: 'רכבים בהצעה',
    addVehicle: 'הוספת רכב',
    vehicle: 'רכב',
    removeVehicle: 'הסרת רכב',
    removeExtra: 'הסרת תוספת',
    inventory: 'בחירה ממאגר הרכבים (אופציונלי)',
    chooseFromInventory: 'בחירה מהמאגר',
    manualEntry: 'הזנה ידנית',
    searchVehicle: 'חיפוש רכב במאגר',
    noVehiclesFound: 'לא נמצאו רכבים מתאימים',
    manual: '— רכב שאינו כלול בצי (הזנה ידנית) —',
    vehicleName: 'שם הרכב',
    year: 'שנת דגם',
    editYear: 'שנה',
    removeYear: 'הסר',
    addYear: 'הוספת שנה',
    yearHint: 'אפשר להזין שנה שונה מזו שבמאגר',
    yearRemoved: 'השנה לא תופיע במסמך',
    category: 'קטגוריה',
    dailyPrice: 'מחיר ליום (₪)',
    quantity: 'כמות',
    imageUrl: 'כתובת תמונה (מתמלאת אוטומטית)',
    extras: 'תוספות ואפסייל',
    addExtra: 'הוספת תוספת',
    selected: 'להוסיף להצעה',
    extraNameHe: 'שם בעברית',
    extraNameEn: 'שם באנגלית',
    price: 'מחיר (₪)',
    billing: 'אופן חיוב',
    perDay: 'ליום',
    flat: 'חד־פעמי',
    termsAndPrice: 'מחיר ותנאים',
    mileage: 'מגבלת קילומטרים',
    insurance: 'כיסוי ביטוחי',
    insuranceHint: 'בחר מהרשימה או כתוב את הכיסוי המדויק שסוכם',
    deposit: 'פיקדון',
    deductible: 'השתתפות עצמית',
    deductiblePlaceholder: 'סכום או תנאי מדויק, למשל ₪1,500',
    fuelPolicy: 'מדיניות דלק',
    deliveryFee: 'דמי מסירה / החזרה (₪)',
    discount: 'הנחה (₪)',
    vat: 'מע״מ',
    vatIncluded: 'המחיר כולל מע״מ',
    vatExcluded: 'המחיר לפני מע״מ',
    vatNotApplicable: 'לא חל מע״מ',
    notes: 'הערות להצעה',
    priceSummary: 'סיכום מחיר',
    rentalDays: 'ימי השכרה',
    vehiclesTotal: 'רכבים',
    extrasTotal: 'תוספות',
    subtotal: 'לפני מע״מ',
    vatAmount: 'מע״מ',
    total: 'סה״כ',
    preview: 'תצוגה מקדימה של הצעת המחיר',
    requiredError: 'יש למלא שם לקוח, טלפון, תאריכים, מיקומים ולפחות רכב אחד.',
    insuranceRequired: 'יש לבחור או להזין כיסוי ביטוחי לפני יצירת המסמך.',
    validUntilPast:
      'תאריך התוקף של ההצעה כבר עבר. יש לבחור תאריך תוקף עתידי — הקישור ללקוח תקף עד אותו תאריך.',
    pdfError: 'לא ניתן היה ליצור את ה־PDF. נסה שוב.',
    whatsappError: 'לא ניתן היה להכין את ההודעה ל־WhatsApp. נסה שוב.',
    expired: 'ההתחברות פגה. מעביר אותך לדף ההתחברות...',
    customExtraHe: 'תוספת מותאמת',
    customExtraEn: 'Custom extra',
    defaultMileage: 'לפי תקופת ההשכרה ותנאי ההצעה',
    defaultDeposit: 'לפי קבוצת הרכב ותנאי ההשכרה',
    defaultFuel: 'החזרה עם אותה כמות דלק שהתקבלה',
  },
  en: {
    pageTitle: 'Rental quotation',
    outputLanguage: 'Quotation language',
    hebrew: 'Hebrew',
    english: 'English',
    download: 'Download PDF',
    downloading: 'Preparing PDF...',
    whatsapp: 'Send via WhatsApp',
    preparingWhatsapp: 'Preparing link...',
    quoteDetails: 'Quotation details',
    quoteNumber: 'Quote number',
    quoteDate: 'Quote date',
    validUntil: 'Valid until',
    confirmationToggle: 'Create as booking confirmation and deal summary',
    confirmationHint:
      'The document is titled "Booking Confirmation and Deal Summary" without the quotation disclaimer.',
    customer: 'Customer details',
    customerName: 'Customer name',
    customerPhone: 'WhatsApp phone',
    customerEmail: 'Email (optional)',
    rental: 'Rental details',
    pickupDate: 'Pick-up date',
    returnDate: 'Return date',
    pickupTime: 'Pick-up time',
    returnTime: 'Return time',
    pickupLocation: 'Pick-up location',
    returnLocation: 'Return location',
    locationPlaceholder: 'Choose a branch or type a full address',
    vehicles: 'Vehicles in this quotation',
    addVehicle: 'Add vehicle',
    vehicle: 'Vehicle',
    removeVehicle: 'Remove vehicle',
    removeExtra: 'Remove extra',
    inventory: 'Choose from vehicle inventory (optional)',
    chooseFromInventory: 'Choose from inventory',
    manualEntry: 'Manual entry',
    searchVehicle: 'Search inventory',
    noVehiclesFound: 'No matching vehicles found',
    manual: '— Vehicle not in the fleet (manual entry) —',
    vehicleName: 'Vehicle name',
    year: 'Model year',
    editYear: 'Change',
    removeYear: 'Remove',
    addYear: 'Add year',
    yearHint: 'You can enter a year other than the inventory one',
    yearRemoved: 'The year will not appear in the document',
    category: 'Category',
    dailyPrice: 'Daily price (₪)',
    quantity: 'Quantity',
    imageUrl: 'Image URL (filled automatically)',
    extras: 'Extras and add-ons',
    addExtra: 'Add extra',
    selected: 'Include in quotation',
    extraNameHe: 'Hebrew name',
    extraNameEn: 'English name',
    price: 'Price (₪)',
    billing: 'Billing',
    perDay: 'Per day',
    flat: 'One-time',
    termsAndPrice: 'Price and terms',
    mileage: 'Mileage allowance',
    insurance: 'Insurance coverage',
    insuranceHint: 'Pick a suggestion or type the exact agreed coverage',
    deposit: 'Deposit',
    deductible: 'Deductible',
    deductiblePlaceholder: 'Exact amount or condition, e.g. ₪1,500',
    fuelPolicy: 'Fuel policy',
    deliveryFee: 'Delivery / collection fee (₪)',
    discount: 'Discount (₪)',
    vat: 'VAT',
    vatIncluded: 'Price includes VAT',
    vatExcluded: 'Price excludes VAT',
    vatNotApplicable: 'VAT does not apply',
    notes: 'Quotation notes',
    priceSummary: 'Price summary',
    rentalDays: 'Rental days',
    vehiclesTotal: 'Vehicles',
    extrasTotal: 'Extras',
    subtotal: 'Before VAT',
    vatAmount: 'VAT',
    total: 'Total',
    preview: 'Rental quotation preview',
    requiredError: 'Enter a customer name, phone, dates, locations and at least one vehicle.',
    insuranceRequired: 'Choose or type the insurance coverage before creating the document.',
    validUntilPast:
      'The validity date has already passed. Choose a future date — the customer link is valid until that date.',
    pdfError: 'The PDF could not be created. Please try again.',
    whatsappError: 'The WhatsApp message could not be prepared. Please try again.',
    expired: 'Your session expired. Redirecting to login...',
    customExtraHe: 'תוספת מותאמת',
    customExtraEn: 'Custom extra',
    defaultMileage: 'Based on the rental period and quotation terms',
    defaultDeposit: 'Based on the vehicle group and rental terms',
    defaultFuel: 'Return with the same fuel level as received',
  },
} as const;

function money(value: number, locale: string) {
  return new Intl.NumberFormat(locale === 'he' ? 'he-IL' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export default function RentalQuotesPage() {
  const adminLocale = useLocale();
  return <BookingDocumentEntry adminLocale={adminLocale} />;
}

/** Booking-linked documents never restore or overwrite a standalone draft. Only the ID travels in the URL. */
export function BookingDocumentEntry({ adminLocale, confirmationOnly = false }: { adminLocale: string; confirmationOnly?: boolean }) {
  return <Suspense fallback={<p className="p-6 text-[#2D5F5F]">טוען מסמך…</p>}><BookingDocumentEntryInner adminLocale={adminLocale} confirmationOnly={confirmationOnly} /></Suspense>;
}
function BookingDocumentEntryInner({ adminLocale, confirmationOnly }: { adminLocale: string; confirmationOnly: boolean }) {
  const bookingId = useSearchParams()?.get('bookingId');
  if (!bookingId) return <RentalQuoteBuilder adminLocale={adminLocale} confirmationOnly={confirmationOnly} />;
  return <BookingDocumentLoader key={`${bookingId}:${confirmationOnly}`} bookingId={bookingId} adminLocale={adminLocale} confirmationOnly={confirmationOnly} />;
}
function BookingDocumentLoader({ bookingId, adminLocale, confirmationOnly }: { bookingId: string; adminLocale: string; confirmationOnly: boolean }) {
  const [result, setResult] = useState<{ document?: RentalQuoteData; vehicleId?: string; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const he = adminLocale === 'he';
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/document?mode=${confirmationOnly ? 'confirmation' : 'quote'}`, { signal: controller.signal, cache: 'no-store' }).then(async res => {
      if (!res.ok) throw new Error('load failed');
      const body = await res.json();
      const parsed = rentalDraftSchema.safeParse(body.document);
      if (!parsed.success) throw new Error('invalid document');
      if (!controller.signal.aborted) setResult({ document: parsed.data, vehicleId: typeof body.vehicleId === 'string' ? body.vehicleId : undefined });
    }).catch(() => { if (!controller.signal.aborted) setResult({ error: he ? 'לא הצלחנו לטעון את ההזמנה. נסו שוב או חזרו להזמנות.' : 'Could not load the booking. Try again or return to bookings.' }); });
    return () => controller.abort();
  }, [bookingId, confirmationOnly, he, attempt]);
  if (result?.document) return <RentalQuoteBuilder key={bookingId} adminLocale={adminLocale} confirmationOnly={confirmationOnly} initialData={result.document} initialInventoryVehicleId={result.vehicleId} bookingId={bookingId} />;
  return <div className="m-4 rounded-3xl border border-[#B8D8D8] bg-white p-5 text-center" role={result?.error ? 'alert' : 'status'}><p className="font-bold text-[#2D5F5F]">{result?.error ?? (he ? 'טוען את פרטי ההזמנה…' : 'Loading booking details…')}</p><div className="mt-4 flex justify-center gap-3"><a className="flex min-h-12 items-center rounded-xl border px-4 text-[#2D5F5F]" href={`/${adminLocale}/admin/bookings?booking=${encodeURIComponent(bookingId)}`}>{he ? 'חזרה להזמנה' : 'Back to booking'}</a>{result?.error && <button className="min-h-12 rounded-xl bg-[#2D5F5F] px-4 font-bold text-white" onClick={() => {setResult(null); setAttempt(n=>n+1)}}>{he ? 'נסה שוב' : 'Retry'}</button>}</div></div>;
}

export function RentalQuoteBuilder({
  adminLocale,
  loginUrl = `/${adminLocale}/admin/login`,
  confirmationOnly = false,
  initialData,
  initialInventoryVehicleId,
  bookingId,
}: {
  adminLocale: string;
  loginUrl?: string;
  confirmationOnly?: boolean;
  initialData?: RentalQuoteData;
  initialInventoryVehicleId?: string;
  bookingId?: string;
}) {
  const isHe = adminLocale === 'he';
  const baseText = TEXT[isHe ? 'he' : 'en'];
  const t = confirmationOnly ? {
    ...baseText,
    pageTitle: isHe ? 'אישור הזמנה סופי' : 'Final booking confirmation',
    outputLanguage: isHe ? 'שפת האישור' : 'Confirmation language',
    quoteDetails: isHe ? 'פרטי האישור' : 'Confirmation details',
    quoteNumber: isHe ? 'מספר אישור' : 'Confirmation number',
    validUntil: isHe ? 'הקישור למסמך זמין עד' : 'Document link available until',
    vehicles: isHe ? 'הרכב שהוזמן' : 'Booked vehicle',
    notes: isHe ? 'הערות לאישור ההזמנה' : 'Booking confirmation notes',
    preview: isHe ? 'תצוגה מקדימה של אישור ההזמנה' : 'Booking confirmation preview',
    whatsapp: isHe ? 'שליחת האישור ב־WhatsApp' : 'Send confirmation via WhatsApp',
  } : baseText;
  const today = useMemo(() => isoToday(), []);

  const [quoteNumber, setQuoteNumber] = useState(() => initialData?.quoteNumber ?? rentalQuoteNumber());
  const [quoteDate, setQuoteDate] = useState(initialData?.date ?? today);
  const [quoteLocale, setQuoteLocale] = useState<RentalQuoteLocale>(
    initialData?.locale ?? (isHe ? 'he' : 'en')
  );
  const [documentMode, setDocumentMode] =
    useState<RentalDocumentMode>(initialData?.documentMode ?? (confirmationOnly ? 'confirmation' : 'quote'));
  // A rental quotation holds for a month, and the customer's document link
  // expires with this date — so it is the default, not a week.
  const [validUntil, setValidUntil] = useState(() => initialData?.validUntil ?? addIsoDays(today, 30));
  const [customerName, setCustomerName] = useState(initialData?.customerName ?? '');
  const [customerPhone, setCustomerPhone] = useState(initialData?.customerPhone ?? '');
  const [customerEmail, setCustomerEmail] = useState(initialData?.customerEmail ?? '');
  const [pickupDate, setPickupDate] = useState(initialData?.pickupDate ?? today);
  const [returnDate, setReturnDate] = useState(() => initialData?.returnDate ?? addIsoDays(today, 1));
  const [pickupTime, setPickupTime] = useState(initialData?.pickupTime ?? '09:00');
  const [returnTime, setReturnTime] = useState(initialData?.returnTime ?? '09:00');
  const [pickupLocation, setPickupLocation] = useState(initialData?.pickupLocation ?? '');
  const [returnLocation, setReturnLocation] = useState(initialData?.returnLocation ?? '');
  const [vehicles, setVehicles] = useState<RentalQuoteVehicle[]>(() => initialData?.vehicles ?? [emptyRentalVehicle()]);
  const [extras, setExtras] = useState<RentalQuoteExtra[]>(() =>
    initialData?.extras ?? RENTAL_EXTRA_PRESETS.map((extra) => ({ ...extra }))
  );
  const [deliveryFee, setDeliveryFee] = useState(initialData?.deliveryFee ?? 0);
  const [discount, setDiscount] = useState(initialData?.discount ?? 0);
  const [vatMode, setVatMode] = useState<VatMode>(initialData?.vatMode ?? 'included');
  const [mileageAllowance, setMileageAllowance] = useState<string>(
    initialData?.mileageAllowance ?? TEXT[quoteLocale].defaultMileage
  );
  const [insuranceCoverage, setInsuranceCoverage] = useState(initialData?.insuranceCoverage ?? '');
  const [deposit, setDeposit] = useState<string>(initialData?.deposit ?? TEXT[quoteLocale].defaultDeposit);
  // Left empty on purpose: the deductible is a concrete amount or condition,
  // and a vague default printed as if it were agreed is worse than a dash.
  const [deductible, setDeductible] = useState(initialData?.deductible ?? '');
  const [fuelPolicy, setFuelPolicy] = useState<string>(initialData?.fuelPolicy ?? TEXT[quoteLocale].defaultFuel);
  const [notes, setNotes] = useState(initialData?.notes ?? '');
  const [inventory, setInventory] = useState<InventoryVehicle[]>([]);
  const [busy, setBusy] = useState<'pdf' | 'whatsapp' | 'email' | null>(null);
  const [error, setError] = useState('');
  const [emailConfirm, setEmailConfirm] = useState(false);
  const [emailSent, setEmailSent] = useState('');
  const emailInFlight = useRef(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mobileStep, setMobileStep] = useState(1);
  const [vehiclePickerIndex, setVehiclePickerIndex] = useState<number | null>(null);
  const [inventorySearch, setInventorySearch] = useState('');
  const [inventorySelection, setInventorySelection] = useState<Record<number, string>>((): Record<number, string> => initialInventoryVehicleId ? { 0: initialInventoryVehicleId } : {});
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [previewScale, setPreviewScale] = useState(0.5);

  useLayoutEffect(() => {
    const element = previewWrapRef.current;
    if (!element) return;
    const update = () =>
      setPreviewScale(Math.min(1, element.clientWidth / A4_WIDTH));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/vehicles', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setInventory(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const quoteData: RentalQuoteData = useMemo(
    () => ({
      quoteNumber,
      date: quoteDate,
      validUntil,
      locale: quoteLocale,
      documentMode,
      customerName,
      customerPhone,
      customerEmail,
      pickupDate,
      returnDate,
      pickupTime,
      returnTime,
      pickupLocation,
      returnLocation,
      vehicles,
      extras,
      deliveryFee,
      discount,
      vatMode,
      mileageAllowance,
      insuranceCoverage,
      deposit,
      deductible,
      fuelPolicy,
      notes,
    }),
    [
      quoteNumber,
      quoteDate,
      validUntil,
      quoteLocale,
      documentMode,
      customerName,
      customerPhone,
      customerEmail,
      pickupDate,
      returnDate,
      pickupTime,
      returnTime,
      pickupLocation,
      returnLocation,
      vehicles,
      extras,
      deliveryFee,
      discount,
      vatMode,
      mileageAllowance,
      insuranceCoverage,
      deposit,
      deductible,
      fuelPolicy,
      notes,
    ]
  );

  const restoreDraft = useCallback((saved: RentalQuoteData) => {
    setQuoteNumber(saved.quoteNumber); setQuoteDate(saved.date); setValidUntil(saved.validUntil);
    setQuoteLocale(saved.locale); setDocumentMode(confirmationOnly ? 'confirmation' : saved.documentMode);
    setCustomerName(saved.customerName); setCustomerPhone(saved.customerPhone); setCustomerEmail(saved.customerEmail);
    setPickupDate(saved.pickupDate); setReturnDate(saved.returnDate); setPickupTime(saved.pickupTime); setReturnTime(saved.returnTime);
    setPickupLocation(saved.pickupLocation); setReturnLocation(saved.returnLocation); setVehicles(saved.vehicles); setExtras(saved.extras);
    setDeliveryFee(saved.deliveryFee); setDiscount(saved.discount); setVatMode(saved.vatMode);
    setMileageAllowance(saved.mileageAllowance); setInsuranceCoverage(saved.insuranceCoverage);
    setDeposit(saved.deposit); setDeductible(saved.deductible); setFuelPolicy(saved.fuelPolicy); setNotes(saved.notes);
  }, [confirmationOnly]);
  const officeDraft = !bookingId && !loginUrl.startsWith('/driver/');
  const draft = useQuoteDraft(confirmationOnly ? 'rental-confirmation' : 'rental', quoteData, rentalDraftSchema, restoreDraft, officeDraft);

  const totals = useMemo(
    () => calculateRentalQuoteTotals(quoteData),
    [quoteData]
  );
  const previewShell = useMemo(
    () =>
      `<!doctype html><html lang="${quoteLocale}" dir="${quoteLocale === 'he' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">${rentalQuoteHeadHTML()}</head><body></body></html>`,
    [quoteLocale]
  );
  const previewBody = useMemo(
    () => rentalQuoteBodyHTML(quoteData),
    [quoteData]
  );

  useEffect(() => {
    let animationFrame = 0;
    let cancelled = false;
    const writePreview = () => {
      if (cancelled) return;
      const document = iframeRef.current?.contentDocument;
      if (document?.body && document.head?.querySelector('style')) {
        document.body.innerHTML = previewBody;
        // Same shrink-to-fit the PDF renderer applies, so a four-vehicle
        // document previews exactly as the customer will receive it.
        fitRentalQuoteToPage(document);
      } else {
        animationFrame = requestAnimationFrame(writePreview);
      }
    };
    writePreview();
    return () => {
      cancelled = true;
      cancelAnimationFrame(animationFrame);
    };
  }, [previewBody, previewShell]);

  const updateVehicle = (
    index: number,
    patch: Partial<RentalQuoteVehicle>
  ) => {
    setVehicles((current) =>
      current.map((vehicle, itemIndex) =>
        itemIndex === index ? { ...vehicle, ...patch } : vehicle
      )
    );
  };

  const fillVehicleFromInventory = (index: number, vehicleId: string) => {
    // "Not in the fleet" clears the row so the representative types the vehicle
    // and its year by hand — a car SmartCar sources for a specific customer is
    // not in the inventory at all.
    if (vehicleId === MANUAL_VEHICLE) {
      setInventorySelection((current) => ({ ...current, [index]: MANUAL_VEHICLE }));
      updateVehicle(index, {
        name: '',
        year: '',
        category: '',
        imageUrl: '',
        dailyPrice: 0,
      });
      window.requestAnimationFrame(() => {
        document.getElementById(`rental-vehicle-name-${index}`)?.focus();
      });
      return;
    }

    const inventoryVehicle = inventory.find(
      (vehicle) => vehicle.id === vehicleId
    );
    if (!inventoryVehicle) return;
    setInventorySelection((current) => ({ ...current, [index]: vehicleId }));
    updateVehicle(index, {
      name: `${inventoryVehicle.make} ${inventoryVehicle.model}`,
      year: String(inventoryVehicle.year ?? ''),
      category: inventoryVehicle.category ?? '',
      dailyPrice: Number(inventoryVehicle.price_per_day) || 0,
      imageUrl: (inventoryVehicle.image_urls ?? []).map(rentalVehicleImageUrl).find(Boolean) ?? '',
    });
    if (
      inventoryVehicle.deposit_amount &&
      deposit === TEXT[quoteLocale].defaultDeposit
    ) {
      setDeposit(`₪${money(inventoryVehicle.deposit_amount, adminLocale)}`);
    }
    if (
      inventoryVehicle.mileage_limit &&
      mileageAllowance === TEXT[quoteLocale].defaultMileage
    ) {
      setMileageAllowance(
        isHe
          ? `${inventoryVehicle.mileage_limit} ק״מ ליום`
          : `${inventoryVehicle.mileage_limit} km per day`
      );
    }
  };

  const updateExtra = (index: number, patch: Partial<RentalQuoteExtra>) => {
    setExtras((current) =>
      current.map((extra, itemIndex) =>
        itemIndex === index ? { ...extra, ...patch } : extra
      )
    );
  };

  const addCustomExtra = () => {
    if (extras.length >= MAX_EXTRAS) return;
    setExtras((current) => [
      ...current,
      {
        id: `custom-${Date.now()}`,
        labelHe: t.customExtraHe,
        labelEn: t.customExtraEn,
        price: 0,
        billing: 'flat',
        quantity: 1,
        selected: true,
      },
    ]);
  };

  const removeExtra = (index: number) => {
    setExtras((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const validateForm = () => {
    const valid = Boolean(
      customerName.trim() &&
        customerPhone.trim() &&
        pickupDate &&
        returnDate &&
        returnDate >= pickupDate &&
        (!bookingId || (pickupTime && returnTime && totals.total > 0)) &&
        pickupLocation.trim() &&
        returnLocation.trim() &&
        vehicles.some((vehicle) => vehicle.name.trim())
    );
    if (!valid) {
      setError(t.requiredError);
      return false;
    }
    if (!insuranceCoverage.trim()) {
      setError(t.insuranceRequired);
      return false;
    }
    return true;
  };

  const handleExpiredSession = () => {
    setError(t.expired);
    window.setTimeout(() => {
      // Full-page navigation is intentional after an authentication state change,
      // so the server re-reads the updated session cookie.
      window.location.href = loginUrl;
    }, 1_200);
  };

  const requestPdf = async (): Promise<Blob | null> => {
    const response = await fetch('/api/admin/rental-quote-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quoteData),
    });
    if (response.status === 401) {
      handleExpiredSession();
      return null;
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(body.error || t.pdfError);
      return null;
    }
    return response.blob();
  };

  const handleDownload = async () => {
    setError('');
    if (!validateForm()) return;
    setBusy('pdf');
    try {
      const pdf = await requestPdf();
      if (!pdf) return;
      const url = URL.createObjectURL(pdf);
      const anchor = document.createElement('a');
      const customer = customerName.replace(/[^\p{L}\p{N}]+/gu, '_');
      const kind =
        documentMode === 'confirmation'
          ? 'SmartCar_Booking_Confirmation'
          : 'SmartCar_Rental_Quote';
      anchor.href = url;
      anchor.download = `${kind}_${customer || quoteNumber}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError(t.pdfError);
    } finally {
      setBusy(null);
    }
  };

  const handleWhatsApp = async () => {
    setError('');
    if (!validateForm()) return;
    // The customer's link expires with the quotation, so an expired quotation
    // cannot be sent at all. Caught here as well as on the server so nothing
    // is rendered or uploaded first.
    if (validUntil < today) {
      setError(t.validUntilPast);
      return;
    }

    const whatsappWindow = window.open('', '_blank');
    setBusy('whatsapp');
    try {
      const response = await fetch('/api/admin/rental-quote-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(quoteData),
      });
      if (response.status === 401) {
        whatsappWindow?.close();
        handleExpiredSession();
        return;
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.whatsappUrl) {
        whatsappWindow?.close();
        setError(body.error || t.whatsappError);
        return;
      }
      if (whatsappWindow) {
        whatsappWindow.opener = null;
        whatsappWindow.location.href = body.whatsappUrl;
      } else {
        window.location.href = body.whatsappUrl;
      }
    } catch {
      whatsappWindow?.close();
      setError(t.whatsappError);
    } finally {
      setBusy(null);
    }
  };

  const requestEmail = () => {
    setError(''); setEmailSent('');
    if (!validateForm()) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) { setError(isHe ? 'יש להזין כתובת דוא״ל תקינה של הלקוח.' : 'Enter a valid customer email address.'); return; }
    if (validUntil < today) { setError(t.validUntilPast); return; }
    setEmailConfirm(true);
  };
  const handleEmail = async () => {
    if (emailInFlight.current) return;
    emailInFlight.current = true; setBusy('email'); setError('');
    try {
      const response = await fetch('/api/admin/rental-quote-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(quoteData) });
      if (response.status === 401) { setEmailConfirm(false); handleExpiredSession(); return; }
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) { setError(body.error || (isHe ? 'שליחת המייל נכשלה. בדקו לפני ניסיון נוסף.' : 'Email failed. Check before retrying.')); return; }
      setEmailConfirm(false); setEmailSent(isHe ? `המסמך נשלח ל־${customerEmail.trim()}` : `Document sent to ${customerEmail.trim()}`);
    } catch { setError(isHe ? 'לא התקבל אישור שליחה. בדקו לפני ניסיון נוסף.' : 'Delivery was not confirmed. Check before retrying.'); }
    finally { emailInFlight.current = false; setBusy(null); }
  };

  const changeMobileStep = (step: number) => {
    if (confirmationOnly && step > mobileStep) {
      if (!customerName.trim() || !customerPhone.trim() || !pickupDate || !returnDate || returnDate < pickupDate || !pickupLocation.trim() || !returnLocation.trim()) {
        setError(isHe ? 'יש למלא את שם הלקוח, הטלפון, תאריכי ומקומות האיסוף וההחזרה.' : 'Enter the customer name, phone, pickup and return dates and locations.');
        setMobileStep(1);
        return;
      }
      if (step > 2 && !vehicles.some(vehicle => vehicle.name.trim())) {
        setError(isHe ? 'יש לבחור רכב או להזין את שם הרכב.' : 'Choose a vehicle or enter its name.');
        setMobileStep(2);
        return;
      }
      if (step > 3 && !insuranceCoverage.trim()) {
        setError(t.insuranceRequired);
        setMobileStep(3);
        return;
      }
    }
    setError('');
    setMobileStep(step);
    if (step === 4 && confirmationOnly) setPreviewOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const customerReady = Boolean(customerName.trim() && customerPhone.trim());
  const rentalReady = Boolean(pickupDate && returnDate && returnDate >= pickupDate && pickupLocation.trim() && returnLocation.trim());
  const vehicleReady = vehicles.some((vehicle) => vehicle.name.trim());
  const mobileSteps = [
    { number: 1, label: isHe ? 'לקוח ונסיעה' : 'Customer & trip', done: customerReady && rentalReady },
    { number: 2, label: isHe ? 'בחירת רכב' : 'Vehicle', done: vehicleReady },
    { number: 3, label: isHe ? 'תוספות ותנאים' : 'Extras & terms', done: Boolean(insuranceCoverage.trim()) },
    { number: 4, label: isHe ? 'בדיקה ושליחה' : 'Review & send', done: false },
  ];

  return (
    <main
      className={`mx-auto max-w-[1500px] p-3 pb-56 sm:p-5 sm:pb-56 ${confirmationOnly ? '' : 'lg:pb-5'}`}
      dir={isHe ? 'rtl' : 'ltr'}
    >
      <header className="mb-4 overflow-hidden rounded-3xl bg-[#0D2B2B] px-5 py-5 text-white shadow-[0_16px_36px_rgba(13,43,43,0.16)] lg:flex lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-black tracking-wide text-[#B8D8D8]">SmartCar · {confirmationOnly ? (isHe ? 'אישורי הזמנה' : 'BOOKING CONFIRMATIONS') : (isHe ? 'מרכז הצעות' : 'QUOTE DESK')}</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight">{t.pageTitle}</h1>
          {confirmationOnly && <p className="mt-2 text-sm leading-6 text-[#D5E8E8]">{isHe ? 'הפרטים שסוכמו, במסמך אחד. ממלאים, בודקים ושולחים ללקוח.' : 'Everything agreed, in one document. Fill in, review and send.'}</p>}
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold text-[#D5E8E8]"><span className="rounded-full bg-white/10 px-3 py-1.5">#{quoteNumber}</span><span className="rounded-full bg-white/10 px-3 py-1.5">{totals.days} {t.rentalDays}</span><span className="rounded-full bg-[#2D5F5F] px-3 py-1.5">₪{money(totals.total, adminLocale)}</span></div>
        </div>
        <div className={`mt-4 hidden gap-2 ${confirmationOnly ? '' : 'lg:flex'}`}>
          <button
            type="button"
            onClick={handleDownload}
            disabled={busy !== null}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gray-900 px-4 text-sm font-bold text-white transition-colors hover:bg-gray-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {busy === 'pdf' ? t.downloading : t.download}
          </button>
          <button
            type="button"
            onClick={handleWhatsApp}
            disabled={busy !== null}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#17a857] px-4 text-sm font-bold text-white transition-colors hover:bg-[#138d4b] disabled:opacity-50"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            {busy === 'whatsapp' ? t.preparingWhatsapp : t.whatsapp}
          </button>
          {!loginUrl.startsWith('/driver/') && <button type="button" onClick={requestEmail} disabled={busy !== null} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-[#2D5F5F] disabled:opacity-50"><Mail className="h-4 w-4" />{isHe ? 'שליחה במייל' : 'Send by email'}</button>}
        </div>
      </header>
      {bookingId && <div className="mb-4 rounded-2xl border border-[#B8D8D8] bg-[#EDF5F1] p-4 text-sm font-medium text-[#1F5A56]"><p className="font-bold">{isHe ? 'פרטי ההזמנה מולאו אוטומטית' : 'Booking details filled automatically'}</p><p className="mt-1">{isHe ? 'בדקו את המחיר והתנאים, השלימו פרטים חסרים ואז שלחו. הכנת המסמך לא משנה את סטטוס ההזמנה.' : 'Review price and terms, complete missing details, then send. Preparing the document does not change the booking status.'}</p><a href={`/${adminLocale}/admin/bookings?booking=${encodeURIComponent(bookingId)}`} className="mt-2 inline-flex min-h-11 items-center font-bold underline">{isHe ? 'חזרה להזמנה' : 'Back to booking'}</a></div>}
      {emailSent && <div role="status" className="mb-4 rounded-xl bg-green-50 p-3 font-bold text-green-800">{emailSent}</div>}
      {officeDraft && <QuoteDraftControls confirmation={confirmationOnly} onDiscard={draft.discard} storageError={draft.storageError} english={!isHe} />}
      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>
      ) : null}

      <nav aria-label={confirmationOnly ? (isHe ? 'שלבי אישור הזמנה' : 'Booking confirmation steps') : (isHe ? 'שלבי הכנת ההצעה' : 'Quote steps')} className={`mb-4 rounded-3xl border border-[#CFE2D8] bg-white p-2 shadow-sm ${confirmationOnly ? '' : 'lg:hidden'}`}>
        <div className="grid grid-cols-4 gap-1" dir={isHe ? 'rtl' : 'ltr'}>
          {mobileSteps.map((step) => {
            const active = mobileStep === step.number;
            return <button key={step.number} type="button" onClick={() => changeMobileStep(step.number)} aria-current={active ? 'step' : undefined} className={`flex min-h-16 flex-col items-center justify-center rounded-2xl px-1 text-center transition-colors ${active ? 'bg-[#0D2B2B] text-white shadow-sm' : 'text-[#476965] hover:bg-[#F1F7F3]'}`}><span className={`mb-1 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${active ? 'bg-white text-[#0D2B2B]' : step.done ? 'bg-[#2D5F5F] text-white' : 'bg-[#EAF4F4] text-[#2D5F5F]'}`}>{step.done && !active ? <Check className="h-3 w-3" aria-hidden="true" /> : step.number}</span><span className="text-[10px] font-black leading-3">{step.label}</span></button>;
          })}
        </div>
      </nav>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {/* Preview — a true A4 page scaled to the column, sticky on desktop so
            the document stays in view while the form below is filled. */}
        {/* min-w-0: without it the grid column cannot shrink below the scaled
            A4 box, and on a phone the box keeps the page wider than the
            viewport instead of the box scaling down to the column. */}
        <aside className={`order-2 min-w-0 ${mobileStep === 4 ? 'block' : 'hidden'} lg:order-1 lg:block lg:sticky lg:top-4`}>
          <button type="button" onClick={() => setPreviewOpen(current => !current)} className="mb-3 flex min-h-12 w-full items-center justify-between rounded-2xl border border-[#CFE2D8] bg-[#F1F7F3] px-4 text-sm font-black text-[#1F5A56] lg:hidden"><span className="flex items-center gap-2"><Eye className="h-4 w-4" />{t.preview}</span><ChevronDown className={`h-4 w-4 transition-transform ${previewOpen ? 'rotate-180' : ''}`} /></button>
          <div className={`${previewOpen ? 'block' : 'hidden'} rounded-2xl bg-gray-200/70 p-2 sm:p-3 lg:block`}>
            <div ref={previewWrapRef} className="w-full">
              <div
                dir="ltr"
                className="relative mx-auto overflow-hidden rounded-lg bg-white shadow-2xl"
                style={{
                  width: A4_WIDTH * previewScale,
                  height: A4_HEIGHT * previewScale,
                }}
              >
                <iframe
                  key={quoteLocale}
                  ref={iframeRef}
                  title={t.preview}
                  srcDoc={previewShell}
                  scrolling="no"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: A4_WIDTH,
                    height: A4_HEIGHT,
                    border: 0,
                    transform: `scale(${previewScale})`,
                    transformOrigin: 'top left',
                  }}
                />
              </div>
            </div>
          </div>
        </aside>

        <div className="order-1 flex min-w-0 flex-col gap-3 lg:order-2 lg:max-h-[calc(100vh-7rem)]">
          <section className="rounded-2xl bg-[#0d2b2b] p-3 text-white">
            <h2 className="mb-2 text-sm font-black">{t.priceSummary}</h2>
            <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
              <SummaryItem label={t.rentalDays} value={String(totals.days)} />
              <SummaryItem
                label={t.vehiclesTotal}
                value={`₪${money(totals.vehicles, adminLocale)}`}
              />
              <SummaryItem
                label={t.extrasTotal}
                value={`₪${money(totals.extras, adminLocale)}`}
              />
              <SummaryItem
                label={t.subtotal}
                value={`₪${money(totals.subtotal, adminLocale)}`}
              />
              <SummaryItem
                label={t.vatAmount}
                value={`₪${money(totals.vat, adminLocale)}`}
              />
              <SummaryItem
                label={t.total}
                value={`₪${money(totals.total, adminLocale)}`}
                strong
              />
            </dl>
          </section>

          {confirmationOnly && mobileStep === 4 && <section className="rounded-2xl border border-[#CFE2D8] bg-white p-5">
            <h2 className="text-xl font-black text-[#0D2B2B]">{isHe ? 'האישור מוכן לבדיקה' : 'Review your confirmation'}</h2>
            <p className="mt-2 text-sm text-slate-600">{isHe ? 'בדקו את הפרטים במסמך לפני השליחה.' : 'Check the document details before sending.'}</p>
            <dl className="mt-4 space-y-3 text-sm">
              <div><dt className="text-slate-500">{t.customer}</dt><dd className="font-bold">{customerName || '—'} · <bdi>{customerPhone || '—'}</bdi></dd></div>
              <div><dt className="text-slate-500">{t.vehicles}</dt><dd className="font-bold">{vehicles.map(vehicle => vehicle.name).filter(Boolean).join(', ') || '—'}</dd></div>
              <div><dt className="text-slate-500">{t.pickupDate}</dt><dd>{pickupDate} · {pickupTime} · {pickupLocation || '—'}</dd></div>
              <div><dt className="text-slate-500">{t.returnDate}</dt><dd>{returnDate} · {returnTime} · {returnLocation || '—'}</dd></div>
            </dl>
            <p className="mt-5 rounded-xl bg-[#F4F7F7] p-3 text-sm leading-6 text-[#2D5F5F]">{isHe ? 'הכפתור יפתח הודעה מוכנה עם קישור לאישור המעוצב. משלימים את השליחה בתוך WhatsApp.' : 'The button opens a prepared message with a link to the confirmation. Complete the send in WhatsApp.'}</p>
          </section>}
          {/* Only the sections scroll: the totals strip above stays in view,
              so the price is never hidden while the form is being filled. */}
          <div className="min-w-0 space-y-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pe-1">
            <div className={mobileStep === 1 ? (confirmationOnly ? 'block' : 'block lg:contents') : (confirmationOnly ? 'hidden' : 'hidden lg:contents')}>
            <OptionalDetails enabled={confirmationOnly} summary={isHe ? 'שפה והגדרות מסמך' : 'Language & document settings'}>
            <Section id="quote-details" title={t.quoteDetails}>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="hidden sm:block"><Field label={t.quoteNumber} value={quoteNumber} readOnly /></div>
                <div className="hidden sm:block"><Field label={t.quoteDate} value={today} type="date" readOnly /></div>
                <Field
                  label={t.validUntil}
                  value={validUntil}
                  type="date"
                  min={today}
                  onChange={setValidUntil}
                />
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-gray-600">
                    {t.outputLanguage}
                  </span>
                  <select
                    value={quoteLocale}
                    onChange={(event) => {
                      const next = event.target.value as RentalQuoteLocale;
                      const previousDefaults = TEXT[quoteLocale], nextDefaults = TEXT[next];
                      if (deposit === previousDefaults.defaultDeposit) setDeposit(nextDefaults.defaultDeposit);
                      if (mileageAllowance === previousDefaults.defaultMileage) setMileageAllowance(nextDefaults.defaultMileage);
                      if (fuelPolicy === previousDefaults.defaultFuel) setFuelPolicy(nextDefaults.defaultFuel);
                      setQuoteLocale(next);
                    }}
                    className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F]"
                  >
                    <option value="he">{t.hebrew}</option>
                    <option value="en">{t.english}</option>
                  </select>
                </label>
              </div>

              {!confirmationOnly && <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
                <input
                  type="checkbox"
                  checked={documentMode === 'confirmation'}
                  onChange={(event) =>
                    setDocumentMode(
                      event.target.checked ? 'confirmation' : 'quote'
                    )
                  }
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[#2D5F5F]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-gray-900">
                    {t.confirmationToggle}
                  </span>
                  <span className="mt-0.5 block text-xs text-gray-500">
                    {t.confirmationHint}
                  </span>
                </span>
              </label>}
            </Section>

            </OptionalDetails>
            <Section id="customer" title={t.customer}>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field
                  label={t.customerName}
                  value={customerName}
                  onChange={setCustomerName}
                  required
                />
                <Field
                  label={t.customerPhone}
                  value={customerPhone}
                  onChange={setCustomerPhone}
                  type="tel"
                  inputMode="tel"
                  required
                />
                <Field
                  label={t.customerEmail}
                  value={customerEmail}
                  onChange={setCustomerEmail}
                  type="email"
                  inputMode="email"
                />
              </div>
            </Section>

            <Section id="rental" title={t.rental}>
              <datalist id="smartcar-branches">
                {BRANCHES.map((branch) => (
                  <option
                    key={branch.id}
                    value={
                      quoteLocale === 'he'
                        ? `${branch.streetHe}, ${branch.cityHe}`
                        : `${branch.streetEn}, ${branch.cityEn}`
                    }
                  />
                ))}
              </datalist>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field
                  label={t.pickupDate}
                  value={pickupDate}
                  onChange={(value) => {
                    setPickupDate(value);
                    if (returnDate < value) setReturnDate(value);
                  }}
                  type="date"
                  required
                />
                <Field
                  label={t.returnDate}
                  value={returnDate}
                  min={pickupDate}
                  onChange={setReturnDate}
                  type="date"
                  required
                />
                <Field
                  label={t.pickupTime}
                  value={pickupTime}
                  onChange={setPickupTime}
                  type="time"
                  required
                />
                <Field
                  label={t.returnTime}
                  value={returnTime}
                  onChange={setReturnTime}
                  type="time"
                  required
                />
                {/* A datalist suggests the branches without restricting the
                    value: any address in Israel can be typed in full. */}
                <Field
                  label={t.pickupLocation}
                  value={pickupLocation}
                  onChange={setPickupLocation}
                  list="smartcar-branches"
                  placeholder={t.locationPlaceholder}
                  required
                />
                <Field
                  label={t.returnLocation}
                  value={returnLocation}
                  onChange={setReturnLocation}
                  list="smartcar-branches"
                  placeholder={t.locationPlaceholder}
                  required
                />
                {confirmationOnly && <button type="button" disabled={!pickupLocation.trim()} onClick={() => setReturnLocation(pickupLocation)} className="min-h-11 rounded-xl border border-[#B8D8D8] px-3 text-sm font-bold text-[#2D5F5F] disabled:opacity-40 sm:col-span-2">{isHe ? 'העתקת מקום האיסוף גם להחזרה' : 'Use pickup location for return'}</button>}
              </div>
            </Section>
            </div>

            <section id="rental-vehicles" aria-labelledby="rental-vehicles-heading" className={`${mobileStep === 2 ? 'block' : 'hidden'} scroll-mt-3 ${confirmationOnly ? '' : 'lg:block'}`}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2
                  id="rental-vehicles-heading"
                  className="font-black text-gray-900"
                >
                  {t.vehicles}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setVehicles((current) => [
                      ...current,
                      emptyRentalVehicle(),
                    ])
                  }
                  disabled={vehicles.length >= MAX_VEHICLES}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-bold text-[#2D5F5F] hover:bg-[#edf5f4] disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t.addVehicle}
                </button>
              </div>

              <div className="space-y-3">
                {vehicles.map((vehicle, index) => (
                  <div
                    key={index}
                    className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm sm:p-4"
                  >
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="truncate font-bold text-gray-900">
                        {vehicle.name || `${t.vehicle} ${index + 1}`}
                      </h3>
                      {vehicles.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setVehicles((current) => current.filter((_, itemIndex) => itemIndex !== index));
                            setInventorySelection(current => Object.fromEntries(Object.entries(current).filter(([key]) => Number(key) !== index).map(([key, value]) => [Number(key) > index ? Number(key) - 1 : Number(key), value])));
                          }}
                          aria-label={`${t.removeVehicle} ${index + 1}`}
                          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>

                    {inventorySelection[index] && inventorySelection[index] !== MANUAL_VEHICLE && (
                      <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#B8D8D8] bg-[#F0F7F5] p-3">
                        {rentalVehicleImageUrl(vehicle.imageUrl) ? <img src={rentalVehicleImageUrl(vehicle.imageUrl)} alt={vehicle.name} className="h-16 w-24 shrink-0 rounded-lg bg-white object-contain" /> : <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-white text-xl">🚗</span>}
                        <div className="min-w-0"><p className="text-xs font-bold text-[#2D5F5F]">{isHe ? 'רכב מהמאגר' : 'Inventory vehicle'}</p><p className="font-black text-[#0D2B2B]">{vehicle.name} {vehicle.year}</p></div>
                      </div>
                    )}

                    <div className="mb-3 sm:hidden">
                      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#EEF6F2] p-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setVehiclePickerIndex((current) => current === index ? null : index);
                            setInventorySearch('');
                          }}
                          className={`min-h-11 rounded-xl px-2 text-sm font-black transition-colors ${vehiclePickerIndex === index || (inventorySelection[index] && inventorySelection[index] !== MANUAL_VEHICLE) ? 'bg-[#0D2B2B] text-white shadow-sm' : 'text-[#1F5A56]'}`}
                        >
                          {t.chooseFromInventory}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVehiclePickerIndex(null);
                            fillVehicleFromInventory(index, MANUAL_VEHICLE);
                          }}
                          className={`min-h-11 rounded-xl px-2 text-sm font-black transition-colors ${vehiclePickerIndex !== index && (!inventorySelection[index] || inventorySelection[index] === MANUAL_VEHICLE) ? 'bg-white text-[#0D2B2B] shadow-sm' : 'text-[#1F5A56]'}`}
                        >
                          {t.manualEntry}
                        </button>
                      </div>

                      {vehiclePickerIndex === index ? (
                        <div className="mt-2 rounded-2xl border border-[#CFE2D8] bg-[#F9FCFA] p-2">
                          <label className="relative block">
                            <span className="sr-only">{t.searchVehicle}</span>
                            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2D5F5F]" aria-hidden="true" />
                            <input
                              value={inventorySearch}
                              onChange={(event) => setInventorySearch(event.target.value)}
                              placeholder={t.searchVehicle}
                              className="min-h-11 w-full rounded-xl border border-[#B8D8D8] bg-white py-2 pe-3 ps-9 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F]"
                            />
                          </label>
                          <div className="mt-2 max-h-72 space-y-2 overflow-y-auto pe-0.5">
                            {inventory.filter((item) => `${item.make} ${item.model} ${item.category} ${item.year}`.toLocaleLowerCase().includes(inventorySearch.trim().toLocaleLowerCase())).map((item) => {
                              const selected = inventorySelection[index] === item.id;
                              return <button key={item.id} type="button" onClick={() => { fillVehicleFromInventory(index, item.id); setVehiclePickerIndex(null); }} className={`flex min-h-16 w-full items-center gap-3 rounded-xl border p-2 text-start transition-colors ${selected ? 'border-[#2D5F5F] bg-[#E5F3F3]' : 'border-slate-200 bg-white'}`}>
                                {(item.image_urls ?? []).some(image => rentalVehicleImageUrl(image)) ? <img src={(item.image_urls ?? []).map(rentalVehicleImageUrl).find(Boolean)} alt="" className="h-12 w-16 shrink-0 rounded-lg object-cover" /> : <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg bg-[#DDEDEC] text-xl text-[#2D5F5F]">🚗</span>}
                                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-black text-[#0D2B2B]">{item.make} {item.model}</span><span className="mt-0.5 block text-xs font-semibold text-slate-500">{item.category || '—'} · {item.year}</span></span>
                                <span className="shrink-0 text-sm font-black text-[#1F5A56]">₪{money(Number(item.price_per_day) || 0, adminLocale)}</span>
                              </button>;
                            })}
                            {!inventory.filter((item) => `${item.make} ${item.model} ${item.category} ${item.year}`.toLocaleLowerCase().includes(inventorySearch.trim().toLocaleLowerCase())).length ? <p className="px-3 py-6 text-center text-sm font-bold text-slate-500">{t.noVehiclesFound}</p> : null}
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <label className="mb-2.5 hidden sm:block">
                      <span className="mb-1 block text-xs font-medium text-gray-600">
                        {t.inventory}
                      </span>
                      <select
                        value={inventorySelection[index] ?? MANUAL_VEHICLE}
                        onChange={(event) =>
                          fillVehicleFromInventory(index, event.target.value)
                        }
                        className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F]"
                      >
                        <option value={MANUAL_VEHICLE}>{t.manual}</option>
                        {inventorySelection[index] && inventorySelection[index] !== MANUAL_VEHICLE && !inventory.some(item => item.id === inventorySelection[index]) && <option value={inventorySelection[index]}>{vehicle.name} {vehicle.year}</option>}
                        {inventory.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.make} {item.model} {item.year}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Field
                        id={`rental-vehicle-name-${index}`}
                        label={t.vehicleName}
                        value={vehicle.name}
                        onChange={(value) =>
                          updateVehicle(index, { name: value })
                        }
                        required
                      />
                      <Field
                        label={t.category}
                        value={vehicle.category}
                        onChange={(value) =>
                          updateVehicle(index, { category: value })
                        }
                      />
                      {/* The model year can be overridden or dropped: a
                          quotation sometimes names a year the inventory does
                          not carry, and sometimes should name none at all. */}
                      <div>
                        <span className="mb-1 block text-xs font-medium text-gray-600">
                          {t.year}
                        </span>
                        {vehicle.year ? (
                          <>
                            <div className="flex gap-2">
                              <input
                                id={`rental-vehicle-year-${index}`}
                                value={vehicle.year}
                                onChange={(event) =>
                                  updateVehicle(index, {
                                    year: event.target.value,
                                  })
                                }
                                inputMode="numeric"
                                dir="ltr"
                                className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const input = document.getElementById(
                                    `rental-vehicle-year-${index}`
                                  ) as HTMLInputElement | null;
                                  input?.focus();
                                  input?.select();
                                }}
                                className="min-h-11 shrink-0 rounded-lg border border-gray-300 px-3 text-xs font-bold text-[#2D5F5F] hover:bg-[#edf5f4]"
                              >
                                {t.editYear}
                              </button>
                              <button
                                type="button"
                                onClick={() => updateVehicle(index, { year: '' })}
                                className="min-h-11 shrink-0 rounded-lg border border-gray-300 px-3 text-xs font-bold text-red-600 hover:bg-red-50"
                              >
                                {t.removeYear}
                              </button>
                            </div>
                            <span className="mt-1 block text-[11px] text-gray-500">
                              {t.yearHint}
                            </span>
                          </>
                        ) : (
                          <div className="flex min-h-11 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                updateVehicle(index, {
                                  year: String(new Date().getFullYear()),
                                });
                                window.requestAnimationFrame(() => {
                                  const input = document.getElementById(
                                    `rental-vehicle-year-${index}`
                                  ) as HTMLInputElement | null;
                                  input?.focus();
                                  input?.select();
                                });
                              }}
                              className="min-h-11 rounded-lg border border-gray-300 px-3 text-xs font-bold text-[#2D5F5F] hover:bg-[#edf5f4]"
                            >
                              {t.addYear}
                            </button>
                            <span className="text-[11px] text-gray-500">
                              {t.yearRemoved}
                            </span>
                          </div>
                        )}
                      </div>
                      <Field
                        label={t.dailyPrice}
                        value={String(vehicle.dailyPrice)}
                        onChange={(value) =>
                          updateVehicle(index, {
                            dailyPrice: Number(value) || 0,
                          })
                        }
                        type="number"
                        inputMode="decimal"
                        min="0"
                      />
                      <Field
                        label={t.quantity}
                        value={String(vehicle.quantity)}
                        onChange={(value) =>
                          updateVehicle(index, {
                            quantity: Math.max(1, Number(value) || 1),
                          })
                        }
                        type="number"
                        inputMode="numeric"
                        min="1"
                      />
                      <div className="hidden sm:block"><Field
                        label={t.imageUrl}
                        value={vehicle.imageUrl}
                        onChange={(value) =>
                          updateVehicle(index, { imageUrl: value })
                        }
                        dir="ltr"
                      /></div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <div className={mobileStep === 3 ? (confirmationOnly ? 'block' : 'block lg:contents') : (confirmationOnly ? 'hidden' : 'hidden lg:contents')}>
            <OptionalDetails enabled={confirmationOnly} summary={`${isHe ? 'תוספות להזמנה' : 'Booking extras'} · ${extras.filter(extra => extra.selected).length}`}>
            <section aria-labelledby="rental-extras-heading">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2
                  id="rental-extras-heading"
                  className="font-black text-gray-900"
                >
                  {t.extras}
                </h2>
                <button
                  type="button"
                  onClick={addCustomExtra}
                  disabled={extras.length >= MAX_EXTRAS}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-bold text-[#2D5F5F] hover:bg-[#edf5f4] disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t.addExtra}
                </button>
              </div>

              <div className="space-y-2.5">
                {extras.map((extra, index) => (
                  <div
                    key={extra.id}
                    className={`rounded-2xl border bg-white p-3 transition-colors ${
                      extra.selected
                        ? 'border-[#86aaa5] shadow-sm'
                        : 'border-gray-200'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-gray-800">
                        <input
                          type="checkbox"
                          checked={extra.selected}
                          onChange={(event) =>
                            updateExtra(index, { selected: event.target.checked })
                          }
                          aria-label={`${t.selected}: ${
                            quoteLocale === 'he' ? extra.labelHe : extra.labelEn
                          }`}
                          className="h-5 w-5 accent-[#2D5F5F]"
                        />
                        {quoteLocale === 'he' ? extra.labelHe : extra.labelEn}
                      </label>
                      {!RENTAL_EXTRA_PRESETS.some(
                        (preset) => preset.id === extra.id
                      ) ? (
                        <button
                          type="button"
                          onClick={() => removeExtra(index)}
                          aria-label={t.removeExtra}
                          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                    {extra.selected ? <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Field
                        label={t.extraNameHe}
                        value={extra.labelHe}
                        onChange={(value) =>
                          updateExtra(index, { labelHe: value })
                        }
                      />
                      <Field
                        label={t.extraNameEn}
                        value={extra.labelEn}
                        onChange={(value) =>
                          updateExtra(index, { labelEn: value })
                        }
                        dir="ltr"
                      />
                      <Field
                        label={t.price}
                        value={String(extra.price)}
                        onChange={(value) =>
                          updateExtra(index, { price: Number(value) || 0 })
                        }
                        type="number"
                        inputMode="decimal"
                        min="0"
                      />
                      <Field
                        label={t.quantity}
                        value={String(extra.quantity)}
                        onChange={(value) =>
                          updateExtra(index, {
                            quantity: Math.max(1, Number(value) || 1),
                          })
                        }
                        type="number"
                        inputMode="numeric"
                        min="1"
                      />
                      <label className="block sm:col-span-2">
                        <span className="mb-1 block text-xs font-medium text-gray-600">
                          {t.billing}
                        </span>
                        <select
                          value={extra.billing}
                          onChange={(event) =>
                            updateExtra(index, {
                              billing: event.target.value as ExtraBilling,
                            })
                          }
                          className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F]"
                        >
                          <option value="day">{t.perDay}</option>
                          <option value="flat">{t.flat}</option>
                        </select>
                      </label>
                    </div> : null}
                  </div>
                ))}
              </div>
            </section>

            </OptionalDetails>
            <Section id="rental-terms" title={t.termsAndPrice}>
              <datalist id="rental-insurance-options">
                {INSURANCE_SUGGESTIONS[quoteLocale].map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field
                  label={t.insurance}
                  value={insuranceCoverage}
                  onChange={setInsuranceCoverage}
                  list="rental-insurance-options"
                  hint={t.insuranceHint}
                  required
                />
                <Field
                  label={t.deductible}
                  value={deductible}
                  onChange={setDeductible}
                  placeholder={t.deductiblePlaceholder}
                />
                <Field
                  label={t.mileage}
                  value={mileageAllowance}
                  onChange={setMileageAllowance}
                />
                <Field
                  label={t.deposit}
                  value={deposit}
                  onChange={setDeposit}
                />
                <Field
                  label={t.fuelPolicy}
                  value={fuelPolicy}
                  onChange={setFuelPolicy}
                />
                <DeliveryFeeCalculator key={JSON.stringify([pickupLocation, returnLocation])} pickup={pickupLocation} collection={returnLocation} isHe={isHe} onApply={setDeliveryFee} />
                <Field
                  label={t.deliveryFee}
                  value={String(deliveryFee)}
                  onChange={(value) => setDeliveryFee(Number(value) || 0)}
                  type="number"
                  inputMode="decimal"
                  min="0"
                />
                <Field
                  label={t.discount}
                  value={String(discount)}
                  onChange={(value) => setDiscount(Number(value) || 0)}
                  type="number"
                  inputMode="decimal"
                  min="0"
                />
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-gray-600">
                    {t.vat}
                  </span>
                  <select
                    value={vatMode}
                    onChange={(event) =>
                      setVatMode(event.target.value as VatMode)
                    }
                    className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F]"
                  >
                    <option value="included">{t.vatIncluded}</option>
                    <option value="excluded">{t.vatExcluded}</option>
                    <option value="not_applicable">
                      {t.vatNotApplicable}
                    </option>
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-medium text-gray-600">
                    {t.notes}
                  </span>
                  <textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    rows={3}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F]"
                  />
                </label>
              </div>
            </Section>
            </div>
          </div>
        </div>
      </div>

      <div className={`fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-[#CFE2D8] bg-white/95 px-3 py-3 shadow-[0_-10px_30px_rgba(13,43,43,0.12)] backdrop-blur md:bottom-0 md:start-64 ${confirmationOnly ? '' : 'lg:hidden'}`} style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto flex max-w-xl flex-wrap gap-2">
          {confirmationOnly && mobileStep > 1 && <button type="button" onClick={() => changeMobileStep(mobileStep - 1)} className="min-h-12 shrink-0 rounded-2xl border border-[#B8D8D8] px-4 text-sm font-bold text-[#2D5F5F]">{isHe ? 'חזרה' : 'Back'}</button>}
          {mobileStep < 4 ? (
            <button type="button" onClick={() => changeMobileStep(mobileStep + 1)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#0D2B2B] text-sm font-black text-white shadow-[0_10px_20px_rgba(13,43,43,0.2)]">
              {isHe ? `המשך: ${mobileSteps[mobileStep].label}` : `Continue: ${mobileSteps[mobileStep].label}`}
              <ChevronDown className="h-4 w-4 -rotate-90" aria-hidden="true" />
            </button>
          ) : <>
            <button type="button" onClick={handleDownload} disabled={busy !== null} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-[#B8D8D8] bg-white text-sm font-black text-[#1F5A56] disabled:opacity-50"><Download className="h-4 w-4" />{busy === 'pdf' ? t.downloading : t.download}</button>
            <button type="button" onClick={handleWhatsApp} disabled={busy !== null} className="flex min-h-12 min-w-[130px] flex-[1.25] items-center justify-center gap-2 rounded-2xl bg-[#17a857] text-sm font-black text-white shadow-[0_10px_20px_rgba(23,168,87,0.24)] disabled:opacity-50"><MessageCircle className="h-5 w-5" />{busy === 'whatsapp' ? t.preparingWhatsapp : t.whatsapp}</button>
            {!loginUrl.startsWith('/driver/') && <button type="button" onClick={requestEmail} disabled={busy !== null} className="flex min-h-12 basis-full items-center justify-center gap-1.5 rounded-2xl bg-[#2D5F5F] px-2 text-sm font-black text-white disabled:opacity-50"><Mail className="h-4 w-4 shrink-0" />{isHe ? 'שליחה במייל' : 'Send by email'}</button>}
          </>}
        </div>
      </div>
      <AdminSheet open={emailConfirm} onClose={() => {if (!busy) setEmailConfirm(false)}} title={isHe ? 'שליחת מסמך במייל' : 'Send document by email'} busy={busy === 'email'} footer={<div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy !== null} onClick={() => setEmailConfirm(false)} className="min-h-12 rounded-xl border font-bold">{isHe ? 'ביטול' : 'Cancel'}</button><button type="button" disabled={busy !== null} onClick={handleEmail} className="min-h-12 rounded-xl bg-[#2D5F5F] font-bold text-white">{busy === 'email' ? (isHe ? 'שולח…' : 'Sending…') : (isHe ? 'שלח PDF ללקוח' : 'Send PDF')}</button></div>}><p className="break-all text-base">{isHe ? 'המסמך המעוצב יישלח לכתובת:' : 'The PDF will be sent to:'} <bdi className="font-bold">{customerEmail}</bdi></p>{error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}</AdminSheet>
    </main>
  );
}

function OptionalDetails({ enabled, summary, children }: { enabled: boolean; summary: string; children: React.ReactNode }) {
  if (!enabled) return <>{children}</>;
  return <details className="mb-3 rounded-2xl border border-gray-200 bg-white p-3">
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-[#2D5F5F]">{summary}</summary>
    {children}
  </details>;
}

function Section({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-3 rounded-2xl border border-gray-200 bg-white p-3 shadow-sm sm:p-4">
      <h2 className="mb-2 font-black text-gray-900">{title}</h2>
      {children}
    </section>
  );
}

/** No paid routing API: the representative checks the driving distance in Maps,
 * enters the verified shortest branch distance, and applies the tariff. */
function DeliveryFeeCalculator({ pickup, collection, isHe, onApply }: {
  pickup: string;
  collection: string;
  isHe: boolean;
  onApply: (fee: number) => void;
}) {
  const [distances, setDistances] = useState(['', '']);
  const legs = [pickup, collection];
  const fees = legs.map((location, index) => {
    const type = deliveryLocationType(location);
    if (type === 'branch' || type === 'empty') return 0;
    if (type === 'airport') return AIRPORT_SURCHARGE_ILS;
    return distances[index].trim() === '' ? null : deliveryFeeForDistance(Number(distances[index]));
  });
  if (!legs.some(location => ['address', 'airport'].includes(deliveryLocationType(location)))) return null;
  const total = fees.some(fee => fee === null) ? null : fees.reduce<number>((sum, fee) => sum + (fee ?? 0), 0);
  return (
    <details className="rounded-xl border border-[#B8D8D8] bg-[#F4F7F7] p-3 sm:col-span-2">
      <summary className="cursor-pointer font-bold text-[#2D5F5F]">{isHe ? 'מחשבון דמי מסירה ואיסוף' : 'Delivery and collection calculator'}</summary>
      <p className="mt-2 text-xs text-gray-600">{isHe ? 'בדקו מרחק נסיעה מכל סניף במפות והזינו את המרחק הקצר ביותר. נתב״ג: 150 ₪ לכל כיוון.' : 'Check driving distance from each branch in Maps and enter the shortest distance. Airport: ₪150 each way.'}</p>
      {legs.map((location, index) => {
        const type = deliveryLocationType(location);
        if (type !== 'address' && type !== 'airport') return null;
        return (
          <div key={index} className="mt-3 rounded-lg bg-white p-3">
            <p className="text-sm font-bold">{index === 0 ? (isHe ? 'מסירה ללקוח' : 'Delivery to customer') : (isHe ? 'איסוף מהלקוח' : 'Collection from customer')}</p>
            {type === 'address' && <>
              <div className="mt-2 flex flex-wrap gap-2">
                {BRANCHES.filter(branch => branch.id !== 'airport').map(branch => (
                  <a key={branch.id} href={mapsDeliveryDirections(branch, location, index === 1)} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center rounded-lg border border-[#B8D8D8] px-3 text-sm text-[#2D5F5F]">
                    {isHe ? branch.nameHe : branch.nameEn} ↗
                  </a>
                ))}
              </div>
              <label className="mt-2 block text-sm">
                {isHe ? 'מרחק נסיעה מאומת (ק״מ)' : 'Verified driving distance (km)'}
                <input type="number" min="0" step="0.1" value={distances[index]} onChange={event => setDistances(previous => previous.map((value, i) => i === index ? event.target.value : value))} className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base" />
              </label>
            </>}
            <p className="mt-2 text-sm font-bold">{fees[index] === null ? (isHe ? 'נדרש מרחק מאומת או הצעת מחיר מעל 50 ק״מ' : 'Verified distance or manual quote over 50 km required') : `₪${fees[index]}`}</p>
          </div>
        );
      })}
      <button type="button" disabled={total === null} onClick={() => total !== null && onApply(total)} className="mt-3 min-h-11 w-full rounded-lg bg-[#2D5F5F] text-sm font-bold text-white disabled:opacity-50">
        {total === null ? (isHe ? 'השלימו בדיקת מרחק' : 'Complete distance check') : (isHe ? `החלת דמי מסירה ₪${total}` : `Apply delivery fee ₪${total}`)}
      </button>
    </details>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
  readOnly = false,
  required = false,
  inputMode,
  min,
  list,
  dir,
  placeholder,
  hint,
}: {
  id?: string;
  label: string;
  value: string;
  onChange?: (value: string) => void;
  type?: string;
  readOnly?: boolean;
  required?: boolean;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  min?: string;
  list?: string;
  dir?: 'ltr' | 'rtl';
  placeholder?: string;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-600">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </span>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        readOnly={readOnly}
        required={required}
        inputMode={inputMode}
        min={min}
        list={list}
        // A time input inherits the form's RTL direction and renders 09:00 as
        // 00:09. The field's own direction is LTR; the label and the rest of the
        // form stay as they are.
        dir={dir ?? (type === 'time' ? 'ltr' : undefined)}
        placeholder={placeholder}
        className={`min-h-11 w-full rounded-lg border px-3 text-base outline-none focus:ring-2 focus:ring-[#2D5F5F] ${
          readOnly
            ? 'border-gray-200 bg-gray-50 text-gray-500'
            : 'border-gray-300 bg-white'
        }`}
      />
      {hint ? (
        <span className="mt-1 block text-[11px] text-gray-500">{hint}</span>
      ) : null}
    </label>
  );
}

function SummaryItem({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] text-[#b7cbc7]">{label}</dt>
      <dd
        className={
          strong
            ? 'mt-0.5 text-lg font-black text-[#f3a466]'
            : 'mt-0.5 text-sm font-bold'
        }
      >
        {value}
      </dd>
    </div>
  );
}
