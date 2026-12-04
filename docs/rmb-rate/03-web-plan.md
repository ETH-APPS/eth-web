# Plan teknis apps/web — estimasi kurs tersimpan

Status: **belum diimplementasikan**. Prasyarat: public API mengikuti
[kontrak API](01-api-plan.md#4-kontrak-http-yang-harus-dipakai-semua-project).
Mulai dari [urutan kerja](00-implementation-plan.md).

## 1. Bacaan dan source existing

Baca penuh [AGENTS](../../AGENTS.md),
[arsitektur frontend](../frontend-architecture.md),
[responsive guidelines](../responsive-guidelines.md),
[alur BFF produk](../ducking-product-flow.md), dan
[keputusan fitur](../rmb-exchange-rate-plan.md).

Periksa `apps/web/`:

- `app/utils/rmbTransfer.ts`, `tests/rmbTransfer.test.ts`: rate 2700 dan
  signature fungsi lama; test ini belum mempunyai script package khusus.
- `server/api/article-homepage.get.ts`, `server/utils/articleApi.ts`:
  contoh BFF no-store, tetapi helper error artikel membuang detail body.
  Fitur kurs harus mempertahankan kode unavailable/expired, jangan menyalinnya mentah.
- `shared/types/api.ts`, `app/services/api/articles.ts`,
  `app/plugins/vue-query.ts`: tipe envelope dan pola request/cache existing.
- Empat komponen/page pada peta perubahan di bawah.
- `nuxt.config.ts`: private apiBaseUrl sudah tersedia dan sedang mempunyai
  perubahan lokal lain. Tidak perlu menambah config provider pada web.

## 2. Peta file target

Semua path relatif `apps/web/`.

| File | Pekerjaan |
| --- | --- |
| `shared/types/rmb-rate.ts` | Tipe public snapshot dan kode unavailable/expired |
| `server/api/rmb-rate.get.ts` | Fixed-path BFF ke GET backend `/rmb-rate`, no-store |
| `app/composables/useRmbRatePage.ts` | Satu read SSR per page, provide/inject context, refresh eksplisit |
| `app/composables/useRmbEstimateCalculator.ts` | State form/hasil, fresh read saat submit, reset dan penolakan response lama |
| `app/utils/rmbTransfer.ts` | Parser decimal, kalkulasi integer presisi, format angka/time |
| `app/pages/(marketing)/index.vue` | Buat/provide context kurs untuk HomeLogisticsEstimator |
| `app/pages/(marketing)/transfer-rmb.vue` | Buat/provide context kurs untuk RmbTransferEstimator |
| `app/pages/(marketing)/calculator-transfer-rmb.vue` | Satu context untuk estimator dan calculation breakdown |
| `app/components/marketing/sections/HomeLogisticsEstimator.vue` | Ganti import rate tetap, async submit, states/source time |
| `app/components/marketing/sections/RmbTransferEstimator.vue` | Ganti rate tetap, hasil snapshot, hapus literal `,00` |
| `app/components/marketing/sections/RmbRateEstimator.vue` | Ganti kalkulasi reaktif menjadi hasil yang dibekukan saat submit |
| `app/components/marketing/sections/RmbCalculationBreakdown.vue` | Contoh ¥1000 memakai context yang sama, tanpa fallback 2700 |
| `tests/rmbTransfer.test.ts` | Regresi decimal/admin/pembulatan/explicit rate |
| `tests/rmb-rate-ssr.test.mjs` | BFF/SSR/hydration/error dengan API fake |
| `package.json`, `README.md` | Script tes RMB dan lokasi/pola data fitur |

Bagian cargo calculator pada HomeLogisticsEstimator tidak diubah oleh fitur
kurs. Pilihan rekening, logo, animasi, dan layout existing dipertahankan kecuali
penambahan state/timestamp memerlukan ruang yang diuji responsive.

## 3. BFF dan tipe wire

GET browser `/api/rmb-rate` → backend `${private apiBaseUrl}/rmb-rate`.
Axios timeout 10 detik mengikuti pola server existing, Accept JSON, no-store.
Tidak menerima query target, tidak meneruskan Authorization/key dari browser,
tidak menambahkan caching Nitro/CDN/SWR atau retry.

200 mengembalikan envelope backend persis. Untuk error, pertahankan HTTP status
dan `{ request_id, error: { code, message } }` pada data error H3 seperti pola
CMS. Network error menjadi 502; jangan menyamarkan upstream 503 menjadi 200.
Client membaca kode baik dari envelope backend maupun pembungkus H3 `data`.
Uji error shape aktual BFF, jangan menebak nesting dari message string.

Tipe public snapshot lokal sama dengan API: estimatedRate/adminFeeRmb decimal
string, sourceFetchedAt/validUntil ISO, snapshotVersion opaque string. Frontend
tidak menambahkan margin 90/100 sendiri; estimatedRate sudah mencakup margin.
Tidak ada import model Prisma/backend atau key provider pada runtime public.

## 4. Context halaman dan lifecycle snapshot

Gunakan `useAsyncData` untuk SSR kurs awal, bukan tiga query di tiga komponen.
Setiap page memanggil composable sekali dari script setup dan menyediakan
context lewat typed InjectionKey yang didefinisikan di composable; komponen
turunan hanya inject context. Jangan membuat global object di module scope
yang membagi data SSR antar pengunjung.

State context minimum:

```ts
pageRate: Ref<PublicRmbRate | null>
rateState: Ref<'loading' | 'available' | 'unavailable' | 'expired' | 'error'>
rateErrorCode: Ref<string | null>
refreshForCalculation(): Promise<PublicRmbRate>
```

- Initial SSR membaca BFF melalui `useRequestFetch`/pola request Nuxt yang
  menjaga internal SSR request; serialisasikan data/error aman ke payload.
- Key async-data spesifik halaman. Reuse payload hanya pada hydration awal;
  navigasi ke page baru mengambil ulang backend agar tidak mengunci margin lama.
- API 503 tidak menggagalkan seluruh halaman marketing menjadi error page;
  bagian kalkulator saja menampilkan status unavailable/expired dan CTA CS.
- Tidak ada polling, interval refresh, refetch-on-focus atau subscriber CMS.
- Saat submit, GET baru no-store ke BFF, tidak memakai cache 60 detik sebagai
  jawaban fresh. API read ini tidak mengonsumsi kuota provider.
- Setelah fresh read berhasil, ganti pageRate satu kali lalu hitung hasil dari
  object yang sama. Estimator dan breakdown pada calculator page memakai
  versi yang sama. Jangan fetch tersendiri pada breakdown.
- Recheck `Date.now() < validUntil` sebelum kalkulasi client. Backend adalah
  sumber validitas utama; clock browser tidak boleh memperpanjang validitas.
- Jika refresh gagal, tidak ada hasil baru dari pageRate/cache lama. Tampilkan
  status/error yang sesuai. Hasil sebelumnya boleh tetap terlihat dengan
  timestamp dan label hasil sebelumnya, tanpa diklaim berlaku sekarang.

## 5. Kalkulasi presisi dan format

Hapus constant rate 2700 dari alur runtime. Ubah fungsi util agar rate dan admin
menjadi parameter eksplisit, bukan optional dengan default rate lama.
Tipe fungsi target dapat berupa:

```ts
calculateRmbTransferTotal(
  amountRmb: string,
  estimatedRate: string,
  adminFeeRmb: string,
): string // integer rupiah, mis. "3077708"
```

Parser menerima decimal kanonik dengan titik dan maksimal dua digit pecahan;
nominal harus >0. Simpan input sebagai string, jangan `v-model.number` atau
`Number('')`. `type=number` boleh dipertahankan dengan `step=0.01`/`min=0.01`
dan v-model string; uji behavior input pada browser. Reject NaN, Infinity,
exponent, negatif, lebih dua desimal. Batasi panjang input secara teknis agar
tidak memproses string tidak terbatas; jangan menciptakan limit transaksi bisnis.

Konversi ke integer seperseratus unit memakai BigInt, tanpa `Math.round` float:

```text
amountCents = parseDecimal(amountRmb)
adminCents = parseDecimal(adminFeeRmb)        // 5000
rateCents = parseDecimal(estimatedRate)      // 293115
numerator = (amountCents + adminCents) * rateCents
roundedRupiah = (numerator + 5000) / 10000   // integer division; semua positif
```

Return integer string. BigInt hanya lokal dalam kalkulasi; jangan masuk state
payload Nuxt/JSON. Formatter total memakai integer/BigInt yang aman, bukan
Number yang dapat melewati MAX_SAFE_INTEGER. Formatter kurs selalu dua digit
pecahan Indonesia, misalnya `Rp 2.931,15`; formatter total `Rp 3.077.708`.
Tanggal/waktu memakai Asia/Jakarta eksplisit, tidak timezone browser default.

## 6. State hasil kalkulator dan perubahan komponen

Gunakan immutable result per submit:

```ts
{
  amountRmb: string;
  account: string;
  estimatedRate: string;
  adminFeeRmb: string;
  totalRupiah: string;
  sourceFetchedAt: string;
  validUntil: string;
  snapshotVersion: string;
  calculatedAt: string;
}
```

Result tidak berupa computed total yang terus mengikuti pageRate/input. Saat
input/account berubah, tandai hasil tidak sesuai input dan sembunyikan total
atau beri label hasil sebelumnya; jangan menampilkan nominal baru dengan total
lama. Reset menghapus input/hasil/error form, tidak mengirim provider request.

Async submit: validasi → tandai pending → capture nominal/account → fresh GET →
validasi snapshot → hitung → commit result sekaligus → clear pending. Cegah
double-submit. Pakai sequence token/abort atau pengecekan requestId lokal agar
response lambat tidak memunculkan hasil setelah reset, perubahan input, navigasi,
atau submit yang lebih baru. Angka rate pada rincian hasil selalu dari result,
bukan pageRate yang berubah oleh request lain.

Per komponen:

- Home: pertahankan nominal + akun wajib; async submit hanya memengaruhi form
  RMB. Cargo form sibling dan event layout-change tetap bekerja.
- Transfer RMB: hilangkan `const exchangeRate = RMB_TRANSFER_RATE` dan literal
  `,00`; current hero read dari context, rincian hasil dari result. Hilangkan
  teks `Update real-time` untuk kurs website.
- Calculator: initial formula preview dan explicit hasil dibedakan; hasil yang
  sudah dihitung tidak berubah otomatis. Breakdown memakai pageRate yang sama,
  nominal contoh tetap `1000.00`; total contoh juga melalui helper presisi.
- Semua komponen: loading/error/expired/unavailable tidak menampilkan rate nol
  atau fallback 2700. Tampilkan waktu sumber dan penjelasan estimasi/CS.

Audit copy dengan `rg -n -i 'kurs|real.?time|rate lock' apps/web/app`.
Periksa FAQ, menu fitur, MainServices, AboutImportSupport dan SourcingOtherServices
yang menyebut kurs real-time. Ubah klaim pembaruan kurs website menjadi terjadwal;
alur konfirmasi/lock rate oleh CS tetap dijelaskan sebagai proses CS.

## 7. Pengujian dan verifikasi

Update `tests/rmbTransfer.test.ts` yang sekarang mengassert rate 2700. Tambah
script `test:rmb-rate` untuk helper test dan BFF/SSR test baru; jangan menganggap
`test:calculator` otomatis menjalankan file RMB karena script existing hanya
menarget `tests/calculator.test.ts`.

Kasus helper: `1000.00,2931.15,50.00 → 3077708`; margin baru sudah terkandung
`1000.00,2941.15,50.00 → 3088208`; total setengah dibulatkan naik; nominal pecahan;
admin masuk sebelum perkalian; empty/negative/exponent/lebih dua desimal ditolak.

BFF/SSR fake backend: direct-load ketiga page berisi rate/timestamp; response
503/error tidak mematikan seluruh page; tidak ada key; hydration tidak mengganti
rate dengan 2700; satu sumber digunakan estimator/breakdown. Uji header no-store
dan kode error yang tetap terbaca setelah pembungkus H3.

Browser: calculate, ubah margin CMS, hasil lama tetap, calculate ulang baru
berubah; reset ketika request pending; input berubah saat request pending;
expired tepat validUntil; request terbaru gagal tidak memakai cache lama;
cargo calculator home tetap bekerja.

Checks dari root setelah script baru ditambahkan:

```sh
pnpm --filter web test:rmb-rate
pnpm --filter web test:calculator
pnpm --filter web typecheck
pnpm --filter web build
git diff --check
```

Uji 320/390/768/1023/1024/1280/1440 dan laptop pendek; overflow document dan
elemen, formatter angka panjang, wrapping timestamp/error, focus dan target
44×44. Capture 390/1440; gunakan Figma kedua endpoint bila tersedia. Catat jika
tidak tersedia. Jangan menutup masalah dengan overflow-x-hidden global.

## 8. Handoff

- [ ] Catat file, command hasil aktual dan bukti ketiga page.
- [ ] Tunjukkan rate/total contoh serta perubahan CMS tanpa provider request.
- [ ] Tunjukkan hasil lama tetap dan fresh submit memakai snapshot terbaru.
- [ ] Catat verifikasi responsive/SSR/error serta keterbatasan desain/live provider.
- [ ] Kembalikan ke checklist lintas project sebelum persiapan rilis.
