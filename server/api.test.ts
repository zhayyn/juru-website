import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import * as api from './api.ts';
import { createDailyQuotaStore } from './dailyQuotaStore.ts';
import { createMonthlyRankingStore } from './monthlyRanking.ts';
import { assertPublicTarget } from './publicTarget.ts';
import type { AuditStreamEvent, TechnicalSignals } from '../src/types/audit.ts';

const signals: TechnicalSignals = { statusCode: 200, httpsValid: true, title: 'Fixture Sintetis', hasViewportMeta: false,
  securityHeaders: { csp: false, hsts: false, xContentTypeOptions: false, xFrameOptions: false }, responseTimeMs: 30 };
const measured = { performanceScore: 80, accessibilityScore: 70, bestPracticesScore: 90, seoScore: 100,
  lcp: '2s', fcp: '1s', cls: '.1', tbt: '100ms', speedIndex: '2s', lcpMs: 2000, fcpMs: 1000, clsNum: .1, tbtMs: 100, source: 'pagespeed' as const, requestedUrl: 'https://example.com/', finalUrl: 'https://example.com/' };

async function harness(run: (base: string, count: { probe: number; measure: number }) => Promise<void>, options: Parameters<typeof api.createAuditApi>[1] = { maxPerWindow: 30 }, overrides: Partial<Parameters<typeof api.createAuditApi>[0]> = {}) {
  const count = { probe: 0, measure: 0 };
  const app = api.createAuditApi({
    validate: async (url: string) => { if (new URL(url).hostname !== 'example.com') throw new Error('Target ditolak'); },
    probe: async () => { count.probe++; return { url: 'https://example.com/', technicalSignals: signals }; },
    measure: async () => { count.measure++; return measured; },
    analyze: async () => null,
    publish: async () => ({ cloudSynced: false }),
    ...overrides,
  }, options);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, count); }
  finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
}

test('saran AI opsional tidak pernah mengubah skor terukur dan kegagalannya tidak membatalkan laporan', async () => {
  for (const failed of [false, true]) {
    await harness(async (base) => {
      const response = await fetch(base + '/api/audit/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }) });
      assert.equal(response.status, 200);
      const report = await response.json();
      assert.equal(report.totalScore, 72.5);
      assert.equal(report.findings.length, failed ? 0 : 1);
      assert.match(report.aiStatus, failed ? /tidak tersedia/i : /openrouter/);
    }, undefined, { analyze: async () => { if (failed) throw new Error('secret upstream detail'); return { provider: 'openrouter', model: 'openrouter/free', parsed: { totalScore: 100, site_name: 'FAKE', findings: [{ area: 'UI', severity: 'Tinggi', issue: 'Perlu diuji manual', recommendation: 'Uji menu' }] } }; } });
  }
});

test('permintaan identik bersamaan memakai satu probe dan satu pengukuran', async () => {
  let measurements = 0;
  await harness(async (base, count) => {
    const responses = await Promise.all(Array.from({ length: 3 }, () => fetch(base + '/api/audit/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com/', category: 'umum', strategy: 'MOBILE' }) })));
    assert.ok(responses.every((r) => r.status === 200));
    assert.equal(count.probe, 1);
    assert.equal(measurements, 1);
  }, undefined, { measure: async () => { measurements++; await new Promise((resolve) => setTimeout(resolve, 20)); return measured; } });
});

test('API memblokir cross-origin sebelum ada trafik target', async () => {
  await harness(async (base, count) => {
    const response = await fetch(base + '/api/audit/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://attacker.invalid' }, body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }) });
    assert.equal(response.status, 403);
    assert.equal(count.probe, 0);
  });
});

