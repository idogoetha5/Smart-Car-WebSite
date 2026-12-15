'use client';

import { useMemo, useState } from 'react';
import type { Vehicle, VehicleFilters } from '@/types';
import VehicleGrid from '@/components/catalog/VehicleGrid';
import VehicleFiltersPanel from '@/components/catalog/VehicleFilters';
import VehicleSearch from '@/components/catalog/VehicleSearch';
import { vehicleHebrewName } from '@/lib/vehicle-search-metadata';

const CATEGORY_ORDER: Record<string, number> = {
  MINI: 0, ECONOMY: 1, COMPACT: 2, SEDAN: 3,
  CROSSOVER: 4, SUV: 5, LUXURY: 6, VAN: 7, COMMERCIAL: 8, ELECTRIC: 9,
};

/** Same advertised price as the undated VehicleCard, never a booking amount. */
function displayedPrice(vehicle: Vehicle) {
  return vehicle.displayPricePerDay ?? vehicle.pricePerDay;
}

export function catalogPriceRange(vehicles: readonly Vehicle[]) {
  const step = 5;
  const prices = vehicles.map(displayedPrice).filter(price => Number.isFinite(price) && price >= 0);
  if (!prices.length) return { min: 100, max: 1000, step };
  const min = Math.min(100, Math.floor(Math.min(...prices) / step) * step);
  const max = Math.max(min + step, Math.ceil(Math.max(...prices) / step) * step);
  return { min, max, step };
}

function normalizeSearch(text: string) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/['"׳״‘’“”]/g, '')
    .replace(/[\u05BE\u2010-\u2015-]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

export function filterCatalogVehicles(
  vehicles: Vehicle[],
  filters: VehicleFilters,
  search: string,
): Vehicle[] {
  let list = vehicles;

  if (filters.category && filters.category !== 'ALL') {
    if (filters.category === 'ECONOMY_COMPACT') {
      list = list.filter(v => v.category === 'ECONOMY' || v.category === 'COMPACT');
    } else {
      list = list.filter(v => v.category === filters.category);
    }
  }
  if (filters.transmission && filters.transmission !== 'ALL') {
    list = list.filter(v => v.transmission === filters.transmission);
  }
  if (filters.fuelType && filters.fuelType !== 'ALL') {
    list = list.filter(v => v.fuelType === filters.fuelType);
  }
  if (filters.maxPricePerDay != null) {
    list = list.filter(v => displayedPrice(v) <= filters.maxPricePerDay!);
  }
  if (filters.seats != null) {
    const s = filters.seats;
    list = list.filter(v => (s >= 8 ? v.seats >= 8 : v.seats === s));
  }
  const query = normalizeSearch(search);
  if (query) {
    list = list.filter(v => {
      const english = normalizeSearch(`${v.make} ${v.model} ${v.year}`);
      const hebrewName = vehicleHebrewName(v);
      const hebrew = hebrewName ? normalizeSearch(`${hebrewName} ${v.year}`) : '';
      return english.includes(query) || hebrew.includes(query);
    });
  }

  const sorted = [...list].sort(
    (a, b) => (CATEGORY_ORDER[a.category] ?? 99) - (CATEGORY_ORDER[b.category] ?? 99)
  );
  const seen = new Set<string>();
  return sorted.filter(v => {
    const key = `${v.make} ${v.model}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The full available fleet arrives already fetched from the server (see
 * page.tsx) — this only filters/sorts/searches over it in the browser.
 * There is no client fetch here at all, unlike the old useVehicles/SWR
 * version: that was the actual cause of the catalogue's initial HTML
 * having no vehicles (and no links to their /rental/[id] pages) for
 * crawlers to see.
 */
export default function CatalogResults({ initialVehicles }: { initialVehicles: Vehicle[] }) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<VehicleFilters>({ isAvailable: true });

  const priceRange = useMemo(() => catalogPriceRange(initialVehicles), [initialVehicles]);
  const filtered = useMemo(
    () => filterCatalogVehicles(initialVehicles, filters, search),
    [initialVehicles, filters, search]
  );

  return (
    <div className="flex flex-col lg:flex-row gap-8">
      <aside className="lg:w-72 shrink-0">
        <div className="sticky top-24">
          <VehicleFiltersPanel filters={filters} priceRange={priceRange} onChange={(f) => setFilters({ ...f, isAvailable: true })} />
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        <div className="mb-6">
          <VehicleSearch value={search} onChange={setSearch} />
        </div>
        <VehicleGrid vehicles={filtered} fleet={initialVehicles} />
      </div>
    </div>
  );
}
