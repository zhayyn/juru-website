# Juru Website — Penilai Kualitas Website

Platform penilaian kualitas website otomatis untuk **Website Umum** (default) dan **Standar Peradilan Agama** (khusus), dilengkapi *real-time streaming* langkah pemeriksaan (NDJSON), skema penilaian deterministik `juru-score-v2`, peringkat bulanan UTC di SQLite, serta antarmuka dwibahasa (**Indonesia / English**).

> **Catatan / Scope:** Juru Website melakukan pengukuran teknis satu halaman publik (Google Lighthouse / PageSpeed + probe HTTP/HTML server). Hasil bukan audit kepatuhan resmi, sertifikasi keamanan, atau pengganti SINOVA.

---

## Mulai Cepat / Quick Start

Gunakan Node.js `>=22.12.0` (diuji pada Node `v26.9.0`).

```sh
npm ci
npm run build
NODE_ENV=production npm start
```

Buka <http://127.0.0.1:3000>. Untuk mode pengembangan:

```sh
npm run dev
```

---

## Skema Penilaian (`juru-score-v2`)

Skor total (`0–100`) hanya dihitung bila **seluruh pilar berbobot terukur**. Jika salah satu metrik tidak tersedia (misalnya kuota PageSpeed 429 atau menu dirender penuh via JavaScript dengan `<10` tautan), nilainya tetap kosong (`—`) dan tidak pernah dipaksakan menjadi `0`.

| Pilar | Website Umum (Default) | Peradilan Agama (Khusus) |
| --- | :---: | :---: |
| Kinerja (Lighthouse Performance) | 30% | 20% |
| Aksesibilitas (Lighthouse Accessibility) | 20% | 20% |
| Praktik Terbaik (Lighthouse Best Practices) | 15% | 10% |
| SEO (Lighthouse SEO) | 15% | 10% |
| Keamanan Header HTTP (HTTPS 30, HSTS 20, CSP 20, `nosniff` 10, Frame 10, Referrer 10) | 20% | 15% |
| Layanan Publik Peradilan (9 tautan layanan wajib pada beranda) | — | 25% |

---

## Peringkat Bulanan (UTC)

- Hanya penilaian **beranda (`/`), perangkat Ponsel (`MOBILE`), status HTTP 2xx, sumber `pagespeed`**, dan **seluruh pilar lengkap** yang masuk ke peringkat bulanan (`server/monthlyRanking.ts`).
- Dalam satu hari UTC (`YYYY-MM-DD`), pengujian ulang atas domain dan kategori yang sama hanya memperbarui entri hari tersebut (*latest daily snapshot*).
- Nilai bulanan (`YYYY-MM`) adalah **rata-rata nilai harian** sepanjang bulan tersebut, dengan selisih (`delta`) dibandingkan rata-rata bulan sebelumnya.

---

## Variabel Lingkungan / Environment Variables

Lihat [`.env.example`](.env.example) untuk daftar lengkap:

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | Alamat & port bind server Express. |
| `ALLOWED_HOSTS` | `127.0.0.1:3000,localhost:3000` | Daftar hostname HTTP `Host` yang diizinkan (wajib eksplisit saat non-loopback). |
| `PUBLIC_MODE` | `false` | Set `true` untuk rilis publik tanpa login Basic Auth & tanpa allowlist domain target (SSRF protection tetap aktif). |
| `TRUST_PROXY_HOPS` | `0` | Jumlah hop reverse proxy tepercaya (set `1` di belakang Nginx/Cloudflare agar rate-limit membaca IP klien asli). |
| `MAX_CONCURRENT_AUDITS` | `2` | Batas audit aktif bersamaan di server. |
| `MAX_DAILY_AUDITS` | `50` | Batas kuota audit harian (UTC) di server. |
| `PAGESPEED_API_KEY` | *(kosong)* | API Key Google PageSpeed Insights server-side (sangat disarankan untuk produksi guna mencegah kuota `429`). |
| `ADSENSE_CLIENT_ID` | *(kosong)* | ID Publisher AdSense (`ca-pub-...`); mengaktifkan Auto Ads, `<meta>`, `/ads.txt`, dan penyesuaian CSP otomatis. |
| `ADSENSE_SLOT_*` / `ADSENSE_DEFAULT_SLOT` | *(kosong)* | ID slot iklan responsif untuk posisi `TOP`, `REPORT`, `RANKING`, dan `FOOTER`. |
| `CONTACT_EMAIL` | *(kosong)* | Email kontak resmi pada dialog **Kontak** & **Privasi** (untuk verifikasi AdSense). |
| `PUBLIC_REPORTS_ENABLED` | `true` | Mengizinkan tautan berbagi laporan (`/?report=<uuid>`) dari SQLite. |
| `AUDIT_DB_PATH` | `~/.local/share/juru-website/audits.sqlite` | Path absolut SQLite untuk laporan audit (wajib saat non-loopback). |
| `RANKING_DB_PATH` | `rankings.sqlite` (di samping `AUDIT_DB_PATH`) | Path absolut SQLite untuk peringkat bulanan. |

---

## Verifikasi / Checks

```sh
npm run lint
npm test
npm run build && npm run test:build
```
