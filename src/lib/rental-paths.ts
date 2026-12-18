import type { Vehicle } from '@/types';

// Snapshot of the public model URLs in both language sitemaps at migration.
// Pin each booking record to its original name, even if the office renames
// it or changes the order of equivalent offers. No database call in proxy.
export const legacyRentals = new Map<string, string>([
  ['ce006140b21f944c598c2bfbdd0d07159', 'kia-picanto'],
  ['cbffaf5e6679e404f8360b57e2c5aef69', 'toyota-aygo-x'],
  ['ce91dc5b0c86749869b73cd7a51cc203d', 'mitsubishi-space-star'],
  ['cb708051e819f4823855c44c52d2c0cb0', 'hyundai-i10'],
  ['cf0364a12345f471f89ed5ad57c98f404', 'kia-rio'],
  ['ceccdab296c5f4047a83d604da7512973', 'dacia-sandero'],
  ['ce84c2f1416334c86b9bd8446ffcddc9b', 'hyundai-i20'],
  ['cf688db9caefd4a119a1fda5cf5043127', 'mazda-2'],
  ['c891e35367c834ba99c76334d27ea40a8', 'mazda-2-alt'],
  ['ccea27d1afa4745728dd4cf27b60c6d77', 'toyota-yaris'],
  ['cbebcda0b01d4461fa82cc6f229fcb7dd', 'seat-arona'],
  ['cf8b8348121b04fb08163b4c8e4f9051c', 'hyundai-kona'],
  ['ca6bc2383bd81454ca6d88e34183775ef', 'kia-stonic'],
  ['cf972c930d66c46cabe78fc29c4418226', 'chery-fx'],
  ['c568675c1c1724d4a93b07b96990e83cd', 'hyundai-ioniq'],
  ['cda33272b7da546c48d22e9ed848539a5', 'nissan-sentra'],
  ['cce047be6203c4fcf9ae76d5f538ac6fe', 'toyota-yaris-cross'],
  ['cb0e40db41d8b45b487c21c09393c9005', 'toyota-corolla'],
  ['cc5dbb847a6df4169ab0c37fac005f579', 'hyundai-elantra'],
  ['cec62e157b75e4e08a421ca7f8605908c', 'chery-arrizo'],
  ['cfb95126c01a14f97af75fb1e3b38995a', 'nissan-juke'],
  ['cf186e9a099434122829d91628be8f839', 'kia-seltos'],
  ['c78065d5540c84721b2c6104925624a0b', 'citroen-berlingo'],
  ['cd908e6e5a45d4cf6a3c947a61e7dc0e5', 'mazda-3'],
  ['cd068b88451804989ab90d1a51cc95d0d', 'chery-tiggo-4-pro'],
  ['cdae29ddeedff47afb52b8545173cce87', 'nissan-qashqai'],
  ['cae2d98aa3b254ef4b8640315c0a314b4', 'hyundai-bayon'],
  ['c99919da60c97446f987d15f4a6100d99', 'xpeng-g3'],
  ['ce9eecaa94705491eb9c2e6761fd720a2', 'renault-koleos'],
  ['cf294b25e46214b69a20c7c45d145ce1c', 'subaru-crosstrek'],
  ['cfb9ffc02b8c848ee8e936f140d886237', 'jaecoo-7'],
  ['c868ea08bf5bc43dcb1951463c97144dc', 'chery-tiggo-7'],
  ['ce83c6c2f539a4b4d8f1f680cdbd619a1', 'fiat-doblo'],
  ['cd87acc1e00e2492f9dc1bef5e8600e27', 'kia-sportage'],
  ['cd9061cc8f12344b6a02f7749eadcb167', 'mitsubishi-eclipse-cross'],
  ['c831268779c894d46bc6b5272a2f48e7e', 'kia-sorento'],
  ['cdaf89fc945e14291ac844d5d2691af0a', 'chery-tiggo-8'],
  ['ce916d94c5c8448d7a8ff45ec353a4c0e', 'chevrolet-traverse'],
  ['ceab23ba1136f4f20985f28c3238bb577', 'bmw-x1'],
  ['c10c8e31714c6435c801d2ca80bc11c64', 'toyota-sienna'],
  ['cef65b14010644554824ad68ed582e13f', 'kia-carnival'],
  ['c814ff00cd90c4739bf130f127bb43c00', 'audi-a3-sportback'],
  ['cde287c1ebed64c0d9995bf7c1898c6ae', 'bmw-series-1'],
  ['c3a54babf7f344179b0ebc22a59af1cda', 'bmw-series-5'],
  ['c6d3d239e23cd4635a4dc0f5533ea89f0', 'bmw-x2'],
  ['cb319da2ba5bc48b7a02f319f77045ddf', 'mercedes-c180'],
  ['ccb375dafe50f4ba5930ba77a6e90297a', 'audi-q5'],
]);

export function legacyRentalRedirect(url: URL, method: string): URL | undefined {
  if (method !== 'GET' && method !== 'HEAD') return;
  const match = /^\/(he|en)\/rental\/([^/]+)\/?$/.exec(url.pathname);
  if (!match) return;
  const slug = legacyRentals.get(match[2]);
  if (!slug) return;
  const destination = new URL(url.href);
  destination.pathname = `/${match[1]}/rental/${slug}`;
  return destination;
}

function modelName(vehicle: Vehicle): string {
  return `${vehicle.make} ${vehicle.model}`.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Use the full public list, never the filtered matches. The same creation
// order as preferredVehicleId keeps newer cars from displacing an older one.
// Reserve actual model names before assigning short variant suffixes.
export function rentalPaths(fleet: readonly Vehicle[]) {
  return vehiclePaths(fleet, legacyRentals);
}

// Leasing lists one representative per model. Its IDs can differ from the
// published rental records, so derive the names from that list alone.
export function leasingPaths(vehicles: readonly Vehicle[]) {
  return vehiclePaths(vehicles, new Map());
}

function vehiclePaths(fleet: readonly Vehicle[], pinned: ReadonlyMap<string, string>) {
  const originalIds = new Map(Array.from(pinned, ([id, path]) => [path, id]));
  const byId = new Map<string, string>();
  const byPath = new Map<string, string>();
  const used = new Set(fleet.map(v => v.id));
  const names = new Set(fleet.map(modelName));
  const sorted = [...fleet].sort((a, b) => {
    const dateA = a.createdAt || '';
    const dateB = b.createdAt || '';
    if (dateA !== dateB) return dateA < dateB ? -1 : 1;
    return a.id === b.id ? 0 : a.id > b.id ? -1 : 1;
  });
  for (const vehicle of sorted) {
    const base = modelName(vehicle);
    let slug = pinned.get(vehicle.id);
    if (!slug && base) {
      slug = base;
      let index = 1;
      while (used.has(slug) || originalIds.has(slug) || (slug !== base && names.has(slug))) {
        slug = `${base}-${++index}`;
      }
    }
    const segment = slug || vehicle.id;
    used.add(segment);
    byId.set(vehicle.id, segment);
    byPath.set(segment, vehicle.id);
  }
  return {
    pathFor: (id: string) => byId.get(id) ?? pinned.get(id) ?? id,
    // Keep old non-indexed links and the direct lookup fallback for a
    // previously published vehicle outside the current public fleet.
    idFor: (segment: string) => byPath.get(segment) ?? originalIds.get(segment) ?? segment,
  };
}
