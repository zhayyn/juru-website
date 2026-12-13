import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'website-juru-ai-id',
    entrypoint,
    compatibilityDate: '2026-12-12',
    compatibilityFlags: ['nodejs_compat'],
    domains: ['website.juru.ai.id'],
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: [
        '/api/*',
        '/ads.txt',
        '/robots.txt',
        '/sitemap.xml',
        '/db/analitik',
        '/db/analitik/',
        '/_juru/analytics/*',
      ],
    },
    triggers: [triggers.scheduled({ schedule: '0 * * * *' })],
    env: {
      DB: bindings.d1({ id: '541eb686-54e3-49a5-a585-548ce0acbc09', name: 'juru-website-db' }),
      CPNS_API: bindings.worker({ worker: 'cpns-juru-ai-id' }),
      ALLOWED_HOSTS: bindings.text('website.juru.ai.id'),
      PUBLIC_MODE: bindings.text('true'),
      PUBLIC_REPORTS_ENABLED: bindings.text('true'),
      ADSENSE_CLIENT_ID: bindings.text('ca-pub-5580181273559034'),
      ADSENSE_AUTO_ADS: bindings.text('true'),
      CONTACT_EMAIL: bindings.text('kang.devlp@gmail.com'),
      DAILY_RESET_TZ: bindings.text('Asia/Jakarta'),
      MAX_CONCURRENT_AUDITS: bindings.text('2'),
      MAX_DAILY_AUDITS: bindings.text('50'),
      MAX_DAILY_AUDITS_PER_DOMAIN: bindings.text('3'),
      AUDIT_COOLDOWN_MS: bindings.text('120000'),
      PAGESPEED_API_KEY: bindings.secret(),
      PILOT_ACCESS_TOKEN: bindings.secret(),
    },
  },
});