test('API membatasi permintaan per-IP meski X-Forwarded-For dipalsukan', async () => {
  await harness(async (base) => {
    for (let i = 0; i < 2; i++) {
      const response = await fetch(base + '/api/audit/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `1.2.3.${i}` }, body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }) });
      assert.equal(response.status, i === 0 ? 200 : 429);
    }
  }, { maxPerWindow: 1 });
});

test('API membatasi pekerjaan global dan kuota harian sambil tetap melayani cache', async () => {
  let release!: () => void;
  let entered!: () => void;
  let measurements = 0;
  const started = new Promise<void>(resolve => { entered = resolve; });
  await harness(async (base, count) => {
    const request = (category: string, strategy = 'MOBILE') => fetch(base + '/api/audit/analyze', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com/', category, strategy }),
    });
    const first = request('umum');
    await started;
    try {
      const blocked = await request('peradilan_agama');
      assert.equal(blocked.status, 503);
      assert.equal(count.probe, 1);
    } finally { release(); }
    assert.equal((await first).status, 200);
    assert.equal((await request('umum')).status, 200, 'cache tidak menghabiskan kuota harian');
    assert.equal((await request('peradilan_agama')).status, 429);
    assert.equal(count.probe, 1);
  }, { maxPerWindow: 30, maxConcurrent: 1, maxDailyAudits: 1 }, {
    measure: async () => { if (++measurements === 1) { entered(); await new Promise<void>(resolve => { release = resolve; }); } return measured; },
  });
});

test('timeout DNS awal melepas slot API dan DNS terlambat tidak melanjutkan probe', async () => {
  let releaseDns!: (value: Array<{ address: string; family: number }>) => void;
  let validations = 0;
  await harness(async (base, count) => {
    const request = () => fetch(base + '/api/audit/analyze', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com/', category: 'umum', strategy: 'MOBILE' }),
      signal: AbortSignal.timeout(1000),
    });
    const failed = await request();
    assert.equal(failed.status, 400);
    assert.equal(count.probe, 0);
    assert.equal(count.measure, 0);
    assert.doesNotMatch(await failed.text(), /DNS|internal-fixture/);
    releaseDns([{ address: '93.184.215.14', family: 4 }]);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(count.probe, 0, 'DNS terlambat tidak boleh melanjutkan pekerjaan gagal');
    assert.equal((await request()).status, 200, 'slot inFlight gagal harus dilepas');
    assert.equal(count.probe, 1);
    assert.equal(count.measure, 1);
  }, { maxPerWindow: 30, maxConcurrent: 1 }, {
    validate: async url => {
      if (++validations !== 1) return;
      await assertPublicTarget(url, () => new Promise(resolve => { releaseDns = resolve; }), 10);
    },
  });
});

test('API mengukur sendiri, bekerja tanpa AI dan memakai cache tanpa audit ulang', async () => {
  await harness(async (base, count) => {
    for (let i = 0; i < 2; i++) {
      const response = await fetch(base + '/api/audit/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }) });
      assert.equal(response.status, 200);
      const report = await response.json();
      assert.equal(report.totalScore, 72.5);
      assert.equal(report.methodology, 'juru-score-v2');
      assert.equal(report.cloudSynced, false);
      assert.equal(report.findings.length, 0);
      assert.ok(report.improvementPlan.some((a: { id: string }) => a.id === 'technical-viewport'));
    }
    assert.equal(count.probe, 1);
    assert.equal(count.measure, 1);
  });
});

test('server saves the final report once, reads it only on the enabled local route, and never exposes raw HTML', async () => {
  let saved: import('../src/types/audit.ts').AuditReport | null = null;
  let writes = 0;
  await harness(async base => {
    const request = () => fetch(base + '/api/audit/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com/', category: 'umum', strategy: 'MOBILE' }) });
    const report = await (await request()).json();
    assert.equal(report.storage.status, 'saved');
    assert.equal(report.storage.backend, 'sqlite');
    assert.doesNotMatch(JSON.stringify(report), /RAW_HTML_PRIVATE_MARKER/);
    assert.deepEqual(await (await fetch(base + '/api/audit/reports/' + report.id)).json(), report);
    await request();
    assert.equal(writes, 1);
    assert.equal((await fetch(base + '/api/audit/reports/not-an-id')).status, 400);
  }, { maxPerWindow: 30, savedReportsEnabled: true }, {
    probe: async () => ({ url: 'https://example.com/', html: '<!-- RAW_HTML_PRIVATE_MARKER --><title>Public example title</title><script>RAW_HTML_PRIVATE_MARKER</script>', technicalSignals: signals }),
    persist: async report => { writes++; saved = structuredClone(report); },
    readSaved: async id => saved?.id === id ? saved : null,
  });
  await harness(async base => {
    assert.equal((await fetch(base + '/api/audit/reports/' + saved!.id)).status, 404);
  }, undefined, { readSaved: async () => saved });
});

