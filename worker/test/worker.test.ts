import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { resolveAdSenseConfig } from '../../server/adsenseConfig.ts';
import type { AuditReport, TechnicalSignals } from '../../src/types/audit.ts';
import type { SqlDatabase, SqlResult, SqlStatement, SqlValue } from '../d1-types.ts';
import {
  createD1AuditStore,
  createD1DailyQuotaStore,
  createD1MonthlyRankingStore,
} from '../d1-stores.ts';
import { createWebsiteWorkerHandler } from '../router.ts';
import {
  assertPublicTargetViaDoh,
  collectDeepDiagnosticsWorker,
  isPublicAddress,
  parsePublicUrl,
} from '../web-probe.ts';

function createMockD1(): { db: SqlDatabase; raw: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  const ddlPath = path.resolve(import.meta.dirname, '../../migrations/0001_init.sql');
  sqlite.exec(fs.readFileSync(ddlPath, 'utf8'));

  const makeStmt = (sql: string, params: SqlValue[] = []): SqlStatement => ({
    bind(...values: SqlValue[]) {
      return makeStmt(sql, values);
    },
    async first<T>() {
      const row = sqlite.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined;
      return row ?? null;
    },
    async run<T = Record<string, SqlValue>>(): Promise<SqlResult<T>> {
      const info = sqlite.prepare(sql).run(...(params as SQLInputValue[]));
      return {
        results: [] as T[],
        success: true,
        meta: { changes: Number(info.changes ?? 0) },
      };
    },
    async all<T>() {
      const rows = sqlite.prepare(sql).all(...(params as SQLInputValue[])) as T[];
      return { results: rows, success: true, meta: {} };
    },
  });

  const db: SqlDatabase = {
    prepare(query: string) {
      return makeStmt(query);
    },
    async batch<T = Record<string, SqlValue>>(statements: SqlStatement[]) {
      const out: SqlResult<T>[] = [];
      sqlite.exec('BEGIN');
      try {
        for (const stmt of statements) {
          out.push(await stmt.run<T>());
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };

  return { db, raw: sqlite };
}

function makeTechnicalSignals(): TechnicalSignals {
  return {
    statusCode: 200,
    httpsValid: true,
    title: 'Pengadilan Agama Semarang — Portal Resmi',
    hasViewportMeta: true,
    responseTimeMs: 120,
    securityHeaders: {
      hsts: true,
      xFrameOptions: true,
      xContentTypeOptions: true,
      csp: true,
    },
    headerValues: {
      hsts: 'max-age=31536000',
      csp: "default-src 'self'",
      xContentTypeOptions: 'nosniff',
      xFrameOptions: 'SAMEORIGIN',
      referrerPolicy: 'strict-origin-when-cross-origin',
      permissionsPolicy: 'camera=()',
    },
  };
}

test('web-probe rejects local/SSRF targets via URL syntax and DoH checks', async () => {
  assert.throws(() => parsePublicUrl('http://127.0.0.1/'));
  assert.throws(() => parsePublicUrl('https://localhost/'));
  assert.throws(() => parsePublicUrl('https://intranet.local/'));
  assert.throws(() => parsePublicUrl('https://example.com/?a=1'));
  assert.throws(() => parsePublicUrl('https://example.com:8443/'));
  assert.equal(parsePublicUrl('https://pa-semarang.go.id/').hostname, 'pa-semarang.go.id');

  assert.equal(isPublicAddress({ address: '127.0.0.1', family: 4 }), false);
  assert.equal(isPublicAddress({ address: '10.1.2.3', family: 4 }), false);
  assert.equal(isPublicAddress({ address: '192.168.1.1', family: 4 }), false);
  assert.equal(isPublicAddress({ address: '172.16.5.1', family: 4 }), false);
  assert.equal(isPublicAddress({ address: '103.10.20.30', family: 4 }), true);
  assert.equal(isPublicAddress({ address: '::1', family: 6 }), false);
  assert.equal(isPublicAddress({ address: '2400:cb00:2048:1::c629:d7a2', family: 6 }), true);

  await assert.rejects(() =>
    assertPublicTargetViaDoh('https://evil-rebind.example.org/', async () =>
      Response.json({ Answer: [{ type: 1, data: '127.0.0.1' }] }),
    ),
  );

  const ok = await assertPublicTargetViaDoh('https://pa-semarang.go.id/', async (input) => {
    const u = String(input);
    if (u.includes('type=A&') || u.endsWith('type=A')) {
      return Response.json({ Answer: [{ type: 1, data: '103.10.20.30' }] });
    }
    return Response.json({ Answer: [] });
  });
  assert.equal(ok.addresses[0].address, '103.10.20.30');
});

test('collectDeepDiagnosticsWorker parses DOM, HTTP redirect, robots, llms.txt, and sitemap cleanly', async () => {
  const html = `<!doctype html><html><head><link rel="canonical" href="https://contoh.go.id/"><link rel="icon" href="/favicon.ico"></head><body><h1>Portal</h1><img src="/a.webp" alt="Logo"></body></html>`;
  const diag = await collectDeepDiagnosticsWorker('https://contoh.go.id/', html, {
    assertTarget: async (u) => ({ url: new URL(u), addresses: [{ address: '103.10.20.30', family: 4 }] }),
    fetchImpl: async (input) => {
      const target = String(input);
      if (target === 'http://contoh.go.id/') {
        return new Response(null, { status: 301, headers: { Location: 'https://contoh.go.id/' } });
      }
      if (target === 'https://contoh.go.id/robots.txt') {
        return new Response('User-agent: *\nSitemap: https://contoh.go.id/sitemap.xml\n', { status: 200 });
      }
      if (target === 'https://contoh.go.id/sitemap.xml') {
        return new Response(
          '<?xml version="1.0"?><urlset><url><loc>https://contoh.go.id/profil</loc></url></urlset>',
          { status: 200 },
        );
      }
      if (target === 'https://contoh.go.id/llms.txt') {
        return new Response('Website informasi publik resmi contoh instansi.', { status: 200 });
      }
      if (target === 'https://contoh.go.id/.well-known/security.txt') {
        return new Response('Contact: mailto:security@contoh.go.id\nExpires: 2027-01-01T00:00:00Z', {
          status: 200,
        });
      }
      return new Response('', {
        status: 200,
        headers: {
          'alt-svc': 'h3=":443"; ma=86400',
          'content-encoding': 'br',
          'set-cookie': 'sid=abc; Secure; HttpOnly; SameSite=Lax',
        },
      });
    },
  });

  assert.equal(diag.tls, null);
  assert.equal(diag.httpRedirectsToHttps, true);
  assert.equal(diag.robots.present, true);
  assert.equal(diag.robots.allowsAll, true);
  assert.equal(diag.sitemap.present, true);
  assert.equal(diag.sitemap.urlCount, 1);
  assert.equal(diag.llmsTxt?.present, true);
  assert.equal(diag.securityTxt?.present, true);
  assert.equal(diag.securityTxt?.hasContact, true);
  assert.equal(diag.dom?.modernImageCount, 1);
  assert.equal(diag.transport?.httpVersion, 'HTTP/3');
  assert.equal(diag.cookieHygiene?.allHardened, true);
});

test('router handles audits, NDJSON stream, D1 persistence, rankings, badges, quota, and privacy proxy', async () => {
  const { db, raw } = createMockD1();
  try {
    const fixedNow = Date.UTC(2026, 11, 13, 2, 0, 0);
    const auditStore = createD1AuditStore(db, { now: () => fixedNow });
    const rankingStore = createD1MonthlyRankingStore(db, {
      now: () => new Date(fixedNow),
      timeZone: 'Asia/Jakarta',
    });
    const quotaStore = createD1DailyQuotaStore(db, {
      limit: 1,
      timeZone: 'Asia/Jakarta',
      now: () => fixedNow,
    });
    const adsense = resolveAdSenseConfig({
      ADSENSE_CLIENT_ID: 'ca-pub-5580181273559034',
      ADSENSE_AUTO_ADS: 'true',
      CONTACT_EMAIL: 'kang.devlp@gmail.com',
    });

    let proxySawHeaders: Record<string, string | null> | null = null;
    const handler = createWebsiteWorkerHandler(
      {
        validate: async () => undefined,
        probe: async (url) => ({
          url: url.endsWith('/') ? url : `${url}/`,
          html: '<html><head><title>PA Semarang</title></head><body><h1>PA Semarang</h1></body></html>',
          technicalSignals: makeTechnicalSignals(),
        }),
        deepInspect: async () => ({
          tls: null,
          httpRedirectsToHttps: true,
          robots: { status: 200, present: true, allowsAll: true, sitemapCount: 1 },
          sitemap: { status: 200, present: true, urlCount: 10 },
          dom: null,
        }),
        verifyContent: async () => ({
          visi_misi: {
            status: 'pass',
            evidenceUrl: 'https://pa-semarang.go.id/visi-misi',
            httpStatus: 200,
            discoveryLayer: 'homepage_link',
            contentKind: 'html',
            value: '200 OK · HTML',
          },
        }),
        measure: async () => ({
          performanceScore: 92,
          accessibilityScore: 95,
          bestPracticesScore: 96,
          seoScore: 94,
          lcp: '1.8 dtk',
          fcp: '0.9 dtk',
          cls: '0.01',
          tbt: '40 md',
          speedIndex: '1.5 dtk',
          lcpMs: 1800,
          fcpMs: 900,
          clsNum: 0.01,
          tbtMs: 40,
          requestedUrl: 'https://pa-semarang.go.id/',
          finalUrl: 'https://pa-semarang.go.id/',
          source: 'pagespeed',
        }),
        persist: (report) => auditStore.save(report),
        readSaved: (id) => auditStore.get(id),
        ranking: rankingStore,
        dailyQuota: quotaStore,
        courtsDirectory: [
          {
            name: 'PA Semarang',
            domain: 'pa-semarang.go.id',
            type: 'PA',
            city: 'Semarang',
            province: 'Jawa Tengah',
            category: 'peradilan_agama',
          },
        ],
        adsense,
        analyticsProxy: async (action, req) => {
          proxySawHeaders = {
            origin: req.headers.get('origin'),
            cookie: req.headers.get('cookie'),
            action,
          };
          return Response.json({ enabled: true });
        },
      },
      {
        allowedHosts: ['website.juru.ai.id'],
        cooldownMs: 0,
        publicReportsEnabled: true,
        publicConfig: {
          adsense: {
            enabled: true,
            clientId: adsense.clientId,
            autoAds: adsense.autoAds,
            slots: adsense.slots,
          },
          contactEmail: adsense.contactEmail,
          publicReportsEnabled: true,
        },
        now: () => fixedNow,
      },
    );

    const health = await handler(new Request('https://website.juru.ai.id/api/health'));
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok', methodology: 'juru-score-v2' });

    const adsTxt = await handler(new Request('https://website.juru.ai.id/ads.txt'));
    assert.equal(adsTxt.status, 200);
    assert.match(await adsTxt.text(), /pub-5580181273559034/);

    const dbRedirect = await handler(new Request('https://website.juru.ai.id/db/analitik'));
    assert.equal(dbRedirect.status, 302);
    assert.equal(dbRedirect.headers.get('location'), 'https://cpns.juru.ai.id/db/analitik');

    const analyticsStatus = await handler(
      new Request('https://website.juru.ai.id/_juru/analytics/status', {
        headers: { Origin: 'https://website.juru.ai.id', Cookie: 'secret=1' },
      }),
    );
    assert.equal(analyticsStatus.status, 200);
    assert.deepEqual(proxySawHeaders, {
      origin: 'https://website.juru.ai.id',
      cookie: 'secret=1',
      action: 'status',
    });

    const wrongHost = await handler(
      new Request('https://evil.example.com/api/public-config', {
        headers: { Host: 'evil.example.com' },
      }),
    );
    assert.equal(wrongHost.status, 403);

    const crossSite = await handler(
      new Request('https://website.juru.ai.id/api/public-config', {
        headers: { Host: 'website.juru.ai.id', 'Sec-Fetch-Site': 'cross-site' },
      }),
    );
    assert.equal(crossSite.status, 403);

    const streamReq = new Request('https://website.juru.ai.id/api/audit/analyze', {
      method: 'POST',
      headers: {
        Host: 'website.juru.ai.id',
        Origin: 'https://website.juru.ai.id',
        Accept: 'application/x-ndjson',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: 'https://pa-semarang.go.id/',
        category: 'peradilan_agama',
        strategy: 'MOBILE',
      }),
    });
    const streamRes = await handler(streamReq);
    assert.equal(streamRes.status, 200);
    const lines = (await streamRes.text())
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { type: string; report?: AuditReport });
    const finalEvent = lines.find((e) => e.type === 'report');
    assert.ok(finalEvent?.report?.id);
    const savedId = finalEvent.report.id;

    const savedRes = await handler(
      new Request(`https://website.juru.ai.id/api/reports/${savedId}`, {
        headers: { Host: 'website.juru.ai.id' },
      }),
    );
    assert.equal(savedRes.status, 200);
    const savedJson = (await savedRes.json()) as AuditReport;
    assert.equal(savedJson.id, savedId);
    assert.equal(savedJson.domain, 'pa-semarang.go.id');
    assert.equal(savedJson.securityAudit?.version, 'passive-sec-v1');
    assert.equal(savedJson.securityAudit?.mode, 'passive');
    assert.equal(savedJson.securityAudit?.malwareStatus, 'clean_passive');

    const rankingRes = await handler(
      new Request('https://website.juru.ai.id/api/rankings?category=peradilan', {
        headers: { Host: 'website.juru.ai.id' },
      }),
    );
    const rankingData = (await rankingRes.json()) as {
      enabled: boolean;
      total: number;
      entries: Array<{ domain: string }>;
    };
    assert.equal(rankingData.enabled, true);
    assert.equal(rankingData.total, 1);
    assert.equal(rankingData.entries[0].domain, 'pa-semarang.go.id');

    const courtsRes = await handler(
      new Request('https://website.juru.ai.id/api/courts', {
        headers: { Host: 'website.juru.ai.id' },
      }),
    );
    const courtsData = (await courtsRes.json()) as {
      total: number;
      entries: Array<{ domain: string; grade?: string }>;
    };
    assert.equal(courtsData.total, 1);
    assert.ok(courtsData.entries[0].grade);

    const badgeRes = await handler(
      new Request('https://website.juru.ai.id/api/badge.svg?domain=pa-semarang.go.id', {
        headers: { Host: 'website.juru.ai.id' },
      }),
    );
    assert.equal(badgeRes.status, 200);
    assert.match(await badgeRes.text(), /pa-semarang\.go\.id/);

    // Repeat audit hits daily quota=1 and returns cached report
    const quotaHit = await handler(
      new Request('https://website.juru.ai.id/api/audit/analyze', {
        method: 'POST',
        headers: {
          Host: 'website.juru.ai.id',
          Origin: 'https://website.juru.ai.id',
          Accept: 'application/x-ndjson',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: 'https://pa-semarang.go.id/',
          category: 'peradilan_agama',
          strategy: 'MOBILE',
          forceRefresh: true,
        }),
      }),
    );
    const quotaEvents = (await quotaHit.text())
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { type: string; cached?: boolean; quota?: { servedFromLastResult?: boolean } });
    assert.equal(quotaEvents[0].cached, true);
    assert.equal(quotaEvents[0].quota?.servedFromLastResult, true);
  } finally {
    raw.close();
  }
});
