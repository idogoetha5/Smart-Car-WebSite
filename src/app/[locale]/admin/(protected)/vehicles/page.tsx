'use client';

import { useMemo, useState } from 'react';
import useSWR from 'swr';
import { HttpError, fetcher } from '@/lib/swr';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Pencil, Trash2, X } from 'lucide-react';
import VehicleImageUpload from '@/components/admin/VehicleImageUpload';
import { composeVehicleGallery } from '@/lib/admin-vehicle-gallery';

const CATEGORIES = ['MINI', 'ECONOMY', 'COMPACT', 'SEDAN', 'CROSSOVER', 'SUV', 'LUXURY', 'VAN', 'COMMERCIAL', 'ELECTRIC'];
const FUEL_TYPES = ['GASOLINE', 'DIESEL', 'ELECTRIC', 'HYBRID'];
const TRANSMISSIONS = ['AUTOMATIC', 'MANUAL'];
const COLORS_HE = ['לבן', 'שחור', 'אפור', 'כסף', 'כחול', 'אדום', 'ירוק', 'חום'];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Vehicle = any;

const EMPTY_VEHICLE = {
  make: '', model: '', year: new Date().getFullYear(),
  category: 'ECONOMY', color_he: 'לבן', color_en: '', price_per_day: 150,
  display_price_per_day: '' as number | '', minimum_daily_price: '' as number | '',
  fuel_type: 'GASOLINE', transmission: 'AUTOMATIC',
  seats: 5, doors: 4, is_available: true, is_featured: false,
  image_urls: [] as string[],
  price_per_month: 2000, deposit_amount: 1500, total_units: 1,
  description_he: '', description_en: '',
};

type VehicleForm = typeof EMPTY_VEHICLE;

interface FieldDef { label: string; key: keyof VehicleForm; type: string; placeholder: string }
interface SelectDef { label: string; key: keyof VehicleForm; options: string[] }