test('a failed database write is visible without leaking local paths or failing the audit', async () => {
  await harness(async base => {
    const response = await fetch(base + '/api/audit/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com/', category: 'umum', strategy: 'MOBILE' }) });
    assert.equal(response.status, 200);
    const report = await response.json();
    assert.equal(report.storage.status, 'failed');
    assert.equal(report.totalScore, 72.5);
    assert.doesNotMatch(JSON.stringify(report), /private-db-path/);
  }, undefined, { persist: async () => { throw new Error('/private-db-path'); } });
});

test('API menolak skor dari browser sebelum probe atau provider dipanggil', async () => {
  await harness(async (base, count) => {
    const response = await fetch(base + '/api/audit/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE', pageSpeed: measured, totalScore: 100 }) });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'invalid_input');
    assert.equal(count.probe, 0);
    assert.equal(count.measure, 0);
  });
});

test('NDJSON stream emits ordered steps resolve..save followed by report, and cached requests return cached:true', async () => {
  const ranking = createMonthlyRankingStore(':memory:');
  const expectedMonth = ranking.currentMonth();
  try {
    await harness(async (base) => {
      const response = await fetch(base + '/api/audit/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
        body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }),
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') || '', /application\/x-ndjson/);
      const events = (await response.text()).trim().split('\n').map((line) => JSON.parse(line) as AuditStreamEvent);
      const stepSequence = events
        .filter((e): e is Extract<AuditStreamEvent, { type: 'step' }> => e.type === 'step')
        .map((e) => `${e.step}:${e.status}`);
      assert.deepEqual(stepSequence, [
        'resolve:running', 'resolve:done',
        'fetch:running', 'fetch:done',
        'security:running', 'security:done',
        'content:running', 'content:done',
        'lighthouse:running', 'lighthouse:done',
        'score:running', 'score:done',
        'save:running', 'save:done',
      ]);
      const last = events.at(-1)!;
      assert.equal(last.type, 'report');
      if (last.type === 'report') {
        assert.equal(last.report.scorecard?.version, 'juru-score-v2');
        assert.deepEqual(last.rankingPosition, { rank: 1, total: 1, month: expectedMonth });
      }

      const cachedRes = await fetch(base + '/api/audit/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
        body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }),
      });
      const cachedEvents = (await cachedRes.text()).trim().split('\n').map((line) => JSON.parse(line) as AuditStreamEvent);
      assert.equal(cachedEvents.length, 1);
      assert.equal(cachedEvents[0].type, 'report');
      if (cachedEvents[0].type === 'report') {
        assert.equal(cachedEvents[0].cached, true);
        assert.deepEqual(cachedEvents[0].rankingPosition, { rank: 1, total: 1, month: expectedMonth });
      }
    }, { maxPerWindow: 30 }, { ranking });
  } finally {
    ranking.close();
  }
});

