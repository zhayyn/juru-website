import type {
  AuditFinding,
  DeepDiagnostics,
  ImprovementAction,
  PageSpeedMetrics,
  PassiveSecurityAudit,
  PillarScore,
  Scorecard,
  TechnicalSignals,
} from '../types/audit.ts';

export type RecommendationLocale = 'id' | 'en';

export interface ImprovementInput {
  pageSpeed: PageSpeedMetrics;
  technicalSignals: TechnicalSignals;
  pillarScores: PillarScore[];
  findings: AuditFinding[];
  scorecard?: Scorecard;
  deepDiagnostics?: DeepDiagnostics;
  securityAudit?: PassiveSecurityAudit;
}

const ACTIONABLE_SECURITY_AUDIT_IDS = new Set([
  'sec-exposed-client-secret',
  'sec-debug-error-leak',
  'sec-mixed-content',
  'sec-insecure-form',
  'sec-csp-weak',
  'sec-cors-permissive',
  'sec-server-version-leak',
  'sec-no-https',
]);

const INDICATOR_GUIDANCE: Record<string, [string, string]> = {
  visi_misi: ['Sediakan halaman khusus Visi & Misi (misalnya /visi-misi) yang tertaut jelas dari menu Profil atau beranda situs.', 'Buka tautan Visi & Misi dari beranda dan pastikan halaman aktif (HTTP 200) memuat teks visi serta misi terbaru.'],
  lhkpn_lhkasn: ['Tautkan dokumen pelaporan LHKPN/LHKASN resmi untuk periode dan pejabat yang berlaku; pastikan publikasi sesuai kebijakan instansi.', 'Buka tautan sebagai pengunjung, cocokkan periode dan pejabat, serta pastikan berkas dapat diakses.'],
  anggaran_dipa: ['Terbitkan DIPA, realisasi anggaran, dan LKjIP per tahun dengan arsip yang jelas.', 'Pastikan dokumen tahun berjalan dan tahun sebelumnya dapat diunduh dan diberi tanggal pembaruan.'],
  layanan_hukum: ['Jelaskan kontak/jadwal Posbakum, syarat prodeo, dan jadwal sidang keliling dalam satu halaman yang mudah dicari.', 'Uji tautan layanan dan minta pemilik layanan mengonfirmasi kontak, syarat, serta jadwal.'],
  informasi_perkara: ['Tempatkan tautan SIPP, e-Court, dan jadwal sidang yang aktif dengan deskripsi singkat.', 'Buka semua tautan dan konfirmasi halaman resmi tidak usang atau salah tujuan.'],
  panjar_biaya: ['Terbitkan tabel panjar dan radius panggilan beserta tanggal berlaku dan cara mengajukan keberatan.', 'Cocokkan nominal dengan keputusan resmi terbaru; pastikan file dan tabel dapat dibaca di ponsel.'],
  maklumat_pelayanan: ['Cantumkan jam operasional, standar waktu layanan, dan maklumat pelayanan yang masih berlaku.', 'Cocokkan jadwal dengan pengelola PTSP dan uji tampilannya di ponsel.'],
  pengaduan_siwas: ['Tautkan SIWAS/SP4N-LAPOR resmi dan jelaskan cara melapor dengan aman.', 'Uji tautan tujuan dan instruksi tanpa mengirim laporan sungguhan.'],
  survei_skm_ipk: ['Publikasikan hasil SKM/IPK terbaru dengan periode, metodologi, dan akses arsip.', 'Cocokkan angka, tanggal, dan sumber dengan laporan yang disahkan.'],
  profil_struktur: ['Perbarui profil, pejabat, visi-misi, dan tanggal pembaruan.', 'Minta pemilik konten mengesahkan nama/jabatan dan uji tautan pada ponsel.'],
  mobile_friendly: ['Uji menu, teks, tabel dan formulir pada beberapa lebar ponsel; hindari gulir horizontal.', 'Uji 390px dan perangkat nyata serta perbaiki elemen yang terpotong.'],
  navigasi_intuitif: ['Susun menu utama yang ringkas dengan elemen navigasi native (<dialog>, <details>) agar mudah dijangkau lewat keyboard maupun layar sentuh.', 'Uji buka-tutup menu dengan tombol Tab, Escape, dan ketukan di luar panel pada layar 390px.'],
  fitur_disabilitas: ['Sediakan kontrol pembesar teks, mode gelap dengan color-scheme, serta hormati prefers-reduced-motion pada setiap animasi.', 'Aktifkan mode gelap dan reduced motion di sistem operasi lalu periksa kontras dan kenyamanan baca.'],
  wcag_accessibility: ['Periksa kontras, label form, urutan keyboard, fokus dan teks alternatif secara manual.', 'Jalankan audit aksesibilitas dan uji pembaca layar; skor otomatis bukan sertifikasi WCAG.'],
  core_web_vitals: ['Prioritaskan gambar utama dengan fetchpriority="high", gunakan format AVIF/WebP berdimensi eksplisit, dan tunda skrip pihak ketiga non-kritis.', 'Uji ulang PageSpeed Insights pada strategi MOBILE dan pastikan LCP <= 2500 ms serta CLS <= 0,1.'],
  https_ssl: ['Pastikan seluruh halaman dan aset dimuat melalui HTTPS yang sah tanpa mixed content.', 'Periksa sertifikat SSL serta pastikan tidak ada permintaan aset HTTP di tab Network browser.'],
  security_headers: ['Terapkan header keamanan bertahap serta lengkapi aset CDN pihak ketiga dengan atribut integrity (SRI), crossorigin, dan referrerpolicy.', 'Periksa header respons server dan pastikan aset eksternal tetap dimuat normal tanpa error di Console.'],
  seo_teknis: ['Gunakan markup semantik (<main>, heading berurutan), atribut lang pada <html>, canonical yang tepat, serta sitemap aktif.', 'Periksa struktur DOM pada source HTML dan validasi metadata dengan alat penguji hasil pencarian.'],
  perf_assets: ['Kompres gambar ke AVIF/WebP dengan loading="lazy" untuk konten di bawah lipatan layar dan hindari muatan skrip duplikat.', 'Bandingkan total ukuran transfer pada tab Network sebelum dan sesudah optimasi.'],
  seo_crawlability: ['Pastikan robots.txt, canonical URL, dan sitemap XML dapat diakses publik dengan status HTTP 200.', 'Uji akses sitemap serta periksa cakupan pengindeksan di Search Console.'],
  ui_responsive: ['Gunakan satuan viewport dinamis (100dvh), container/grid fleksibel, dan overscroll-behavior: contain pada modal agar tampilan rapi di ponsel.', 'Buka halaman di layar 360px-430px dan pastikan modal atau panel tidak memicu gulir latar belakang.'],
  ui_navigation: ['Gunakan indikator posisi aktif (aria-current="page"), garis fokus :focus-visible yang kontras, dan penutupan dialog yang konsisten.', 'Navigasikan seluruh menu hanya dengan keyboard dan pastikan fokus kembali ke tombol pemicu saat panel ditutup.'],
  sec_https_headers: ['Tinjau HTTPS dan header keamanan bersama pengelola hosting; jangan aktifkan CSP/HSTS secara membabi buta.', 'Periksa respons final setelah redirect dan uji alur penting pada staging.'],
  perf_lcp_fcp: ['Optimalkan gambar utama, font, dan cache berdasarkan laporan Lighthouse; hindari perubahan massal tanpa ukur ulang.', 'Bandingkan metrik pada strategi/perangkat yang sama.'],
  perf_cls_tbt: ['Tetapkan ukuran ruang media, kurangi JavaScript panjang, dan tunda skrip yang bukan prioritas.', 'Ukur CLS/TBT ulang serta uji interaksi halaman.'],
  seo_metadata: ['Lengkapi judul dan ringkasan halaman yang unik, akurat, dan sesuai isi.', 'Tinjau HTML respons dan hasil pencarian setelah crawler memperbarui indeks.'],
  a11y_wcag: ['Pastikan rasio kontras teks memadai di mode terang maupun gelap, gunakan tabular-nums untuk data angka, dan lengkapi label kontrol formulir.', 'Periksa kontras warna, urutan fokus keyboard, dan pembaca layar pada halaman utama serta formulir.'],
};

