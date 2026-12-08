# Plan teknis apps/web — estimasi kurs tersimpan

Status: **FE diimplementasikan dan diverifikasi lokal; menunggu review sebelum rilis**.
API sudah direview dengan 166 tes lulus pada database review terisolasi. CMS
sudah direview dengan 17 tes auth, 6 tes RMB, build/type-check, dan smoke browser
backend fake lulus. Bukti smoke terpadu dengan NestJS/PostgreSQL pada tahap web
dicatat terpisah di bagian 10.

Prasyarat: public API mengikuti
[kontrak API](01-api-plan.md#4-kontrak-http-yang-harus-dipakai-semua-project).
Mulai dari [urutan kerja](00-implementation-plan.md). Tugas agent tahap ini
adalah mengonsumsi public API existing di `apps/web`, menyelesaikan tests dan
laporan handoff untuk direview. Dokumen ini bukan instruksi mengaktifkan provider
atau merilis aplikasi.

## 1. Bacaan dan source existing

Baca penuh [AGENTS](../../AGENTS.md),
[arsitektur frontend](../frontend-architecture.md),
[responsive guidelines](../responsive-guidelines.md),
[alur BFF produk](../ducking-product-flow.md), dan
[keputusan fitur](../rmb-exchange-rate-plan.md).

Baca juga kontrak aktual pada
[controller API](../../apps/api/src/rmb-rate/rmb-rate.controller.ts),
[response DTO](../../apps/api/src/rmb-rate/dto/rmb-rate-response.dto.ts), dan
[service API](../../apps/api/src/rmb-rate/rmb-rate.service.ts).
Untuk contoh penerusan detail error, baca
[BFF CMS GET](../../apps/cms/server/api/cms/rmb-rate.get.ts) dan
[helper upstream CMS](../../apps/cms/server/utils/api.ts).
Gunakan pola tersebut sebagai referensi; jangan mengimpor source aplikasi CMS/API
langsung ke web. Pertahankan implementasi API/CMS yang sudah direview.

Periksa `apps/web/`:

- `app/utils/rmbTransfer.ts`, `tests/rmbTransfer.test.ts`: rate 2700 dan
  signature fungsi lama; test ini belum mempunyai script package khusus.
- `server/api/article-homepage.get.ts`, `server/utils/articleApi.ts`:
  contoh BFF no-store, tetapi helper error artikel membuang detail body.
  Fitur kurs harus mempertahankan kode unavailable/expired, jangan menyalinnya mentah.
- `shared/types/api.ts`, `app/services/api/articles.ts`,
  `app/plugins/vue-query.ts`: tipe envelope dan pola request/cache existing.
- Empat komponen/page pada peta perubahan di bawah.
- `nuxt.config.ts`: private apiBaseUrl sudah tersedia. Tidak perlu menambah
  config provider pada web. Periksa ulang diff aktual sebelum mengedit;
  perubahan lokal dari pekerjaan lain tidak boleh tertimpa.

### Batas implementasi agar tetap sederhana

- Satu endpoint BFF khusus kurs, satu context per page, satu composable untuk
  form, dan helper kalkulasi lokal sudah cukup. Tidak perlu store baru,
  framework form baru, package lintas aplikasi, atau dependency kalkulasi baru.
- Reuse shell, komponen, warna, input, tombol, opsi akun dan layout existing.
  Perubahan visual hanya yang diperlukan untuk state dan copy.
- Gunakan pola yang sama untuk ketiga kalkulator; jangan menyalin algoritma
  hitung, parser nominal atau error mapping ke setiap komponen.
- Source data sudah mencakup margin CMS. FE tidak membutuhkan CMS_ACCESS,
  API key, endpoint CMS, atau jadwal pengambilan provider untuk menghitung.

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

Jika helper transport/error diperlukan beberapa tempat dalam fitur, letakkan
di file lokal bernama jelas, misalnya `app/services/api/rmbRate.ts` atau
`server/utils/rmbRateApi.ts`. Buat hanya saat ada tanggung jawab nyata; tidak
perlu menambah lapisan generic atau membuat semua file contoh sekaligus.

Bagian cargo calculator pada HomeLogisticsEstimator tidak diubah oleh fitur
kurs. Pilihan rekening, logo, animasi, dan layout existing dipertahankan kecuali
penambahan state memerlukan ruang yang diuji responsive.

## 3. BFF dan tipe wire

### Kontrak aktual yang dikonsumsi

`GET /rmb-rate` tidak memerlukan autentikasi. Response sukses backend:

```json
{
  "request_id": "example-request-id",
  "data": {
    "bankCode": "bca",
    "currency": "CNH",
    "quoteCurrency": "IDR",
    "rateType": "tt-counter",
    "estimatedRate": "2931.15",
    "adminFeeRmb": "50.00",
    "sourceFetchedAt": "2026-12-04T02:00:00.000Z",
    "validUntil": "2026-12-07T02:00:00.000Z",
    "snapshotVersion": "example-snapshot-uuid:1"
  }
}
```

Angka/waktu di atas contoh kontrak, bukan fixture permanen. Fixture untuk
browser yang sedang berjalan harus memiliki waktu sumber yang masih valid.
Gunakan waktu tetap hanya pada tests yang clock-nya ikut dikontrol.

Jika belum ada sumber: HTTP 503, `error.code = RMB_RATE_UNAVAILABLE`.
Jika usia sumber mencapai 72 jam: HTTP 503, `error.code = RMB_RATE_EXPIRED`.

```json
{
  "request_id": "example-request-id",
  "error": {
    "code": "RMB_RATE_EXPIRED",
    "message": "RMB estimate rate has expired"
  }
}
```

Gunakan kode untuk menentukan state dan copy Indonesia; jangan mencocokkan
pesan Inggris. Margin tidak ada pada public response dan tidak dibutuhkan FE.
Perubahan CMS akan terlihat sebagai estimatedRate/snapshotVersion baru pada
public GET berikutnya, tanpa perubahan timestamp sumber bank.

### Alur BFF

GET browser `/api/rmb-rate` → backend `${private apiBaseUrl}/rmb-rate`.
Axios timeout 10 detik mengikuti pola server existing, Accept JSON, no-store.
Tidak menerima query target, tidak meneruskan Authorization/key dari browser,
tidak menambahkan caching Nitro/CDN/SWR atau retry.

200 mengembalikan envelope backend persis. Untuk error, pertahankan HTTP status
dan `{ request_id, error: { code, message } }` pada data error H3 seperti pola
CMS. Network error menjadi 502; jangan menyamarkan upstream 503 menjadi 200.
Client membaca kode baik dari envelope backend maupun pembungkus H3 `data`.
Uji error shape aktual BFF, jangan menebak nesting dari message string.

Unwrap sukses satu kali di client: `envelope.data` menjadi public snapshot.
Jangan menghasilkan `{ data: { request_id, data } }` dari BFF atau membaca
response error sebagai sukses hanya karena memiliki properti `data` dari H3.

Gunakan `NUXT_API_BASE_URL` privat existing agar web dan CMS menuju API yang
sama pada environment yang sama. Jangan menambahkan `API_CO_ID_KEY` ke web
atau public runtime config. Tidak ada kebutuhan environment variable baru
untuk kurs pada FE.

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
  label hasil sebelumnya, tanpa diklaim berlaku sekarang.

| Kondisi | Tampilan kalkulator |
| --- | --- |
| Memuat kurs awal | Placeholder `—` dan status memuat; tidak memakai angka contoh sebagai rate |
| Rate tersedia | Kurs dua desimal, nominal/akun dapat diisi. Sumber dan waktunya tidak ditampilkan. |
| Menghitung ulang | Tombol pending dan cegah submit ganda; reset harus membatalkan hasil request lama secara logis |
| Sumber belum ada | `Kurs estimasi belum tersedia. Hubungi CS untuk konfirmasi kurs.` |
| Sumber kedaluwarsa | `Kurs estimasi belum diperbarui. Hubungi CS untuk konfirmasi kurs.` |
| Jaringan/backend gagal | Pesan gagal memuat/menghitung dan aksi coba lagi yang hanya membaca API tersimpan |
| Hasil telah dihitung | Nominal, akun, kurs, admin, total dan waktu dari satu result snapshot; label estimasi dikonfirmasi CS |

Halaman marketing tetap HTTP 200 saat hanya sumber kurs belum tersedia;
endpoint BFF tetap mempertahankan status error upstream yang sebenarnya.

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
Khusus hero `/transfer-rmb`, input dan ringkasan kalkulator memakai pemisah
ribuan koma, serta menampilkan `sourceFetchedAt` dalam WIB. Halaman lain
tetap memakai format sebelumnya dan tidak menampilkan waktu sumber.
Kedua input di hero mengonversi nominal sebelum admin dengan kurs yang tersedia;
pratinjau total tetap memakai rumus yang sama.
Nilai awal adalah IDR 10 juta sebelum admin. Reset mengosongkan kedua input,
menampilkan placeholder `0`, dan menonaktifkan **Transfer Sekarang**. Saat pratinjau
tersedia, tombol membuka WhatsApp CS di tab baru dengan draft berisi akun tujuan dan
rincian pratinjau, tanpa meminta kurs baru atau mengirim pesannya. Kalkulator tetap
terbuka di tab asal tanpa hasil tambahan. Alur submit dengan kurs baru tetap berlaku
untuk kalkulator di halaman lain.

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
  atau fallback 2700. Pertahankan penjelasan estimasi/CS tanpa menampilkan sumber.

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

BFF/SSR fake backend: direct-load ketiga page berisi rate tanpa label/waktu sumber; response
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

## 8. Urutan implementasi dan gerbang verifikasi

Kerjakan berurutan agar bug transport, kalkulasi, dan rendering dapat dibedakan.

### Tahap A — BFF dan kontrak

1. Tambahkan tipe lokal public snapshot sesuai bagian 3.
2. Implementasikan route BFF ke fixed public endpoint, no-store, dan error mapping.
3. Jalankan fake API loopback yang dapat memilih sukses/unavailable/expired/error.
4. Buktikan 200 dan dua kode 503 melewati BFF dengan envelope/status yang benar.
   Query URL dari browser tidak boleh mengubah target backend.

Gerbang: transport dapat dipakai tanpa menempelkan key atau kredensial CMS.

### Tahap B — Helper dan lifecycle kalkulator

1. Ubah helper total ke parameter rate/admin eksplisit dan integer math bagian 5.
2. Update tes lama yang mengunci 2700; jangan meninggalkan default tersembunyi.
3. Buat context page dan calculator state dengan result snapshot bagian 6.
4. Uji reset/input-change saat response tertunda; commit hasil hanya jika submit
   masih aktif dan input/account yang dihitung masih sesuai.

Gerbang: `1000.00 × rate 2931.15` dengan admin `50.00` menghasilkan `3077708`;
rate `2941.15` menghasilkan `3088208`. API rate tidak ditambah margin lagi.

### Tahap C — Integrasi ketiga page

1. Hubungkan `/transfer-rmb` terlebih dahulu untuk memverifikasi submit dan format.
2. Hubungkan `/calculator-transfer-rmb`, termasuk contoh breakdown dari context
   yang sama. Jangan membuat request kedua khusus contoh ¥1000.
3. Hubungkan `/` tanpa mengubah alur cargo estimator yang berada di section sama.
4. Tambahkan states/waktu/copy dan lakukan audit klaim real-time yang relevan.
5. Periksa direct load SSR, hydration, navigasi antarpage dan tombol Hitung/Reset.

Gerbang: ketiga page konsisten untuk snapshot yang sama, tidak ada import rate
2700 yang masih dipakai, layout dan fitur existing tetap bekerja.

### Tahap D — Verifikasi FE dengan fake API

Sediakan script test `test:rmb-rate` yang menjalankan helper dan tes BFF/SSR.
Script browser boleh mengikuti pola fixture loopback yang sudah digunakan CMS;
jangan menambah dependency browser hanya untuk menyalin pola tes tersebut.
Perubahan margin dapat disimulasikan dengan mengganti respons fake public API,
tetapi laporkan sebagai bukti fake, bukan persistensi Nest/PostgreSQL.

| Skenario | Bukti yang diharapkan |
| --- | --- |
| SSR ketiga page | Rate ada pada HTML awal; sumber tidak dirender saat SSR maupun setelah hydration |
| Margin berubah ketika hasil terbuka | Hasil lama tetap; submit ulang memakai rate/version baru |
| Dua klik Hitung | Tidak menghasilkan dua commit atau hasil request lama yang menimpa request baru |
| Reset/input berubah saat pending | Response terlambat tidak memunculkan total untuk input lama |
| Fresh GET gagal walaupun cache lama tersedia | Tidak menerbitkan estimasi baru dari cache lama |
| Unavailable/expired/502 | Section aman, CTA CS tersedia, seluruh halaman marketing tetap tampil |
| Browser focus/reload/submit | Tidak ada request ke API.co.id; hanya BFF origin web |
| Ketiga page pada matriks viewport | Tidak overflow, angka/timestamp/pesan terbaca, input/CTA/focus dapat dipakai |

### Tahap E — Smoke integrasi API, CMS dan web lokal

Untuk menutup celah tahap CMS, lakukan smoke dengan **NestJS + PostgreSQL
terisolasi**, bukan fake backend saja, bila lingkungan lokal tersedia:

1. Gunakan database disposable, terapkan migration, dan scheduler tetap disabled.
   Seed fixture sumber valid melalui prosedur API yang terdokumentasi, tanpa
   memanggil provider. Jangan mengubah database development/production existing.
2. Jalankan API, CMS dan web lokal; private apiBaseUrl CMS/web menunjuk API yang sama.
3. Dengan margin 90 dan sumber 2841.15, hitung nominal ¥1000 pada web:
   tampil Rp3.077.708. Biarkan hasil tersebut terbuka.
4. Login akun CMS_ACCESS di CMS, simpan margin 100, reload `/kurs` untuk
   memastikan nilai tersimpan. GET public API harus menjadi `2941.15`.
5. Pastikan hasil web lama tetap; Hitung ulang menghasilkan Rp3.088.208.
   sourceFetchedAt/validUntil tetap, biaya admin tetap `50.00`.
6. Periksa ledger/provider spy tidak bertambah akibat GET/PATCH web/CMS.
   Tidak ada key pada browser, HTML atau log. Bersihkan database/akun test sendiri.

Jika smoke ini tidak dapat dijalankan, sebutkan alasan, langkah yang belum
terverifikasi, dan bukti fake/API yang sudah tersedia. Jangan mengklaim alur
browser → API → PostgreSQL selesai berdasarkan fake. Aktivasi provider live
tetap merupakan gerbang terpisah sesuai [urutan rilis](00-implementation-plan.md).

## 9. Laporan akhir dan handoff

Agent pelaksana wajib melaporkan:

1. Perilaku yang berubah dan daftar file dibuat/diubah beserta tujuannya.
2. Kontrak yang dikonsumsi, alur BFF/SSR, dan cara menjaga satu snapshot hasil.
3. Contoh rate/admin/nominal/total, termasuk setelah margin CMS berubah.
4. Penanganan error, expired, reset/input-change saat pending, dan cache lama.
5. Command tests/build/typecheck yang dijalankan beserta hasil aktual.
6. Hasil browser, viewport, screenshot 390/1440 dan pemeriksaan overflow.
7. Bukti mana memakai fake dan mana memakai Nest/PostgreSQL; gap yang tersisa.
8. Status Git/commit SHA jika ada; keterbatasan desain, integrasi dan deployment.

Pekerjaan tahap FE diserahkan untuk review sebelum rilis. Jangan mengubah
checklist menjadi selesai hanya karena implementasi sudah ditulis.

- [x] Catat file, command hasil aktual dan bukti ketiga page.
- [x] Tunjukkan rate/total contoh serta perubahan CMS tanpa provider request.
- [x] Tunjukkan hasil lama tetap dan fresh submit memakai snapshot terbaru.
- [x] Catat verifikasi responsive/SSR/error serta keterbatasan desain/live provider.
- [x] Kembalikan ke checklist lintas project sebelum persiapan rilis.

## 10. Hasil verifikasi lokal

- BFF/wire, helper BigInt, context SSR, composable form/result, dan integrasi
  ketiga page mengikuti peta bagian 2. Tambahan: `RmbRateStatus.vue` untuk pesan
  dan CTA bersama; `tests/rmb-rate-fixture.mjs` untuk fake API/Nitro loopback;
  `tests/rmb-rate-browser.mjs` untuk Chrome/CDP fake atau smoke CMS/Nest.
- Audit klaim real-time memperbarui `faq.ts`, `faqDirectory.ts`, `MobileNavigation.vue`,
  `FeaturesMenu.vue`, `MainServices.vue`, `AboutImportSupport.vue`,
  `SourcingOtherServices.vue`, dan `RmbTransferBenefits.vue`. Klaim tracking kargo
  tidak berubah. `RateEstimator.vue` kargo tidak diubah.
- `pnpm --filter web build`, `pnpm --filter web typecheck`, `git diff --check`,
  dan `git diff --cached --check` lulus. `pnpm --filter web test:rmb-rate` 8/8,
  `pnpm --filter web test:calculator` 4/4. Build API dan CMS juga lulus untuk
  menyiapkan smoke aktual, tanpa perubahan source API/CMS.
- **Fake:** SSR HTTP 200 untuk ketiga page, satu pembacaan per page, kurs dan
  waktu WIB di HTML/runtime, envelope dan status/no-store BFF dipertahankan,
  tanpa forwarding kredensial. Chrome 158 menguji hydration, fokus tanpa refetch,
  pergantian rate/version, double-submit, reset/input/akun/navigasi saat pending,
  batas `validUntil`, unavailable/expired/502, dan label hasil sebelumnya setelah
  fresh GET gagal. Cargo Home (2 kg × 3 × Rp12.000) menghasilkan Rp72.000.
- **Responsive (fake, Chrome 158):** 24 kombinasi (tiga halaman × 320, 390,
  768, 1023, 1024, 1280, 1440, dan 1280×540). Tidak ada overflow horizontal
  dokumen atau overflow pada form/output/timestamp/error/breakdown yang diperiksa,
  termasuk total panjang. Tab input → select menunjukkan focus ring; kontrol
  form ≥44×44 px; navbar berpindah pada 1024 px. Screenshot lokal di
  `/tmp/web-rmb-rate-artifacts/{home,transfer,calculator}-{390,1440}.png`.
  Tidak ada frame Figma fitur yang tersedia atau pengujian lintas browser.
- **Aktual:** migration dan seed 2841.15 dijalankan di container PostgreSQL 17
  disposable; NestJS/CMS/web build lokal, scheduler disabled, tanpa key atau
  provider nyata. Dengan nominal ¥1.000 dan admin ¥50, web menampilkan `2931.15`
  → Rp3.077.708. Login `CMS_ACCESS`, simpan margin 90 → 100 dan reload `/settings`:
  nilai tetap 100. Public GET menjadi `2941.15` dan version `:1` → `:2`; timestamp
  sumber, masa berlaku, dan admin tidak berubah. Tab web tetap Rp3.077.708 sampai
  Hitung Ulang, lalu Rp3.088.208; Home dan Transfer juga menghasilkan nilai baru.
  Ledger `RmbRateFetchAttempt` tetap 0 → 0; tidak ada request provider dari browser.
- Branch `dev`, base `9d1a3dff97d437e539f7fac11003b1a449a1fe5f`; perubahan belum
  di-stage/commit/push. Staging, deployment, dan aktivasi provider live belum diuji.

### Penyesuaian UI setelah review

Menu CMS **Kurs** sekarang berada di `/kurs`, terpisah dari `/settings`.
Nilai margin tersimpan tetap diperbarui setelah simpan, tanpa notifikasi sukses.
Web tidak merender sumber atau waktu sumber; kontrak dan snapshot tidak berubah.
Type-check, build, tes RMB/cargo/auth, dan matriks Chrome dengan API fake lulus
ulang. Screenshot 390/1440: `/tmp/cms-rmb-kurs-artifacts` dan
`/tmp/web-rmb-kurs-artifacts`. Smoke NestJS/PostgreSQL di atas adalah bukti sebelum
penyesuaian UI ini; belum dijalankan ulang.