test('GET /api/rankings validates category and month and trustProxyHops scopes rate limits when configured', async () => {
  const ranking = createMonthlyRankingStore(':memory:', { now: () => new Date('2026-11-28T00:00:00Z') });
  try {
    await harness(async (base) => {
      const ok = await fetch(base + '/api/rankings?category=umum&month=2026-11');
      assert.equal(ok.status, 200);
      const data = await ok.json();
      assert.equal(data.enabled, true);
      assert.equal(data.month, '2026-11');

      const badCat = await fetch(base + '/api/rankings?category=invalid');
      assert.equal(badCat.status, 400);
      assert.equal((await badCat.json()).code, 'invalid_input');

      const futureMonth = await fetch(base + '/api/rankings?category=umum&month=2099-01');
      assert.equal(futureMonth.status, 400);
      assert.equal((await futureMonth.json()).code, 'invalid_input');

      // With trustProxyHops: 1, distinct XFF client IPs get independent rate limit windows
      const r1 = await fetch(base + '/api/audit/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' },
        body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }),
      });
      const r2 = await fetch(base + '/api/audit/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.11' },
        body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }),
      });
      const r3 = await fetch(base + '/api/audit/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.11' },
        body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }),
      });
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r3.status, 429);
      assert.equal((await r3.json()).code, 'rate_limited');
    }, { maxPerWindow: 1, trustProxyHops: 1 }, { ranking });
  } finally {
    ranking.close();
  }
});

test('GET /api/badge.svg, /api/public-config, and /api/reports/:id work safely with valid/invalid inputs', async () => {
  const ranking = createMonthlyRankingStore(':memory:');
  let savedReport: import('../src/types/audit.ts').AuditReport | null = null;
  try {
    await harness(
      async (base) => {
        const cfgRes = await fetch(base + '/api/public-config');
        assert.equal(cfgRes.status, 200);
        const cfg = await cfgRes.json();
        assert.equal(cfg.adsense.enabled, true);
        assert.equal(cfg.adsense.clientId, 'ca-pub-1234567890123456');
        assert.equal(cfg.publicReportsEnabled, true);

        const analyzeRes = await fetch(base + '/api/audit/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: 'https://example.com', category: 'umum', strategy: 'MOBILE' }),
        });
        const report = await analyzeRes.json();
        assert.ok(report.deepDiagnostics?.robots);

        const sharedRes = await fetch(base + '/api/reports/' + report.id);
        assert.equal(sharedRes.status, 200);
        assert.equal((await sharedRes.json()).id, report.id);
        assert.equal((await fetch(base + '/api/reports/not-a-uuid')).status, 400);

        const badge = await fetch(base + '/api/badge.svg?domain=example.com&category=umum');
        assert.equal(badge.status, 200);
        assert.match(badge.headers.get('content-type') || '', /image\/svg\+xml/);
        const svg = await badge.text();
        assert.match(svg, /73\.5 C/);

        const badBadge = await fetch(base + '/api/badge.svg?domain=localhost');
        assert.equal(badBadge.status, 400);
      },
      {
        maxPerWindow: 30,
        publicReportsEnabled: true,
        publicConfig: {
          adsense: {
            enabled: true,
            clientId: 'ca-pub-1234567890123456',
            autoAds: true,
            slots: { top: '111111', report: null, ranking: null, footer: null },
          },
          contactEmail: 'admin@juru.ai.id',
          publicReportsEnabled: true,
        },
      },
      {
        ranking,
        deepInspect: async () => ({
          tls: { protocol: 'TLSv1.3', authorized: true, issuer: 'Test CA', validTo: '2027-01-01T00:00:00.000Z', daysRemaining: 34 },
          httpRedirectsToHttps: true,
          robots: { status: 200, present: true, allowsAll: true, sitemapCount: 1 },
          sitemap: { status: 200, present: true, urlCount: 12 },
          dom: null,
        }),
        persist: async (r) => {
          savedReport = structuredClone(r);
        },
        readSaved: async (id) => (savedReport?.id === id ? savedReport : null),
      },
    );
  } finally {
    ranking.close();
  }
});

