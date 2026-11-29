#!/usr/bin/env node
import { promises as dns } from 'node:dns';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function isPublicIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a >= 224) return false;
  return true;
}

async function resolvePublicDns(domain, timeoutMs = 2500) {
  const clean = domain.trim().toLowerCase().replace(/^www\./, '');
  if (!clean) return false;
  try {
    const timer = new Promise((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), timeoutMs));
    const ips = await Promise.race([dns.resolve4(clean), timer]);
    if (Array.isArray(ips) && ips.some(isPublicIpv4)) {
      return clean;
    }
    return false;
  } catch {
    return false;
  }
}

// Tingkat Banding: PTA / MS Aceh & PT seluruh Indonesia
const APPELLATE_COURTS = [
  // Aceh
  { name: 'Mahkamah Syar\'iyah Aceh', type: 'PTA', city: 'Banda Aceh', province: 'Aceh', domains: ['ms-aceh.go.id'] },
  { name: 'Pengadilan Tinggi Banda Aceh', type: 'PT', city: 'Banda Aceh', province: 'Aceh', domains: ['pt-bandaaceh.go.id', 'pt-aceh.go.id'] },
  // Sumatera Utara
  { name: 'Pengadilan Tinggi Agama Medan', type: 'PTA', city: 'Medan', province: 'Sumatera Utara', domains: ['pta-medan.go.id'] },
  { name: 'Pengadilan Tinggi Medan', type: 'PT', city: 'Medan', province: 'Sumatera Utara', domains: ['pt-medan.go.id'] },
  // Sumatera Barat
  { name: 'Pengadilan Tinggi Agama Padang', type: 'PTA', city: 'Padang', province: 'Sumatera Barat', domains: ['pta-padang.go.id'] },
  { name: 'Pengadilan Tinggi Padang', type: 'PT', city: 'Padang', province: 'Sumatera Barat', domains: ['pt-padang.go.id'] },
  // Riau
  { name: 'Pengadilan Tinggi Agama Pekanbaru', type: 'PTA', city: 'Pekanbaru', province: 'Riau', domains: ['pta-pekanbaru.go.id'] },
  { name: 'Pengadilan Tinggi Riau', type: 'PT', city: 'Pekanbaru', province: 'Riau', domains: ['pt-riau.go.id', 'pt-pekanbaru.go.id'] },
  // Kepulauan Riau
  { name: 'Pengadilan Tinggi Agama Kepulauan Riau', type: 'PTA', city: 'Tanjungpinang', province: 'Kepulauan Riau', domains: ['pta-kepri.go.id', 'pta-tanjungpinang.go.id'] },
  { name: 'Pengadilan Tinggi Kepulauan Riau', type: 'PT', city: 'Tanjungpinang', province: 'Kepulauan Riau', domains: ['pt-kepri.go.id', 'pt-tanjungpinang.go.id'] },
  // Jambi
  { name: 'Pengadilan Tinggi Agama Jambi', type: 'PTA', city: 'Jambi', province: 'Jambi', domains: ['pta-jambi.go.id'] },
  { name: 'Pengadilan Tinggi Jambi', type: 'PT', city: 'Jambi', province: 'Jambi', domains: ['pt-jambi.go.id'] },
  // Sumatera Selatan
  { name: 'Pengadilan Tinggi Agama Palembang', type: 'PTA', city: 'Palembang', province: 'Sumatera Selatan', domains: ['pta-palembang.go.id'] },
  { name: 'Pengadilan Tinggi Palembang', type: 'PT', city: 'Palembang', province: 'Sumatera Selatan', domains: ['pt-palembang.go.id'] },
  // Bangka Belitung
  { name: 'Pengadilan Tinggi Agama Kepulauan Bangka Belitung', type: 'PTA', city: 'Pangkalpinang', province: 'Kepulauan Bangka Belitung', domains: ['pta-babel.go.id'] },
  { name: 'Pengadilan Tinggi Bangka Belitung', type: 'PT', city: 'Pangkalpinang', province: 'Kepulauan Bangka Belitung', domains: ['pt-babel.go.id'] },
  // Bengkulu
  { name: 'Pengadilan Tinggi Agama Bengkulu', type: 'PTA', city: 'Bengkulu', province: 'Bengkulu', domains: ['pta-bengkulu.go.id'] },
  { name: 'Pengadilan Tinggi Bengkulu', type: 'PT', city: 'Bengkulu', province: 'Bengkulu', domains: ['pt-bengkulu.go.id'] },
  // Lampung
  { name: 'Pengadilan Tinggi Agama Bandar Lampung', type: 'PTA', city: 'Bandar Lampung', province: 'Lampung', domains: ['pta-bandarlampung.go.id', 'pta-lampung.go.id'] },
  { name: 'Pengadilan Tinggi Tanjungkarang', type: 'PT', city: 'Bandar Lampung', province: 'Lampung', domains: ['pt-tanjungkarang.go.id', 'pt-lampung.go.id'] },
  // DKI Jakarta
  { name: 'Pengadilan Tinggi Agama Jakarta', type: 'PTA', city: 'Jakarta', province: 'DKI Jakarta', domains: ['pta-jakarta.go.id', 'pta-jakarta.net'] },
  { name: 'Pengadilan Tinggi DKI Jakarta', type: 'PT', city: 'Jakarta', province: 'DKI Jakarta', domains: ['pt-jakarta.go.id'] },
  // Jawa Barat
  { name: 'Pengadilan Tinggi Agama Bandung', type: 'PTA', city: 'Bandung', province: 'Jawa Barat', domains: ['pta-bandung.go.id'] },
  { name: 'Pengadilan Tinggi Bandung', type: 'PT', city: 'Bandung', province: 'Jawa Barat', domains: ['pt-bandung.go.id'] },
  // Banten
  { name: 'Pengadilan Tinggi Agama Banten', type: 'PTA', city: 'Serang', province: 'Banten', domains: ['pta-banten.go.id'] },
  { name: 'Pengadilan Tinggi Banten', type: 'PT', city: 'Serang', province: 'Banten', domains: ['pt-banten.go.id'] },
  // Jawa Tengah
  { name: 'Pengadilan Tinggi Agama Semarang', type: 'PTA', city: 'Semarang', province: 'Jawa Tengah', domains: ['pta-semarang.go.id'] },
  { name: 'Pengadilan Tinggi Semarang', type: 'PT', city: 'Semarang', province: 'Jawa Tengah', domains: ['pt-semarang.go.id'] },
  // DI Yogyakarta
  { name: 'Pengadilan Tinggi Agama Yogyakarta', type: 'PTA', city: 'Yogyakarta', province: 'DI Yogyakarta', domains: ['pta-yogyakarta.go.id'] },
  { name: 'Pengadilan Tinggi Yogyakarta', type: 'PT', city: 'Yogyakarta', province: 'DI Yogyakarta', domains: ['pt-yogyakarta.go.id'] },
  // Jawa Timur
  { name: 'Pengadilan Tinggi Agama Surabaya', type: 'PTA', city: 'Surabaya', province: 'Jawa Timur', domains: ['pta-surabaya.go.id'] },
  { name: 'Pengadilan Tinggi Surabaya', type: 'PT', city: 'Surabaya', province: 'Jawa Timur', domains: ['pt-surabaya.go.id'] },
  // Bali
  { name: 'Pengadilan Tinggi Agama Bali', type: 'PTA', city: 'Denpasar', province: 'Bali', domains: ['pta-bali.go.id', 'pta-denpasar.go.id'] },
  { name: 'Pengadilan Tinggi Denpasar', type: 'PT', city: 'Denpasar', province: 'Bali', domains: ['pt-denpasar.go.id'] },
  // NTB
  { name: 'Pengadilan Tinggi Agama Mataram', type: 'PTA', city: 'Mataram', province: 'Nusa Tenggara Barat', domains: ['pta-mataram.go.id'] },
  { name: 'Pengadilan Tinggi Mataram', type: 'PT', city: 'Mataram', province: 'Nusa Tenggara Barat', domains: ['pt-mataram.go.id'] },
  // NTT
  { name: 'Pengadilan Tinggi Agama Kupang', type: 'PTA', city: 'Kupang', province: 'Nusa Tenggara Timur', domains: ['pta-kupang.go.id'] },
  { name: 'Pengadilan Tinggi Kupang', type: 'PT', city: 'Kupang', province: 'Nusa Tenggara Timur', domains: ['pt-kupang.go.id'] },
  // Kalimantan Barat
  { name: 'Pengadilan Tinggi Agama Pontianak', type: 'PTA', city: 'Pontianak', province: 'Kalimantan Barat', domains: ['pta-pontianak.go.id'] },
  { name: 'Pengadilan Tinggi Pontianak', type: 'PT', city: 'Pontianak', province: 'Kalimantan Barat', domains: ['pt-pontianak.go.id'] },
  // Kalimantan Tengah
  { name: 'Pengadilan Tinggi Agama Palangkaraya', type: 'PTA', city: 'Palangka Raya', province: 'Kalimantan Tengah', domains: ['pta-palangkaraya.go.id'] },
  { name: 'Pengadilan Tinggi Palangkaraya', type: 'PT', city: 'Palangka Raya', province: 'Kalimantan Tengah', domains: ['pt-palangkaraya.go.id'] },
  // Kalimantan Selatan
  { name: 'Pengadilan Tinggi Agama Banjarmasin', type: 'PTA', city: 'Banjarmasin', province: 'Kalimantan Selatan', domains: ['pta-banjarmasin.go.id'] },
  { name: 'Pengadilan Tinggi Banjarmasin', type: 'PT', city: 'Banjarmasin', province: 'Kalimantan Selatan', domains: ['pt-banjarmasin.go.id'] },
  // Kalimantan Timur
  { name: 'Pengadilan Tinggi Agama Samarinda', type: 'PTA', city: 'Samarinda', province: 'Kalimantan Timur', domains: ['pta-samarinda.go.id'] },
  { name: 'Pengadilan Tinggi Kalimantan Timur', type: 'PT', city: 'Samarinda', province: 'Kalimantan Timur', domains: ['pt-kaltim.go.id', 'pt-samarinda.go.id'] },
  // Kalimantan Utara
  { name: 'Pengadilan Tinggi Agama Kalimantan Utara', type: 'PTA', city: 'Tanjung Selor', province: 'Kalimantan Utara', domains: ['pta-kalimantanutara.go.id', 'pta-kaltara.go.id'] },
  { name: 'Pengadilan Tinggi Kalimantan Utara', type: 'PT', city: 'Tanjung Selor', province: 'Kalimantan Utara', domains: ['pt-kalimantanutara.go.id', 'pt-kaltara.go.id'] },
  // Sulawesi Utara
  { name: 'Pengadilan Tinggi Agama Manado', type: 'PTA', city: 'Manado', province: 'Sulawesi Utara', domains: ['pta-manado.go.id'] },
  { name: 'Pengadilan Tinggi Manado', type: 'PT', city: 'Manado', province: 'Sulawesi Utara', domains: ['pt-manado.go.id'] },
  // Gorontalo
  { name: 'Pengadilan Tinggi Agama Gorontalo', type: 'PTA', city: 'Gorontalo', province: 'Gorontalo', domains: ['pta-gorontalo.go.id'] },
  { name: 'Pengadilan Tinggi Gorontalo', type: 'PT', city: 'Gorontalo', province: 'Gorontalo', domains: ['pt-gorontalo.go.id'] },
  // Sulawesi Tengah
  { name: 'Pengadilan Tinggi Agama Palu', type: 'PTA', city: 'Palu', province: 'Sulawesi Tengah', domains: ['pta-palu.go.id'] },
  { name: 'Pengadilan Tinggi Sulawesi Tengah', type: 'PT', city: 'Palu', province: 'Sulawesi Tengah', domains: ['pt-sulteng.go.id', 'pt-palu.go.id'] },
  // Sulawesi Barat
  { name: 'Pengadilan Tinggi Agama Sulawesi Barat', type: 'PTA', city: 'Mamuju', province: 'Sulawesi Barat', domains: ['pta-sulbar.go.id', 'pta-mamuju.go.id'] },
  { name: 'Pengadilan Tinggi Sulawesi Barat', type: 'PT', city: 'Mamuju', province: 'Sulawesi Barat', domains: ['pt-sulbar.go.id', 'pt-mamuju.go.id'] },
  // Sulawesi Selatan
  { name: 'Pengadilan Tinggi Agama Makassar', type: 'PTA', city: 'Makassar', province: 'Sulawesi Selatan', domains: ['pta-makassar.go.id'] },
  { name: 'Pengadilan Tinggi Makassar', type: 'PT', city: 'Makassar', province: 'Sulawesi Selatan', domains: ['pt-makassar.go.id'] },
  // Sulawesi Tenggara
  { name: 'Pengadilan Tinggi Agama Kendari', type: 'PTA', city: 'Kendari', province: 'Sulawesi Tenggara', domains: ['pta-kendari.go.id'] },
  { name: 'Pengadilan Tinggi Sulawesi Tenggara', type: 'PT', city: 'Kendari', province: 'Sulawesi Tenggara', domains: ['pt-sultra.go.id', 'pt-kendari.go.id'] },
  // Maluku
  { name: 'Pengadilan Tinggi Agama Ambon', type: 'PTA', city: 'Ambon', province: 'Maluku', domains: ['pta-ambon.go.id'] },
  { name: 'Pengadilan Tinggi Ambon', type: 'PT', city: 'Ambon', province: 'Maluku', domains: ['pt-ambon.go.id'] },
  // Maluku Utara
  { name: 'Pengadilan Tinggi Agama Maluku Utara', type: 'PTA', city: 'Sofifi', province: 'Maluku Utara', domains: ['pta-malut.go.id', 'pta-ternate.go.id'] },
  { name: 'Pengadilan Tinggi Maluku Utara', type: 'PT', city: 'Sofifi', province: 'Maluku Utara', domains: ['pt-malut.go.id', 'pt-ternate.go.id'] },
  // Papua Barat
  { name: 'Pengadilan Tinggi Agama Papua Barat', type: 'PTA', city: 'Manokwari', province: 'Papua Barat', domains: ['pta-papuabarat.go.id', 'pta-manokwari.go.id'] },
  { name: 'Pengadilan Tinggi Papua Barat', type: 'PT', city: 'Manokwari', province: 'Papua Barat', domains: ['pt-papuabarat.go.id', 'pt-manokwari.go.id'] },
  // Papua
  { name: 'Pengadilan Tinggi Agama Jayapura', type: 'PTA', city: 'Jayapura', province: 'Papua', domains: ['pta-jayapura.go.id'] },
  { name: 'Pengadilan Tinggi Jayapura', type: 'PT', city: 'Jayapura', province: 'Papua', domains: ['pt-jayapura.go.id'] },
];

