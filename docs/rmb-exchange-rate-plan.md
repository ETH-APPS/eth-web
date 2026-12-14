# Rencana kurs estimasi RMB — API, CMS, dan web

Tanggal: 4 Desember 2026.

**Status: API dan CMS sudah direview; FE telah diverifikasi lokal dan menunggu review.** Pengguna
mengonfirmasi pemahaman bersama pada penutup sesi GrillMe (Q17), termasuk
retry terbatas dan validasi margin. Bukti lokal ada di plan API; integrasi akun
provider nyata dan deployment belum dilakukan.

## Plan teknis per project

Gunakan dokumen ini untuk keputusan bisnis. Untuk mengerjakan fitur, ikuti
langkah teknis berikut secara berurutan; kontrak wire rinci berada di plan API.

| Dokumen | Isi |
| --- | --- |
| [00 — Urutan implementasi](rmb-rate/00-implementation-plan.md) | Dependensi antar project, gerbang handoff, skenario terpadu, dan rilis |
| [01 — API](rmb-rate/01-api-plan.md) | Peta file, model/migration, DTO, JSON response, auth, provider, scheduler, budget/claim/retry, integration tests |
| [02 — CMS](rmb-rate/02-cms-plan.md) | Peta file, BFF GET/PATCH bersesi, query/mutation, version conflict, form/preview, dan tests |
| [03 — Web](rmb-rate/03-web-plan.md) | Peta file, SSR/BFF, context snapshot halaman, kalkulasi presisi, perubahan komponen, race condition, dan tests |

Plan teknis menjabarkan implementasi keputusan yang sudah disepakati. Jangan
menjalankan semua project sekaligus tanpa melewati gerbang kontrak dan pengujian
API; jangan mencentang checklist hanya karena file plan sudah dibuat.

## Baca sebelum implementasi

Pelaksana wajib membaca konteks berikut sebelum mengedit area terkait, bukan
hanya mengikuti checklist fitur di dokumen ini. Baca guidelines yang berlaku
sampai selesai dan periksa instruksi tambahan di direktori yang akan diubah.

| Tahap/area | Dokumen yang dibaca | Konteks yang harus dipahami |
| --- | --- | --- |
| Semua pekerjaan | [AGENTS.md](../AGENTS.md), [peta dokumentasi](README.md), [CONTEXT.md](../CONTEXT.md) | Instruksi repository, alur branch, istilah bisnis, dan beda kurs estimasi dengan kurs final CS |
| Menjalankan dan memeriksa lokal | [Development](development.md) | Command workspace, port, dependency, serta cara menjalankan aplikasi |
| API/database | [Backend guidelines](backend-guidelines.md), [API README](../apps/api/README.md) | Pola NestJS, Prisma/migration, autentikasi/permission, envelope/error, integration/API testing, dan pemeriksaan wajib |
| Logging provider/scheduler | [Logging](logging.md) | Integrasi Pino existing, konteks request/job, pemilihan field log, serta perlindungan key dan data sensitif |
| CMS | [CMS README](../apps/cms/README.md), [rencana frontend CMS](cms/01-frontend-plan.md), [fase CMS](cms/00-phases.md) | Shell dan route existing, sesi, `CMS_ACCESS`, BFF allowlist, mutation, error, serta pola Axios/Vue Query |
| Web publik | [Arsitektur frontend](frontend-architecture.md), [alur produk Ducking](ducking-product-flow.md) | SSR, pembagian tanggung jawab page/composable/component, state, serta contoh BFF dengan konfigurasi server privat |
| UI CMS/web dan responsive | [Responsive guidelines](responsive-guidelines.md) | Mobile-first, breakpoint, referensi Figma 390/1440 bila tersedia, matriks viewport, overflow, dan desktop lock untuk tugas mobile/tablet |
| Persiapan rilis | [Status deployment](../deploy/README.md), [release flow](deployment/release-flow.md), [web staging](web-staging-plan.md), [runbook CMS production](deployment/cms-production.md) | Isolasi environment, env server, migration, urutan CMS/API → web, image exact SHA, promosi PR, dan rollback |

Sebelum setiap tahap, periksa source existing serta **staged dan unstaged diff**.
Pertahankan perubahan lokal/worktree yang tidak terkait. Pastikan fakta repository
di bagian 3 masih sesuai saat pekerjaan dimulai; catatan fase lama bukan bukti
status runtime terbaru. Baca juga dokumentasi resmi provider pada bagian 4 dan
verifikasi perbedaan header di uji integrasi terkontrol.