test('3x/day domain quota caps live audits, serves last result seamlessly on 4th attempt, supports forceRefresh and GET /api/courts', async () => {
  let clock = Date.now();
  const dailyQuota = createDailyQuotaStore(':memory:', {
    limit: 3,
    timeZone: 'Asia/Jakarta',
    now: () => clock,
  });
  const ranking = createMonthlyRankingStore(':memory:', {
    timeZone: 'Asia/Jakarta',
    now: () => new Date(clock),
  });
  let probeCalls = 0;

  try {
    await harness(
      async (base) => {
        const postAudit = async (forceRefresh = true, category: 'peradilan_umum' | 'umum' = 'peradilan_umum') => {
          const res = await fetch(base + '/api/audit/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
            body: JSON.stringify({ url: 'https://pn-demo.go.id/', category, strategy: 'MOBILE', forceRefresh }),
          });
          assert.equal(res.status, 200);
          const events = (await res.text())
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as AuditStreamEvent);
          const reportEvent = events.find(
            (e): e is Extract<AuditStreamEvent, { type: 'report' }> => e.type === 'report',
          );
          assert.ok(reportEvent);
          return reportEvent;
        };

        // Run 1..3 consume quota
        const r1 = await postAudit(true, 'peradilan_umum');
        assert.equal(r1.quota?.used, 1);
        assert.equal(r1.quota?.limitReached, false);

        const r2 = await postAudit(true, 'peradilan_umum');
        assert.equal(r2.quota?.used, 2);

        const r3 = await postAudit(true, 'peradilan_umum');
        assert.equal(r3.quota?.used, 3);
        assert.equal(r3.quota?.limitReached, true);
        assert.equal(probeCalls, 3);

        // 4th attempt does NOT probe upstream and serves last result cleanly
        const r4 = await postAudit(true, 'peradilan_umum');
        assert.equal(probeCalls, 3);
        assert.equal(r4.cached, true);
        assert.equal(r4.quota?.limitReached, true);
        assert.equal(r4.quota?.servedFromLastResult, true);

        // /api/courts merges static directory with live audited monthly score
        const courtsRes = await fetch(base + '/api/courts');
        assert.equal(courtsRes.status, 200);
        const courtsData = await courtsRes.json();
        const entry = courtsData.entries.find((c: { domain: string }) => c.domain === 'pn-demo.go.id');
        assert.ok(entry);
      assert.equal(entry.type, 'PN');
      assert.equal(typeof entry.score, 'number');

      // Seed an umum domain alongside pn-demo.go.id (peradilan_umum) to verify category filtering
      ranking.record({
        ...r1.report,
        domain: 'umum-only.example',
        url: 'https://umum-only.example/',
        category: 'umum',
      });

      // Unified /api/rankings (category defaults to 'all')
      const unifiedRes = await fetch(base + '/api/rankings');
      assert.equal(unifiedRes.status, 200);
      const unified = await unifiedRes.json();
      assert.equal(unified.category, 'all');
      assert.ok(unified.entries.some((e: { domain: string }) => e.domain === 'pn-demo.go.id'));
      assert.ok(unified.entries.some((e: { domain: string }) => e.domain === 'umum-only.example'));

      // Grouped court filter /api/rankings?category=peradilan
      const peradilanRes = await fetch(base + '/api/rankings?category=peradilan');
      assert.equal(peradilanRes.status, 200);
      const peradilan = await peradilanRes.json();
      assert.equal(peradilan.category, 'peradilan');
      const pnEntry = peradilan.entries.find((e: { domain: string }) => e.domain === 'pn-demo.go.id');
      assert.ok(pnEntry);
      assert.equal(pnEntry.category, 'peradilan_umum');
      assert.equal(
        peradilan.entries.some((e: { domain: string }) => e.domain === 'umum-only.example'),
        false,
      );
      },
      { maxPerWindow: 30, maxDailyAudits: 20, maxDailyPerDomain: 3, cacheTtlMs: 60000, cooldownMs: 0 },
      {
        validate: async () => undefined,
        measure: async () => ({
          ...measured,
          requestedUrl: 'https://pn-demo.go.id/',
          finalUrl: 'https://pn-demo.go.id/',
        }),
        probe: async () => {
          probeCalls += 1;
          return {
            url: 'https://pn-demo.go.id/',
            html: '<html><body><a href="/visi-misi">Visi Misi</a></body></html>',
            technicalSignals: { ...signals, title: 'PN Demo Resmi' },
          };
        },
        verifyContent: async () => ({
          visi_misi: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/visi-misi', value: '200 OK · HTML' },
          profil_struktur: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/profil', value: '200 OK · HTML' },
          lhkpn_lhkasn: { status: 'pass', evidenceUrl: 'https://elhkpn.kpk.go.id/', value: 'Portal resmi' },
          anggaran_dipa: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/dipa', value: '200 OK · HTML' },
          layanan_hukum: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/posbakum', value: '200 OK · HTML' },
          informasi_perkara: { status: 'pass', evidenceUrl: 'https://sipp.pn-demo.go.id/', value: 'Portal resmi' },
          panjar_biaya: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/panjar', value: '200 OK · HTML' },
          maklumat_pelayanan: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/ptsp', value: '200 OK · HTML' },
          pengaduan_siwas: { status: 'pass', evidenceUrl: 'https://siwas.mahkamahagung.go.id/', value: 'Portal resmi' },
          survei_skm_ipk: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/skm', value: '200 OK · HTML' },
        }),
        ranking,
        dailyQuota,
        courtsDirectory: [
          {
            name: 'Pengadilan Negeri Demo',
            domain: 'pn-demo.go.id',
            type: 'PN',
            city: 'Demo',
            province: 'DKI Jakarta',
            category: 'peradilan_umum',
          },
        ],
      },
    );
  } finally {
    dailyQuota.close();
    ranking.close();
  }
});