const COURT_SERVICE_LABELS: Record<string, { id: string; en: string; recEn: string; verEn: string }> = {
  visi_misi: { id: 'Visi & Misi Satuan Kerja', en: 'Vision & Mission', recEn: 'Publish a dedicated /visi-misi page linked clearly from the homepage or Profile menu.', verEn: 'Open the Vision & Mission page and verify HTTP 200 status and complete current text.' },
  profil_struktur: { id: 'Profil & Struktur Organisasi', en: 'Profile & Organization', recEn: 'Publish a clear link to agency profile, leadership, and vision/mission on the homepage.', verEn: 'Open the link as a visitor and verify names and dates are up to date.' },
  lhkpn_lhkasn: { id: 'Laporan Harta Kekayaan (LHKPN)', en: "Officials' Wealth Reports (LHKPN)", recEn: 'Link official LHKPN/LHKASN publication records for the current period.', verEn: 'Open the link and verify the reporting year and downloadable evidence.' },
  anggaran_dipa: { id: 'Transparansi Anggaran (DIPA/LKjIP)', en: 'Budget & Performance (DIPA/LKjIP)', recEn: 'Publish annual DIPA, realization reports, and LKjIP links clearly.', verEn: 'Verify both current and prior year budget files open properly.' },
  layanan_hukum: { id: 'Layanan Bantuan Hukum', en: 'Legal Aid (Posbakum, prodeo)', recEn: 'Provide clear links for Posbakum, fee waivers (prodeo), and mobile hearings.', verEn: 'Confirm schedules, eligibility, and contacts with service staff.' },
  informasi_perkara: { id: 'Informasi & Jadwal Perkara', en: 'Case Tracking (SIPP, e-Court)', recEn: 'Feature active links to SIPP case tracking, e-Court, and daily hearing schedules.', verEn: 'Click each link and verify it reaches the active official portal.' },
  panjar_biaya: { id: 'Panjar Biaya Perkara', en: 'Court Fees (Panjar)', recEn: 'Publish fee tables and summons radius schedules with effective dates.', verEn: 'Verify tables are readable on mobile and match current decrees.' },
  maklumat_pelayanan: { id: 'Standar & Maklumat Pelayanan', en: 'Service Standards (PTSP)', recEn: 'Display PTSP service hours, SLA standards, and service charter links.', verEn: 'Verify operating hours and layout on mobile viewports.' },
  pengaduan_siwas: { id: 'Saluran Pengaduan (SIWAS/SP4N)', en: 'Complaints (SIWAS/SP4N-LAPOR)', recEn: 'Link official SIWAS or SP4N-LAPOR portals with clear instructions.', verEn: 'Verify the external portal opens without submitting test complaints.' },
  survei_skm_ipk: { id: 'Survei Kepuasan & IPK', en: 'Satisfaction Surveys (SKM/IPK)', recEn: 'Publish periodic SKM/IKM and IPK survey results with dates.', verEn: 'Cross-check published figures against approved survey reports.' },
};

