// Read-only public sitemap audit. No credentials, customer APIs, mutations or
// indexing requests. A failing score is a finding, not permission to hide URLs.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const strip = s => decode(s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1].toLowerCase(), decode(m[2] ?? m[3])]));
const redirectCodes = new Set([301, 302, 303, 307, 308]);
const languages = ['he', 'en', 'x-default'];

export async function get(url, fetcher = fetch) {
  // Follow only public, same-origin redirect hops; retain the original status
  // instead of mistaking a redirect to a valid page for a valid sitemap URL.
  const start = new URL(url);
  let current = start;
  const redirects = [];
  const visited = new Set([start.href]);
  const signal = AbortSignal.timeout(20000);
  while (true) {
    const response = await fetcher(current, { signal, redirect: 'manual' });
    if (!redirectCodes.has(response.status)) {
      return { response, html: await response.text(), final: current.href, redirects };
    }

    const location = response.headers.get('location');
    let destination;
    try { destination = location ? new URL(location, current) : undefined; } catch { /* malformed location */ }
    redirects.push({ from: current.href, status: response.status, to: destination?.href ?? location });
    // Do not contact an external origin advertised by a redirect.
    const problem = !destination ? 'Invalid or missing Location' :
      destination.origin !== start.origin || destination.username || destination.password ? 'Cross-origin or userinfo redirect (not followed)' :
      visited.has(destination.href) ? 'Redirect loop' :
      redirects.length >= 10 ? 'Redirect limit exceeded' : null;

    await response.body?.cancel();
    if (problem) {
      return { response, html: '', final: current.href, redirects, redirectProblem: problem };
    }
    visited.add(destination.href);
    current = destination;
  }
}

export function parseSitemap(xml) {
  const entries = new Map();
  for (const [, block] of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
    const location = block.match(/<loc>([\s\S]*?)<\/loc>/i)?.[1];
    if (!location) continue;
    const url = decode(location.trim());
    const alternates = [...block.matchAll(/<(?:[\w-]+:)?link\b[^>]*>/gi)].map(m => attrs(m[0]))
      .filter(l => l.rel?.toLowerCase() === 'alternate' && l.hreflang)
      .map(l => ({ language: l.hreflang.toLowerCase(), href: l.href }));
    if (entries.has(url)) throw new Error('Duplicate sitemap URL: ' + url);
    entries.set(url, { url, alternates });
  }
  return entries;
}

export function pageRow(url, { response, html, final, redirects, redirectProblem }) {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => attrs(m[0]));
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => attrs(m[0]));
  const meta = name => metas.find(m => m.name === name || m.property === name)?.content;
  const h1 = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m => strip(m[1]));
  const canonicals = links.filter(l => l.rel?.toLowerCase() === 'canonical').map(l => l.href);
  const alternates = links.filter(l => l.rel?.toLowerCase() === 'alternate' && l.hreflang).map(l => ({ language: l.hreflang.toLowerCase(), href: l.href }));
  return {
    url, status: response.status, final, redirects, redirectProblem,
    title: strip(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || ''),
    description: meta('description') || '',
    canonical: canonicals[0],
    canonicals,
    robots: [meta('robots'), meta('googlebot'), response.headers.get('x-robots-tag')].filter(Boolean).join('; '),
    h1, alternates, ogTitle: meta('og:title'), ogDescription: meta('og:description'),
    jsonLdBlocks: (html.match(/application\/ld\+json/g) || []).length,
    rentalLinksInInitialHtml: [...html.matchAll(/<a\b[^>]*href="([^"]+)"/gi)].map(m => decode(m[1])).filter(h => /\/(?:he|en)\/rental\/[^/?]+/.test(h)).length,
  };
}

// SmartCar has exactly two language editions, and Hebrew x-default. In a
// sitemap entry the path below /he or /en is the same preferred public URL.
function expectedAlternates(url) {
  const parsed = new URL(url);
  const match = parsed.pathname.match(/^\/(he|en)(\/.*)?$/);
  if (!match) return null;
  const suffix = match[2] || '';
  return {
    he: new URL('/he' + suffix, parsed.origin).href,
    en: new URL('/en' + suffix, parsed.origin).href,
    'x-default': new URL('/he' + suffix, parsed.origin).href,
  };
}

function compareAlternates(actual, expected, location) {
  const problems = [];
  for (const language of languages) {
    const matches = actual.filter(l => l.language === language);
    if (matches.length !== 1) {
      problems.push(`${location}: expected exactly one ${language}, found ${matches.length}`);
    } else if (matches[0].href !== expected[language]) {
      problems.push(`${location}: ${language} points to ${matches[0].href || '(missing href)'}, expected ${expected[language]}`);
    }
  }
  return problems;
}

function cleanPublicRow(row) {
  return row && !row.error && row.status === 200 && row.final === row.url &&
    !row.redirects?.length && !row.redirectProblem &&
    row.canonicals?.length === 1 && row.canonical === row.url &&
    !/noindex/i.test(row.robots || '');
}

