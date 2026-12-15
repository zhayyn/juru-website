# Juru Website — Platform Observabilitas & Penilaian Kualitas Website Publik

*Automated public website quality, HTTP security, and court service-link evaluator with real-time NDJSON trace streaming and dual Express/Cloudflare Workers runtimes.*

**Juru Website** memecahkan masalah sulitnya mengevaluasi performa, aksesibilitas, header keamanan HTTP, serta kelengkapan tautan layanan publik website secara objektif dan dapat ditelusuri ulang. Aplikasi ini mengeksekusi pemeriksaan langsung satu halaman publik (*Google PageSpeed / Lighthouse* + *probe* HTTP/HTML server), lalu mengalirkan setiap langkah pengecekan secara *real-time* (NDJSON) dengan skema penilaian deterministik `juru-score-v2`.

> [!NOTE]
> **Batasan Teknis (*Scope*):** Juru Website mengukur kondisi teknis satu halaman publik melalui Google PageSpeed Insights / Lighthouse serta inspeksi HTTP/HTML server. Hasil penilaian merupakan diagnostik teknis dan bukan merupakan audit kepatuhan resmi maupun pengganti instrumen SINOVA.

---

## Fitur Utama

- **Real-Time NDJSON Trace Streaming:** Menampilkan progres pemeriksaan demi pemeriksaan secara langsung saat analisis berlangsung (`src/lib/auditStream.ts`).
- **3 Profil Standar Penilaian (`juru-score-v2`):** Mendukung kategori **Web Modern (`umum`)**, **Peradilan Agama (`peradilan_agama`)**, dan **Peradilan Umum (`peradilan_umum`)**, lengkap dengan direktori satker pencari (`CourtCombobox` & `src/data/courts.json`).
- **Skema Skor Deterministik Tanpa Pemaksaan Nilai:** Skor total (`0–100`) hanya dihitung apabila seluruh pilar berbobot terukur. Metrik yang tidak tersedia (misalnya kuota PageSpeed `429` atau halaman SPA tanpa konten) ditampilkan apa adanya (`—`) dan tidak pernah dipaksakan menjadi `0`.
- **Proteksi Target SSRF, DoH & Deteksi WAF:** Memvalidasi URL target agar tidak mengarah ke alamat privat/internal (*SSRF guard* via `assertPublicTarget` & DNS-over-HTTPS di Worker), mendeteksi proteksi WAF (`wafDetector.ts`), serta membatasi kuota harian dan *cooldown* per domain.
- **Peringkat Bulanan UTC & Tautan Berbagi Laporan:** Menyimpan laporan terverifikasi ke SQLite atau Cloudflare D1 (`/?report=<uuid>`) serta menghitung rata-rata peringkat bulanan dari snapshot harian (perangkat *Mobile*, beranda `/`, HTTP 2xx).
- **Antarmuka Dwibahasa & Perbandingan Skor:** UI responsif **Indonesia / English** (`src/i18n/`) dengan mode perbandingan hasil antar-audit (`CompareView`) dan ringkasan AI opsional (`OpenRouter` / `Gemini` free-tier).

### Tabel Bobot Pilar (`juru-score-v2`)

| Pilar | Website Umum (Default) | Peradilan Agama (Khusus) |
| :--- | :---: | :---: |
| Kinerja (*Lighthouse Performance*) | 30% | 20% |
| Aksesibilitas (*Lighthouse Accessibility*) | 20% | 20% |
| Praktik Terbaik (*Lighthouse Best Practices*) | 15% | 10% |
| SEO (*Lighthouse SEO*) | 15% | 10% |
| Keamanan Header HTTP (`HTTPS`, `HSTS`, `CSP`, `nosniff`, `Frame`, `Referrer`) | 20% | 15% |
| Layanan Publik Peradilan (9 tautan layanan wajib pada beranda) | — | 25% |

---