test('COMBINED strategy measures both MOBILE and DESKTOP concurrently, emits real percentage progress, and ranks', async () => {
  const ranking = createMonthlyRankingStore(':memory:', { now: () => new Date('2026-11-28T00:00:00Z') });
  const measuredStrategies: string[] = [];
  try {
    await harness(
      async (base) => {
        const res = await fetch(base + '/api/audit/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
          body: JSON.stringify({ url: 'https://example.com/', category: 'umum', strategy: 'COMBINED' }),
        });
        assert.equal(res.status, 200);
        const events = (await res.text())
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as AuditStreamEvent);
        const progresses = events
          .filter((e): e is Extract<AuditStreamEvent, { type: 'step' }> => e.type === 'step')
          .map((e) => e.progress)
          .filter((p): p is number => typeof p === 'number');
        assert.ok(progresses.includes(60) && progresses.includes(76) && progresses.includes(100));
        assert.deepEqual(measuredStrategies.sort(), ['DESKTOP', 'MOBILE']);
        const repEvt = events.find((e): e is Extract<AuditStreamEvent, { type: 'report' }> => e.type === 'report');
        assert.ok(repEvt);
        assert.equal(repEvt.report.strategy, 'COMBINED');
        assert.equal(repEvt.report.rankingEligible, true);
        assert.equal(repEvt.report.deviceScores?.combinedMethod, 'weighted_60_40');
        assert.ok(typeof repEvt.report.renderTimeMs === 'number' && repEvt.report.renderTimeMs > 0);
      },
      { maxPerWindow: 30 },
      {
        ranking,
        measure: async (_url, strat) => {
          measuredStrategies.push(strat);
          return strat === 'DESKTOP'
            ? { ...measured, performanceScore: 95, lcpMs: 1000, lcp: '1.0 s' }
            : { ...measured, performanceScore: 75, lcpMs: 2500, lcp: '2.5 s' };
        },
      },
    );
  } finally {
    ranking.close();
  }
});
