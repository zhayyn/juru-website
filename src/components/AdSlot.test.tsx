import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdSlot } from './AdSlot.tsx';

test('AdSlot renders nothing when disabled or missing slot ID', () => {
  const html = renderToStaticMarkup(
    <AdSlot
      config={{
        enabled: false,
        clientId: null,
        autoAds: false,
        slots: { top: null, report: null, ranking: null, footer: null },
      }}
      placement="top"
    />,
  );
  assert.equal(html, '');
});

test('AdSlot renders zero-CLS responsive adsbygoogle container when enabled', () => {
  const html = renderToStaticMarkup(
    <AdSlot
      config={{
        enabled: true,
        clientId: 'ca-pub-1234567890123456',
        autoAds: true,
        slots: { top: '1122334455', report: null, ranking: null, footer: null },
      }}
      placement="top"
    />,
  );
  assert.match(html, /class="adsbygoogle/);
  assert.match(html, /data-ad-client="ca-pub-1234567890123456"/);
  assert.match(html, /data-ad-slot="1122334455"/);
  assert.match(html, /min-h-\[90px\]/);
});