export default function AdminVehiclesPage() {
  const [showAddForm, setShowAddForm] = useState(false);
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null);
  const [form, setForm] = useState<VehicleForm>({ ...EMPTY_VEHICLE });
  const [imageUrl, setImageUrl] = useState('');
  const [additionalImages, setAdditionalImages] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [search, setSearch] = useState('');
  const router = useRouter();
  const locale = useLocale();

  // This route answers with a bare array rather than the `{ data }` envelope
  // the rest of the admin API uses, so it takes the plain fetcher.
  const { data, isLoading: loading, mutate: refetchVehicles } = useSWR<Vehicle[]>(
    '/api/admin/vehicles',
    fetcher,
    {
      // Bouncing an expired session to the login screen is SWR's own failure
      // callback, not an effect watching an error flag.
      onError: (err) => {
        if (err instanceof HttpError && err.status === 401) router.push('/he/admin/login');
      },
    },
  );
  const vehicles = useMemo(() => (Array.isArray(data) ? data : []), [data]);

  const openEdit = (v: Vehicle) => {
    setSaveError('');
    setEditVehicle(v);
    setForm({
      make: v.make ?? '',
      model: v.model ?? '',
      year: v.year ?? new Date().getFullYear(),
      category: v.category ?? 'ECONOMY',
      color_he: v.color_he ?? 'לבן',
      color_en: v.color_en ?? '',
      price_per_day: v.price_per_day ?? 150,
      display_price_per_day: v.display_price_per_day ?? '',
      minimum_daily_price: v.minimum_daily_price ?? '',
      fuel_type: v.fuel_type ?? 'GASOLINE',
      transmission: v.transmission ?? 'AUTOMATIC',
      seats: v.seats ?? 5,
      doors: v.doors ?? 4,
      is_available: v.is_available ?? true,
      is_featured: v.is_featured ?? false,
      image_urls: v.image_urls ?? [],
      price_per_month: v.price_per_month ?? 2000,
      deposit_amount: v.deposit_amount ?? 1500,
      total_units: v.total_units ?? 1,
      description_he: v.description_he ?? '',
      description_en: v.description_en ?? '',
    });
    setImageUrl((v.image_urls ?? [])[0] ?? '');
    setAdditionalImages([]);
    setShowAddForm(false);
  };

  const openAdd = () => {
    setSaveError('');
    setEditVehicle(null);
    setForm({ ...EMPTY_VEHICLE });
    setImageUrl('');
    setAdditionalImages([]);
    setShowAddForm(true);
  };

  const closeModal = () => { if (!uploading && !saving) { setShowAddForm(false); setEditVehicle(null); } };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`למחוק את ${name}?`)) return;
    await fetch(`/api/admin/vehicles/${id}`, { method: 'DELETE' });
    refetchVehicles();
  };

  const handleToggle = async (id: string, current: boolean) => {
    await fetch(`/api/admin/vehicles/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_available: !current }),
    });
    refetchVehicles();
  };

  const handleSave = async () => {
    if (saving || uploading) return;
    setSaving(true);
    setSaveError('');
    const payload = { ...form, display_price_per_day: form.display_price_per_day === '' ? null : Number(form.display_price_per_day), minimum_daily_price: form.minimum_daily_price === '' ? null : Number(form.minimum_daily_price), image_urls: composeVehicleGallery(imageUrl, form.image_urls, additionalImages) };
    try {
      const response = await fetch(editVehicle ? `/api/admin/vehicles/${editVehicle.id}` : '/api/admin/vehicles', {
        method: editVehicle ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || 'שמירת הרכב נכשלה. נסה שוב.');
      }
      setShowAddForm(false);
      setEditVehicle(null);
      void refetchVehicles();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'שמירת הרכב נכשלה. נסה שוב.');
    } finally {
      setSaving(false);
    }
  };

  const set = (key: keyof VehicleForm, value: string | number | boolean) =>
    setForm(prev => ({ ...prev, [key]: value }));

  const isOpen = showAddForm || editVehicle !== null;

  const textFields: FieldDef[] = [
    { label: 'יצרן', key: 'make', type: 'text', placeholder: 'Kia' },
    { label: 'דגם', key: 'model', type: 'text', placeholder: 'Picanto' },
    { label: 'שנה', key: 'year', type: 'number', placeholder: '2024' },
    { label: 'מחיר ליום ₪', key: 'price_per_day', type: 'number', placeholder: '150' },
    { label: 'מחיר לחודש ₪', key: 'price_per_month', type: 'number', placeholder: '2000' },
    { label: 'פיקדון ₪', key: 'deposit_amount', type: 'number', placeholder: '1500' },
    { label: 'מושבים', key: 'seats', type: 'number', placeholder: '5' },
    { label: 'דלתות', key: 'doors', type: 'number', placeholder: '4' },
    { label: 'יחידות', key: 'total_units', type: 'number', placeholder: '1' },
    { label: 'צבע (EN)', key: 'color_en', type: 'text', placeholder: 'White' },
  ];

  const selectFields: SelectDef[] = [
    { label: 'קטגוריה', key: 'category', options: CATEGORIES },
    { label: 'סוג דלק', key: 'fuel_type', options: FUEL_TYPES },
    { label: 'הילוכים', key: 'transmission', options: TRANSMISSIONS },
    { label: 'צבע (HE)', key: 'color_he', options: COLORS_HE },
  ];

  if (loading) return (
    <div className="p-4 sm:p-8">
      <div className="animate-pulse space-y-4">
        {[1,2,3].map(i => <div key={i} className="h-12 bg-gray-200 rounded-xl" />)}
      </div>
    </div>
  );

  return (
    <div className="p-4 sm:p-8" dir="rtl">
      <div className="mb-6 flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-3xl font-black text-gray-900">ניהול רכבים</h1>
          <p className="text-gray-500 mt-1">{vehicles.length} רכבים</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href={`/${locale}/admin/pricing`} className="flex min-h-11 items-center justify-center rounded-xl border border-[#2D5F5F] px-4 text-sm font-black text-[#2D5F5F] hover:bg-[#eef6f6]">
            מחירי רכבים
          </Link>
          <button
            onClick={openAdd}
            className="flex min-h-11 items-center justify-center gap-2 px-5 bg-[#E8743B] text-white font-semibold rounded-xl hover:bg-orange-600 transition-colors"
          >
            + הוסף רכב
          </button>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {isOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-label={editVehicle ? 'עריכת רכב' : 'הוספת רכב'} className="bg-white rounded-2xl p-4 sm:p-6 w-full max-w-2xl max-h-[90dvh] overflow-y-auto text-right shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-bold">
                {editVehicle ? `ערוך — ${editVehicle.make} ${editVehicle.model}` : 'הוסף רכב חדש'}
              </h2>
              <button onClick={closeModal} disabled={uploading || saving} aria-label="סגירה" className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-40">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2"><VehicleImageUpload value={imageUrl} onChange={setImageUrl} onBusyChange={setUploading} disabled={saving || uploading} /></div>
              <div className="sm:col-span-2 space-y-2">
                {form.image_urls.length > 1 && <p className="text-xs text-gray-600">{form.image_urls.length - 1} תמונות קיימות בגלריה יישמרו ללא שינוי.</p>}
                {additionalImages.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" aria-label="תמונות חדשות בגלריה">
                    {additionalImages.map((url, index) => (
                      <div key={url} className="relative rounded-xl border border-gray-200 bg-white overflow-hidden">
                        <div className="relative h-24"><Image src={url} alt={`תמונה נוספת ${index + 1}`} fill sizes="160px" className="object-contain" unoptimized /></div>
                        <button type="button" aria-label={`הסרת תמונה נוספת ${index + 1} מהטופס`} disabled={saving || uploading} onClick={() => setAdditionalImages(prev => prev.filter(value => value !== url))} className="absolute top-1 left-1 rounded-lg bg-white p-1 text-gray-600 shadow hover:text-red-600 disabled:opacity-40"><X className="h-4 w-4" /></button>
                      </div>
                    ))}
                  </div>
                )}
                <VehicleImageUpload additional value="" onChange={url => { if (url) setAdditionalImages(prev => prev.includes(url) ? prev : [...prev, url]); }} onBusyChange={setUploading} disabled={saving || uploading} />
              </div>
              {/* Text / number fields */}
              {textFields.map(f => (
                <div key={f.key}>
                  <label className="text-xs text-gray-600 block mb-1">{f.label}</label>
                  <input
                    type={f.type}
                    placeholder={f.placeholder}
                    value={form[f.key] as string | number}
                    onChange={e => set(f.key, f.type === 'number' ? Number(e.target.value) : e.target.value)}
                    className="w-full min-h-11 p-3 border border-gray-200 rounded-lg text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F]"
                  />
                </div>
              ))}

              {([
                ['display_price_per_day', 'מחיר ״החל מ־״ לתצוגה בלבד ₪'],
                ['minimum_daily_price', 'מינימום להזמנה ליום, גם אחרי הנחות ₪'],
              ] as const).map(([key, label]) => (
                <label key={key} className="block text-xs text-gray-600">
                  {label}
                  <input type="number" min="0.01" step="0.01" value={form[key]}
                    placeholder="ללא מחיר נפרד"
                    onChange={e => set(key, e.target.value === '' ? '' : Number(e.target.value))}
                    className="mt-1 w-full min-h-11 p-3 border border-gray-200 rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-[#2D5F5F]" />
                </label>
              ))}

              {/* Select fields */}
              {selectFields.map(f => (
                <div key={f.key}>
                  <label className="text-xs text-gray-600 block mb-1">{f.label}</label>
                  <select
                    value={form[f.key] as string}
                    onChange={e => set(f.key, e.target.value)}
                    className="w-full min-h-11 p-3 border border-gray-200 rounded-lg text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F] bg-white"
                  >
                    {f.options.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
              ))}

              {/* Description HE */}
              <div className="sm:col-span-2">
                <label className="text-xs text-gray-600 block mb-1">תיאור (עברית)</label>
                <textarea
                  rows={2}
                  value={form.description_he}
                  onChange={e => set('description_he', e.target.value)}
                  className="w-full p-3 border border-gray-200 rounded-lg text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F] resize-none"
                />
              </div>

              {/* Description EN */}
              <div className="sm:col-span-2">
                <label className="text-xs text-gray-600 block mb-1">תיאור (אנגלית)</label>
                <textarea
                  rows={2}
                  value={form.description_en}
                  onChange={e => set('description_en', e.target.value)}
                  className="w-full p-3 border border-gray-200 rounded-lg text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F] resize-none"
                  dir="ltr"
                />
              </div>

              {/* Checkboxes */}
              <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={e => set('is_featured', e.target.checked)}
                    className="rounded"
                  />
                  מומלץ (דף הבית)
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_available}
                    onChange={e => set('is_available', e.target.checked)}
                    className="rounded"
                  />
                  מוצג בקטלוג האתר
                </label>
              </div>
            </div>

            {saveError && <p role="alert" className="mt-4 text-sm text-red-700">{saveError}</p>}
            <div className="sticky bottom-0 -mx-4 mt-5 flex gap-3 border-t border-gray-100 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:border-0 sm:p-0">
              <button
                onClick={handleSave}
                disabled={saving || uploading || !form.make || !form.model}
                className="flex-1 bg-[#E8743B] disabled:opacity-50 text-white py-2.5 rounded-xl font-bold text-sm"
              >
                {saving ? 'שומר...' : (editVehicle ? 'עדכן רכב' : 'שמור רכב')}
              </button>
              <button
                onClick={closeModal}
                disabled={saving || uploading}
                className="flex-1 border border-gray-200 py-2.5 rounded-xl text-sm text-gray-600 hover:bg-gray-50"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="mb-4">
        <input
          type="text"
          placeholder="חיפוש לפי מותג..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full sm:w-72 p-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5F5F] text-right"
        />
      </div>

      {/* Table */}
      {(() => {
        const filtered = vehicles.filter(v => v.make?.toLowerCase().includes(search.toLowerCase()));
        return (
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        {filtered.length === 0 ? (
          <p className="text-center text-gray-400 py-12">
            {vehicles.length === 0 ? 'אין רכבים עדיין' : 'לא נמצאו תוצאות'}
          </p>
        ) : (
          <>
          <div className="divide-y divide-gray-100 sm:hidden">
            {filtered.map((v) => (
              <article key={v.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-[#0D2B2B]">{v.make} {v.model}</h2>
                    <p className="mt-0.5 text-sm text-gray-500">{v.year} · {v.category} · {v.color_he || v.color || 'ללא צבע'}</p>
                  </div>
                  <button onClick={() => handleToggle(v.id, v.is_available)} aria-label={v.is_available ? 'הסר מהקטלוג הציבורי' : 'הצג בקטלוג הציבורי'} className={`min-h-10 rounded-full px-3 text-sm font-bold ${v.is_available ? 'bg-[#E5F3F3] text-[#2D5F5F]' : 'bg-gray-100 text-gray-600'}`}>
                    {v.is_available ? 'מוצג באתר' : 'צי פנימי'}
                  </button>
                </div>
                <p className="mt-3 text-lg font-black text-[#2D5F5F]">₪{v.price_per_day} <span className="text-sm font-medium text-gray-500">ליום</span></p>
                <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                  <button onClick={() => openEdit(v)} className="min-h-12 rounded-xl bg-[#2D5F5F] px-4 text-sm font-black text-white">עריכת רכב</button>
                  <button onClick={() => handleDelete(v.id, `${v.make} ${v.model}`)} aria-label={`מחיקת ${v.make} ${v.model}`} className="min-h-12 rounded-xl border border-red-200 px-4 text-red-700"><Trash2 className="h-5 w-5" /></button>
                </div>
              </article>
            ))}
          </div>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-sm text-right">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="p-4 font-semibold text-gray-500">רכב</th>
                  <th className="p-4 font-semibold text-gray-500">קטגוריה</th>
                  <th className="p-4 font-semibold text-gray-500">צבע</th>
                  <th className="p-4 font-semibold text-gray-500">מחיר/יום</th>
                  <th className="p-4 font-semibold text-gray-500">תצוגה באתר</th>
                  <th className="p-4 font-semibold text-gray-500">פעולות</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map((v) => (
                  <tr key={v.id} className="hover:bg-gray-50 transition-colors">
                    <td className="p-4 font-medium text-gray-900">{v.make} {v.model} <span className="text-xs text-gray-400 font-normal">{v.year}</span></td>
                    <td className="p-4 text-gray-600">{v.category}</td>
                    <td className="p-4 text-gray-600">{v.color_he || v.color || '—'}</td>
                    <td className="p-4 text-gray-700 font-semibold">₪{v.price_per_day}</td>
                    <td className="p-4">
                      <button
                        onClick={() => handleToggle(v.id, v.is_available)} aria-label={v.is_available ? 'הסר מהקטלוג הציבורי' : 'הצג בקטלוג הציבורי'}
                        className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                          v.is_available
                            ? 'bg-[#E5F3F3] text-[#2D5F5F] hover:bg-[#D5E4E4]'
                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                      >
                        {v.is_available ? 'מוצג באתר' : 'צי פנימי'}
                      </button>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEdit(v)}
                          title="ערוך"
                          className="flex items-center gap-1 bg-[#2D5F5F] hover:bg-[#1a3f3f] text-white px-3 py-1.5 rounded-lg text-xs transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          ערוך
                        </button>
                        <button
                          onClick={() => handleDelete(v.id, `${v.make} ${v.model}`)}
                          title="מחק"
                          className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
        );
      })()}
    </div>
  );
}
