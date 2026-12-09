import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCourtPublicServices } from './contentVerifier.ts';

function fillerWords(n = 50): string {
  return Array.from({ length: n }, (_, i) => `konten${i}`).join(' ');
}

test('verifyCourtPublicServices verifies Layer 1 HTML, PDF, soft-404 warn, 404 fail, trusted external portal, Layer 2 sitemap, and Layer 3 fallback slug', async () => {
  const linksHtml = [
    '<a href="/profil">Profil Pengadilan</a>',
    '<a href="/dipa-2026.pdf?token=secret#page=2">Anggaran DIPA</a>',
    '<a href="/posbakum-kosong">Posbakum</a>',
    '<a href="/panjar-rusak">Panjar Biaya</a>',
    '<a href="https://sipp.pa-demo.go.id/?id=1">SIPP</a>',
    '<a href="https://elhkpn.kpk.go.id/">LHKPN</a>',
    '<a href="https://random-external.example/ptsp">Maklumat PTSP</a>',
    '<a href="/berita-1">Berita 1</a>',
    '<a href="/berita-2">Berita 2</a>',
    '<a href="/berita-3">Berita 3</a>',
    '<a href="/berita-4">Berita 4</a>',
  ].join('\n');

  const requested: string[] = [];
  const res = await verifyCourtPublicServices({
    finalUrl: 'https://pa-demo.go.id/',
    html: `<html><body>${linksHtml}</body></html>`,
    sitemapUrls: ['https://pa-demo.go.id/layanan/survei-kepuasan-masyarakat'],
    fetchCandidate: async (url) => {
      requested.push(url);
      if (url === 'https://pa-demo.go.id/profil') {
        return {
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: `<html><title>Profil PA Demo</title><body><h1>Profil & Struktur</h1><p>${fillerWords(60)}</p></body></html>`,
          byteLength: 800,
        };
      }
      if (url === 'https://pa-demo.go.id/dipa-2026.pdf') {
        return {
          status: 200,
          contentType: 'application/pdf',
          body: '%PDF-1.7 fake',
          byteLength: 4096,
        };
      }
      if (url === 'https://pa-demo.go.id/posbakum-kosong') {
        return {
          status: 200,
          contentType: 'text/html',
          body: '<html><title>Halaman Tidak Ditemukan</title><body><p>404 Not Found</p></body></html>',
          byteLength: 120,
        };
      }
      if (url === 'https://pa-demo.go.id/panjar-rusak') {
        return {
          status: 404,
          contentType: 'text/html',
          body: '<html><body>Not Found</body></html>',
          byteLength: 32,
        };
      }
      if (url === 'https://pa-demo.go.id/layanan/survei-kepuasan-masyarakat') {
        return {
          status: 200,
          contentType: 'text/html',
          body: `<html><body><h1>SKM & IPK</h1><p>${fillerWords(55)}</p></body></html>`,
          byteLength: 750,
        };
      }
      if (url === 'https://pa-demo.go.id/visi-misi') {
        return {
          status: 200,
          contentType: 'text/html',
          body: `<html><body><h1>Visi dan Misi</h1><p>${fillerWords(60)}</p></body></html>`,
          byteLength: 820,
        };
      }
      return { status: 404, contentType: 'text/html', body: 'Not found', byteLength: 9 };
    },
  });

  assert.ok(res);
  // Layer 3 fallback found /visi-misi
  assert.equal(res.visi_misi.status, 'pass');
  assert.equal(res.visi_misi.discoveryLayer, 'fallback_path');
  assert.equal(res.visi_misi.evidenceUrl, 'https://pa-demo.go.id/visi-misi');

  // Layer 1 HTML >= 200 chars -> pass
  assert.equal(res.profil_struktur.status, 'pass');
  assert.equal(res.profil_struktur.value, '200 OK · HTML');

  // Layer 1 PDF strips query/hash cleanly -> pass
  assert.equal(res.anggaran_dipa.status, 'pass');
  assert.equal(res.anggaran_dipa.contentKind, 'pdf');
  assert.equal(res.anggaran_dipa.evidenceUrl, 'https://pa-demo.go.id/dipa-2026.pdf');

  // Soft 404 -> warn
  assert.equal(res.layanan_hukum.status, 'warn');

  // Real 404 -> fail while retaining broken link evidence
  assert.equal(res.panjar_biaya.status, 'fail');
  assert.equal(res.panjar_biaya.evidenceUrl, 'https://pa-demo.go.id/panjar-rusak');
  assert.equal(res.panjar_biaya.value, 'HTTP 404');

  // Trusted external portal -> pass without external GET
  assert.equal(res.informasi_perkara.status, 'pass');
  assert.equal(res.informasi_perkara.value, 'Portal resmi');
  assert.equal(res.lhkpn_lhkasn.status, 'pass');
  assert.ok(!requested.some((u) => u.includes('kpk.go.id') || u.includes('sipp.')));

  // Untrusted external -> warn
  assert.equal(res.maklumat_pelayanan.status, 'warn');
  assert.equal(res.maklumat_pelayanan.value, 'Tautan eksternal');

  // Layer 2 sitemap -> pass
  assert.equal(res.survei_skm_ipk.status, 'pass');
  assert.equal(res.survei_skm_ipk.discoveryLayer, 'sitemap');

  // Missing everywhere -> fail
  assert.equal(res.pengaduan_siwas.status, 'fail');
  assert.equal(res.pengaduan_siwas.evidenceUrl, undefined);
});

