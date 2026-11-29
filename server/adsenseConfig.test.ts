import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAdsTxt, injectAdSenseIntoHtml, resolveAdSenseConfig } from './adsenseConfig.ts';

test('resolveAdSenseConfig stays disabled on empty or invalid ca-pub IDs', () => {
  for (const raw of [undefined, '', 'pub-12345', 'ca-pub-abc', 'ca-pub-1234567890<script>']) {
    const cfg = resolveAdSenseConfig({ ADSENSE_CLIENT_ID: raw });
    assert.equal(cfg.enabled, false);
    assert.equal(cfg.clientId, null);
    assert.equal(buildAdsTxt(cfg), null);
  }
});

test('resolveAdSenseConfig accepts valid client ID, builds ads.txt, and injects meta/script into HTML', () => {
  const cfg = resolveAdSenseConfig({
    ADSENSE_CLIENT_ID: 'ca-pub-1234567890123456',
    ADSENSE_DEFAULT_SLOT: '9876543210',
    ADSENSE_SLOT_TOP: '1122334455',
    CONTACT_EMAIL: 'admin@juru.ai.id',
  });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.autoAds, true);
  assert.equal(cfg.slots.top, '1122334455');
  assert.equal(cfg.slots.report, '9876543210');
  assert.equal(cfg.contactEmail, 'admin@juru.ai.id');
  assert.equal(
    buildAdsTxt(cfg),
    'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n',
  );

  const injected = injectAdSenseIntoHtml('<html><head><title>Test</title></head><body></body></html>', cfg);
  assert.match(injected, /<meta name="google-adsense-account" content="ca-pub-1234567890123456" \/>/);
  assert.match(injected, /pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=ca-pub-1234567890123456/);
});