Urutan kerja yang dianjurkan: konteks umum → guidelines API → implementasi dan
verifikasi API → konteks CMS → implementasi dan verifikasi CMS → konteks web/UI →
implementasi dan verifikasi web → dokumen deployment saat menyiapkan rilis.
Pembacaan dokumen rilis tidak menggantikan review/approval/merge pengguna.

## 1. Tujuan dan keputusan bisnis

Website menampilkan kurs untuk estimasi transfer RMB. CS mengonfirmasi kurs
final transaksi; hasil kalkulator tidak mengunci harga atau membuat transaksi.

| Bagian | Keputusan |
| --- | --- |
| Provider | API.co.id, bank BCA |
| Mata uang dan jenis kurs | CNH, TT Counter, sisi jual (`sell`) |
| Margin | Rupiah per satu yuan, nilai awal Rp90; dapat diubah melalui CMS |
| Biaya admin | Tetap ¥50 per transaksi, terpisah dari margin |
| Rumus kurs estimasi | `kurs jual bank + margin aktif` |
| Rumus total | `(nominal yuan + 50) × kurs estimasi` |
| Pembulatan | Kurs dua desimal; total dibulatkan sekali ke rupiah terdekat, pecahan tepat 0,50 dibulatkan naik |
| Jadwal terbaru | Senin–Jumat, 09.00, 11.00, 14.00 `Asia/Jakarta` |
| Akhir pekan | Tidak mengambil data provider |
| Environment | Pengambilan otomatis hanya production; development/staging memakai fixture |
| Paket | Free 100 hit per bulan |
| Sisa kuota | Boleh digunakan untuk retry saat gagal, dengan melindungi sisa slot utama dalam periode kuota |
| Kegagalan | Gunakan kurs terakhir yang valid, maksimal 72 jam; setelah itu kalkulasi tidak tersedia dan arahkan ke CS |
| Belum ada data | Kalkulasi tidak tersedia; jangan memakai angka lama hardcoded sebagai fallback |
| Perubahan margin | Langsung efektif setelah tersimpan, menggunakan kurs bank tersimpan; tidak mengambil ulang provider |
| Hak akses | Semua akun dengan `CMS_ACCESS` boleh mengubah margin; tidak menambah permission khusus |
| Halaman terbuka | Hasil yang sedang dibaca tetap; hitung ulang atau reload memakai snapshot terbaru |

Contoh dari respons pengguna, bukan kurs live: `sell = 2841.15`, margin `90`,
kurs estimasi `2931.15`. Nominal ¥1.000 ditambah admin ¥50 menghasilkan
Rp3.077.707,50, ditampilkan sebagai **Rp3.077.708**.

### Ketentuan input margin

Pengguna belum menerima brief batas margin dari stakeholder. Aturan awal yang
disetujui pada Q17: rupiah bulat nonnegatif (termasuk nol), nilai awal 90. Belum ada batas
maksimum bisnis; batas representasi numerik tetap harus divalidasi backend.
Jangan membuat persentase, margin bertingkat, atau pengaturan biaya admin tanpa
kebutuhan baru. Aturan validasi awal ini disepakati bersama pengguna; batas
maksimum bisnis belum ditentukan oleh stakeholder.

## 2. Jadwal, kuota, dan retry

Tiga slot per hari kerja memerlukan 60–69 request dalam satu bulan penuh
(20–23 hari Senin–Jumat). Sisa teoritis 31–40 hit bukan bukti saldo akun aktual;
pengujian Postman dan pemakaian key di luar aplikasi juga menghabiskan kuota.
Hari kerja pada jadwal berarti Senin–Jumat, termasuk tanggal merah yang jatuh
pada hari tersebut; belum ada kebutuhan kalender hari libur.

Jadwal ini menggantikan keputusan lama 11.00/14.00/18.00 setiap hari.
Jumat 14.00 ke Senin 09.00 berjarak 67 jam, masih di bawah batas 72 jam.
Jika pengambilan Senin terus gagal, kurs Jumat mencapai batas pada Senin 14.00.

**Disepakati pada Q16: pilihan B.** Sisa kuota boleh digunakan untuk retry saat
gagal. Ini menggantikan keputusan Q10 sebelumnya yang melarang retry otomatis;
production tetap satu-satunya environment yang mengambil data provider.

### Aturan retry yang disepakati

- Maksimal satu retry per slot yang gagal, sepuluh menit setelah percobaan utama
  selesai. Retry tidak membuat rangkaian retry baru.
