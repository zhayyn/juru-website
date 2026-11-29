import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'docs/evidence/browser');
await mkdir(out, { recursive: true });
const port = Number(process.env.QA_PORT || 3098);
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    AI_PROVIDER: 'none',
    RANKING_PUBLISH_ENABLED: 'false',
    HOST: '127.0.0.1',
    PORT: String(port),
    ALLOWED_HOSTS: `127.0.0.1:${port}`,
    PILOT_ACCESS_TOKEN: '',
    PILOT_ALLOWED_TARGETS: '',
    DOTENV_CONFIG_PATH: path.join(out, 'no-qa-env'),
    AUDIT_DB_PATH: path.join(out, 'qa-audits.sqlite'),
    RANKING_DB_PATH: path.join(out, 'qa-rankings.sqlite'),
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    PAGESPEED_API_KEY: '',
    OPENROUTER_API_KEY: '',
    GEMINI_API_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
child.stdout.on('data', (b) => { serverLog += String(b); });
child.stderr.on('data', (b) => { serverLog += String(b); });
let browser;
const result = { at: new Date().toISOString(), checks: [], realAudit: null, screenshots: [], errors: [] };
const check = (name, mode = 'browser-real-ui') =>
  result.checks.push({ name, mode, status: 'pass' });

async function noOverflow(page, name) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  if (overflow) {
    result.overflow = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .map((e) => ({
          tag: e.tagName,
          text: (e.textContent || '').slice(0, 80),
          cls: String(e.className),
          left: e.getBoundingClientRect().left,
          right: e.getBoundingClientRect().right,
          width: e.getBoundingClientRect().width,
        }))
        .filter((e) => e.right > innerWidth + 1 || e.left < -1)
        .slice(0, 30),
    );
    await page.screenshot({ path: path.join(out, 'overflow-before-fix.png'), fullPage: true });
  }
  assert.equal(overflow, false, name);
  check(name);
}

