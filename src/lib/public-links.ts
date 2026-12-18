// Read search and hash at the time of the click. This keeps the public
// navigation static while retaining dates, model selections and anchors.
export function alternateLanguageUrl(pathname: string, location: Pick<Location, 'search' | 'hash'>) {
  const path = pathname.replace(/^\/(he|en)(?=\/|$)/, (_, lang) => lang === 'he' ? '/en' : '/he');
  return path + location.search + location.hash;
}

// When a model was shared directly there may be no prior listing in history.
// Forward only the search criteria, never unrelated tokens or tracking data.
export function rentalListingUrl(locale: string, search: string) {
  const source = new URLSearchParams(search);
  const result = new URLSearchParams();
  for (const key of ['pickup', 'return', 'location', 'pickupLocation', 'returnLocation', 'seats', 'category']) {
    const value = source.get(key);
    if (value) result.set(key, value);
  }
  return `/${locale}/rental${result.size ? '?' + result.toString() : ''}`;
}