- Retry hanya untuk gangguan sementara: jaringan, timeout, HTTP 408, atau 5xx.
  Jangan retry otomatis untuk 401/403, 429, request invalid, atau struktur data
  yang tidak memenuhi kontrak. Keberhasilan dengan timestamp lama tidak memicu
  polling tambahan; batas 72 jam tetap memakai usia data sumber.
- Retry hanya jika sisa kuota cukup untuk satu retry **dan seluruh slot utama
  yang belum berjalan sampai akhir periode kuota**. Pemakaian di luar aplikasi
  yang diketahui harus ikut mengurangi anggaran. Jika saldo belum dapat
  dipastikan, nonaktifkan retry sampai anggaran dapat direkonsiliasi.
- Contoh: sisa 10 hit dan masih ada 10 slot utama berarti retry dilewati.
  Sisa 11 hit dan masih ada 10 slot utama mengizinkan satu retry.
- Batas total tetap 100 hit per periode akun, termasuk pengujian dan request
  yang gagal secara konservatif. Ini tidak menjamin saldo akun bila key juga
  dipakai di luar aplikasi tanpa pembaruan catatan pemakaian.
- Jika retry juga gagal atau tidak mendapat anggaran, tunggu slot utama berikutnya.
  Tidak ada retry akhir pekan, loop tanpa batas, atau pengambilan tambahan saat
  semua slot berhasil. Request tertunda akibat downtime tidak diputar ulang massal.

Tujuannya memperbaiki kesempatan pembaruan ketika terjadi gangguan, bukan
menghabiskan sisa hit sekadar mencapai angka 100.

## 3. Fakta repository

| Area | Kondisi saat ditinjau |
| --- | --- |
| Web | `app/utils/rmbTransfer.ts` menyimpan kurs tetap 2700, admin 50, dan rumus total |
| Home `/` | `HomeLogisticsEstimator.vue` menampilkan dan memakai kurs |
| `/transfer-rmb` | `RmbTransferEstimator.vue` menampilkan dan memakai kurs |
| `/calculator-transfer-rmb` | `RmbRateEstimator.vue` dan `RmbCalculationBreakdown.vue` memakai kurs yang sama |
| API | NestJS, PostgreSQL/Prisma; belum ada model atau job pengambilan kurs |
| Penjadwalan artikel | Mengandalkan filter `publishedAt`, bukan worker untuk panggilan provider |
| CMS | Halaman `/settings` masih placeholder; sesi dan `CMS_ACCESS` sudah ada |
| CRM | Tidak ditemukan pemakaian kurs untuk fitur ini |

Rujukan: [backend guidelines](backend-guidelines.md),
[arsitektur frontend](frontend-architecture.md),
[responsive guidelines](responsive-guidelines.md),
[pola CMS](cms/01-frontend-plan.md).

## 4. Integrasi API.co.id

- Request: `GET https://use.api.co.id/api/bank-rates?bank_code=bca`.
- Pilih hanya `data.rate["tt-counter"].CNH.sell` sebagai kurs acuan fitur.
  Perbedaan kapitalisasi kode mata uang dapat dinormalisasi di boundary parser.
- Validasi HTTP sukses, `is_success`, identitas bank, struktur data, nilai positif
  finite, dan timestamp sebelum mengganti snapshot yang valid.
- Simpan waktu pengambilan provider `last_fetched_at` dan waktu keberhasilan
  request aplikasi secara terpisah. `last_fetched_at` bukan bukti waktu bank
  menerbitkan kurs; jangan memberi label publik yang mengklaim demikian.
- Gunakan timestamp provider yang valid untuk batas usia data; request baru yang
  mengembalikan data lama tidak boleh memperpanjang masa berlaku 72 jam.
  Timestamp hilang, tidak valid, atau di masa depan perlu ditolak secara aman.
- Timeout, 401, 429, 5xx, `is_success: false`, dan CNH tidak ditemukan tidak
  menimpa kurs terakhir. Jangan mengganti otomatis ke CNY, e-rate, atau bank lain.
- Key hanya di konfigurasi server API. Jangan memasukkannya ke Markdown, source,
  config publik Nuxt, HTML, response publik, atau log.

Dokumentasi saat ditinjau menulis header `x-api-co-id`; screenshot pengguna
memakai `x-api-key`. Header yang benar untuk akun harus diverifikasi pada uji
integrasi terkontrol, dicatat hasilnya, lalu digunakan konsisten. Jangan mengirim
dua header atau mencoba beberapa header otomatis pada setiap slot.