// Format: [slug, labelKota, province, opts?]
// opts: { aceh?: true, paDomains?: string[], pnDomains?: string[], noPa?: boolean, noPn?: boolean }
const CITIES = [
  // Aceh (MS + PN)
  ['bandaaceh', 'Banda Aceh', 'Aceh', { aceh: true }],
  ['sabang', 'Sabang', 'Aceh', { aceh: true }],
  ['jantho', 'Jantho', 'Aceh', { aceh: true }],
  ['sigli', 'Sigli', 'Aceh', { aceh: true }],
  ['bireuen', 'Bireuen', 'Aceh', { aceh: true }],
  ['lhokseumawe', 'Lhokseumawe', 'Aceh', { aceh: true }],
  ['lhoksukon', 'Lhoksukon', 'Aceh', { aceh: true }],
  ['idi', 'Idi', 'Aceh', { aceh: true }],
  ['langsa', 'Langsa', 'Aceh', { aceh: true }],
  ['kualasimpang', 'Kuala Simpang', 'Aceh', { aceh: true }],
  ['takengon', 'Takengon', 'Aceh', { aceh: true }],
  ['simpangtiga', 'Simpang Tiga Redelong', 'Aceh', { aceh: true, paDomains: ['ms-simpangtigaredelong.go.id', 'ms-redelong.go.id'], pnDomains: ['pn-simpangtigaredelong.go.id', 'pn-redelong.go.id'] }],
  ['meulaboh', 'Meulaboh', 'Aceh', { aceh: true }],
  ['calang', 'Calang', 'Aceh', { aceh: true }],
  ['sukamakmue', 'Suka Makmue', 'Aceh', { aceh: true }],
  ['blangpidie', 'Blangpidie', 'Aceh', { aceh: true }],
  ['tapaktuan', 'Tapaktuan', 'Aceh', { aceh: true }],
  ['singkil', 'Singkil', 'Aceh', { aceh: true }],
  ['subulussalam', 'Subulussalam', 'Aceh', { aceh: true }],
  ['kutacane', 'Kutacane', 'Aceh', { aceh: true }],
  ['blangkejeren', 'Blangkejeren', 'Aceh', { aceh: true }],
  ['sinabang', 'Sinabang', 'Aceh', { aceh: true }],

  // Sumatera Utara
  ['medan', 'Medan', 'Sumatera Utara'],
  ['binjai', 'Binjai', 'Sumatera Utara'],
  ['lubukpakam', 'Lubuk Pakam', 'Sumatera Utara'],
  ['stabat', 'Stabat', 'Sumatera Utara'],
  ['tebingtinggi', 'Tebing Tinggi', 'Sumatera Utara'],
  ['seirampah', 'Sei Rampah', 'Sumatera Utara'],
  ['kisaran', 'Kisaran', 'Sumatera Utara'],
  ['tanjungbalai', 'Tanjung Balai', 'Sumatera Utara'],
  ['pematangsiantar', 'Pematang Siantar', 'Sumatera Utara', { paDomains: ['pa-pematangsiantar.go.id'], pnDomains: ['pn-pematangsiantar.go.id'] }],
  ['simalungun', 'Simalungun', 'Sumatera Utara'],
  ['rantauprapat', 'Rantauprapat', 'Sumatera Utara'],
  ['kotapinang', 'Kota Pinang', 'Sumatera Utara'],
  ['kabanjahe', 'Kabanjahe', 'Sumatera Utara'],
  ['sidikalang', 'Sidikalang', 'Sumatera Utara'],
  ['balige', 'Balige', 'Sumatera Utara'],
  ['tarutung', 'Tarutung', 'Sumatera Utara'],
  ['sibolga', 'Sibolga', 'Sumatera Utara'],
  ['padangsidimpuan', 'Padangsidimpuan', 'Sumatera Utara'],
  ['penyabungan', 'Panyabungan', 'Sumatera Utara', { paDomains: ['pa-panyabungan.go.id'], pnDomains: ['pn-mandailingnatal.go.id', 'pn-panyabungan.go.id'] }],
  ['gunungsitoli', 'Gunungsitoli', 'Sumatera Utara'],
  ['sibuhuan', 'Sibuhuan', 'Sumatera Utara'],
  ['pandan', 'Pandan', 'Sumatera Utara'],

  // Sumatera Barat
  ['padang', 'Padang', 'Sumatera Barat'],
  ['pariaman', 'Pariaman', 'Sumatera Barat'],
  ['painan', 'Painan', 'Sumatera Barat'],
  ['padangpanjang', 'Padang Panjang', 'Sumatera Barat'],
  ['bukittinggi', 'Bukittinggi', 'Sumatera Barat'],
  ['lubukbasung', 'Lubuk Basung', 'Sumatera Barat'],
  ['payakumbuh', 'Payakumbuh', 'Sumatera Barat'],
  ['batusangkar', 'Batusangkar', 'Sumatera Barat'],
  ['solok', 'Solok', 'Sumatera Barat'],
  ['kotasolok', 'Koto Baru', 'Sumatera Barat', { paDomains: ['pa-kotobaru.go.id'], pnDomains: ['pn-kotobaru.go.id'] }],
  ['muaralabuh', 'Muara Labuh', 'Sumatera Barat'],
  ['sawahlunto', 'Sawahlunto', 'Sumatera Barat'],
  ['sijunjung', 'Sijunjung', 'Sumatera Barat', { paDomains: ['pa-sijunjung.go.id'], pnDomains: ['pn-muaro.go.id', 'pn-sijunjung.go.id'] }],
  ['pulaupunjung', 'Pulau Punjung', 'Sumatera Barat'],
  ['lubuksikaping', 'Lubuk Sikaping', 'Sumatera Barat'],
  ['tanjungpati', 'Tanjung Pati', 'Sumatera Barat'],
  ['simpangempat', 'Simpang Empat', 'Sumatera Barat', { paDomains: ['pa-talu.go.id'], pnDomains: ['pn-pasamanbarat.go.id', 'pn-talu.go.id'] }],

  // Riau & Kepri
  ['pekanbaru', 'Pekanbaru', 'Riau'],
  ['bangkinang', 'Bangkinang', 'Riau'],
  ['dumai', 'Dumai', 'Riau'],
  ['bengkalis', 'Bengkalis', 'Riau'],
  ['siak', 'Siak Sri Indrapura', 'Riau', { paDomains: ['pa-siak.go.id'], pnDomains: ['pn-siak.go.id'] }],
  ['pelalawan', 'Pangkalan Kerinci', 'Riau', { paDomains: ['pa-pangkalankerinci.go.id'], pnDomains: ['pn-pelalawan.go.id'] }],
  ['rengat', 'Rengat', 'Riau'],
  ['tembilahan', 'Tembilahan', 'Riau'],
  ['pasirpengaraian', 'Pasir Pengaraian', 'Riau'],
  ['bagansiapiapi', 'Ujung Tanjung', 'Riau', { paDomains: ['pa-ujungtanjung.go.id'], pnDomains: ['pn-rokanhilir.go.id', 'pn-ujungtanjung.go.id'] }],
  ['talukkuantan', 'Teluk Kuantan', 'Riau', { paDomains: ['pa-telukkuantan.go.id'], pnDomains: ['pn-telukkuantan.go.id'] }],
  ['selatpanjang', 'Selatpanjang', 'Riau'],
  ['tanjungpinang', 'Tanjungpinang', 'Kepulauan Riau'],
  ['batam', 'Batam', 'Kepulauan Riau'],
  ['tanjungbalaikarimun', 'Tanjung Balai Karimun', 'Kepulauan Riau'],
  ['natuna', 'Natuna', 'Kepulauan Riau', { paDomains: ['pa-natuna.go.id'], pnDomains: ['pn-natuna.go.id', 'pn-ranai.go.id'] }],
  ['tarempa', 'Tarempa', 'Kepulauan Riau'],
  ['dabosingkep', 'Dabo Singkep', 'Kepulauan Riau'],

  // Jambi, Sumsel, Babel, Bengkulu, Lampung
  ['jambi', 'Jambi', 'Jambi'],
  ['muarabulian', 'Muara Bulian', 'Jambi'],
  ['kualatungkal', 'Kuala Tungkal', 'Jambi'],
  ['muarasabak', 'Muara Sabak', 'Jambi', { paDomains: ['pa-muarasabak.go.id'], pnDomains: ['pn-tanjabtim.go.id', 'pn-muarasabak.go.id'] }],
  ['muarabungo', 'Muara Bungo', 'Jambi'],
  ['muaratebo', 'Muara Tebo', 'Jambi'],
  ['bangko', 'Bangko', 'Jambi'],
  ['sarolangun', 'Sarolangun', 'Jambi'],
  ['sungaipenuh', 'Sungai Penuh', 'Jambi'],
  ['sengeti', 'Sengeti', 'Jambi'],
  ['palembang', 'Palembang', 'Sumatera Selatan'],
  ['banyuasin', 'Pangkalan Balai', 'Sumatera Selatan', { paDomains: ['pa-pangkalanbalai.go.id'], pnDomains: ['pn-pangkalanbalai.go.id'] }],
  ['kayuagung', 'Kayuagung', 'Sumatera Selatan'],
  ['baturaja', 'Baturaja', 'Sumatera Selatan'],
  ['muaraenim', 'Muara Enim', 'Sumatera Selatan'],
  ['lahat', 'Lahat', 'Sumatera Selatan'],
  ['lubuklinggau', 'Lubuklinggau', 'Sumatera Selatan'],
  ['pagaralam', 'Pagar Alam', 'Sumatera Selatan'],
  ['prabumulih', 'Prabumulih', 'Sumatera Selatan'],
  ['sekayu', 'Sekayu', 'Sumatera Selatan'],
  ['martapuraokut', 'Martapura OKUT', 'Sumatera Selatan', { paDomains: ['pa-martapura.go.id'], pnDomains: ['pn-baturaja.go.id'], noPn: true }],
  ['pangkalpinang', 'Pangkalpinang', 'Kepulauan Bangka Belitung'],
  ['sungailiat', 'Sungailiat', 'Kepulauan Bangka Belitung'],
  ['mentok', 'Mentok', 'Kepulauan Bangka Belitung', { paDomains: ['pa-mentok.go.id', 'pa-muntok.go.id'], pnDomains: ['pn-mentok.go.id'] }],
  ['koba', 'Koba', 'Kepulauan Bangka Belitung'],
  ['toboali', 'Toboali', 'Kepulauan Bangka Belitung'],
  ['tanjungpandan', 'Tanjungpandan', 'Kepulauan Bangka Belitung'],
  ['bengkulu', 'Bengkulu', 'Bengkulu'],
  ['argamakmur', 'Arga Makmur', 'Bengkulu'],
  ['manna', 'Manna', 'Bengkulu'],
  ['curup', 'Curup', 'Bengkulu'],
  ['kepahiang', 'Kepahiang', 'Bengkulu'],
  ['tubei', 'Tubei', 'Bengkulu'],
  ['mukomuko', 'Mukomuko', 'Bengkulu'],
  ['bintuhan', 'Bintuhan', 'Bengkulu'],
  ['tais', 'Tais', 'Bengkulu'],
  ['tanjungkarang', 'Bandar Lampung', 'Lampung', { paDomains: ['pa-tanjungkarang.go.id'], pnDomains: ['pn-tanjungkarang.go.id'] }],
  ['kalianda', 'Kalianda', 'Lampung'],
  ['metro', 'Metro', 'Lampung'],
  ['gunungsugih', 'Gunung Sugih', 'Lampung'],
  ['kotabumi', 'Kotabumi', 'Lampung'],
  ['blambanganumpu', 'Blambangan Umpu', 'Lampung'],
  ['sukadana', 'Sukadana', 'Lampung'],
  ['tulangbawang', 'Menggala', 'Lampung', { paDomains: ['pa-tulangbawang.go.id'], pnDomains: ['pn-menggala.go.id'] }],
  ['liwa', 'Liwa', 'Lampung'],
  ['tanggamus', 'Kota Agung', 'Lampung', { paDomains: ['pa-tanggamus.go.id'], pnDomains: ['pn-kotaagung.go.id'] }],
  ['pringsewu', 'Pringsewu', 'Lampung'],
  ['gedongtataan', 'Gedong Tataan', 'Lampung'],
  ['mesuji', 'Mesuji', 'Lampung'],
  ['krui', 'Krui', 'Lampung'],

  // DKI Jakarta
  ['jakartapusat', 'Jakarta Pusat', 'DKI Jakarta', { paDomains: ['pa-jakartapusat.go.id', 'pa-jakarta-pusat.go.id'], pnDomains: ['pn-jakartapusat.go.id'] }],
  ['jakartabarat', 'Jakarta Barat', 'DKI Jakarta', { paDomains: ['pa-jakartabarat.go.id', 'pa-jakarta-barat.go.id'], pnDomains: ['pn-jakartabarat.go.id'] }],
  ['jakartaselatan', 'Jakarta Selatan', 'DKI Jakarta', { paDomains: ['pa-jakartaselatan.go.id', 'pa-jakarta-selatan.go.id'], pnDomains: ['pn-jakartaselatan.go.id'] }],
  ['jakartatimur', 'Jakarta Timur', 'DKI Jakarta', { paDomains: ['pa-jakartatimur.go.id', 'pa-jakarta-timur.go.id'], pnDomains: ['pn-jakartatimur.go.id'] }],
  ['jakartautara', 'Jakarta Utara', 'DKI Jakarta', { paDomains: ['pa-jakartautara.go.id', 'pa-jakarta-utara.go.id'], pnDomains: ['pn-jakartautara.go.id'] }],

  // Banten & Jawa Barat
  ['serang', 'Serang', 'Banten'],
  ['tangerang', 'Tangerang', 'Banten'],
  ['tigaraksa', 'Tigaraksa', 'Banten'],
  ['cilegon', 'Cilegon', 'Banten'],
  ['rangkasbitung', 'Rangkasbitung', 'Banten'],
  ['pandeglang', 'Pandeglang', 'Banten'],
  ['bandung', 'Bandung', 'Jawa Barat'],
  ['balebandung', 'Bale Bandung', 'Jawa Barat', { paDomains: ['pa-soreang.go.id'], pnDomains: ['pn-balebandung.go.id'] }],
  ['cimahi', 'Cimahi', 'Jawa Barat', { paDomains: ['pa-cimahi.go.id'], noPn: true }],
  ['bogor', 'Bogor', 'Jawa Barat'],
  ['cibinong', 'Cibinong', 'Jawa Barat'],
  ['depok', 'Depok', 'Jawa Barat'],
  ['bekasi', 'Bekasi', 'Jawa Barat'],
  ['cikarang', 'Cikarang', 'Jawa Barat'],
  ['karawang', 'Karawang', 'Jawa Barat'],
  ['purwakarta', 'Purwakarta', 'Jawa Barat'],
  ['subang', 'Subang', 'Jawa Barat'],
  ['cianjur', 'Cianjur', 'Jawa Barat'],
  ['sukabumi', 'Sukabumi', 'Jawa Barat'],
  ['cibadak', 'Cibadak', 'Jawa Barat'],
  ['garut', 'Garut', 'Jawa Barat'],
  ['sumedang', 'Sumedang', 'Jawa Barat'],
  ['tasikmalaya', 'Tasikmalaya', 'Jawa Barat'],
  ['kotatasikmalaya', 'Kota Tasikmalaya', 'Jawa Barat', { paDomains: ['pa-tasikmalayakota.go.id'], noPn: true }],
  ['ciamis', 'Ciamis', 'Jawa Barat'],
  ['banjar', 'Banjar', 'Jawa Barat'],
  ['majalengka', 'Majalengka', 'Jawa Barat'],
  ['indramayu', 'Indramayu', 'Jawa Barat'],
  ['cirebon', 'Cirebon', 'Jawa Barat'],
  ['sumber', 'Sumber', 'Jawa Barat'],
  ['kuningan', 'Kuningan', 'Jawa Barat'],
  ['ngamprah', 'Ngamprah', 'Jawa Barat'],
  ['soreang', 'Soreang', 'Jawa Barat', { noPn: true }],
  ['pangandaran', 'Pangandaran', 'Jawa Barat', { paDomains: ['pa-ciamis.go.id'], noPa: true, pnDomains: ['pn-ciamis.go.id'], noPn: true }],

  // Jawa Tengah & DIY
  ['semarang', 'Semarang', 'Jawa Tengah', { paDomains: ['pa-semarang.go.id'], pnDomains: ['pn-semarangkota.go.id', 'pn-semarang.go.id'] }],
  ['ungaran', 'Ungaran', 'Jawa Tengah'],
  ['kendal', 'Kendal', 'Jawa Tengah'],
  ['demak', 'Demak', 'Jawa Tengah'],
  ['salatiga', 'Salatiga', 'Jawa Tengah'],
  ['purwodadi', 'Purwodadi', 'Jawa Tengah'],
  ['kudus', 'Kudus', 'Jawa Tengah'],
  ['pati', 'Pati', 'Jawa Tengah'],
  ['jepara', 'Jepara', 'Jawa Tengah'],
  ['rembang', 'Rembang', 'Jawa Tengah'],
  ['blora', 'Blora', 'Jawa Tengah'],
  ['pekalongan', 'Pekalongan', 'Jawa Tengah'],
  ['kajen', 'Kajen', 'Jawa Tengah'],
  ['batang', 'Batang', 'Jawa Tengah'],
  ['pemalang', 'Pemalang', 'Jawa Tengah'],
  ['tegal', 'Tegal', 'Jawa Tengah'],
  ['slawi', 'Slawi', 'Jawa Tengah'],
  ['brebes', 'Brebes', 'Jawa Tengah'],
  ['purwokerto', 'Purwokerto', 'Jawa Tengah'],
  ['banyumas', 'Banyumas', 'Jawa Tengah'],
  ['cilacap', 'Cilacap', 'Jawa Tengah'],
  ['purbalingga', 'Purbalingga', 'Jawa Tengah'],
  ['banjarnegara', 'Banjarnegara', 'Jawa Tengah'],
  ['magelang', 'Magelang', 'Jawa Tengah'],
  ['mungkid', 'Mungkid', 'Jawa Tengah'],
  ['temanggung', 'Temanggung', 'Jawa Tengah'],
  ['wonosobo', 'Wonosobo', 'Jawa Tengah'],
  ['kebumen', 'Kebumen', 'Jawa Tengah'],
  ['purworejo', 'Purworejo', 'Jawa Tengah'],
  ['surakarta', 'Surakarta', 'Jawa Tengah'],
  ['sukoharjo', 'Sukoharjo', 'Jawa Tengah'],
  ['klaten', 'Klaten', 'Jawa Tengah'],
  ['boyolali', 'Boyolali', 'Jawa Tengah'],
  ['sragen', 'Sragen', 'Jawa Tengah'],
  ['karanganyar', 'Karanganyar', 'Jawa Tengah'],
  ['wonogiri', 'Wonogiri', 'Jawa Tengah'],
  ['yogyakarta', 'Yogyakarta', 'DI Yogyakarta'],
  ['sleman', 'Sleman', 'DI Yogyakarta'],
  ['bantul', 'Bantul', 'DI Yogyakarta'],
  ['wates', 'Wates', 'DI Yogyakarta'],
  ['wonosari', 'Wonosari', 'DI Yogyakarta'],

  // Jawa Timur
  ['surabaya', 'Surabaya', 'Jawa Timur', { paDomains: ['pa-surabaya.go.id'], pnDomains: ['pn-surabayakota.go.id', 'pn-surabaya.go.id'] }],
  ['sidoarjo', 'Sidoarjo', 'Jawa Timur'],
  ['gresik', 'Gresik', 'Jawa Timur'],
  ['mojokerto', 'Mojokerto', 'Jawa Timur'],
  ['jombang', 'Jombang', 'Jawa Timur'],
  ['malang', 'Malang', 'Jawa Timur', { paDomains: ['pa-malangkota.go.id', 'pa-malang.go.id'], pnDomains: ['pn-malang.go.id'] }],
  ['kepanjen', 'Kepanjen', 'Jawa Timur', { paDomains: ['pa-malangkab.go.id'], pnDomains: ['pn-kepanjen.go.id'] }],
  ['batu', 'Batu', 'Jawa Timur', { paDomains: ['pa-kotabatu.go.id'], noPn: true }],
  ['pasuruan', 'Pasuruan', 'Jawa Timur'],
  ['bangil', 'Bangil', 'Jawa Timur'],
  ['probolinggo', 'Probolinggo', 'Jawa Timur'],
  ['kraksaan', 'Kraksaan', 'Jawa Timur'],
  ['lumajang', 'Lumajang', 'Jawa Timur'],
  ['jember', 'Jember', 'Jawa Timur'],
  ['bondowoso', 'Bondowoso', 'Jawa Timur'],
  ['situbondo', 'Situbondo', 'Jawa Timur'],
  ['banyuwangi', 'Banyuwangi', 'Jawa Timur'],
  ['kediri', 'Kediri', 'Jawa Timur'],
  ['kabkediri', 'Kabupaten Kediri', 'Jawa Timur', { paDomains: ['pa-kabkediri.go.id'], pnDomains: ['pn-kabkediri.go.id'] }],
  ['blitar', 'Blitar', 'Jawa Timur'],
  ['tulungagung', 'Tulungagung', 'Jawa Timur'],
  ['trenggalek', 'Trenggalek', 'Jawa Timur'],
  ['nganjuk', 'Nganjuk', 'Jawa Timur'],
  ['madiun', 'Madiun', 'Jawa Timur', { paDomains: ['pa-madiunkota.go.id', 'pa-madiun.go.id'], pnDomains: ['pn-madiun.go.id'] }],
  ['kabmadiun', 'Kabupaten Madiun', 'Jawa Timur', { paDomains: ['pa-kabmadiun.go.id'], pnDomains: ['pn-kabmadiun.go.id'] }],
  ['magetan', 'Magetan', 'Jawa Timur'],
  ['ngawi', 'Ngawi', 'Jawa Timur'],
  ['ponorogo', 'Ponorogo', 'Jawa Timur'],
  ['pacitan', 'Pacitan', 'Jawa Timur'],
  ['bojonegoro', 'Bojonegoro', 'Jawa Timur'],
  ['tuban', 'Tuban', 'Jawa Timur'],
  ['lamongan', 'Lamongan', 'Jawa Timur'],
  ['bangkalan', 'Bangkalan', 'Jawa Timur'],
  ['sampang', 'Sampang', 'Jawa Timur'],
  ['pamekasan', 'Pamekasan', 'Jawa Timur'],
  ['sumenep', 'Sumenep', 'Jawa Timur'],

  // Bali, NTB, NTT
  ['denpasar', 'Denpasar', 'Bali'],
  ['badung', 'Badung', 'Bali'],
  ['tabanan', 'Tabanan', 'Bali'],
  ['negara', 'Negara', 'Bali'],
  ['singaraja', 'Singaraja', 'Bali'],
  ['gianyar', 'Gianyar', 'Bali'],
  ['klungkung', 'Klungkung', 'Bali', { paDomains: ['pa-klungkung.go.id'], pnDomains: ['pn-semarapura.go.id'] }],
  ['bangli', 'Bangli', 'Bali'],
  ['karangasem', 'Karangasem', 'Bali', { paDomains: ['pa-karangasem.go.id'], pnDomains: ['pn-amlapura.go.id'] }],
  ['mataram', 'Mataram', 'Nusa Tenggara Barat'],
  ['girimenang', 'Giri Menang', 'Nusa Tenggara Barat'],
  ['praya', 'Praya', 'Nusa Tenggara Barat'],
  ['selong', 'Selong', 'Nusa Tenggara Barat'],
  ['sumbawa', 'Sumbawa Besar', 'Nusa Tenggara Barat', { paDomains: ['pa-sumbawabesar.go.id'], pnDomains: ['pn-sumbawabesar.go.id'] }],
  ['taliwang', 'Taliwang', 'Nusa Tenggara Barat', { paDomains: ['pa-taliwang.go.id'], noPn: true }],
  ['dompu', 'Dompu', 'Nusa Tenggara Barat'],
  ['bima', 'Bima', 'Nusa Tenggara Barat', { paDomains: ['pa-bima.go.id'], pnDomains: ['pn-raba.go.id', 'pn-bima.go.id'] }],
  ['kupang', 'Kupang', 'Nusa Tenggara Timur'],
  ['oelamasi', 'Oelamasi', 'Nusa Tenggara Timur'],
  ['soe', 'Soe', 'Nusa Tenggara Timur'],
  ['kefamenanu', 'Kefamenanu', 'Nusa Tenggara Timur'],
  ['atambua', 'Atambua', 'Nusa Tenggara Timur'],
  ['maumere', 'Maumere', 'Nusa Tenggara Timur'],
  ['ende', 'Ende', 'Nusa Tenggara Timur'],
  ['ruteng', 'Ruteng', 'Nusa Tenggara Timur'],
  ['labuanbajo', 'Labuan Bajo', 'Nusa Tenggara Timur'],
  ['kalabahi', 'Kalabahi', 'Nusa Tenggara Timur'],
  ['larantuka', 'Larantuka', 'Nusa Tenggara Timur'],
  ['waingapu', 'Waingapu', 'Nusa Tenggara Timur'],
  ['waikabubak', 'Waikabubak', 'Nusa Tenggara Timur'],
  ['bajawa', 'Bajawa', 'Nusa Tenggara Timur'],

  // Kalimantan
  ['pontianak', 'Pontianak', 'Kalimantan Barat'],
  ['mempawah', 'Mempawah', 'Kalimantan Barat'],
  ['singkawang', 'Singkawang', 'Kalimantan Barat'],
  ['sambas', 'Sambas', 'Kalimantan Barat'],
  ['bengkayang', 'Bengkayang', 'Kalimantan Barat'],
  ['ngabang', 'Ngabang', 'Kalimantan Barat'],
  ['sanggau', 'Sanggau', 'Kalimantan Barat'],
  ['sintang', 'Sintang', 'Kalimantan Barat'],
  ['putussibau', 'Putussibau', 'Kalimantan Barat'],
  ['ketapang', 'Ketapang', 'Kalimantan Barat'],
  ['sungairaya', 'Sungai Raya', 'Kalimantan Barat', { noPn: true }],
  ['palangkaraya', 'Palangka Raya', 'Kalimantan Tengah'],
  ['kualakapuas', 'Kuala Kapuas', 'Kalimantan Tengah'],
  ['pulangpisau', 'Pulang Pisau', 'Kalimantan Tengah'],
  ['sampit', 'Sampit', 'Kalimantan Tengah'],
  ['pangkalanbun', 'Pangkalan Bun', 'Kalimantan Tengah'],
  ['kasongan', 'Kasongan', 'Kalimantan Tengah'],
  ['buntok', 'Buntok', 'Kalimantan Tengah'],
  ['muarateweh', 'Muara Teweh', 'Kalimantan Tengah'],
  ['tamianglayang', 'Tamiang Layang', 'Kalimantan Tengah'],
  ['kualapembuang', 'Kuala Pembuang', 'Kalimantan Tengah'],
  ['banjarmasin', 'Banjarmasin', 'Kalimantan Selatan'],
  ['banjarbaru', 'Banjarbaru', 'Kalimantan Selatan'],
  ['martapura', 'Martapura', 'Kalimantan Selatan'],
  ['pelaihari', 'Pelaihari', 'Kalimantan Selatan'],
  ['marabahan', 'Marabahan', 'Kalimantan Selatan'],
  ['rantau', 'Rantau', 'Kalimantan Selatan'],
  ['kandangan', 'Kandangan', 'Kalimantan Selatan'],
  ['barabai', 'Barabai', 'Kalimantan Selatan'],
  ['amuntai', 'Amuntai', 'Kalimantan Selatan'],
  ['tanjung', 'Tanjung', 'Kalimantan Selatan'],
  ['kotabaru', 'Kotabaru', 'Kalimantan Selatan'],
  ['batulicin', 'Batulicin', 'Kalimantan Selatan'],
  ['samarinda', 'Samarinda', 'Kalimantan Timur'],
  ['balikpapan', 'Balikpapan', 'Kalimantan Timur'],
  ['tenggarong', 'Tenggarong', 'Kalimantan Timur'],
  ['bontang', 'Bontang', 'Kalimantan Timur'],
  ['sangatta', 'Sangatta', 'Kalimantan Timur'],
  ['tanahgrogot', 'Tanah Grogot', 'Kalimantan Timur'],
  ['penajam', 'Penajam', 'Kalimantan Timur'],
  ['sendawar', 'Sendawar', 'Kalimantan Timur'],
  ['tanjungredeb', 'Tanjung Redeb', 'Kalimantan Timur'],
  ['tarakan', 'Tarakan', 'Kalimantan Utara'],
  ['tanjungselor', 'Tanjung Selor', 'Kalimantan Utara'],
  ['nunukan', 'Nunukan', 'Kalimantan Utara'],
  ['malinau', 'Malinau', 'Kalimantan Utara'],

  // Sulawesi
  ['manado', 'Manado', 'Sulawesi Utara'],
  ['bitung', 'Bitung', 'Sulawesi Utara'],
  ['kotamobagu', 'Kotamobagu', 'Sulawesi Utara'],
  ['tondano', 'Tondano', 'Sulawesi Utara'],
  ['tahuna', 'Tahuna', 'Sulawesi Utara'],
  ['amurang', 'Amurang', 'Sulawesi Utara'],
  ['gorontalo', 'Gorontalo', 'Gorontalo'],
  ['limboto', 'Limboto', 'Gorontalo'],
  ['marisa', 'Marisa', 'Gorontalo'],
  ['suwawa', 'Suwawa', 'Gorontalo'],
  ['palu', 'Palu', 'Sulawesi Tengah'],
  ['donggala', 'Donggala', 'Sulawesi Tengah'],
  ['parigi', 'Parigi', 'Sulawesi Tengah'],
  ['poso', 'Poso', 'Sulawesi Tengah'],
  ['luwuk', 'Luwuk', 'Sulawesi Tengah'],
  ['tolitoli', 'Tolitoli', 'Sulawesi Tengah'],
  ['buol', 'Buol', 'Sulawesi Tengah'],
  ['bungku', 'Bungku', 'Sulawesi Tengah', { paDomains: ['pa-bungku.go.id'], pnDomains: ['pn-poso.go.id'], noPn: true }],
  ['mamuju', 'Mamuju', 'Sulawesi Barat'],
  ['majene', 'Majene', 'Sulawesi Barat'],
  ['polewali', 'Polewali', 'Sulawesi Barat'],
  ['pasangkayu', 'Pasangkayu', 'Sulawesi Barat'],
  ['makassar', 'Makassar', 'Sulawesi Selatan'],
  ['sungguminasa', 'Sungguminasa', 'Sulawesi Selatan'],
  ['maros', 'Maros', 'Sulawesi Selatan'],
  ['pangkep', 'Pangkajene', 'Sulawesi Selatan', { paDomains: ['pa-pangkajene.go.id'], pnDomains: ['pn-pangkajene.go.id'] }],
  ['parepare', 'Parepare', 'Sulawesi Selatan'],
  ['pinrang', 'Pinrang', 'Sulawesi Selatan'],
  ['enrekang', 'Enrekang', 'Sulawesi Selatan'],
  ['sidrap', 'Sidenreng Rappang', 'Sulawesi Selatan', { paDomains: ['pa-sidrap.go.id'], pnDomains: ['pn-sidrap.go.id'] }],
  ['watampone', 'Watampone', 'Sulawesi Selatan'],
  ['sengkang', 'Sengkang', 'Sulawesi Selatan'],
  ['palopo', 'Palopo', 'Sulawesi Selatan'],
  ['masamba', 'Masamba', 'Sulawesi Selatan'],
  ['bulukumba', 'Bulukumba', 'Sulawesi Selatan'],
  ['sinjai', 'Sinjai', 'Sulawesi Selatan'],
  ['bantaeng', 'Bantaeng', 'Sulawesi Selatan'],
  ['jeneponto', 'Jeneponto', 'Sulawesi Selatan'],
  ['takalar', 'Takalar', 'Sulawesi Selatan'],
  ['selayar', 'Selayar', 'Sulawesi Selatan'],
  ['barru', 'Barru', 'Sulawesi Selatan'],
  ['watansoppeng', 'Watansoppeng', 'Sulawesi Selatan'],
  ['belopa', 'Belopa', 'Sulawesi Selatan'],
  ['kendari', 'Kendari', 'Sulawesi Tenggara'],
  ['baubau', 'Bau-Bau', 'Sulawesi Tenggara'],
  ['unaaha', 'Unaaha', 'Sulawesi Tenggara'],
  ['kolaka', 'Kolaka', 'Sulawesi Tenggara'],
  ['raha', 'Raha', 'Sulawesi Tenggara'],
  ['andoolo', 'Andoolo', 'Sulawesi Tenggara'],
  ['pasarwajo', 'Pasarwajo', 'Sulawesi Tenggara'],

  // Maluku & Papua
  ['ambon', 'Ambon', 'Maluku'],
  ['masohi', 'Masohi', 'Maluku'],
  ['tual', 'Tual', 'Maluku'],
  ['namlea', 'Namlea', 'Maluku'],
  ['saumlaki', 'Saumlaki', 'Maluku', { noPa: true }],
  ['ternate', 'Ternate', 'Maluku Utara'],
  ['soasio', 'Soasio', 'Maluku Utara'],
  ['tobelo', 'Tobelo', 'Maluku Utara'],
  ['labuha', 'Labuha', 'Maluku Utara'],
  ['manokwari', 'Manokwari', 'Papua Barat'],
  ['sorong', 'Sorong', 'Papua Barat Daya'],
  ['fakfak', 'Fakfak', 'Papua Barat'],
  ['kaimana', 'Kaimana', 'Papua Barat'],
  ['jayapura', 'Jayapura', 'Papua'],
  ['sentani', 'Sentani', 'Papua', { noPn: true }],
  ['biak', 'Biak', 'Papua'],
  ['serui', 'Serui', 'Papua'],
  ['nabire', 'Nabire', 'Papua Tengah'],
  ['merauke', 'Merauke', 'Papua Selatan'],
  ['timika', 'Kota Timika', 'Papua Tengah', { paDomains: ['pa-mimika.go.id'], pnDomains: ['pn-kotatimika.go.id'] }],
  ['wamena', 'Wamena', 'Papua Pegunungan'],
];