test('verifyCourtPublicServices returns null (unverified SPA bias guard) when sparse HTML & no hits exist', async () => {
  const res = await verifyCourtPublicServices({
    finalUrl: 'https://spa-court.go.id/',
    html: '<html><body><div id="root"></div><a href="/home">Home</a></body></html>',
    sitemapUrls: [],
    fetchCandidate: async () => ({ status: 404, contentType: 'text/html', body: '', byteLength: 0 }),
  });
  assert.equal(res, null);
});

test('verifyCourtPublicServices marks deadline-skipped candidates as warn and HTTP 200 WAF challenge as warn', async () => {
  const linksHtml = [
    '<a href="/visi-misi">Visi Misi</a>',
    '<a href="/profil">Profil Pengadilan</a>',
    '<a href="/dipa">Anggaran DIPA</a>',
    '<a href="/posbakum">Posbakum</a>',
    '<a href="/panjar">Panjar Biaya</a>',
    '<a href="/berita-1">Berita 1</a>',
    '<a href="/berita-2">Berita 2</a>',
    '<a href="/berita-3">Berita 3</a>',
    '<a href="/berita-4">Berita 4</a>',
    '<a href="/berita-5">Berita 5</a>',
  ].join('\n');

  const res = await verifyCourtPublicServices({
    finalUrl: 'https://pa-slow.go.id/',
    html: `<html><body>${linksHtml}</body></html>`,
    deadlineMs: 500,
    fetchCandidate: async (url) => {
      if (url === 'https://pa-slow.go.id/visi-misi') {
        return {
          status: 200,
          contentType: 'text/html',
          body: '<html><title>Just a moment...</title><body>Checking your browser before accessing...</body></html>',
          byteLength: 500,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 550));
      return {
        status: 200,
        contentType: 'text/html',
        body: `<html><body><h1>Profil</h1><p>${fillerWords(60)}</p></body></html>`,
        byteLength: 800,
      };
    },
  });

  assert.ok(res);
  assert.equal(res.visi_misi.status, 'warn');
  assert.equal(res.visi_misi.value, 'Terhalang WAF/anti-bot');
  // 5th primary entry (batch 2) runs after batch 1 exhausted the 500ms deadline
  assert.equal(res.panjar_biaya.status, 'warn');
  assert.equal(res.panjar_biaya.value, 'Tautan terdeteksi');

  const deferred = await verifyCourtPublicServices({
    finalUrl: 'https://pa-slow.go.id/',
    html: `<html><body>${linksHtml}</body></html>`,
    maxRequests: 2,
    fetchCandidate: async () => ({
      status: 200,
      contentType: 'text/html',
      body: `<html><body><h1>OK</h1><p>${fillerWords(60)}</p></body></html>`,
      byteLength: 800,
    }),
  });
  assert.ok(deferred);
  assert.equal(deferred.panjar_biaya.status, 'warn');
  assert.equal(deferred.panjar_biaya.value, 'Tautan terdeteksi');
});