## Tech Stack & Arsitektur Singkat

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, Motion
- **Backend Dual-Runtime:**
  - **Self-Hosted / VPS:** Node.js (`>=22.12.0`), Express 4 (`tsx server.ts`), SQLite (`auditStore`, `rankingStore`, `dailyQuotaStore`), Docker
  - **Edge Serverless:** Cloudflare Workers + Workers Static Assets + Cloudflare D1 (`cloudflare.config.ts`, `worker/`)
- **Quality & Testing:** `node:test` dengan **44 file pengujian otomatis** (server, worker, UI, i18n, dan *scoring*) + Playwright browser QA

```text
juru-website/
├── server.ts                # Entrypoint Express + static serving + SQLite stores
├── server/                  # API handler, PageSpeed proxy, SSRF guard, WAF & content verifier
├── worker/                  # Entrypoint Cloudflare Workers, D1 stores & Web probe DoH
├── src/
│   ├── components/          # AuditForm, AuditProgress, AuditReportView, MonthlyRanking, CompareView
│   ├── scoring/             # Skema deterministik juru-score-v2
│   ├── data/                # Standar penilaian & direktori pengadilan (courts.json)
│   └── i18n/                # Kamus antarmuka Indonesia & English
├── migrations/              # Skema SQL D1/SQLite (0001_init.sql)
├── supabase/migrations/     # Skema opsional mirror peringkat ke Supabase
├── deploy/                  # Unit systemd & konfigurasi Nginx produksi
├── cloudflare.config.ts     # Konfigurasi Cloudflare Workers + D1
├── Dockerfile               # Multi-stage Docker build (port 3097)
└── docker-compose.yml       # Orkestrasi kontainer produksi lokal
```

---

## Prasyarat & Cara Menjalankan Lokal

1. **Prasyarat:**
   - **Node.js `>=22.12.0`** dan `npm`.
   - *(Opsional)* Docker & Docker Compose, atau akun Cloudflare untuk target Workers/D1.
2. **Instalasi & Salin Environment:**
   ```bash
   git clone https://github.com/zhayyn/juru-website.git
   cd juru-website
   cp .env.example .env
   npm ci
   ```
3. **Jalankan Mode Pengembangan & Pengujian:**
   ```bash
   npm run dev         # Menjalankan Express + Vite di http://127.0.0.1:3000
   npm run lint        # Type-check TypeScript
   npm test            # Menjalankan seluruh unit & integration test
   ```
4. **Build Produksi & Docker:**
   ```bash
   npm run build
   NODE_ENV=production npm start
   # atau via Docker Compose (port 3097):
   docker compose up --build -d
   ```
5. **Mode Cloudflare Workers (`cf:dev`):**
   ```bash
   npm run lint:worker
   npm run test:worker
   npm run cf:dev
   ```

### Variabel Lingkungan Utama

| Variabel | Default | Keterangan |
| :--- | :--- | :--- |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | Host dan port server Express (`3097` pada Docker). |
| `ALLOWED_HOSTS` | `127.0.0.1:3000,localhost:3000` | Daftar hostname HTTP `Host` yang diizinkan. |
| `PUBLIC_MODE` | `false` | `true` mengizinkan evaluasi publik tanpa Basic Auth token pilot. |
| `PAGESPEED_API_KEY` | *(kosong)* | API Key Google PageSpeed Insights server-side untuk mencegah kuota `429`. |
| `AUDIT_DB_PATH` / `RANKING_DB_PATH` | *(lokal SQLite)* | Path SQLite untuk menyimpan laporan berbagi dan peringkat bulanan. |

---

## Screenshots / Demo

- **Live Deployment:** [`https://website.juru.ai.id`](https://website.juru.ai.id)

| Tampilan | Pratinjau |
| :--- | :--- |
| Formulir Evaluasi & Real-Time NDJSON Trace | *(Tambahkan screenshot di sini)* |
| Laporan Skor `juru-score-v2` & Rincian Pilar | *(Tambahkan screenshot di sini)* |
| Papan Peringkat Bulanan & Perbandingan Audit | *(Tambahkan screenshot di sini)* |

---

## Lisensi

Proyek ini dirilis di bawah lisensi [MIT](LICENSE).