try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) { ready = true; break; }
    } catch {}
    if (child.exitCode !== null) throw new Error('QA server exited: ' + serverLog);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'QA server ready');

  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => result.errors.push(e.message));
  await page.route('https://**/*', (route) => route.abort());

  await page.goto(base);
  await page.getByRole('button', { name: 'Nilai sekarang', exact: true }).waitFor();
  await noOverflow(page, 'desktop no page-wide horizontal overflow');

  // Dismiss ConsentBanner cleanly and verify persistence
  await page.getByRole('button', { name: 'Terima semua', exact: true }).click();
  assert.equal(await page.getByRole('dialog').count(), 0);
  check('cookie consent banner accepts and closes cleanly');

  await page.getByRole('button', { name: 'Privasi', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  assert.match(await page.getByRole('dialog').innerText(), /AdSense/);
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  check('legal privacy policy dialog opens and closes');

  assert.equal(await page.locator('#rankings tbody tr').count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Ekspor CSV', exact: true }).isDisabled(), true);
  check('empty ranking has no synthetic fallback and export disabled');

  await page.getByRole('button', { name: 'Nilai sekarang', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Masukkan alamat' }).waitFor();
  check('empty URL validation');

  await page.getByRole('button', { name: 'Aktifkan tampilan gelap' }).click();
  assert.equal(await page.locator('html').getAttribute('class'), 'dark');
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('class'), 'dark');
  await page.getByRole('button', { name: 'Aktifkan tampilan terang' }).click();
  check('theme toggle persists across reload');

  await page.getByRole('button', { name: 'Metodologi' }).first().click();
  await page.getByRole('dialog').waitFor();
  assert.equal(await page.getByRole('dialog').getByRole('tab').count(), 2);
  await page.getByRole('tab', { name: 'Peradilan Agama' }).click();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  check('methodology dialog tabs and Escape close');

  assert.equal(await page.getByRole('radio', { name: /^Web Modern/ }).getAttribute('aria-checked'), 'true');
  // Device toggle should be removed (unified Ponsel & Komputer automatic)
  assert.equal(await page.locator('#analyze').getByRole('button', { name: 'Ponsel' }).count(), 0);
  // Unified Monthly Ranking has no category split tabs
  assert.equal(await page.locator('#rankings').getByRole('button', { name: 'Peradilan Agama' }).count(), 0);

  // Typing "pa se" directly from landing page immediately surfaces PA Semarang
  await page.locator('#audit-url-input').fill('pa se');
  await page.locator('#court-directory-listbox').getByText('pa-semarang.go.id').waitFor({ timeout: 3000 });
  await page.locator('#audit-url-input').fill('');
  await page.getByRole('radio', { name: /^Web Modern/ }).click();

  await page.locator('#audit-url-input').fill('https://example.com/');
  const liveResponse = page.waitForResponse((r) => r.url() === base + '/api/audit/analyze' && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Nilai sekarang', exact: true }).click();
  const response = await liveResponse;
  assert.equal(response.status(), 200);
  await page.locator('#audit-report-title').waitFor({ timeout: 65000 });
  check('actual public target audit completes via NDJSON stream', 'real-network');

  // Lightweight completion popup opens and dismisses when clicking anywhere
  await page.locator('#audit-result-popup').waitFor({ state: 'visible', timeout: 3000 });
  await page.locator('#audit-result-popup').click({ position: { x: 16, y: 16 } });
  assert.equal(await page.locator('#audit-result-popup').count(), 0);
  check('completion popup shows and dismisses on click anywhere');

  // Toggle Advanced drawer on live report
  const advBtn = page.getByRole('button', { name: /Lihat rincian pilar|Hide technical|Sembunyikan/i });
  assert.equal(await advBtn.getAttribute('aria-expanded'), 'false');
  await advBtn.click();
  assert.equal(await advBtn.getAttribute('aria-expanded'), 'true');

  await noOverflow(page, 'desktop report no page-wide horizontal overflow');
  await page.screenshot({ path: path.join(out, 'desktop-report.png'), fullPage: true });
  result.screenshots.push('desktop-report.png');

  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: path.join(out, 'real-report.pdf'), format: 'A4', printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  const pdf = await readFile(path.join(out, 'real-report.pdf'));
  assert.ok(pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 1000);
  check('real report PDF bytes produced via browser print engine');

  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page, '390px report no page-wide horizontal overflow');
  await page.screenshot({ path: path.join(out, 'mobile-report.png'), fullPage: true });
  result.screenshots.push('mobile-report.png');

  await page.setViewportSize({ width: 320, height: 740 });
  await noOverflow(page, '320px report no page-wide horizontal overflow');

  await page.setViewportSize({ width: 1440, height: 1000 });

  // Unified ranking fixture check
  await page.route('**/api/rankings*', async (route) => {
    await route.fulfill({
      json: {
        enabled: true,
        month: '2026-11',
        category: 'all',
        months: ['2026-11'],
        total: 1,
        entries: [
          {
            rank: 1,
            domain: 'example.com',
            siteName: 'SYNTHETIC QA FIXTURE',
            score: 88.0,
            grade: 'B',
            days: 2,
            delta: 3.0,
            lastAuditedAt: '2026-11-28T00:00:00.000Z',
            pillars: {},
          },
        ],
      },
    });
  });
  await page.reload();
  await page.locator('#rankings').getByText('SYNTHETIC QA FIXTURE', { exact: true }).waitFor({ timeout: 5000 });

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Ekspor CSV', exact: true }).click();
  const download = await downloadPromise;
  const csvFile = path.join(out, 'fixture-ranking.csv');
  await download.saveAs(csvFile);
  const csvText = await readFile(csvFile, 'utf8');
  assert.ok(csvText.includes('SYNTHETIC QA FIXTURE') && csvText.includes('88.0'));
  check('export CSV downloaded bytes validated', 'browser-fixture');

  const search = page.getByRole('searchbox');
  await search.fill('no-match-qa');
  assert.match(await page.locator('#rankings').innerText(), /Belum ada website/);
  await search.fill('');

  await ctx.close();
  assert.deepEqual(result.errors, []);
  check('no uncaught browser errors');
  result.status = 'pass';
} catch (error) {
  result.status = 'fail';
  result.failure = String(error?.stack || error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  child.kill('SIGTERM');
  await writeFile(path.join(out, 'results.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}