export function buildImprovementPlan(
  input: ImprovementInput,
  locale: RecommendationLocale = 'id',
): ImprovementAction[] {
  const enMode = locale === 'en';
  const actions: ImprovementAction[] = [];
  const addedIds = new Set<string>();
  const observed = input.technicalSignals.statusCode !== null;
  const htmlObserved = observed && !input.technicalSignals.wafProtection?.blockedProbe;
  const add = (
    id: string,
    area: string,
    issue: string,
    recommendation: string,
    verification: string,
    severity: ImprovementAction['severity'] = 'Sedang',
  ) => {
    if (addedIds.has(id)) return;
    addedIds.add(id);
    actions.push({ id, area, issue, recommendation, verification, severity, source: 'Pengukuran' });
  };

  if (htmlObserved && !input.technicalSignals.hasViewportMeta) {
    add(
      'technical-viewport',
      enMode ? 'Mobile viewport' : 'Tampilan ponsel',
      enMode ? 'Meta viewport tag was not detected in the fetched homepage HTML.' : 'Meta viewport belum terdeteksi pada HTML halaman yang diambil.',
      enMode ? 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> and ensure responsive layout.' : 'Tambahkan <meta name="viewport" content="width=device-width, initial-scale=1"> dan gunakan layout responsif.',
      enMode ? 'Open the page at 390px width and verify text is readable without horizontal scroll.' : 'Buka kembali halaman pada lebar 390px dan ponsel; pastikan teks nyaman dibaca tanpa gulir horizontal.',
    );
  }
  if ([input.pageSpeed.performanceScore, input.pageSpeed.accessibilityScore, input.pageSpeed.bestPracticesScore, input.pageSpeed.seoScore].some((score) => score === null)) {
    add(
      'measurement-pagespeed',
      enMode ? 'Measurement completeness' : 'Kelengkapan pengukuran',
      enMode ? 'Some or all Lighthouse metrics are unavailable; do not treat missing data as pass or fail.' : 'Sebagian atau seluruh metrik Lighthouse belum tersedia; jangan menafsirkan data kosong sebagai lulus atau gagal.',
      enMode ? 'Re-run the assessment via PageSpeed Insights once quota or connectivity recovers.' : 'Ukur ulang melalui PageSpeed Insights pada strategi yang sama setelah kuota atau koneksi pulih. Jangan mengklaim waktu respons server sebagai pengganti Core Web Vitals.',
      enMode ? 'Confirm Performance, Accessibility, Best Practices, and SEO scores are all populated.' : 'Pastikan skor Performance, Accessibility, Best Practices dan SEO serta waktu pengukurannya tersedia.',
    );
  }
  if (input.pageSpeed.lcpMs !== null && input.pageSpeed.lcpMs > 2500) {
    add(
      'technical-lcp',
      enMode ? 'Largest Contentful Paint' : 'Kecepatan konten utama',
      enMode ? `Measured lab LCP is ${input.pageSpeed.lcpMs} ms.` : `LCP terukur ${input.pageSpeed.lcpMs} ms.`,
      enMode ? 'Optimize hero images to AVIF/WebP with explicit dimensions, preload critical assets, and enable caching.' : 'Kompres gambar utama ke WebP/AVIF, tetapkan ukuran gambar, prioritaskan gambar hero dan aktifkan cache; ukur kembali sebelum mengubah plugin.',
      enMode ? 'Re-measure on the same device strategy and target LCP <= 2500 ms.' : 'Ukur strategi yang sama dan targetkan LCP ≤ 2500 ms.',
      input.pageSpeed.lcpMs > 4000 ? 'Tinggi' : 'Sedang',
    );
  }
  if (input.pageSpeed.clsNum !== null && input.pageSpeed.clsNum > 0.1) {
    add(
      'technical-cls',
      enMode ? 'Layout stability' : 'Kestabilan tampilan',
      enMode ? `Measured lab CLS is ${input.pageSpeed.clsNum}.` : `CLS terukur ${input.pageSpeed.clsNum}.`,
      enMode ? 'Reserve explicit width/height or aspect-ratio on images, embeds, and banners.' : 'Tetapkan width/height atau aspect-ratio pada gambar, iframe dan banner; sisakan ruang untuk widget dan hindari menyisipkan konten di atas halaman.',
      enMode ? 'Re-test and confirm CLS <= 0.1 without visible shifts during load.' : 'Ukur ulang dan targetkan CLS ≤ 0,1 tanpa pergeseran saat halaman dimuat.',
    );
  }
  if (input.pageSpeed.tbtMs !== null && input.pageSpeed.tbtMs > 200) {
    add(
      'technical-tbt',
      enMode ? 'Main-thread responsiveness' : 'Respons interaksi',
      enMode ? `Measured lab TBT is ${input.pageSpeed.tbtMs} ms (lab proxy, not field INP).` : `TBT laboratorium terukur ${input.pageSpeed.tbtMs} ms; ini bukan INP lapangan.`,
      enMode ? 'Remove unused JavaScript, defer non-critical third-party scripts, and split long tasks.' : 'Kurangi JavaScript/plugin yang tidak digunakan, tunda skrip pihak ketiga dan pecah pekerjaan panjang.',
      enMode ? 'Re-measure TBT on the same strategy targeting <= 200 ms and test menu interactions.' : 'Ukur ulang TBT pada strategi sama; targetkan ≤ 200 ms dan uji klik/menu secara manual.',
    );
  }
  if (observed) {
    const headers = input.technicalSignals.securityHeaders;
    if (!headers.csp) {
      add(
        'header-csp',
        enMode ? 'Content Security Policy' : 'Kebijakan konten',
        enMode ? 'Content-Security-Policy header was not detected.' : 'Header Content-Security-Policy tidak terdeteksi; ini bukan bukti situs telah disusupi.',
        enMode ? 'Inventory script, style, and font origins; start with Content-Security-Policy-Report-Only in staging.' : 'Inventarisasi sumber skrip, gambar dan font. Mulai dengan Content-Security-Policy-Report-Only di staging sebelum enforcement.',
        enMode ? 'Inspect response headers and browser console to verify forms and scripts work without violations.' : 'Periksa response header dan console; pastikan form, CAPTCHA dan menu tetap berfungsi.',
      );
    }
    if (!headers.hsts && input.technicalSignals.httpsValid) {
      add(
        'header-hsts',
        enMode ? 'Strict Transport Security' : 'Koneksi terenkripsi',
        enMode ? 'Strict-Transport-Security header was not detected.' : 'Header Strict-Transport-Security tidak terdeteksi.',
        enMode ? 'Ensure HTTPS works on all subdomains, then enable HSTS starting with a short max-age before extending to 180+ days.' : 'Pastikan HTTPS dan sertifikat seluruh subdomain siap, lalu uji HSTS dengan max-age pendek; jangan langsung preload atau includeSubDomains.',
        enMode ? 'Check response headers after redirects and test dependent subdomains.' : 'Periksa header setelah redirect; uji seluruh layanan dan subdomain terdampak.',
      );
    }
    if (!headers.xContentTypeOptions) {
      add(
        'header-nosniff',
        enMode ? 'MIME type protection' : 'Tipe berkas',
        enMode ? 'X-Content-Type-Options header was not detected.' : 'Header X-Content-Type-Options tidak terdeteksi.',
        enMode ? 'Configure X-Content-Type-Options: nosniff and accurate Content-Type headers on the server/CDN.' : 'Atur X-Content-Type-Options: nosniff dan Content-Type yang benar pada server/CDN.',
        enMode ? 'Inspect response headers and test PDF, CSS, and JS asset loading.' : 'Periksa response header dan uji unduhan PDF, CSS serta JavaScript.',
      );
    }
    if (!headers.xFrameOptions && !headers.csp) {
      add(
        'header-frame',
        enMode ? 'Clickjacking protection' : 'Perlindungan penyisipan',
        enMode ? 'Neither X-Frame-Options nor CSP was detected.' : 'X-Frame-Options dan CSP tidak terdeteksi.',
        enMode ? 'Set X-Frame-Options: DENY/SAMEORIGIN or CSP frame-ancestors according to embedding needs.' : 'Tentukan kebutuhan embedding, lalu atur X-Frame-Options atau CSP frame-ancestors pada staging.',
        enMode ? 'Confirm unauthorized external origins cannot frame the site.' : 'Pastikan situs tidak dapat di-iframe oleh origin asing tanpa merusak embedding resmi.',
      );
    }

    const secChecks = input.scorecard?.pillars.find((p) => p.id === 'security')?.checks ?? [];
    for (const check of secChecks) {
      if (check.id === 'referrerPolicy' && check.status === 'fail') {
        add(
          'header-referrer',
          enMode ? 'Referrer Policy' : 'Kebijakan Referrer',
          enMode ? 'Referrer-Policy header is missing or set to unsafe-url.' : 'Header Referrer-Policy tidak terdeteksi atau masih bernilai unsafe-url.',
          enMode ? 'Set Referrer-Policy: strict-origin-when-cross-origin on server or reverse proxy responses.' : 'Atur header Referrer-Policy: strict-origin-when-cross-origin pada server atau reverse proxy.',
          enMode ? 'Inspect HTTP response headers and confirm Referrer-Policy is present.' : 'Periksa response header HTTP dan pastikan nilai Referrer-Policy sesuai.',
          'Rendah',
        );
      } else if (check.id === 'hsts' && check.status === 'warn') {
        add(
          'header-hsts-age',
          enMode ? 'HSTS max-age duration' : 'Durasi HSTS (max-age)',
          enMode ? 'HSTS header is present with max-age below 180 days (15,552,000s).' : 'Header HSTS aktif namun nilai max-age kurang dari 180 hari (15.552.000 detik).',
          enMode ? 'Once HTTPS renewal is reliable across subdomains, raise max-age to at least 15552000.' : 'Setelah pembaruan sertifikat HTTPS stabil, naikkan max-age menjadi minimal 15552000.',
          enMode ? 'Verify Strict-Transport-Security max-age value in HTTP headers.' : 'Periksa nilai max-age pada header Strict-Transport-Security.',
          'Rendah',
        );
      } else if (check.id === 'csp' && check.status === 'warn') {
        add(
          'header-csp-ro',
          enMode ? 'Enforce Content-Security-Policy' : 'Terapkan Content-Security-Policy aktif',
          enMode ? 'CSP is currently running in Report-Only mode.' : 'CSP saat ini baru berjalan dalam mode Report-Only.',
          enMode ? 'Review violation reports and promote the policy from Report-Only to enforced Content-Security-Policy.' : 'Tinjau laporan pelanggaran CSP lalu promosikan ke header Content-Security-Policy aktif.',
          enMode ? 'Verify Content-Security-Policy header is enforced without console errors.' : 'Pastikan header Content-Security-Policy aktif tanpa error pada console.',
          'Rendah',
        );
      }
    }

    const modernWeb = input.technicalSignals.modernWeb;
    if (modernWeb) {
      if (modernWeb.unverifiedExternalAssets > 0) {
        add(
          'modern-sri',
          enMode ? 'External asset integrity (SRI)' : 'Integritas aset eksternal',
          enMode
            ? `Detected ${modernWeb.unverifiedExternalAssets} third-party CDN scripts or stylesheets without Subresource Integrity.`
            : `Terdeteksi ${modernWeb.unverifiedExternalAssets} skrip atau stylesheet CDN pihak ketiga tanpa verifikasi Subresource Integrity (integrity).`,
          enMode
            ? 'Add integrity="sha384-..." (or sha512) and crossorigin="anonymous" to versioned CDN <script> and <link> tags.'
            : 'Tambahkan atribut integrity="sha384-..." atau sha512, crossorigin="anonymous", dan referrerpolicy="no-referrer" pada tag <script> dan <link> CDN berversi tetap.',
          enMode
            ? 'Reload the page and verify CDN assets load cleanly with zero integrity errors in Console.'
            : 'Periksa HTML halaman dan pastikan aset CDN termuat bersih tanpa error integritas pada Console browser.',
          'Sedang',
        );
      }
      if (!modernWeb.hasLangAttribute) {
        add(
          'modern-lang',
          enMode ? 'Document language attribute' : 'Atribut bahasa dokumen',
          enMode ? 'HTML lang attribute was not detected on the root element.' : 'Atribut lang pada elemen html belum terdeteksi pada HTML halaman.',
          enMode ? 'Add an appropriate lang attribute (e.g. <html lang="id"> or <html lang="en">).' : 'Tambahkan atribut bahasa yang sesuai (misalnya <html lang="id">) agar pembaca layar dan mesin pencari mengenali bahasa utama situs dengan tepat.',
          enMode ? 'Inspect the opening <html> tag in source HTML.' : 'Periksa tag pembuka <html> pada source HTML dan pastikan atribut lang sudah terpasang.',
          'Rendah',
        );
      }
      if (!modernWeb.hasMainLandmark) {
        add(
          'modern-main',
          enMode ? 'Semantic page landmark' : 'Struktur semantik halaman',
          enMode ? 'Main content landmark (main element or role="main") was not detected.' : 'Landmark konten utama (elemen main atau role="main") belum terdeteksi pada HTML halaman.',
          enMode ? 'Wrap the primary page content inside one semantic <main> element.' : 'Bungkus konten inti halaman dengan elemen semantik <main> sehingga pengguna keyboard dan teknologi bantu dapat langsung melompat ke isi utama.',
          enMode ? 'Inspect the DOM structure and confirm one <main> landmark wraps core content.' : 'Periksa struktur DOM halaman dan pastikan hanya terdapat satu elemen <main> untuk konten utama.',
          'Rendah',
        );
      }
      if (modernWeb.prefixedMaskWithoutStandard) {
        add(
          'modern-css-mask',
          enMode ? 'CSS property compatibility' : 'Kompatibilitas properti CSS',
          enMode ? 'Found -webkit-mask declarations without the standard mask property.' : 'Terdapat deklarasi CSS -webkit-mask atau -webkit-mask-image tanpa properti standar mask/mask-image.',
          enMode ? 'Include standard mask/mask-image declarations alongside -webkit- prefixed rules.' : 'Sertakan properti standar mask atau mask-image berdampingan dengan versi berawalan -webkit- sesuai standar CSS Masking modern.',
          enMode ? 'Verify rendering across Chromium, Firefox, and Safari.' : 'Periksa aturan CSS terkait dan uji tampilan elemen pada beberapa browser modern.',
          'Rendah',
        );
      }
    }
  }

  const publicServiceChecks = input.scorecard?.pillars.find((p) => p.id === 'publicService')?.checks ?? [];
  for (const check of publicServiceChecks) {
    if (check.status !== 'fail' && check.status !== 'warn') continue;
    const meta = COURT_SERVICE_LABELS[check.id];
    const idGuide = INDICATOR_GUIDANCE[check.id];
    const label = enMode ? meta?.en ?? check.id : meta?.id ?? check.id;
    const isWarn = check.status === 'warn';
    add(
      `court-link-${check.id}`,
      enMode ? `${isWarn ? 'Verify content' : 'Missing link'}: ${label}` : `${isWarn ? 'Periksa isi tautan' : 'Tautan belum terdeteksi'}: ${label}`,
      isWarn
        ? enMode
          ? `A candidate link for ${label} was detected (${check.value || 'external/thin'}), but complete content could not be confirmed automatically.`
          : `Tautan kandidat ${label} terdeteksi (${check.value || 'tautan eksternal/tipis'}), namun kelengkapan isinya belum terkonfirmasi penuh.`
        : enMode
          ? `No matching public link for ${label} was found in the fetched homepage HTML.`
          : `Tautan kandidat untuk ${label} belum terdeteksi pada beranda maupun sitemap.`,
      enMode
        ? meta?.recEn ?? 'Add a clear homepage navigation link to this public service page.'
        : idGuide?.[0] ?? `Tambahkan tautan yang jelas menuju ${label} pada menu atau beranda situs.`,
      enMode
        ? meta?.verEn ?? 'Verify the link is visible on the homepage and opens the intended page.'
        : idGuide?.[1] ?? 'Buka tautan dari beranda dan pastikan halaman tujuan aktif serta mutakhir.',
      check.id === 'informasi_perkara' || check.id === 'pengaduan_siwas' ? 'Tinggi' : 'Sedang',
    );
  }

  const deep = input.deepDiagnostics;
  if (deep) {
    if (deep.tls && (!deep.tls.authorized || (deep.tls.daysRemaining !== null && deep.tls.daysRemaining <= 14))) {
      add(
        'deep-tls',
        enMode ? 'TLS certificate renewal' : 'Sertifikat TLS/SSL',
        enMode
          ? `TLS certificate issue detected (authorized=${deep.tls.authorized}, daysRemaining=${deep.tls.daysRemaining ?? 'unknown'}).`
          : `Sertifikat TLS perlu perhatian (valid=${deep.tls.authorized ? 'ya' : 'tidak'}, sisa=${deep.tls.daysRemaining ?? '—'} hari).`,
        enMode
          ? 'Renew or fix the intermediate certificate chain via Let’s Encrypt / your hosting TLS panel and automate renewal.'
          : 'Perbarui sertifikat SSL atau lengkapi rantai sertifikat intermediate serta aktifkan pembaruan otomatis.',
        enMode
          ? 'Verify HTTPS handshake succeeds with >30 days remaining in browser certificate details.'
          : 'Periksa rincian gembok HTTPS di browser dan pastikan masa berlaku sertifikat > 30 hari.',
        'Tinggi',
      );
    }
    if (deep.httpRedirectsToHttps === false) {
      add(
        'deep-http-redirect',
        enMode ? 'HTTP to HTTPS redirect' : 'Pengalihan paksa HTTP→HTTPS',
        enMode
          ? 'Port 80 (HTTP) did not permanently redirect visitors to HTTPS.'
          : 'Akses HTTP (port 80) belum mengalihkan pengunjung secara otomatis ke HTTPS.',
        enMode
          ? 'Configure a 301 permanent redirect from http:// to https:// at Nginx, Apache, or CDN edge level.'
          : 'Tambahkan pengalihan 301 permanen dari http:// ke https:// pada Nginx, Apache, atau CDN.',
        enMode
          ? 'Fetch http://yourdomain.com and confirm HTTP 301/308 points to https://.'
          : 'Uji akses http://domainanda.com dan pastikan langsung diarahkan ke https://.',
        'Sedang',
      );
    }
    if (deep.robots.allowsAll === false) {
      add(
        'deep-robots-blocked',
        enMode ? 'Search crawler blocked' : 'Crawler diblokir robots.txt',
        enMode
          ? 'robots.txt contains Disallow: / for User-agent: *, blocking search indexing.'
          : 'Berkas robots.txt memuat Disallow: / untuk semua bot sehingga menghalangi indeks Google.',
        enMode
          ? 'Review robots.txt rules and allow public pages while restricting only admin/private paths.'
          : 'Tinjau ulang robots.txt agar halaman publik dapat diindeks dan hanya jalur privat yang dibatasi.',
        enMode
          ? 'Open /robots.txt in a browser and test URL inspection in Google Search Console.'
          : 'Buka /robots.txt dan periksa URL Inspection di Google Search Console.',
        'Tinggi',
      );
    } else if (!deep.robots.present || !deep.sitemap.present) {
      add(
        'deep-crawl-files',
        enMode ? 'Robots.txt & Sitemap XML' : 'Ketersediaan robots.txt & Sitemap',
        enMode
          ? `Crawl signals incomplete (robots.txt=${deep.robots.present}, sitemap.xml=${deep.sitemap.present}).`
          : `Berkas pengarah crawler belum lengkap (robots.txt=${deep.robots.present ? 'ada' : 'tidak ada'}, sitemap=${deep.sitemap.present ? 'ada' : 'tidak ada'}).`,
        enMode
          ? 'Publish valid /robots.txt referencing your /sitemap.xml with HTTP 200 status.'
          : 'Sediakan /robots.txt dan /sitemap.xml yang valid dengan status HTTP 200 serta daftarkan di Search Console.',
        enMode
          ? 'Open /robots.txt and /sitemap.xml directly and confirm valid text/XML responses.'
          : 'Buka /robots.txt dan /sitemap.xml di browser dan pastikan merespons 200 OK.',
        'Rendah',
      );
    }
    if (deep.dom) {
      if (deep.dom.imagesMissingAlt > 0) {
        add(
          'deep-img-alt',
          enMode ? 'Image alt attributes' : 'Teks alternatif (alt) gambar',
          enMode
            ? `${deep.dom.imagesMissingAlt} of ${deep.dom.imagesTotal} images on the homepage lack descriptive alt text.`
            : `${deep.dom.imagesMissingAlt} dari ${deep.dom.imagesTotal} gambar di beranda belum memiliki atribut alt.`,
          enMode
            ? 'Add concise descriptive alt text on informative images (and alt="" only on purely decorative icons).'
            : 'Tambahkan atribut alt deskriptif pada gambar informatif agar mudah dibaca pembaca layar dan mesin pencari.',
          enMode
            ? 'Inspect <img> tags or run Accessibility audit to verify missing alt count drops to 0.'
            : 'Periksa kembali tag <img> atau jalankan audit aksesibilitas hingga seluruh gambar informatif memiliki alt.',
          'Sedang',
        );
      }
      if (deep.dom.h1Count !== 1) {
        add(
          'deep-h1',
          enMode ? 'Single main H1 heading' : 'Struktur heading H1 utama',
          enMode
            ? `Detected ${deep.dom.h1Count} H1 heading elements on the homepage (recommended: exactly 1).`
            : `Terdeteksi ${deep.dom.h1Count} elemen heading H1 pada beranda (disarankan tepat 1 judul utama).`,
          enMode
            ? 'Use a single semantic <h1> for the primary page headline and <h2>/<h3> for subsequent sections.'
            : 'Gunakan satu elemen <h1> untuk judul utama halaman dan <h2>/<h3> secara berurutan untuk subbagian.',
          enMode
            ? 'Inspect heading hierarchy in DevTools Accessibility tree.'
            : 'Periksa hierarki heading pada DOM Inspector atau extension struktur heading.',
          'Rendah',
        );
      }
      if (!deep.dom.openGraph.title || !deep.dom.openGraph.image || !deep.dom.canonicalUrl) {
        add(
          'deep-og-canonical',
          enMode ? 'Canonical & Open Graph tags' : 'Tag Canonical & Open Graph',
          enMode
            ? 'Missing canonical link or core Open Graph tags (og:title / og:image) for link previews.'
            : 'Tag link canonical atau Open Graph (og:title / og:image) belum lengkap untuk pratinjau tautan.',
          enMode
            ? 'Add <link rel="canonical"> and og:title, og:description, and og:image metadata inside <head>.'
            : 'Tambahkan <link rel="canonical"> serta meta og:title, og:description, dan og:image di dalam <head>.',
          enMode
            ? 'Inspect <head> tags and test URL sharing preview.'
            : 'Periksa source HTML <head> dan uji pratinjau tautan di WhatsApp atau alat Open Graph.',
          'Rendah',
        );
      }
      if ((deep.dom.legacyImageCount ?? 0) >= 3 && (deep.dom.modernImageCount ?? 0) === 0) {
        add(
          'deep-modern-images',
          enMode ? 'Modern image formats (WebP/AVIF)' : 'Format gambar modern (WebP/AVIF)',
          enMode
            ? `Detected ${deep.dom.legacyImageCount} legacy PNG/JPEG/GIF image references without WebP or AVIF alternatives.`
            : `Terdeteksi ${deep.dom.legacyImageCount} referensi gambar format lama tanpa varian WebP atau AVIF.`,
          enMode
            ? 'Convert large hero and content images to WebP or AVIF and serve them cleanly with srcset/picture.'
            : 'Konversi gambar besar ke format WebP atau AVIF untuk mempercepat pemuatan halaman dan menghemat kuota pengguna.',
          enMode
            ? 'Inspect network image responses in DevTools and verify WebP/AVIF assets are served.'
            : 'Periksa tab Network browser dan pastikan aset gambar utama disajikan dalam format WebP atau AVIF.',
          'Rendah',
        );
      }
    }
    if (deep.transport && (deep.transport.httpVersion === 'HTTP/1.1' || deep.transport.compression === 'none')) {
      add(
        'deep-transport',
        enMode ? 'Modern HTTP/2–HTTP/3 & Compression' : 'Protokol HTTP/2–HTTP/3 & Kompresi',
        enMode
          ? `Server responded using ${deep.transport.httpVersion || 'HTTP'} with compression=${deep.transport.compression || 'none'}.`
          : `Server merespons dengan ${deep.transport.httpVersion || 'HTTP'} dan kompresi ${deep.transport.compression || 'tidak aktif'}.`,
        enMode
          ? 'Enable HTTP/2 (or HTTP/3 QUIC) and Brotli/Gzip response compression on Nginx, Apache, or CDN edge.'
          : 'Aktifkan dukungan HTTP/2 (atau HTTP/3) serta kompresi Brotli/Gzip pada web server atau CDN Anda.',
        enMode
          ? 'Run curl -I --http2 with Accept-Encoding: br, gzip and verify HTTP/2 and content-encoding: br/gzip.'
          : 'Periksa header respons server dengan Accept-Encoding: br, gzip dan pastikan alokasi HTTP/2 atau kompresi aktif.',
        'Sedang',
      );
    }
    if (!input.technicalSignals.headerValues?.permissionsPolicy) {
      add(
        'deep-permissions-policy',
        enMode ? 'Permissions-Policy header' : 'Header Permissions-Policy',
        enMode
          ? 'HTTP response does not restrict sensitive browser APIs via Permissions-Policy.'
          : 'Respons HTTP belum menyertakan header Permissions-Policy untuk membatasi akses kamera, mikrofon, dan lokasi.',
        enMode
          ? 'Add Permissions-Policy: camera=(), microphone=(), geolocation=() at the web server or proxy layer.'
          : 'Tambahkan header Permissions-Policy: camera=(), microphone=(), geolocation=() pada konfigurasi Nginx/Apache/CDN.',
        enMode
          ? 'Inspect response headers in DevTools Network panel and confirm Permissions-Policy is returned.'
          : 'Periksa header respons di DevTools Network dan pastikan header Permissions-Policy tampil pada dokumen utama.',
        'Rendah',
      );
    }
    if (deep.cookieHygiene && deep.cookieHygiene.count > 0 && !deep.cookieHygiene.allHardened) {
      add(
        'deep-cookie-hygiene',
        enMode ? 'Cookie security attributes' : 'Atribut keamanan cookie respons',
        enMode
          ? `Server issued ${deep.cookieHygiene.count} cookie(s), with ${deep.cookieHygiene.secureCount} Secure and ${deep.cookieHygiene.sameSiteCount} SameSite attributes.`
          : `Server mengirim ${deep.cookieHygiene.count} cookie, hanya ${deep.cookieHygiene.secureCount} bertanda Secure dan ${deep.cookieHygiene.sameSiteCount} SameSite.`,
        enMode
          ? 'Ensure all Set-Cookie headers include Secure, HttpOnly (for session cookies), and SameSite=Lax or Strict.'
          : 'Pastikan seluruh cookie memiliki atribut Secure dan SameSite=Lax/Strict (serta HttpOnly untuk cookie sesi).',
        enMode
          ? 'Inspect Set-Cookie attributes in DevTools Application or Network headers.'
          : 'Periksa atribut Set-Cookie pada panel Network atau Application DevTools.',
        'Sedang',
      );
    }
    if (deep.llmsTxt && !deep.llmsTxt.present) {
      add(
        'deep-llms-txt',
        enMode ? 'AI readiness (/llms.txt)' : 'Kesiapan AI (/llms.txt)',
        enMode
          ? 'Optional /llms.txt guide for AI agents and modern answer engines was not detected.'
          : 'Berkas /llms.txt untuk membantu ringkasan informasi akurat oleh mesin pencari AI belum tersedia.',
        enMode
          ? 'Publish a concise plain-text /llms.txt at site root listing key public services and canonical documentation URLs.'
          : 'Pertimbangkan menambahkan berkas teks singkat /llms.txt di root domain berisi daftar layanan dan halaman resmi utama.',
        enMode
          ? 'Open /llms.txt and verify it returns HTTP 200 plain text/markdown.'
          : 'Buka /llms.txt di browser dan pastikan merespons HTTP 200 dalam format teks/markdown.',
        'Rendah',
      );
    }
  }
  if (input.pageSpeed.totalByteWeight != null && input.pageSpeed.totalByteWeight > 3_000_000) {
    const mb = (input.pageSpeed.totalByteWeight / (1024 * 1024)).toFixed(2);
    add(
      'deep-payload-weight',
      enMode ? 'Total page transfer weight' : 'Bobot transfer halaman & emisi karbon',
      enMode
        ? `Total measured page transfer payload reached ${mb} MB (recommended under 1.5–3.0 MB).`
        : `Total transfer aset halaman mencapai ${mb} MB (ideal di bawah 1,5–3,0 MB agar hemat energi dan cepat).`,
      enMode
        ? 'Compress oversized images/videos, defer non-critical JavaScript, and eliminate unused bundles.'
        : 'Kompres gambar/media berukuran besar, pecah bundel JavaScript, dan tunda skrip yang tidak diperlukan saat muat awal.',
      enMode
        ? 'Re-run Lighthouse total-byte-weight check and confirm transfer size drops below 1.5 MB.'
        : 'Uji ulang halaman dan pastikan total transfer aset turun di bawah 1,5 MB.',
      'Sedang',
    );
  }
  if (input.pageSpeed.fieldMetrics?.inpMs != null && input.pageSpeed.fieldMetrics.inpMs > 200) {
    const inp = input.pageSpeed.fieldMetrics.inpMs;
    add(
      'crux-inp',
      enMode ? 'Real-user responsiveness (CrUX INP)' : 'Responsivitas pengguna nyata (CrUX INP)',
      enMode
        ? `Chrome UX Report 75th-percentile INP is ${inp} ms (target: 200 ms or less).`
        : `Laporan pengguna nyata Chrome (INP p75) tercatat ${inp} ms (target ideal 200 ms atau lebih cepat).`,
      enMode
        ? 'Break up long JavaScript event handlers, yield main-thread tasks, and minimize heavy hydration work.'
        : 'Pecah eksekusi JavaScript yang panjang saat klik/ketik, tunda hydration berat, dan optimalkan event handler.',
      enMode
        ? 'Monitor Chrome UX Report / Search Console Core Web Vitals INP after deployment.'
        : 'Pantau metrik INP pada PageSpeed / Search Console Core Web Vitals secara berkala.',
      inp > 500 ? 'Tinggi' : 'Sedang',
    );
  }

  if (input.securityAudit?.findings.length) {
    for (const f of input.securityAudit.findings) {
      if (f.severity === 'Info') continue;
      if (!f.id.startsWith('malware-') && !ACTIONABLE_SECURITY_AUDIT_IDS.has(f.id)) {
        continue;
      }
      const mappedSeverity: ImprovementAction['severity'] =
        f.severity === 'Kritis' || f.severity === 'Tinggi'
          ? 'Tinggi'
          : f.severity === 'Sedang'
            ? 'Sedang'
            : 'Rendah';
      add(
        `sec-audit-${f.id}`,
        enMode ? f.titleEn : f.title,
        enMode ? `${f.evidenceEn} ${f.impactEn}` : `${f.evidence} ${f.impact}`,
        enMode ? f.remediationEn : f.remediation,
        enMode ? f.verificationEn : f.verification,
        mappedSeverity,
      );
    }
  }

  if (!input.scorecard) {
    for (const pillar of input.pillarScores) {
      for (const indicator of pillar.indicators) {
        if (indicator.status === 'Terpenuhi') continue;
        const guidance = INDICATOR_GUIDANCE[indicator.id];
        const unverified = indicator.status === 'Belum Diverifikasi';
        actions.push({
          id: `indicator-${indicator.id}`,
          area: unverified ? `Verifikasi: ${indicator.name}` : indicator.name,
          severity: unverified ? 'Rendah' : 'Sedang',
          source: 'Indikator',
          issue: `${indicator.status === 'Belum Diverifikasi' ? 'Belum diverifikasi' : indicator.status}: ${indicator.note}. Cakupan pemeriksaan terbatas, bukan kesimpulan ketiadaan informasi.`,
          recommendation: unverified
            ? `Verifikasi dahulu URL, berkas dan periode yang relevan bersama pemilik konten; jangan mengubah situs sebelum kekurangan terbukti. ${guidance?.[0] ?? ''}`
            : guidance?.[0] ?? `Tinjau ${indicator.name.toLowerCase()} pada halaman terkait; perbaiki kekurangan yang benar-benar terbukti bersama pengelola.`,
          verification: guidance?.[1] ?? 'Catat URL, tanggal pemeriksaan dan bukti halaman; uji ulang setelah perubahan.',
        });
      }
    }
  }

  const seen = new Set<string>();
  for (const finding of input.findings) {
    const key = `${finding.area}|${finding.issue}|${finding.recommendation}`.trim().toLowerCase();
    if (!finding.issue.trim() || seen.has(key)) continue;
    seen.add(key);
    actions.push({
      ...finding,
      id: `ai-${seen.size}`,
      source: 'AI — perlu konfirmasi',
      verification: enMode
        ? 'Cross-check AI suggestions with actual pages and URLs before making changes, then re-run the audit.'
        : 'Cocokkan saran AI dengan halaman/URL dan bukti aktual sebelum membuat perubahan; jalankan audit ulang setelahnya.',
    });
  }
  const priority = { Tinggi: 0, Sedang: 1, Rendah: 2 };
  return actions.sort((a, b) => priority[a.severity] - priority[b.severity]);
}
