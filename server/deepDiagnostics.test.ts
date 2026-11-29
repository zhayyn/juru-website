import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectCookieHygiene, inspectDomDiagnostics, parseRobotsTxt } from './deepDiagnostics.ts';

test('inspectDomDiagnostics extracts canonical, headings, image alt counts, OG tags, and JSON-LD types cleanly', () => {
  const html = `<!doctype html>
  <html lang="id">
    <head>
      <link rel="canonical" href="https://example.com/beranda?utm_source=test#top">
      <link rel="icon" href="/favicon.ico">
      <link rel="stylesheet" href="/app.css">
      <meta property="og:title" content="Example">
      <meta property="og:description" content="Desc">
      <meta property="og:image" content="https://example.com/og.png">
      <meta name="twitter:card" content="summary_large_image">
      <script src="https://cdn.other.example/lib.js"></script>
      <script src="/local.js"></script>
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite"},{"@type":"GovernmentOrganization"}]}</script>
    </head>
    <body>
      <h1>Main Title</h1>
      <img src="/a.png" alt="Logo resmi">
      <img src="/b.png">
      <img src="/c.png" alt="">
    </body>
  </html>`;

  const dom = inspectDomDiagnostics(html, 'https://example.com/');
  assert.ok(dom);
  assert.equal(dom.canonicalUrl, 'https://example.com/beranda');
  assert.equal(dom.faviconPresent, true);
  assert.equal(dom.stylesheets, 1);
  assert.equal(dom.externalScripts, 1);
  assert.equal(dom.h1Count, 1);
  assert.equal(dom.imagesTotal, 3);
  assert.equal(dom.imagesMissingAlt, 2);
  assert.deepEqual(dom.openGraph, { title: true, description: true, image: true, url: false });
  assert.equal(dom.twitterCard, true);
  assert.deepEqual(dom.structuredDataTypes, ['WebSite', 'GovernmentOrganization']);
});

test('parseRobotsTxt detects wildcard Disallow: / and keeps only same-origin clean sitemap URLs', () => {
  const blocked = parseRobotsTxt(
    `User-agent: *\nDisallow: /\nSitemap: https://example.com/sitemap.xml?token=1\nSitemap: https://evil.example/sitemap.xml`,
    'https://example.com',
  );
  assert.equal(blocked.allowsAll, false);
  assert.deepEqual(blocked.sitemaps, ['https://example.com/sitemap.xml']);

  const allowed = parseRobotsTxt(`User-agent: *\nDisallow: /admin/\nAllow: /`, 'https://example.com');
  assert.equal(allowed.allowsAll, true);
  assert.deepEqual(allowed.sitemaps, []);
});

test('inspectCookieHygiene counts Secure/HttpOnly/SameSite without storing cookie names or values', () => {
  const empty = inspectCookieHygiene(undefined);
  assert.deepEqual(empty, {
    count: 0,
    secureCount: 0,
    httpOnlyCount: 0,
    sameSiteCount: 0,
    allHardened: null,
  });

  const hardened = inspectCookieHygiene([
    '__Host-sid=supersecret123; Path=/; Secure; HttpOnly; SameSite=Lax',
    'prefs=dark; Path=/; Secure; SameSite=Strict',
  ]);
  assert.deepEqual(hardened, {
    count: 2,
    secureCount: 2,
    httpOnlyCount: 1,
    sameSiteCount: 2,
    allHardened: true,
  });
  assert.ok(!JSON.stringify(hardened).includes('supersecret123'));

  const weak = inspectCookieHygiene('session=rawvalue456; Path=/; HttpOnly');
  assert.deepEqual(weak, {
    count: 1,
    secureCount: 0,
    httpOnlyCount: 1,
    sameSiteCount: 0,
    allHardened: false,
  });
  assert.ok(!JSON.stringify(weak).includes('rawvalue456'));
});

test('inspectDomDiagnostics tracks modern WebP/AVIF vs legacy image counts cleanly', () => {
  const html = `<html><body>
    <picture>
      <source type="image/avif" srcset="/hero.avif 1x">
      <img src="/hero.jpg" alt="Hero">
    </picture>
    <img src="/banner.webp?v=2" alt="Banner">
    <img src="/photo1.png" alt="Photo 1">
    <img src="/photo2.jpeg" alt="Photo 2">
  </body></html>`;
  const dom = inspectDomDiagnostics(html, 'https://example.com/');
  assert.equal(dom?.modernImageCount, 2);
  assert.equal(dom?.legacyImageCount, 2);
});