export function summarize(rows, sitemap) {
  const byUrl = new Map(rows.map(r => [r.url, r]));
  const hreflangIssues = [];
  for (const row of rows) {
    if (row.error) continue;
    const expected = expectedAlternates(row.url);
    if (!expected) {
      hreflangIssues.push({ url: row.url, problems: ['Unsupported locale in sitemap URL'] });
      continue;
    }

    const problems = [
      ...compareAlternates(row.alternates, expected, 'HTML'),
      ...compareAlternates(sitemap.get(row.url)?.alternates || [], expected, 'sitemap'),
    ];
    // A syntactically valid alternate is insufficient. Target pages must
    // resolve directly with self-canonicals, be indexable, and point back.
    for (const language of ['he', 'en']) {
      const target = byUrl.get(expected[language]);
      if (!sitemap.has(expected[language]) || !cleanPublicRow(target)) {
        problems.push(`${language} target absent from sitemap or not a directly indexable self-canonical page: ${expected[language]}`);
        continue;
      }
      const ownLanguage = new URL(row.url).pathname.split('/')[1];
      const reciprocal = target.alternates.filter(l => l.language === ownLanguage);
      if (reciprocal.length !== 1 || reciprocal[0].href !== row.url) {
        problems.push(`${language} target does not reciprocate ${ownLanguage}: ${expected[language]}`);
      }
    }
    if (problems.length) hreflangIssues.push({ url: row.url, problems });
  }

  const duplicates = field => {
    const groups = new Map();
    for (const r of rows) if (r[field]) groups.set(r[field], [...(groups.get(r[field]) || []), r.url]);
    return [...groups].filter(([, group]) => group.length > 1).map(([value, urls]) => ({ value, urls }));
  };

  return {
    checked: rows.length,
    requestErrors: rows.filter(r => r.error || r.status !== 200 || r.final !== r.url || r.redirects?.length || r.redirectProblem),
    redirectedUrls: rows.filter(r => r.redirects?.length || (!r.error && r.final !== r.url))
      .map(r => ({ url: r.url, final: r.final, status: r.status, redirects: r.redirects, problem: r.redirectProblem })),
    missingTitle: rows.filter(r => !r.error && !r.title).map(r => r.url),
    missingDescription: rows.filter(r => !r.error && !r.description).map(r => r.url),
    h1Issues: rows.filter(r => !r.error && r.h1.length !== 1).map(r => ({ url: r.url, h1: r.h1 })),
    canonicalIssues: rows.filter(r => !r.error && (r.canonical !== r.url || r.canonicals?.length !== 1))
      .map(r => ({ url: r.url, canonical: r.canonical, canonicals: r.canonicals })),
    noindexInSitemap: rows.filter(r => /noindex/i.test(r.robots || '')).map(r => r.url),
    missingLanguagePair: rows.filter(r => !r.error && (!r.alternates.some(l => l.language === 'he') || !r.alternates.some(l => l.language === 'en'))).map(r => r.url),
    hreflangIssues,
    duplicateTitles: duplicates('title'),
    duplicateDescriptions: duplicates('description'),
  };
}

export async function runAudit(base, out) {
  const { response: sitemapResponse, html: xml, redirects, redirectProblem } = await get(new URL('/sitemap.xml', base));
  if (!sitemapResponse.ok || !xml.includes('<urlset')) throw new Error('Sitemap unavailable or not XML: ' + (redirectProblem || sitemapResponse.status));
  const sitemap = parseSitemap(xml);
  const urls = [...sitemap.keys()];
  if (!urls.length || urls.length > 2000) throw new Error('Unexpected sitemap size; inspect before crawling');
  if (urls.some(u => { const parsed = new URL(u); return parsed.origin !== base.origin || parsed.username || parsed.password; })) {
    throw new Error('Cross-origin or userinfo sitemap entry; inspect canonical host first');
  }

  const rows = [];
  let index = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (index < urls.length) {
      const url = urls[index++];
      try {
        rows.push(pageRow(url, await get(url)));
      } catch (error) { rows.push({ url, error: error.message }); }
    }
  }));
  rows.sort((a, b) => a.url.localeCompare(b.url));

  const summary = summarize(rows, sitemap);
  const report = { generatedAt: new Date().toISOString(), base: base.origin, sitemapRedirects: redirects, summary, rows };
  if (out) writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...summary, sitemapRedirects: redirects, duplicateTitles: summary.duplicateTitles.length, duplicateDescriptions: summary.duplicateDescriptions.length, report: out || null }, null, 2));
  return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const base = new URL(process.argv.find(v => v.startsWith('--base='))?.slice(7) || 'https://www.smartcar.co.il');
  const out = process.argv.find(v => v.startsWith('--out='))?.slice(6);
  await runAudit(base, out);
}
