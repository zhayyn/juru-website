import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { AUDIT_STEP_ORDER, AuditProgress, type StepState } from './AuditProgress.tsx';
import type { AuditStepId } from '../types/audit.ts';

function makeSteps(overrides: Partial<Record<AuditStepId, StepState>> = {}): Record<AuditStepId, StepState> {
  const base = Object.fromEntries(
    AUDIT_STEP_ORDER.map((id) => [id, { status: 'pending' as const }]),
  ) as Record<AuditStepId, StepState>;
  return { ...base, ...overrides };
}

test('AuditProgress renders running, done, and failed states with live step metrics', () => {
  const html = renderToStaticMarkup(
    <AuditProgress
      category="umum"
      isRunning
      isComplete={false}
      steps={makeSteps({
        resolve: { status: 'done', data: { host: 'example.com' } },
        fetch: { status: 'done', data: { status: 200, ms: 142 } },
        security: { status: 'running' },
        lighthouse: { status: 'failed' },
      })}
    />,
  );
  assert.match(html, /audit-top-progress/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /orbital-ring-cw/);
  assert.match(html, /data-step="resolve"[^>]*data-status="done"/);
  assert.match(html, /step-done-badge/);
  assert.match(html, /example\.com/);
  assert.match(html, /200 · 142 ms/);
  assert.match(html, /step-spinner/);
  assert.match(html, /step-shimmer/);
  assert.match(html, /data-step="lighthouse"[^>]*data-status="failed"/);
  assert.match(html, /Tidak tersedia/);
});

test('AuditProgress displays quota badge when completing from daily quota fallback', () => {
  const html = renderToStaticMarkup(
    <AuditProgress
      category="peradilan_umum"
      isRunning={false}
      isComplete
      cached
      quota={{
        used: 3,
        limit: 3,
        remaining: 0,
        limitReached: true,
        resetAt: '2026-11-29T17:00:00.000Z',
        timeZone: 'Asia/Jakarta',
        servedFromLastResult: true,
      }}
      steps={makeSteps({
        content: { status: 'done', data: { found: 8, total: 10, verifiable: true } },
      })}
    />,
  );
  assert.match(html, /Kuota 3\/3 tercapai/);
  assert.match(html, /8\/10/);
});
