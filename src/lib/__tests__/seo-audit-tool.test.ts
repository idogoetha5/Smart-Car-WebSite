import { describe, expect, it, vi } from 'vitest';
import { get, parseSitemap, pageRow, summarize } from '../../../scripts/seo/audit.mjs';

const origin = 'https://www.smartcar.co.il';
const he = origin + '/he/catalog';
const en = origin + '/en/catalog';
const alternate = (tag: string, language: string, href: string) =>
  `<${tag} rel="alternate" hreflang="${language}" href="${href}" />`;
const alternates = (tag: string) =>
  alternate(tag, 'he', he) + alternate(tag, 'en', en) + alternate(tag, 'x-default', he);
const xml = `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${he}</loc>${alternates('xhtml:link')}</url><url><loc>${en}</loc>${alternates('xhtml:link')}</url></urlset>`;

function row(url: string, extraHtml = '', languageLinks = alternates('link')) {
  return pageRow(url, { response: new Response(''), final: url, redirects: [], redirectProblem: undefined,
    html: `<title>${url}</title><meta name="description" content="${url}"><h1>Catalog</h1><link rel="canonical" href="${url}">${languageLinks}${extraHtml}` });
}

describe('SEO sitemap audit validates exact reciprocal hreflang and URL identity', () => {
  it('accepts the exact canonical bilingual cluster in HTML and XML', () => {
    const summary = summarize([row(he), row(en)], parseSitemap(xml));
    expect(summary.requestErrors).toEqual([]);
    expect(summary.hreflangIssues).toEqual([]);
    expect(summary.canonicalIssues).toEqual([]);
  });

  it('reports duplicate canonical tags even when their hrefs are identical', () => {
    const summary = summarize([row(he, `<link rel="canonical" href="${he}">`), row(en)], parseSitemap(xml));
    expect(summary.canonicalIssues).toHaveLength(1);
    expect(summary.hreflangIssues).not.toEqual([]);
  });

  it('reports wrong and nonreciprocal HTML targets despite both hreflangs existing', () => {
    const links = alternate('link', 'he', origin + '/he') + alternate('link', 'en', en) + alternate('link', 'x-default', he);
    const summary = summarize([row(he), row(en, '', links)], parseSitemap(xml));
    expect(summary.missingLanguagePair).toEqual([]);
    expect(summary.hreflangIssues).toHaveLength(2);
    expect(JSON.stringify(summary.hreflangIssues)).toContain('does not reciprocate');
  });

  it('reports an incorrect x-default in the sitemap even with correct HTML', () => {
    const malformed = xml.replace(`hreflang="x-default" href="${he}"`, `hreflang="x-default" href="${en}"`);
    const summary = summarize([row(he), row(en)], parseSitemap(malformed));
    expect(summary.hreflangIssues).toHaveLength(1);
    expect(JSON.stringify(summary.hreflangIssues)).toContain('sitemap: x-default');
  });

  it('reports a missing reciprocal target instead of trusting tag presence', () => {
    const onlyHe = `<urlset><url><loc>${he}</loc>${alternates('xhtml:link')}</url></urlset>`;
    expect(summarize([row(he)], parseSitemap(onlyHe)).hreflangIssues[0].problems.join(' ')).toContain('en target absent');
  });

  it('does not silently deduplicate repeated sitemap URLs', () => {
    expect(() => parseSitemap(`<urlset><url><loc>${he}</loc></url><url><loc>${he}</loc></url></urlset>`)).toThrow('Duplicate sitemap URL');
  });

  it('reports a redirected hreflang destination even when its final response is 200', () => {
    const redirected = { ...row(he), final: en, redirects: [{ from: he, to: en, status: 308 }] };
    const summary = summarize([redirected, row(en)], parseSitemap(xml));
    expect(summary.redirectedUrls).toHaveLength(1);
    expect(summary.requestErrors).toHaveLength(1);
    expect(summary.hreflangIssues).toHaveLength(2);
  });
});

describe('SEO audit follows and reports bounded same-origin redirects', () => {
  it('records both redirect hops and final response', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 308, headers: { location: '/he/rental' } }))
      .mockResolvedValueOnce(new Response('', { status: 301, headers: { location: '/he/' } }))
      .mockResolvedValueOnce(new Response('<h1>Home</h1>'));
    const result = await get(he, fetcher);
    expect(result.response.status).toBe(200);
    expect(result.final).toBe(origin + '/he/');
    expect(result.redirects.map(r => r.status)).toEqual([308, 301]);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[0][1].redirect).toBe('manual');
  });

  it('does not leave the audit origin', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 302, headers: { location: 'https://example.org/' } }));
    const result = await get(he, fetcher);
    expect(result.redirectProblem).toContain('Cross-origin');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('stops a redirect loop', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 308, headers: { location: he } }));
    const result = await get(he, fetcher);
    expect(result.redirectProblem).toBe('Redirect loop');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
