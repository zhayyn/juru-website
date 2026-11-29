import test from 'node:test';
import assert from 'node:assert/strict';
import { detectWafProtection } from './wafDetector.ts';

test('detects Cloudflare edge protection on HTTP 200 and active WAF challenge on HTTP 403', () => {
  const edge = detectWafProtection(200, { server: 'cloudflare', 'cf-ray': '12345-SIN' }, '<html><body>OK</body></html>');
  assert.equal(edge.detected, true);
  assert.equal(edge.blockedProbe, false);
  assert.equal(edge.bonusPoints, 10);
  assert.match(edge.provider ?? '', /Cloudflare/);

  const challenge = detectWafProtection(
    403,
    { server: 'cloudflare', 'cf-mitigated': 'challenge' },
    '<html><title>Attention Required! | Cloudflare</title></html>',
  );
  assert.equal(challenge.detected, true);
  assert.equal(challenge.blockedProbe, true);
  assert.equal(challenge.bonusPoints, 20);
  assert.equal(challenge.provider, 'Cloudflare WAF');
});

test('treats generic HTTP 403/429 firewall blocks as positive security shield instead of audit failure', () => {
  const generic403 = detectWafProtection(403, { server: 'nginx' }, 'Forbidden');
  assert.equal(generic403.detected, true);
  assert.equal(generic403.blockedProbe, true);
  assert.equal(generic403.bonusPoints, 20);

  const notFound404 = detectWafProtection(404, { server: 'nginx' }, 'Not Found');
  assert.equal(notFound404.detected, false);
  assert.equal(notFound404.bonusPoints, 0);
});