function buildCandidates() {
  const list = [];
  for (const app of APPELLATE_COURTS) {
    list.push({
      name: app.name,
      type: app.type,
      city: app.city,
      province: app.province,
      category: app.type === 'PT' ? 'peradilan_umum' : 'peradilan_agama',
      domains: app.domains,
    });
  }

  for (const [slug, label, province, opts = {}] of CITIES) {
    if (!opts.noPa) {
      const isMs = Boolean(opts.aceh);
      const prefix = isMs ? 'ms' : 'pa';
      const paName = isMs ? `Mahkamah Syar'iyah ${label}` : `Pengadilan Agama ${label}`;
      const domains = opts.paDomains ?? [`${prefix}-${slug}.go.id`];
      list.push({
        name: paName,
        type: isMs ? 'MS' : 'PA',
        city: label,
        province,
        category: 'peradilan_agama',
        domains,
      });
    }
    if (!opts.noPn) {
      const pnName = `Pengadilan Negeri ${label}`;
      const domains = opts.pnDomains ?? [`pn-${slug}.go.id`];
      list.push({
        name: pnName,
        type: 'PN',
        city: label,
        province,
        category: 'peradilan_umum',
        domains,
      });
    }
  }
  return list;
}

function parseImportedFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const raw = readFileSync(filePath, 'utf8');
  const rows = [];

  const mapEntry = (rec) => {
    const name = String(rec.nama_lembaga || rec.nama || rec.name || '').trim();
    const urlStr = String(rec.url_website || rec.url || rec.website || rec.domain || '').trim();
    const rawCat = String(rec.kategori || rec.type || '').trim();
    const city = String(rec.kota || rec.city || '').trim();
    const province = String(rec.provinsi || rec.province || '').trim();
    if (!name || !urlStr) return null;
    let domain = urlStr.toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
    if (!domain) return null;

    let type = 'PA';
    if (/pengadilan tinggi agama|\bpta\b/i.test(rawCat) || /^pta-/.test(domain)) type = 'PTA';
    else if (/pengadilan tinggi\b|\bpt\b/i.test(rawCat) || /^pt-/.test(domain)) type = 'PT';
    else if (/mahkamah syar|\bms\b/i.test(rawCat) || /^ms-/.test(domain)) type = domain === 'ms-aceh.go.id' ? 'PTA' : 'MS';
    else if (/pengadilan negeri|\bpn\b/i.test(rawCat) || /^pn-/.test(domain)) type = 'PN';

    return {
      name,
      type,
      city: city || name.replace(/^(?:Pengadilan (?:Tinggi )?(?:Agama|Negeri)|Mahkamah Syar'iyah)\s+/i, ''),
      province,
      category: type === 'PN' || type === 'PT' ? 'peradilan_umum' : 'peradilan_agama',
      domains: [domain],
    };
  };

  if (ext === '.json') {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      for (const item of arr) {
        const mapped = mapEntry(item);
        if (mapped) rows.push(mapped);
      }
    }
  } else {
    const lines = raw.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length > 1) {
      const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
      for (const line of lines.slice(1)) {
        const cols = line.match(/(".*?"|[^,]+)(?=\s*,|\s*$)/g) || [];
        const obj = {};
        headers.forEach((h, i) => {
          obj[h] = (cols[i] || '').replace(/^"|"$/g, '').replace(/""/g, '"').trim();
        });
        const mapped = mapEntry(obj);
        if (mapped) rows.push(mapped);
      }
    }
  }
  return rows;
}