Endpoint masih berlabel **Deprecated**. Belum ada konfirmasi tanggal penghentian
atau pengganti yang setara untuk BCA CNH TT Counter. Kegagalan provider mengikuti
aturan kurs terakhir dan arahkan ke CS; penggantian provider adalah keputusan baru.

Sumber resmi yang telah dibaca:

- [Endpoint kurs bank](https://docs.api.co.id/products/indonesia-bank-rate/)
- [Autentikasi](https://docs.api.co.id/authentication/)
- [Produk dan paket kurs bank](https://api.co.id/bank-exchange-rate-api/)

## 5. Rencana apps/api

### Penyimpanan dan kalkulasi

Gunakan satu feature module Nest mengikuti pola repository. Simpan di PostgreSQL:

- Snapshot kurs bank: bank, currency, rate type, sell rate, timestamp provider,
  dan waktu sukses pengambilan lokal.
- Pengaturan margin tunggal: margin aktif, versi, waktu ubah, dan user pengubah.
  Seed Rp90 hanya saat belum ada record; deployment ulang tidak mereset margin.
- Catatan slot pengambilan: tanggal/jam Jakarta, nomor percobaan (utama/retry),
  status, waktu percobaan, waktu retry bila ada, serta hasil/error aman. Pasangan
  slot dan nomor percobaan harus unik agar beberapa proses tidak menjalankan
  percobaan yang sama; catatan ini juga mendukung pengawasan kuota.

Jangan menyimpan rate bank dan margin menjadi satu angka yang kehilangan asalnya.
Saat public read, baca snapshot dan margin secara konsisten untuk membentuk kurs
estimasi. Update margin hanya mengubah pengaturan; job provider hanya mengubah
snapshot bank, sehingga keduanya tidak saling menimpa.

Gunakan decimal database atau satuan seperseratus rupiah untuk kurs, hindari
pembulatan float antara langkah. Bentuk wire yang diusulkan: decimal string
seperti `"2841.15"`, `"90.00"`, dan `"2931.15"`. Nominal yuan mendukung sampai
dua desimal; total dibulatkan half-up sekali setelah perkalian.

### Kontrak endpoint yang diusulkan

Nama endpoint berikut merupakan rancangan; response tetap memakai envelope dan
error handler global existing, bukan framework response baru.

| Endpoint | Akses | Fungsi |
| --- | --- | --- |
| `GET /rmb-rate` | Publik | Baca snapshot estimasi tersimpan, tidak memanggil provider |
| `GET /cms/rmb-rate` | `CMS_ACCESS` | Baca margin, rate bank, rate efektif, waktu/status sumber |
| `PATCH /cms/rmb-rate` | `CMS_ACCESS` | Simpan margin dan kembalikan kondisi efektif terbaru |

Public read yang tersedia memuat `currency: CNH`, `quoteCurrency: IDR`,
`rateType: tt-counter`, `bankCode: bca`, `estimatedRate`, `adminFeeRmb: "50.00"`,
`sourceFetchedAt`, `validUntil`, dan versi snapshot estimasi. Margin dan user
pengubah cukup pada endpoint CMS. Waktu perubahan margin tidak boleh mengganti
timestamp pembaruan sumber bank.

Untuk belum ada data/kedaluwarsa, gunakan 503 dengan kode stabil
`RMB_RATE_UNAVAILABLE` atau `RMB_RATE_EXPIRED`. Endpoint CMS tetap bisa membaca
dan mengubah margin saat provider bermasalah. Jangan menyajikan expired sebagai
kurs yang masih boleh dihitung. Error backend/BFF tak terjangkau juga tidak boleh
memunculkan hasil dari hardcoded 2700.

### Eksekusi jadwal dan anggaran request

- Scheduler hanya aktif dengan konfigurasi eksplisit production. Gunakan zona
  `Asia/Jakarta`, bukan timezone default container.
- Gunakan mekanisme kecil di lifecycle Nest atau scheduler yang disepakati saat
  implementasi. Dependency produksi baru perlu dibahas sesuai backend guideline;
  Redis/queue bukan prasyarat fitur ini.
- Claim percobaan dan reservasi anggaran secara atomik di database sebelum
  request jaringan, dengan unique slot/nomor percobaan untuk mencegah duplikasi
  antar instance/restart. Request eksternal tidak
  dapat dijamin exactly-once; percobaan berstatus tidak pasti tetap dihitung.
- Jangan fetch saat browser read, CMS save, server start, atau reload halaman.
  Slot yang terlewat saat downtime tidak memicu catch-up massal.
- Catat percobaan secara persisten sebelum request dan pasang batas anggaran.
  Hit gagal dianggap menghabiskan anggaran secara konservatif sampai aturan
  provider dibuktikan. Retry mengikuti batas pada bagian 2; interceptor HTTP
  tidak boleh menambah retry tersembunyi di luar ledger dan anggaran tersebut.
- Cocokkan periode reset dan sisa kuota dengan dashboard akun saat aktivasi;
  jangan mengasumsikan pemakaian akun nol atau reset mengikuti timezone aplikasi.
  Ledger lokal tidak mengetahui panggilan Postman atau konsumen key lain.
- Jika menerima 429, hentikan tambahan percobaan untuk periode kuota yang sama;
  ikuti batas usia kurs, bukan loop retry.

## 6. Rencana apps/cms

Tempatkan pengaturan kurs pada menu **Kurs** (`/kurs`) dengan shell dan komponen existing.
Gunakan Axios/Vue Query dan BFF Nuxt bersesi sesuai pola CMS. Backend tetap
menegakkan `CMS_ACCESS`; semua akun CMS berizin tersebut boleh menyimpan margin.

Tampilan minimum:

- Input **Margin per ¥1 (Rp)**, nilai aktif dan nilai yang sedang diedit.
- Ringkasan kurs bank, margin, dan kurs estimasi hasil penjumlahan sebagai preview.
- Waktu pembaruan sumber, waktu perubahan margin, status tersedia/kedaluwarsa,
  dan jadwal pengambilan tetap sebagai informasi.
- Tombol Simpan dengan loading, error field, sukses dari response server, dan
  pencegahan submit ganda. Tidak ada autosave saat mengetik.

Simpan margin langsung berlaku untuk public read berikutnya dan tidak menunggu
slot API. Setelah sukses, invalidasi query CMS dan tampilkan nilai yang benar-benar
tersimpan. Catat user/waktu perubahan; riwayat lengkap bukan kebutuhan awal.
Jika beberapa staf menyimpan bersamaan, gunakan pemeriksaan versi dan 409 sesuai
plan API agar staf memuat ulang sebelum menimpa perubahan yang belum dilihat.

Jadwal, jenis kurs, biaya admin, dan tombol fetch provider manual bukan kontrol
CMS pada cakupan awal. Tidak perlu membuat role admin baru.

## 7. Rencana apps/web

- Ganti ketergantungan angka 2700 pada keempat komponen yang melayani tiga page.
  Gunakan satu kontrak/composable pembaca kurs; kalkulasi menerima rate eksplisit.
- Hubungkan Nuxt BFF ke public backend melalui konfigurasi server existing.
  Gunakan SSR untuk nilai awal bila memungkinkan; hasil HTML tidak membocorkan key.
- Semua bagian dalam satu halaman memakai snapshot yang sama, termasuk contoh
  perhitungan breakdown. Tampilkan kurs estimasi, satuan Rp per ¥1, dan
  penjelasan estimasi dikonfirmasi kembali oleh CS. Waktu sumber tidak tampil di web publik.
- Hapus literal `,00` di `RmbTransferEstimator.vue` agar angka pecahan tidak
  tampil sebagai `Rp 2.931,15,00`. Gunakan formatter yang sama untuk seluruh kurs.
- Saat Hitung ditekan, baca snapshot terbaru dari backend tersimpan, validasi
  nominal, dan hitung memakai snapshot tersebut. Ini tidak memanggil provider.
  Jika pembacaan gagal atau expired, jangan menerbitkan estimasi baru dari cache lama.
- Simpan hasil beserta rate/version/timestamp yang dipakai. Background fetch,
  perpindahan fokus tab, atau perubahan margin tidak mengubah hasil yang sedang
  dibaca. Nominal, kurs yang diberi label dipakai menghitung, dan total harus
  tetap konsisten; hitung ulang/reload baru mengambil kondisi terbaru.
- Kurs melewati `validUntil` tidak boleh dipakai untuk kalkulasi baru. Hasil lama
  yang masih terlihat harus tetap jelas sebagai estimasi pada waktu yang tercatat,
  bukan harga yang berlaku sekarang.
- Bedakan loading, tidak ada data, expired, dan gangguan backend; sediakan arahan
  ke CS saat kalkulator tidak dapat digunakan. Jangan menampilkan nilai nol palsu.
- Audit copy yang mengklaim kalkulator/kurs website real-time pada menu, layanan,
  FAQ, serta page terkait. Bedakan pembaruan terjadwal dari penguncian harga oleh CS.

## 8. Cakupan aplikasi lain dan deployment

CRM tidak mempunyai kebutuhan implementasi dari fitur ini. Shared UI dipakai
kembali bila sesuai, tanpa refactor lintas aplikasi yang tidak diperlukan.

Urutan implementasi: API/database dan pengambilan terkontrol → CMS margin →
web memakai snapshot → verifikasi terpadu → rilis sesuai alur repository.
Urutan rilis harus menjaga web lama tetap bekerja saat API/CMS baru dirilis.
Staging memakai fixture dengan timestamp terkontrol, bukan key production.
Aktivasi production memeriksa sisa kuota; sebelum slot sukses pertama, UI boleh
berstatus belum tersedia. Deployment/restart tidak membuat panggilan tambahan.

Kerjakan rutin di `dev`; promosi melalui PR `dev` → `staging` → `main`, review
dan merge oleh pengguna. Tidak ada push langsung/merge agent ke branch rilis.
PR menjelaskan dampak deployment, migration dan konfigurasi scheduler/key. Source
tree sama tidak berarti SHA image runtime sama. Jangan membawa rollback kurs
dengan mereset pengaturan atau menghapus data sumber yang masih valid.

## 9. Checklist implementasi dan penerimaan

Checkbox keputusan menandai hasil sesi; checklist implementasi tetap rencana.
API, CMS, dan web diimplementasikan dan diuji lokal; rilis belum dilakukan.

- [x] Keputusan sisa kuota: B, retry saat gagal dengan melindungi slot utama.
- [x] Konfirmasi akhir rincian retry, validasi margin, dan pemahaman bersama (Q17).
- [x] API: migration, margin awal, public/CMS read, update margin, kontrak OpenAPI.
- [x] Provider parser dan pengambilan production terjadwal dengan claim slot (fake).
- [x] Uji API/provider boundary fake: sukses CNH sell; 401/429/timeout/5xx;
  body invalid; field hilang; timestamp lama; snapshot terakhir tidak tertimpa.
- [x] Uji kalender Senin–Jumat dan timezone; tidak berjalan akhir pekan;
  duplikasi instance/restart; anggaran/429; staging/dev tidak memakai provider.
- [x] Uji maksimal satu retry setelah sepuluh menit untuk gangguan sementara;
  401/403/429 dan payload invalid tidak retry; saldo 10 vs 11 untuk 10 slot
  mendatang; reservasi anggaran atomik dan request gagal tetap dihitung.
- [x] Uji update margin langsung tanpa request provider; job dan save serentak
  tidak saling menimpa; semua CMS_ACCESS boleh, tanpa sesi 401/tanpa izin 403.
- [x] Uji usia sumber kurang dari dan tepat 72 jam; Jumat ke Senin; response baru
  berisi timestamp lama tidak memperpanjang validitas; margin save tidak meremajakan sumber.
- [ ] Uji numerik contoh 2841.15 + 90, admin 50, total 3077708;
  margin nol, input invalid, desimal nominal, dan batas representasi aman.
- [x] CMS (backend fake): save sukses/gagal, sesi habis, reload mempertahankan margin, preview,
  stale/unavailable, dan konflik perubahan bersamaan bila versi diterapkan.
- [x] Web: ketiga page, SSR/hydration, konsistensi snapshot, hitung ulang terbaru,
  tab lama tidak berubah diam-diam, unavailable dan tidak ada fetch provider dari browser.
- [x] UI web mengikuti matriks 320, 390, 768, 1023, 1024, 1280, 1440 px dan laptop
  pendek; periksa horizontal overflow, wrapping, keyboard, focus, dan tap target.
  Periksa Figma 390/1440 bila tersedia; jika tidak, dokumentasikan keterbatasan.
- [ ] Jalankan API lint/build/type-check dan integration/API suite yang diwajibkan
  backend guideline; CMS dan web typecheck/build; calculator test yang relevan;
  `git diff --check`. Tes otomatis tidak menghabiskan kuota provider.
- [ ] Verifikasi integrasi provider nyata secara terkontrol dengan kuota akun
  diketahui, termasuk header; catat hasil tanpa menyalin key.
- [ ] Review konfigurasi environment, migration, rilis dan penerimaan production;
  jangan mengklaim live hanya berdasarkan build atau dokumen rencana ini.
