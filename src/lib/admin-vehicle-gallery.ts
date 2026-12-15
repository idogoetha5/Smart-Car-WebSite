/** Keep existing gallery angles in order; add only new distinct uploads.
 * The primary URL can be replaced or explicitly cleared by the form. */
export function composeVehicleGallery(primary: string, existing: string[], additions: string[]): string[] {
  const preserved = primary ? [primary, ...existing.slice(1)] : existing.slice(1);
  return [...preserved, ...additions.filter((url, index) => Boolean(url) && !preserved.includes(url) && additions.indexOf(url) === index)];
}