async function main() {
  const args = process.argv.slice(2);
  const verifyDns = args.includes('--verify-dns');
  const importIdx = args.indexOf('--import');
  const importFile = importIdx !== -1 ? args[importIdx + 1] : null;
  const outIdx = args.indexOf('--out');
  const outPath = outIdx !== -1 ? path.resolve(args[outIdx + 1]) : path.join(rootDir, 'src/data/courts.json');

  const candidates = buildCandidates();
  if (importFile) {
    const imported = parseImportedFile(path.resolve(importFile));
    for (const item of imported) {
      if (!candidates.some((c) => c.name.toLowerCase() === item.name.toLowerCase())) {
        candidates.push(item);
      }
    }
  }

  const verifiedEntries = [];
  const seenDomains = new Set();

  if (verifyDns) {
    const batchSize = 25;
    for (let i = 0; i < candidates.length; i += batchSize) {
      const batch = candidates.slice(i, i + batchSize);
      const settled = await Promise.all(
        batch.map(async (item) => {
          for (const candidateDomain of item.domains) {
            const validDomain = await resolvePublicDns(candidateDomain);
            if (validDomain) {
              return { ...item, domain: validDomain };
            }
          }
          return null;
        }),
      );
      for (const hit of settled) {
        if (!hit || seenDomains.has(hit.domain)) continue;
        seenDomains.add(hit.domain);
        verifiedEntries.push({
          name: hit.name,
          domain: hit.domain,
          type: hit.type,
          city: hit.city,
          province: hit.province,
          category: hit.category,
        });
      }
    }
  } else {
    for (const item of candidates) {
      const d = item.domains[0];
      if (!d || seenDomains.has(d)) continue;
      seenDomains.add(d);
      verifiedEntries.push({
        name: item.name,
        domain: d,
        type: item.type,
        city: item.city,
        province: item.province,
        category: item.category,
      });
    }
  }

  verifiedEntries.sort((a, b) => a.name.localeCompare(b.name, 'id'));

  const payload = {
    generatedAt: new Date().toISOString(),
    verifiedByDns: verifyDns,
    total: verifiedEntries.length,
    entries: verifiedEntries,
  };

  writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  const counts = verifiedEntries.reduce((acc, e) => {
    acc[e.type] = (acc[e.type] || 0) + 1;
    return acc;
  }, {});
  console.log(`Generated ${verifiedEntries.length} court entries (${JSON.stringify(counts)}) -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
