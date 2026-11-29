import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScoreRadar } from './ScoreRadar.tsx';

test('ScoreRadar renders responsive SVG polygon with pillar labels and overlay support', () => {
  const html = renderToStaticMarkup(
    <ScoreRadar
      primaryLabel="alpha.id"
      compareLabel="beta.id"
      pillars={[
        { id: 'performance', weight: 0.3, score: 85, checks: [] },
        { id: 'accessibility', weight: 0.2, score: 92, checks: [] },
        { id: 'bestPractices', weight: 0.15, score: 100, checks: [] },
        { id: 'seo', weight: 0.15, score: 88, checks: [] },
        { id: 'security', weight: 0.2, score: 70, checks: [] },
      ]}
      comparePillars={[
        { id: 'performance', weight: 0.3, score: 65, checks: [] },
        { id: 'accessibility', weight: 0.2, score: 80, checks: [] },
        { id: 'bestPractices', weight: 0.15, score: 90, checks: [] },
        { id: 'seo', weight: 0.15, score: 82, checks: [] },
        { id: 'security', weight: 0.2, score: 90, checks: [] },
      ]}
    />,
  );
  assert.match(html, /<svg/);
  assert.match(html, /Kinerja/);
  assert.match(html, /Keamanan/);
  assert.match(html, /alpha\.id/);
  assert.match(html, /beta\.id/);
});
