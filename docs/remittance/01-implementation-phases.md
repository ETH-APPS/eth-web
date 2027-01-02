# Fase implementasi API remittance MVP

Status: **Fase 1–11 lolos review lokal; handoff integrasi tersedia, aktivasi production belum siap**.
Keputusan bisnis dan rancangan schema mengikuti [recap utama](00-planning.md).
Dokumen ini membagi pekerjaan untuk agent implementasi, bukan instruksi menjalankan
seluruh fitur sekaligus. Penulisan dokumen ini tidak memulai Fase 1.

**Catatan historis:** seluruh feature gate remittance telah dihapus. Instruksi
aktivasi, nilai default, dan cara menghentikan write lewat flag di checkpoint
lama di bawah ini hanya mencatat perilaku artifact pada saat diuji, bukan
prosedur setup atau rilis saat ini. Batas kompatibilitas artifact dan persyaratan
verifikasi policy bucket tetap berlaku; gunakan [handoff API](02-api-handoff.md)
untuk panduan aktif.

**Kontrak approval saat ini:** PATCH opsional jika data penerima lengkap dan
tidak perlu koreksi. Approve memakai `confirmedRate` jika sudah diisi CS;
jika null, approve memakai `estimatedRate` yang tersimpan pada Request, tanpa
lookup kurs global atau cek expiry quote. Ketentuan PATCH wajib di checkpoint
historis tidak lagi berlaku.

## Cara menjalankan fase

1. Mulai dari fase paling awal yang belum selesai, setelah pengguna meminta
   implementasi. Kerjakan **satu fase saja per checkpoint**, sesuai permintaan
   pengguna agar hasil dapat diperiksa bertahap.
2. Sebelum mengedit API, baca [AGENTS](../../AGENTS.md),
   [backend guidelines](../backend-guidelines.md), recap utama, source terkait,
   serta staged/unstaged diff. Baca [logging](../logging.md) bila menyentuh logging.
   Pertahankan pekerjaan lain dan staging pengguna. Routine work di `dev`.
3. Tambahkan model/migration yang dibutuhkan fase itu saja. Jangan membuat seluruh
   schema, endpoint placeholder, atau abstraksi fase-fase berikutnya di awal.
   FK/constraint lintas model ditambahkan ketika model terkait sudah tersedia.
4. Implementasikan integration/API tests dan OpenAPI bersama perilaku fase tersebut;
   jangan menumpuk seluruh test/dokumentasi di fase terakhir.
5. Jalankan checks relevan dan serahkan paket review singkat. Setelah checkpoint,
   berhenti agar pengguna bisa memeriksa dan mengarahkan fase selanjutnya.
   Jangan otomatis meneruskan fase, commit, push, PR, deploy, atau integrasi mobile.
6. Jika ada kegagalan, selesaikan atau laporkan blocker pada fase yang sama.
   Jangan menyembunyikan kegagalan dengan melanjutkan fitur berikutnya.

Hasil parsial adalah hasil development untuk review, bukan API remit siap dipakai
customer. Release readiness baru dinilai setelah fase pemeriksaan menyeluruh.
Tidak perlu membuka flow UI customer saat backend fase lanjut belum tersedia.

## Ringkasan urutan dan checkpoint

| Fase | Hasil kecil yang diperiksa | Status |
| --- | --- | --- |
| 1 | Master enam provider dan aktif/nonaktif | Lolos review lokal |
| 2 | Service/penerima tersimpan milik customer | Review kode tanpa temuan; pengulangan suite terfokus lulus |
| 3 | Estimasi dan submit Request tanpa duplikasi | Lolos review lokal |
| 4 | Review CS, koreksi, dan approval menjadi Bill | Lolos review lokal |
| 5 | Banyak rekening perusahaan aktif untuk dipilih | Lolos review lokal |
| 6 | Submit bukti masuk dan penyimpanan file privat | Lolos review lokal |
| 7 | Verifikasi CS, kurang/lebih bayar, dan Bill lunas | Lolos review ulang; temuan race ditutup |
| 8 | Upload ulang, deadline, expiry, dan review ulang | Lolos review lokal |
| 9 | Payout manual sampai Success dan bukti keluar | Lolos review lokal |
| 10 | Catatan refund sederhana dan penanganan CS | Lolos review lokal |
| 11 | Pemeriksaan lintas fase dan handoff API | Lolos review ulang; dua temuan dokumentasi ditutup |

Urutan ini sengaja menunda pengecualian provisional sampai happy path terkait
sudah dapat diperiksa. Tidak mengubah aturan bisnis yang sudah disepakati.

## Checkpoint — konfigurasi metode dan logo provider

- Kandidat lokal di `dev`, tanpa integrasi UI. Migration additive
  `20261229220000_remittance_provider_settings` menambah daftar enum dan key
  logo nullable, dengan backfill hanya untuk tiga code awal. Pilihan baru
  memakai konfigurasi terkunci; approval memakai snapshot historis. Contoh,
  prefix publik, dan perbedaan POST/PATCH ada di [handoff provider](02-api-handoff.md#konfigurasi-provider-dan-logo-crm).
- PostgreSQL 17 disposable, kredensial sintetis, fake storage/S3, provider live
  nonaktif: **471 tes / 24 file**, termasuk lock race create/update/submit dan
  kegagalan/konkurensi penggantian logo. Lint tanpa warning, type-check, build,
  staged/unstaged diff checks, dan Prisma validate/generate/deploy/status/diff
  tanpa drift. Index Git tetap utuh.
- Rehearsal tanpa restore memakai build dan Prisma Client baseline terpisah:
  `7f4b51a203c23e9a046811ec7c1bf6ea998e914e` plus worktree remittance dan
  refresh-session cleanup yang sudah ada sebelum perubahan ini (SHA-256 diff
  terhadap HEAD `284d0aecdd307dadd9f0dec033945e434c38d773aa5d4589a9c37a946dc6a1fc`,
  plus file cleanup untracked). Ledger **37 → 38**; checksum lama utuh. Kandidat
  membaca snapshot legacy baseline tanpa perubahan; provider legacy tambahan
  tetap `[]`. Baseline membaca snapshot typed dan nomor rekening, dan PATCH lama
  tidak menimpa kolom baru; tetapi POST lama masih membuat provider `[]`, GET lama
  mengembalikan daftar metode usang/tidak lengkap dan tanpa logo, dan submit lama
  menerima Alipay PHONE yang sudah dihapus sekaligus menolak BANK_ACCOUNT pada
  code baru. Baseline tidak kompatibel sebagai reader/writer konfigurasi baru.
- Ini bukan rehearsal artifact production atau verifikasi policy bucket/CDN
  aktual. Sebelum promosi, identifikasi artifact berjalan dan rollback,
  ulangi rehearsal di lingkungan nonoperasional, dan migrasi sebelum reader baru.
  Tahan mutasi konfigurasi/logo sampai seluruh reader/writer kompatibel; jangan
  aktifkan flag operasional atau rollback ke baseline yang masih hardcoded.

### Hasil review independen konfigurasi metode dan logo provider

- Konfigurasi metode dari DB, validasi create/PATCH, locking pilihan baru,
  approval snapshot historis, respons provider/saved service, upload logo publik,
  cleanup/COMMIT tidak pasti dan contoh OpenAPI diperiksa tanpa temuan revisi.
- Reviewer mengulang Prisma validate dan seluruh 38 migration pada PostgreSQL 17
  disposable baru. Full API suite lulus: **471 tes / 24 file**. Lint, type-check,
  build, diff staged/unstaged dan tautan lokal dokumentasi juga lulus.
- Pengujian memakai kredensial sintetis, fake storage/S3, tanpa dotenv operasional,
  provider live atau akses bucket aktual. Tidak ada perubahan source API,
  migration, index Git maupun flag operasional oleh reviewer.
- Rehearsal compatibility artifact dan policy bucket/CDN tidak diulang.
  Batas rollout pada checkpoint tetap berlaku: seluruh reader/writer dan target
  rollback harus kompatibel sebelum perubahan konfigurasi/logo dibuka; hasil
  lokal ini bukan persetujuan aktivasi production.

## Hasil review independen — penghapusan feature flag remittance

- Ketujuh gate remittance tidak lagi dibaca runtime. Guard izin, ownership,
  state, deadline, expectedVersion, locking, dan idempotency tetap diperiksa.
  Cancel CRM tanpa key tetap khusus `PENDING_REVIEW`; jalur lain menggunakan
  key. Provider legacy `[]`, snapshot historis, serta replay tetap didukung.
- Reviewer mengulang full API suite pada PostgreSQL 17 disposable baru:
  **477 tes / 25 file lulus**, termasuk flag lama tidak disetel atau `false`,
  QR privat, alur sampai payout, replacement, refund, dan audit OpenAPI.
  Lint tanpa warning, build, type-check, dan diff staged/unstaged lulus.
  Prisma validate, seluruh 38 migration, status, serta schema diff lulus
  tanpa drift; perubahan ini tidak menambah atau mengubah migration.
- Tidak ditemukan revisi implementasi. Pengujian memakai environment sintetis,
  fake storage, dan provider live nonaktif. Database disposable dibersihkan;
  `.env`, index Git, source API, serta sistem operasional tidak diubah reviewer.
  Artifact rollback dan policy bucket aktual belum diverifikasi; hasil ini
  merupakan review lokal, bukan persetujuan rilis production.

## Hasil review independen — approval memakai estimasi tersimpan

- Pemilihan `confirmedRate ?? estimatedRate`, penyimpanan kurs final pada
  Request/Bill, audit sumber kurs, serta transaksi approval diperiksa tanpa
  temuan revisi. Validasi penerima, permission, status, versi, dan lock tetap ada.
- Full API suite diulang pada PostgreSQL 17 disposable: **480 tes / 25 file
  lulus**, termasuk kurs global berubah/kedaluwarsa/tidak tersedia, prioritas
  koreksi CS, concurrency, dan rollback kurs fallback saat audit gagal.
  Lint, build, type-check, diff staged/unstaged, Prisma validate, penerapan
  seluruh 38 migration, status dan schema diff lulus tanpa drift.
- Recap dan handoff sesuai kontrak baru. OpenAPI dari build kandidat diperiksa:
  body approve hanya mewajibkan `expectedVersion`; deskripsi menjelaskan PATCH
  opsional, prioritas kurs koreksi, dan tidak ada lookup/cek expiry quote.
  Endpoint lokal port 3001 tidak terjangkau saat review; kesesuaian proses API
  yang dipakai integrator perlu dipastikan setelah menjalankan build terbaru.
- Environment sintetis, fake storage dan provider live nonaktif digunakan;
  resource disposable dibersihkan. Source API, `.env`, migration dan index Git
  tidak diubah reviewer. Verifikasi artifact production/bucket tetap terpisah.

## Hasil review independen — logo provider pada detail Request

- GET detail customer dan CRM melengkapi objek existing
  `data.recipientData.provider`. Identitas berasal dari snapshot Request,
  dengan fallback ke snapshot Bill yang ditampilkan; logo memakai master
  terbaru dengan ID yang sama, termasuk provider nonaktif. Logo/master kosong
  menghasilkan `logoUrl: null`; identitas legacy yang tidak tersedia tetap null.
- Mapper URL publik existing digunakan tanpa mengekspos storage key. Snapshot
  tersimpan, respons mutasi/replay, Bill, harga, status dan availableActions
  tidak diubah. Ownership diperiksa sebelum lookup master tambahan.
- Reviewer mengulang full API suite pada PostgreSQL 17 disposable:
  **482 tes / 25 file lulus**. Lint, build, type-check, diff staged/unstaged,
  Prisma validate, seluruh 38 migration, status dan schema diff juga lulus.
  Schema OpenAPI hasil build dan handoff sesuai lokasi field dan nullability
  respons GET; QR/bukti tetap memakai akses privat.
- Tidak ditemukan revisi. Environment sintetis, fixture/fake storage, dan
  provider live nonaktif digunakan; resource disposable dibersihkan. Tidak ada
  perubahan source API, `.env`, migration atau index Git oleh reviewer.
  Policy CDN/bucket aktual dan artifact production tidak diuji pada review ini.

## Hasil review independen — WAITING_PAYMENT_REVIEW

- Mapper dan filter customer/CRM sesuai prioritas: CANCELLED, SUCCESS, Bill PAID
  sebagai PROCESSING, lalu bukti pending pada Bill belum lunas sebagai
  WAITING_PAYMENT_REVIEW. Bukti pending tepat waktu tetap menunggu review setelah
  deadline; Payment historis tidak menentukan status Bill aktif. Recreate tetap
  tersedia pada tahap yang sebelumnya PROCESSING karena bukti pending.
- Full API suite diulang pada PostgreSQL 17 disposable dengan environment
  sintetis, fake storage dan provider live nonaktif: **485 tes / 25 file lulus**.
  Termasuk pagination/filter gabungan, ownership, replacement, top-up, PAID
  dengan pending tambahan, histori, replay immutable, serta enum OpenAPI.
- Lint, build, type-check, diff staged/unstaged dan tautan dokumentasi lulus.
  Prisma validate, seluruh 38 migration, status dan schema diff lulus tanpa
  drift. Tidak ada migration baru. Handoff dan diagram mengikuti status baru.
- Tidak ditemukan revisi. Resource disposable dibersihkan; reviewer tidak
  mengubah source API, `.env`, migration, atau index Git. Client mobile perlu
  mengenali enum baru; hasil lokal ini bukan verifikasi artifact production.

## Fase 1 — Master provider

**Scope:** satu master service global, belum membuat transaksi.

- Tambahkan `RemittanceProvider` dengan code/name/category/isActive/sortOrder dan
  timestamp sesuai recap. Seed enam provider secara idempotent, semuanya aktif.
- Customer authenticated membaca provider aktif. CRM_ACCESS dapat membaca semua,
  menambah, dan mengubah provider sesuai kontrak. Tidak menambah role enum baru.
- Pada Fase 1 awal, logo masih dipetakan aplikasi berdasarkan code. Checkpoint
  konfigurasi provider menambahkan uploader CRM tanpa integrasi UI.
- Dokumentasikan route, format response, sorting, dan error.

**Test:** daftar enam provider dan sorting; code duplikat; kategori/input invalid;
provider nonaktif tidak muncul dalam pilihan customer; guard CRM dan auth.

**Checkpoint:** tunjukkan contoh list customer/CRM, nonaktifkan satu provider lalu
aktifkan kembali, bukti checks, serta migration. Belum ada Service/Request/Bill.

### Hasil implementasi Fase 1 — 28 Desember 2026

- `GET /remittance/providers` memakai Bearer token customer dan hanya mengembalikan
  provider aktif. `GET /crm/remittance/providers` memakai `CRM_ACCESS` dan juga
  mengembalikan provider nonaktif. Keduanya mengembalikan array `data` tanpa
  pagination, dengan urutan `sortOrder ASC, code ASC`.
- `POST /crm/remittance/providers` (`201`) menerima `code`, `name`, dan `category`,
  dengan default create `isActive: true` dan `sortOrder: 0`. `PATCH
  /crm/remittance/providers/:id` (`200`) menerima perubahan parsial `name`,
  `category`, `isActive`, dan `sortOrder`; `code` tetap dan tidak boleh dikirim
  pada PATCH. Code berupa slug ASCII huruf kecil/angka dengan pemisah `-`, maksimal
  64 karakter; nama di-trim dan maksimal 180 karakter; sortOrder integer 0 hingga
  2.147.483.647. Status gagal mengikuti envelope existing: `400` input/UUID
  invalid, `401` tanpa auth, `403` tanpa akses, `404` ID tidak ditemukan, dan
  `409` code duplikat. Kontrak tersedia di OpenAPI existing.
- Migration `20261228120000_remittance_provider` menambah enum kategori, tabel,
  dan indeks unik code; `20261228120100_seed_remittance_providers` memasukkan
  `alipay`, `bank-of-china`, `wechat-pay`, `alibaba`, `1688`, `taobao` dengan
  `sortOrder` 10–60. `ON CONFLICT (code) DO NOTHING` mempertahankan seluruh
  pengaturan lama, termasuk status nonaktif. Tidak ada backfill tabel existing.
- PostgreSQL 17.12 disposable: `prisma validate`, `migrate deploy`, `migrate
  status`, dan `migrate diff --exit-code` terhadap schema lulus; tidak ada drift.
  Full API suite lulus (18 file, 353 tes, termasuk 14 tes provider). Lint,
  type-check, build, dan `git diff --check` lulus.
- Rehearsal upgrade terpisah, dengan Prisma Client masing-masing versi: snapshot
  lokal `origin/main` (`40b267557099829601465ac1036ab0922996c78d`) membuat dan
  membaca customer sintetis; kandidat worktree di atas
  `e4c4290173f09d3562e7c7953a818fc0c4bc7deb` membaca akun tersebut, membaca seed,
  serta membuat dan menonaktifkan provider melalui API. Baseline kemudian
  login, membaca akun lama, serta mendaftarkan dan membaca akun baru pada DB
  yang sama tanpa restore. Ketujuh provider dipertahankan; ledger 23 → 26
  (termasuk satu migration auth existing) tanpa perubahan checksum lama.
- Urutan rilis yang diusulkan: migration schema lalu seed, baru API kandidat.
  Endpoint baru tersedia saat API kandidat aktif. Artifact/digest runtime
  production dan SHA kandidat rilis belum terkonfirmasi; rehearsal lokal bukan
  bukti rollback image production. Sebelum rilis, ulangi dengan target nyata,
  konfirmasi backup pramigration, dan sepakati pemulihan yang memperhitungkan
  write setelah backup; jangan restore otomatis.

### Hasil review independen Fase 1

- Source, staged/unstaged diff, DTO, guard, OpenAPI, migration, seed, dan test
  diperiksa terhadap scope Fase 1. Tidak ditemukan masalah yang perlu revisi.
- Lint, type-check, build, Prisma validate, dan git diff check lulus. Migration
  deploy pada PostgreSQL 17 disposable baru berhasil; full integration/API suite
  diulang dan lulus: 18 file, 353 tes, termasuk suite provider 14 tes.
- Test memakai DB tmpfs terpisah, kredensial sintetis, dotenv aplikasi dinonaktifkan,
  dan provider live/scheduler dimatikan. Container review sudah dibersihkan.
- Review ini tidak mengulang rehearsal rollback production; batas bukti target
  runtime/compatibility release pada laporan implementasi tetap berlaku.
- Checkpoint berikutnya hanya Fase 2. Tidak ada perubahan implementasi API oleh
  reviewer dan tidak ada commit/push/deploy.

## Fase 2 — Service/penerima tersimpan

**Prasyarat:** Fase 1 sudah direview.

- Tambahkan `RemittanceService`: customerId/providerId/accountIdentifier/fullName?
  /phone dan timestamp. Customer bisa list, tambah, dan edit data sendiri.
- Form/API memilih provider; dua penerima Alipay boleh menjadi dua service milik
  customer yang sama. Nama boleh kosong saat disimpan; akun dan telepon diperlukan.
- Service memakai provider yang tersedia. Service lama dengan provider nonaktif
  tetap dapat dibaca dengan penanda nonaktif; kelak tidak dapat dipakai submit baru.
- Jangan menambah lookup akun, field cabang bank wajib, atau Request saat save.

**Test:** simpan dan pilih ulang; dua service provider sama; ownership antar user;
input invalid dan provider tidak tersedia; edit tidak berpindah kepemilikan.

**Checkpoint:** customer A membuat dan membaca service; customer B tidak dapat
mengaksesnya. Menyimpan service belum menghasilkan transaksi remit.

### Hasil implementasi Fase 2 — 28 Desember 2026

- `GET`/`POST /remittance/services` dan `PATCH /remittance/services/:id` hanya
  untuk Bearer token customer. Owner berasal dari token; `customerId` tidak
  diterima di payload/query dan tidak dibuka di respons. PATCH milik orang lain
  dan PATCH ID yang tidak ada mengembalikan `404 NOT_FOUND` yang sama. Respons
  sukses menggunakan envelope existing dan `Cache-Control: no-store`.
- GET (`200`) mengembalikan `data: { items, pagination }` dengan `page` default
  1 (maks. 1.000.000), `limit` default 12 (maks. 100), dan urutan `createdAt DESC,
  id DESC`. Count dan items memakai filter owner yang sama dalam satu snapshot.
  Halaman di luar hasil tidak di-clamp. Setiap item memuat `providerId` dan
  `provider: { id, code, name, category, isActive }` dari master saat dibaca.
- POST (`201`) membutuhkan `providerId`, `accountIdentifier` dan `phone`. PATCH
  (`200`) mempertahankan field yang tidak dikirim; `fullName: null` atau string
  kosong setelah trim mengosongkan nama. Batas setelah trim: akun 128, nama 180,
  telepon 40 karakter. Akun boleh alfanumerik; nol di depan dan karakter interior
  nonkontrol dipertahankan. Tidak ada lookup atau format khusus provider.
- Create dan perubahan `providerId` memerlukan provider aktif. Referensi tidak
  ada atau nonaktif mengembalikan `400 VALIDATION_ERROR` dengan field
  `providerId` masing-masing `INVALID_REFERENCE` atau `PROVIDER_INACTIVE`.
  Provider lama yang nonaktif tetap terlihat dan detail penerima masih dapat
  diedit, termasuk jika client mengirim ID provider yang sama. Operasi perubahan
  tujuan mengunci status provider selama penulisan. Kontrak dan error tersedia
  di OpenAPI existing.
- Migration additive `20261228120200_remittance_service` menambah satu tabel,
  FK ke `User` (`ON DELETE CASCADE` untuk data penerima tersimpan) dan
  `RemittanceProvider` (`ON DELETE RESTRICT`), serta indeks list owner dan FK
  provider. Tidak ada backfill atau unique constraint pasangan customer/provider.
  Migration Fase 1 tetap. Tidak ada Request atau tabel transaksi baru.
- PostgreSQL 17.12 disposable: Prisma `validate`, `generate`, `migrate deploy`,
  `migrate status`, dan pemeriksaan drift schema lulus. Full API suite lulus
  (362 tes, 19 file); run terfokus setelah perapian tes lulus (9 tes service dan
  14 tes provider). Lint, type-check, build, dan `git diff --check` lulus.
- Rehearsal lokal upgrade tanpa restore menggunakan client masing-masing versi:
  snapshot Fase 1 dari index di atas `e4c4290173f09d3562e7c7953a818fc0c4bc7deb`
  (ledger 26 → 27) dan snapshot `origin/main`
  `40b267557099829601465ac1036ab0922996c78d` (23 → 27). Kandidat membuat,
  mengedit, dan membaca kembali penerima milik akun lama. API baseline kembali
  membaca dan membuat akun; baseline Fase 1 juga membaca dan menonaktifkan
  provider yang dirujuk. Penerima, identitas DB, dan checksum lama dipertahankan;
  kandidat membaca perubahan `isActive` setelah baseline Fase 1 menulisnya.
- Urutan rilis: migration provider/seed bila belum terpasang, migration service,
  lalu API kandidat untuk membuka penulisan. FK baru tidak memerlukan backfill
  tabel lama, tetapi mengambil lock DDL singkat pada tabel referensi. Rehearsal
  lokal bukan bukti atas artifact production aktif: konfirmasi digest/SHA
  runtime dan SHA kandidat rilis, ulangi rehearsal, serta sepakati backup dan
  pemulihan yang memperhitungkan write setelah backup sebelum promosi.

### Hasil review independen Fase 2

- Source, DTO, ownership, response/query, provider nonaktif, migration, OpenAPI,
  serta sembilan test service diperiksa. Tidak ditemukan masalah yang membutuhkan
  revisi implementasi. Staging Fase 1 dipertahankan tanpa perubahan.
- Reviewer menjalankan ulang lint, type-check, build, Prisma validate, dan checks
  diff staged/unstaged; semuanya lulus. Seluruh 27 migration berhasil diterapkan
  pada PostgreSQL 17 disposable baru dengan kredensial sintetis.
- Pengulangan full API suite oleh reviewer tidak dieksekusi: automatic approval
  review gagal karena batas penggunaan. Ini kegagalan approval/tool, bukan test
  failure atau penilaian bahwa perintah tidak aman. Klaim 362 tes/19 file lulus
  tetap berasal dari laporan agent implementasi, belum diverifikasi ulang reviewer.
- Container DB disposable reviewer sudah dihapus. Tidak ada database operasional,
  perubahan source API, staging baru, commit, push, atau deploy oleh reviewer.
- Sebelum mengubah source Fase 3, ulang suite service dan regresi provider pada DB
  disposable. Jika gagal, selesaikan regresi Fase 2 dan berhenti untuk review;
  jika lulus, lanjut Fase 3 saja. Bukti rollback production tetap prasyarat rilis
  terpisah, bukan hasil yang telah dikonfirmasi oleh review ini.
- Pada 29 Desember 2026, sebelum source Fase 3 diubah, run terfokus pada
  PostgreSQL 17.12 disposable baru dengan 27 migration lulus: 9 tes penerima
  tersimpan dan 14 tes provider. Tidak ditemukan regresi penghalang Fase 3.

## Fase 3 — Estimasi dan Request awal

**Prasyarat:** Fase 2 sudah direview.

- Tambahkan `RemittanceRequest`, `RemittanceActivityLog`, dan pencatatan teknis
  `RemittanceIdempotency`. Belum membuat model Bill atau Payment.
- Reuse `GET /rmb-rate` tanpa mengubah kontrak web existing. Implementasikan input
  IDR/CNY, CNY dua desimal, admin 50, dan pembulatan total IDR menggunakan Decimal.
- Create Request hanya saat submit, dengan serviceId + inputCurrency/inputAmount
  + snapshotVersion + Idempotency-Key. BE menghitung dan menyimpan estimasi awal,
  salinan penerima, reference unik, PENDING_REVIEW, serta log input awal.
- Quote stale/unavailable memberi respons yang jelas; tidak diam-diam mengganti
  angka yang dilihat customer. Replay key sukses tetap mengembalikan hasil lama.
- Tambahkan list/detail customer sendiri dan list/detail CRM yang diperlukan untuk
  memeriksa antrean; filter dan pagination mengikuti pedoman repository.

**Test:** IDR/CNY dan rounding; quote stale/unavailable; provider nonaktif ditolak;
ownership; replay dan request bersamaan hanya satu transaksi; key sama isi berbeda
409; tidak ada Bill atau rekening perusahaan saat submit.

**Checkpoint:** satu submit menghasilkan satu reference dan antrean CS, response
PENDING_REVIEW beserta estimasi. Tunjukkan replay, konflik key, dan contoh rounding.

### Hasil implementasi Fase 3 — 29 Desember 2026

- `POST /remittance/requests` (`201`) hanya menerima `serviceId`,
  `inputCurrency`, `inputAmount`, dan `snapshotVersion`, dengan Bearer customer
  dan header `Idempotency-Key` wajib. Customer tidak mengirim owner, provider,
  status, kurs final, atau total. Service asing/hilang memakai error yang sama;
  provider nonaktif tidak dapat dipakai untuk submit baru. Nama boleh `null`.
- `GET /rmb-rate` tetap menjadi sumber estimasi (metadata CNH tetap). Submit
  memakai quote tersimpan dari service yang sama, tanpa fetch live. Versi berbeda
  saat quote valid memberi `409 REMITTANCE_ESTIMATE_CHANGED`; tidak ada quote
  atau quote kedaluwarsa memberi `503 RMB_RATE_UNAVAILABLE`/`RMB_RATE_EXPIRED`.
- IDR input rupiah bulat sebelum admin; CNY input maksimal dua desimal. Decimal
  presisi 50: IDR `1` pada rate `200.00` menjadi CNY `0.01`, lalu total IDR
  `10002`; CNY `0.05` pada rate `10.00` memberi total IDR `501`. Nominal nol,
  hasil yang dibulatkan ke nol, presisi invalid, dan overflow ditolak sebelum
  insert. Nilai finansial direspons sebagai string.
- Request, audit `REQUEST_CREATED` (input asli + estimasi + snapshot penerima),
  dan record idempotency dibuat atomik. Lock transaksi PostgreSQL dan indeks
  unik mengamankan scope customer/operasi/key. Key case-sensitive, 1–128 karakter
  `[A-Za-z0-9._~-]`. Retry yang berhasil mengembalikan `201` dan `data` awal,
  dengan `request_id` HTTP baru, tanpa cek ulang live state. Isi yang berbeda
  memberi `409 REMITTANCE_IDEMPOTENCY_CONFLICT`; representasi string nominal
  termasuk dalam fingerprint (`1.0` berbeda dari `1.00`).
- GET list/detail customer dan CRM memakai `no-store` dan envelope existing.
  List mengembalikan kartu tanpa data rekening, urutan `createdAt DESC, id DESC`,
  dan `data.pagination` (`page` default 1, `limit` default 12/maks. 100). Filter
  status/customerStatus, reference exact, `createdFrom` inklusif dan
  `createdBefore` eksklusif (UTC) digabung dengan AND. CRM juga dapat filter
  `customerId` dan `providerId`; timeline penuh hanya di detail CRM. ID Request
  asing dan tidak ada sama-sama `404` untuk customer.
- Migration additive `20261229120000_remittance_request` menambah tiga tabel,
  enum awal `PENDING_REVIEW`, indeks, FK, dan check nominal/rate. Service asal
  dapat menjadi `null` jika kelak dihapus; snapshot tetap utuh. Tidak mengubah
  migration Fase 1/2, provider/service saat submit, atau membuat Bill/Payment.
- PostgreSQL 17.12 disposable: `prisma validate`, `generate`, `migrate deploy`,
  `migrate status`, dan diff schema lulus. Full API suite **371 tes / 20 file**
  lulus, termasuk 9 tes Request, regresi provider/service, dan kurs/scheduler RMB.
  Lint, type-check, build, dan `git diff --check` lulus. Enam submit bersamaan
  menghasilkan satu Request, satu aktivitas, dan satu record idempotency.
  Gagal pada insert terakhir membatalkan ketiga write dan key dapat dipakai ulang.
- Rehearsal lokal memakai snapshot index Fase 2 di atas `e4c4290`, dengan
  Prisma Client terpisah. Baseline membuat service sintetis, kandidat membuat
  Request dari service itu, baseline membaca/mengedit dan menambah service setelah
  upgrade. Ketiga row baru tetap identik pada DB yang sama tanpa restore; ledger
  27 → 28 dengan checksum lama utuh. Tidak ada fetch provider live.
- Urutan rilis: pasang migration prasyarat bila perlu, lalu migration Fase 3 dan
  API kandidat. FK mengambil lock DDL pada tabel referensi, tanpa backfill tabel
  existing. Baseline lokal bukan artifact production terkonfirmasi; ulangi uji
  dengan SHA/digest runtime dan kandidat rilis, serta konfirmasi backup dan
  rencana pemulihan dengan write pascabackup. Tidak ada aksi Fase 4.

### Hasil review independen Fase 3

- Source, DTO, guard/ownership, snapshot service/provider, perhitungan Decimal,
  pemakaian kurs dalam transaksi, idempotency/replay, migration dan tests diperiksa.
  Tidak ditemukan masalah yang perlu revisi sebelum melanjutkan Fase 4.
- Reviewer mengulang Prisma validate dan seluruh 28 migration pada PostgreSQL 17
  disposable baru. Full API suite lulus: **371 tes, 20 file**, termasuk sembilan
  tes Request serta regresi provider/service/kurs/scheduler.
- Lint, type-check, build, staged/unstaged diff check lulus. Tidak ada perubahan
  source API atau index Git oleh reviewer; perubahan deployment lain dipertahankan.
- Uji memakai kredensial sintetis, dotenv aplikasi dinonaktifkan, dan scheduler/
  provider live nonaktif. Tidak menyentuh database operasional. Rehearsal rollback
  production tidak diulang; batas target artifact pada laporan implementasi berlaku.
- Checkpoint berikutnya Fase 4 saja: review CS dan Bill, tanpa pembayaran/payout.

## Fase 4 — Review CS dan penerbitan Bill

**Prasyarat:** Fase 3 sudah direview.

- Tambahkan `RemittanceBill`, nomor Bill, snapshot penerima/harga, waktu penerbitan,
  deadline awal 24 jam, dan constraint satu payable Bill aktif pada satu Request.
- Simpan Perubahan mengoreksi data kerja tanpa membuat Bill. Koreksi tujuan juga
  memperbarui service tersimpan asal secara atomik; Request lain tidak berubah.
- Approve memvalidasi data lengkap/kurs dan expectedVersion, lalu atomik membuat
  Bill, mengubah Request APPROVED, dan menulis ActivityLog.
- CS dapat membatalkan PENDING_REVIEW yang tidak bisa diproses, dengan alasan wajib.
- Detail customer menampilkan Waiting Payment, harga final, Rates Record issuedAt,
  deadline, dan availableActions. Kurs global baru tidak mengubah Bill.
- Pasang evaluasi deadline awal di service/read dan helper lokal yang kelak dipakai
  submit Payment; expiry awal tidak harus memerlukan scheduler baru.

**Test:** save belum Bill; sinkron service tanpa mengubah transaksi lain; stale
version; data approve tidak lengkap; dua approve bersamaan; rollback kegagalan;
snapshot harga dan 24 jam; cancellation reason; kurs global berubah Bill tetap.

**Checkpoint:** request menjadi Bill final hanya setelah Approve, dan satu contoh
CS menutup request tidak layak. Belum ada penerimaan dana/payout otomatis.

### Hasil implementasi Fase 4 — 29 Desember 2026

- Tiga aksi CRM memakai `CRM_ACCESS`, JSON `expectedVersion` integer, dan
  respons `200` berisi detail CRM. Versi stale menghasilkan
  `409 REMITTANCE_REQUEST_VERSION_CONFLICT`; versi cocok tetapi state bukan
  `PENDING_REVIEW` menghasilkan `409 REMITTANCE_REQUEST_NOT_PENDING`.
- `PATCH /crm/remittance/requests/:id` mengubah data kerja tanpa menerbitkan
  Bill. Koreksi tujuan menyinkronkan hanya field yang dikirim ke service asal
  jika masih dimiliki customer. Preview Decimal half-up memakai admin `50.00`
  dan tersedia di CRM setelah kurs konfirmasi diisi. Estimasi awal tidak ditimpa;
  `REQUEST_CREATED` menyimpan input/estimasi awal, `REQUEST_UPDATED` mencatat
  sebelum/sesudah dan hasil sinkronisasi. Request lain tetap memakai snapshotnya.
- `POST /crm/remittance/requests/:id/approve` memvalidasi kelengkapan dan nominal,
  lalu membuat Bill, mengubah state/version, serta menulis `REQUEST_APPROVED`
  atomik. Provider nonaktif tidak menghambat review Request lama. Bill menyalin
  `recipientData` ke `recipientSnapshot` tanpa meratakan bentuknya:
  `{ provider: { id, code, name, category }, fullName, accountIdentifier, phone }`.
  Bill menyimpan kurs final dan nominal; Rates Record memakai `issuedAt`.
- `POST /crm/remittance/requests/:id/cancel` menutup Request pending tanpa Bill,
  menyimpan aktor, waktu, alasan yang telah di-trim (1–500 karakter), dan
  `REQUEST_CANCELLED`. Customer melihat alasan dan waktu, bukan aktor/timeline.
- Read list/detail menampilkan status Request terpisah dari `customerStatus`.
  Untuk Bill awal, `now < expiresAt` berarti `WAITING_PAYMENT`, dan
  `now >= expiresAt` berarti `EXPIRED`, dengan Request tetap `APPROVED`.
  List memakai waktu yang sama untuk hasil, filter, dan count. Helper lokal
  mengevaluasi Bill awal; expiry efektif tidak menulis status ke DB atau
  menjalankan scheduler. `availableActions` customer kosong karena belum ada
  mutasi customer Fase 4. Replay submit tetap mengembalikan data POST awal.
- Migration `20261229130000_remittance_bill` menambah kolom nullable dan enum
  Request, serta tabel Bill dengan FK/check harga/deadline. Fase 4 hanya dapat
  menerbitkan satu Bill per Request (`UNIQUE requestId`); saat reissue diterapkan,
  constraint ini harus diganti dengan aturan unik untuk Bill payable dan
  riwayat Bill. Tidak ada backfill data existing, tetapi `ALTER TABLE`, indeks,
  dan validasi constraint mengambil lock; ukur biaya pada rehearsal rilis.
- PostgreSQL 17.12 disposable: Prisma `validate`, `generate`, `migrate deploy`,
  `migrate status` dan schema diff lulus. Full API suite lulus **378 tes / 20 file**
  (16 Request, termasuk dua CRM approve → `200`/`409` dan hanya satu Bill,
  rollback tulis aktivitas, snapshot, serta batas expiry −1/0/+1 ms). Lint tanpa
  warning, type-check, build dan whitespace checks lulus. Provider live nonaktif.

### Compatibility dan aktivasi Fase 4

Rehearsal memakai snapshot index Fase 3 di atas `e4c4290` dengan Prisma Client
sendiri dan kandidat worktree Fase 4. Keduanya **bukan artifact production yang
terkonfirmasi**. Di DB yang sama tanpa restore, ledger naik 28 → 29 tanpa
mengubah checksum lama. Sebelum aktivasi, baseline membaca Request pending yang
dibuat kandidat dan masih bisa submit. Setelah kandidat menyimpan `APPROVED`
dan `CANCELLED`, baseline mengembalikan HTTP 500 untuk kedua detail dan list
campuran. Baca detail pending, submit baru, dan update service masih berhasil
pada baseline, tetapi itu tidak membuatnya target rollback yang aman. Kandidat
dengan flag kembali off membaca semua state dan me-replay submit lama tanpa
mengubah Request/Bill yang sudah tersimpan.

1. Untuk rilis kelak, identifikasi SHA/digest runtime aktual dan kandidat, lalu
   ulangi rehearsal pada DB disposable. Terapkan migration, lalu sebarkan reader
   kompatibel dengan `REMITTANCE_REVIEW_ENABLED=false` atau unset (default).
   Ketiga aksi review mengembalikan `503 REMITTANCE_REVIEW_DISABLED` saat off.
2. Aktifkan (`REMITTANCE_REVIEW_ENABLED=true`) hanya setelah semua reader dan
   target rollback memahami status baru dan bentuk detail/list. Jangan aktifkan
   saat image Fase 3 masih menjadi target rollback. Uji juga konsumen API rilis.
3. Jika ada masalah setelah aktivasi, hentikan aksi baru dengan flag off dan
   tetap gunakan reader kompatibel atau lakukan perbaikan maju. Mematikan flag
   tidak menghapus status yang sudah ditulis. Jangan otomatis rollback ke image
   Fase 3 atau restore backup; pemulihan data membutuhkan keputusan operator
   dan pertimbangan penulisan setelah backup. Tidak ada deploy pada checkpoint ini.

### Hasil review independen Fase 4

- Source, DTO/guard, sinkron service asal, version/lock review, snapshot harga dan
  penerima, cancellation, expiry/filter, migration, flag aktivasi dan test diperiksa.
  Tidak ditemukan masalah yang membutuhkan revisi sebelum Fase 5.
- Reviewer mengulang Prisma validate dan seluruh 29 migration pada PostgreSQL 17
  disposable. Full API suite lulus: **378 tes / 20 file**, termasuk 16 tes Request.
  Lint, type-check, build dan checks diff staged/unstaged juga lulus.
- Uji memakai kredensial sintetis, dotenv aplikasi/provider live/scheduler nonaktif.
  Container disposable sudah dibersihkan. Tidak mengubah source API, index Git,
  pekerjaan deployment, atau DB operasional.
- Batas compatibility tetap berlaku: review ini tidak mengulang rehearsal artifact
  production. REMITTANCE_REVIEW_ENABLED tetap off secara default; jangan memakai
  image Fase 3 sebagai rollback setelah state APPROVED/CANCELLED sudah tersimpan.
- Checkpoint berikutnya hanya Fase 5, master rekening perusahaan; tidak menambahkan
  Payment, submit bukti, payout atau UI melalui fase tersebut.

## Fase 5 — Rekening perusahaan

**Prasyarat:** Fase 4 sudah direview.

- Tambahkan `PaymentBankAccount` dan endpoint list/tambah/edit CRM_ACCESS.
- Customer dapat membaca daftar rekening aktif dan detail bank/nomor/pemilik.
- Boleh banyak rekening aktif bersamaan; tidak ada singleton/default aktif paksa.
- Jangan seed rekening contoh sebagai rekening production. Tidak membuat Payment
  saat memilih rekening dan tidak menambah rekening perusahaan pada Request.

**Test:** beberapa rekening aktif muncul sekaligus; nonaktif tidak di pilihan baru;
input rekening string dan required fields; guard pengelolaan CRM.

**Checkpoint:** dua rekening aktif dapat dipilih. UI mobile belum diintegrasikan;
contoh API cukup untuk memeriksa pilihan rekening dan hak akses.

### Hasil implementasi Fase 5 — 29 Desember 2026

- `GET /remittance/payment-bank-accounts` hanya untuk Bearer customer dan hanya
  memuat rekening aktif. `GET /crm/remittance/payment-bank-accounts` memerlukan
  `CRM_ACCESS` dan memuat aktif maupun nonaktif. Keduanya `200`, `no-store`,
  dan mengembalikan array `data` tanpa pagination (kosong: `[]`). Urutan:
  `bankName ASC` menurut kolasi database, lalu `createdAt ASC, id ASC`.
- CRM membuat rekening (`POST` collection, `201`) dan mengedit sebagian
  (`PATCH /:id`, `200`). Tiga string wajib saat create di-trim dan tidak boleh
  kosong atau memuat karakter kontrol setelah trim: `bankName` maks. 120,
  `accountNumber` 64, `accountHolderName` 180. Nomor rekening tidak dikonversi
  menjadi angka; nol di depan dan karakter interior yang valid dipertahankan.
  Tidak ada format khusus bank. `isActive` harus boolean bila dikirim, default
  `true` saat create. PATCH mempertahankan field yang tidak dikirim. Payload
  invalid, `null`, field asing, dan UUID invalid → `400`; tanpa auth → `401`;
  tanpa izin → `403`; ID valid tapi tidak ada → `404`. OpenAPI memakai envelope
  dan security existing.
- Migration `20261229140000_payment_bank_account` hanya menambah tabel mandiri
  dengan UUID, detail bank, status aktif, dan timestamp. Tidak ada seed, FK ke
  transaksi, singleton, default account, unique nama bank, atau route DELETE.
  Flag `REMITTANCE_REVIEW_ENABLED` tetap unchanged dan tidak mengontrol master.
  Kedua GET diuji tidak mengubah Request/Bill/ActivityLog; schema tidak memuat
  Payment. Tidak ada perubahan harga, snapshot, approval, atau deadline Bill.
- PostgreSQL 17.12 disposable dengan kredensial sintetis dan provider live
  nonaktif: Prisma `validate`, `generate`, `migrate deploy`, `migrate status`,
  dan diff schema tanpa drift lulus. Full API suite **383 tes / 21 file** lulus,
  termasuk 5 tes master rekening dan regresi Request/Bill, service, provider,
  kurs dan scheduler RMB. Lint tanpa warning, type-check, build, dan whitespace
  checks lulus.
- Rehearsal memakai snapshot lokal Fase 4 (index + worktree di atas `e4c4290`)
  dan Prisma Client terpisah. Baseline menerbitkan Bill sebelum upgrade;
  kandidat membaca Bill dan menambah dua rekening aktif pada bank yang sama.
  Baseline kemudian membaca Bill, submit dan cancel Request baru, serta update
  service pada DB yang sama tanpa restore. Kandidat membaca penulisan baseline;
  Bill dan kedua rekening tetap identik, ledger 29 → 30 dan checksum lama utuh.
- Urutan rilis kelak: migration lalu API kandidat; tidak ada backfill tabel
  existing atau perubahan enum. Rollback ke reader Fase 4 yang kompatibel
  menghilangkan endpoint baru, bukan menghapus data master. Snapshot lokal
  bukan artifact production yang terkonfirmasi: verifikasi SHA/digest dan
  ulangi rehearsal dengan runtime aktual sebelum rilis. Batas rollback Fase 4
  terhadap Fase 3 tetap berlaku; tidak melakukan restore otomatis atau deploy.

### Hasil review independen Fase 5

- Source master rekening, migration/schema, guard customer/CRM, DTO/PATCH parsial,
  daftar aktif/nonaktif, sorting, OpenAPI dan test diperiksa. Tidak ditemukan
  masalah yang membutuhkan revisi sebelum Fase 6.
- Reviewer menjalankan ulang lint, type-check, build, Prisma validate, checks diff
  staged/unstaged dan seluruh 30 migration pada PostgreSQL 17 disposable baru.
  Full API suite lulus: **383 tes / 21 file**, termasuk 5 tes rekening dan regresi
  remittance fase sebelumnya. Banyak rekening aktif tidak dibatasi ke satu bank.
- Uji memakai kredensial sintetis, tanpa dotenv operasional atau provider live.
  Tidak ada perubahan source API atau index Git oleh reviewer. Batas rehearsal
  artifact production dan rollback Fase 4 ke Fase 3 tetap berlaku.
- Fase 6 hanya penerimaan bukti privat/Payment PENDING_REVIEW; verifikasi dana tetap
  Fase 7. Storage existing SpacesStorage.put memakai ACL public-read, sehingga
  tidak boleh langsung dipakai untuk bukti privat atau diubah hingga merusak media
  artikel. Pilih boundary privat dan dokumentasikan konfigurasi/aksesnya.

## Fase 6 — Submit bukti pembayaran privat

**Prasyarat:** Fase 5 sudah direview.

- Tambahkan `RemittancePayment`, `RemittancePaymentProof`, dan storage bukti privat
  dengan metadata/otorisasi, menggunakan boundary storage existing bila sesuai.
- Submit satu transfer membuat Payment PENDING_REVIEW, snapshot rekening perusahaan,
  dan 1–5 bukti. Validate Bill aktif dan deadline pada waktu submit diterima BE.
- JPG/JPEG, PNG, WebP; maksimum 5 MB/file; validasi isi dan jumlah, bukan ekstensi.
- Idempotency dan cleanup storage/DB wajib dari awal agar retry submit tidak
  menciptakan dua Payment atau menghilangkan bukti sebelumnya.
- Read dokumen privat hanya pemilik transaksi/CRM. Customer melihat Processing;
  mengunggah bukti tidak menjadikan Bill PAID. File artikel tetap tidak dipakai
  sebagai public URL bukti.

**Test:** submit pertama dan replay/concurrent; invalid file/type/count/size;
unauthorized file access; Bill belum approve/expired; storage/DB gagal; membuka
form/list rekening tidak menghasilkan Payment; Bill tidak lunas hanya karena upload.

**Checkpoint:** satu transfer masuk memiliki bukti privat dan status menunggu CS.
Belum ada pengakuan dana terverifikasi atau payout pada fase ini.

### Kontrak API Fase 6

```sh
curl -H "Authorization: Bearer $TOKEN" -H "Idempotency-Key: $TRANSFER_KEY" \
  -F "paymentBankAccountId=$ACCOUNT_ID" \
  -F 'proofs=@transfer.jpg;type=image/jpeg' \
  -F 'proofs=@tambahan.png;type=image/png' \
  "$API/remittance/bills/$BILL_ID/payments"

curl -H "Authorization: Bearer $TOKEN" \
  "$API/remittance/requests/$REQUEST_ID/documents"
curl -H "Authorization: Bearer $TOKEN" -o bukti.jpg \
  "$API/remittance/documents/payment-proof/$PROOF_ID/content"
```

- POST hanya customer pemilik. Satu field teks `paymentBankAccountId` dan 1–5
  part file bernama `proofs`. JPEG, PNG dan WebP nonanimasi, maksimum 5.242.880
  byte/file; media diperiksa berdasarkan format/decode, bukan nama file.
- `201` mengembalikan Payment `PENDING_REVIEW`, snapshot rekening dari server,
  `receivedAt`, dan metadata bukti. Deadline eksklusif: seluruh multipart harus
  selesai diterima server **sebelum** `expiresAt`. Decode, upload storage dan
  finalisasi setelah deadline tidak menggugurkan waktu penerimaan yang sah.
  Bukti pending pada Bill belum lunas membuat `customerStatus=WAITING_PAYMENT_REVIEW`
  pada detail/list/filter customer dan CRM. Request tetap `APPROVED`, Bill tetap `AWAITING_PAYMENT`
  selama review; ini bukan izin untuk submit transfer baru setelah deadline.
- Pakai key yang sama untuk retry transfer yang sama, dan key baru hanya untuk
  transfer nyata yang berbeda. Scope: actor + operasi submit + Bill. Fingerprint
  mencakup UUID rekening yang dinormalisasi dan SHA-256 byte setiap file menurut
  urutan part `proofs`; bukan filename, MIME header atau multipart boundary.
  Replay sama mengembalikan `data` 201 yang tersimpan (request ID HTTP baru),
  bahkan jika deadline lewat, rekening berubah/nonaktif, atau submit dimatikan.
  Payload berbeda untuk key yang sama menghasilkan `409`.
- GET daftar (`uploadedAt ASC, id ASC`) dan konten hanya untuk owner/CRM_ACCESS,
  dengan `no-store`. Konten adalah attachment raw dengan nama generik dan
  `nosniff`. Tidak ada URL bucket, object key, atau filename asli di response.
  Daftar ini hanya bukti masuk, bukan payout/refund.

### Storage, finalisasi, dan pemulihan

- Konfigurasi bucket terpisah di bawah adalah catatan historis Fase 6;
  lihat [konfigurasi storage saat ini](02-api-handoff.md#storage-privat)
  untuk penggunaan `SPACES_*` bersama dan syarat transisi.
- Gunakan bucket **terpisah dan privat**, tanpa kebijakan/ACL baca publik dan
  tanpa CDN. Set `REMITTANCE_PROOF_STORAGE_REGION`, `..._ENDPOINT` (HTTPS),
  `..._BUCKET`, `..._ACCESS_KEY_ID` dan `..._SECRET_ACCESS_KEY` (lihat `.env.example`).
  Beri credential khusus dengan akses Put/Get/Delete yang dibatasi ke bucket/key
  bukti. Adapter tidak mengirim ACL publik atau menghasilkan URL publik. Jangan
  memakai bucket media, dan jangan mengandalkan prefix sebagai kontrol akses.
- Guard dan preflight ownership/state berjalan sebelum parser multipart. Setelah
  validasi, file ditulis memakai key acak per percobaan, di luar transaksi DB.
  Finalisasi mengunci scope idempotency, Request, Bill dan rekening, lalu mengecek
  ulang prasyarat dan menulis Payment, bukti, ActivityLog dan replay record dalam
  satu transaksi. Retry concurrent dapat upload sementara; hanya pemenang
  menyimpan Payment, percobaan yang kalah membuang key miliknya sendiri.
- Kegagalan PUT parsial atau rollback yang diketahui memicu delete best-effort
  untuk semua key yang dicoba. Bila callback selesai tetapi hasil commit tidak
  pasti, API tidak menghapus file. Event `payment_proof_cleanup_failed` dan
  `payment_proof_commit_uncertain` berisi key acak untuk rekonsiliasi, bukan isi
  bukti/payload. Rute Fase 6 mengabaikan body logging meski mode debug aktif.
- Untuk rekonsiliasi manual, pastikan request/transaksi/PUT sudah selesai dan
  cocokkan key pada primary DB dengan `RemittancePaymentProof.storageKey` serta
  record idempotency terkait. Pertahankan semua object yang direferensikan atau
  hasilnya masih tidak pasti; hapus hanya orphan yang sudah dipastikan. Crash
  proses sebelum cleanup bisa meninggalkan orphan tanpa event; audit inventory
  terhadap DB, jangan memasang TTL menyeluruh pada prefix bukti.

### Bukti lokal dan batas rollout — 29 Desember 2026

- **395 tes / 22 file** lulus, termasuk 12 tes bukti dan regresi Fase 1–5.
  Tes API memakai PostgreSQL 17 disposable, storage fake, dan provider live
  nonaktif. Cakupan mencakup exact-limit, ownership/CRM, snapshot, retry race,
  kegagalan PUT/cleanup/DB, commit sukses dengan respons hilang, dan deadline.
  Lint tanpa warning, type-check, build, dan pemeriksaan diff lulus.
- Migration additive `20261229150000_remittance_payment` menambah dua tabel dan
  satu enum baru tanpa seed/backfill. Prisma validate, deploy 31 migration pada
  DB kosong, migrate status, dan diff schema vs DB tanpa drift lulus.
- Rehearsal build lokal Fase 5 (snapshot index di atas `e4c4290`, Prisma Client
  sendiri) → Fase 6 off → Fase 6 on → Fase 5 → Fase 6 off, di DB disposable yang
  sama tanpa restore. Ledger 30 → 31; checksum lama dan Bill tetap utuh. Fase 5
  masih dapat membuat/membatalkan Request dan edit service, tetapi salah membaca
  bukti pending sebagai `WAITING_PAYMENT` dan menolak filter `PROCESSING`. Kembali
  ke Fase 6 dengan submit off memulihkan status/dokumen dan replay setelah expiry.
- Urutan rilis yang disarankan: migration → semua reader kompatibel dengan
  `REMITTANCE_PAYMENT_SUBMIT_ENABLED=false` → pastikan rollback target juga
  membaca `PROCESSING` dan bukti → baru aktifkan submit. Jangan rollback ke
  reader Fase 5 setelah ada Payment. Mematikan submit pada reader Fase 6 tetap
  mengizinkan baca dan replay sukses. Flag `REMITTANCE_REVIEW_ENABLED` tidak
  diubah. Belum ada deployment maupun verifikasi SHA/digest runtime aktual.
- Sebelum rilis, ulangi rehearsal terhadap artifact kandidat/rollback yang
  sebenarnya. Preflight bucket nonoperasional perlu membuktikan anonymous GET
  ditolak dan Put/Get/Delete lewat adapter berhasil tanpa CDN. Tes fake tidak
  membuktikan kebijakan bucket production. Tidak ada restore otomatis.

### Hasil review independen Fase 6

- Source submit/upload, storage privat, guard/ownership dokumen, idempotency file,
  transaction/cleanup, deadline, status/filter, migration, perubahan media/logging
  shared dan test diperiksa. Tidak ditemukan masalah yang perlu revisi sebelum
  melanjutkan Fase 7.
- Reviewer mengulang Prisma validate dan seluruh 31 migration pada PostgreSQL 17
  disposable baru. Full API suite lulus: **395 tes / 22 file**, termasuk 12 tes
  Payment serta regresi remittance, media dan logging. Lint, type-check, build,
  dan checks diff staged/unstaged lulus.
- Uji memakai kredensial sintetis, storage fake, tanpa dotenv operasional atau
  provider live/scheduler. Tidak ada perubahan source API atau staging oleh reviewer.
- Tidak mengulang rehearsal artifact production atau memeriksa policy bucket nyata.
  Syarat aktivasi submit, reader/rollback kompatibel dan preflight bucket privat
  pada bagian sebelumnya tetap berlaku. Pengujian fake bukan bukti policy bucket.
- Checkpoint berikutnya hanya Fase 7: verify/reject CS dan perhitungan dana aktual;
  replacement/reopen lengkap tetap Fase 8, payout/refund belum dikerjakan.

## Fase 7 — Verifikasi dana oleh CS

**Prasyarat:** Fase 6 sudah direview.

- Verifikasi mewajibkan nominal aktual diterima dan expectedVersion/submissionNo;
  Tolak Bukti mewajibkan alasan. Simpan aktor, waktu, dan riwayat review per submit.
- Hitung jumlah VERIFIED secara konsisten; kurang tetap belum lunas, cukup/lebih
  menjadi PAID. Pengulangan aksi tidak menghitung dana dua kali.
- Transfer tambahan nyata memakai Payment baru pada Bill sama; tetap bisa memilih
  rekening perusahaan berbeda. Tampilkan remaining/overpaid dan Needs Action.
- Bill PAID menunggu payout tetap customerStatus PROCESSING. Catat deadline 24 jam
  saat CS mengonfirmasi kekurangan atau menolak bukti; mekanisme replacement/reopen
  lengkap ditambahkan Fase 8. Jangan menampilkan availableActions yang belum ada.

**Test:** nominal/alasan wajib; stale review; partial + top-up; overpayment;
dua CS/repeated verify; hanya VERIFIED masuk hitungan; status Processing saat lunas.

**Checkpoint:** contoh pembayaran kurang lalu dilunasi, serta lebih bayar. Semua
perubahan finansial tetap pada Bill yang sama, belum melakukan payout.

### Kontrak Fase 7

```sh
curl -H "Authorization: Bearer $CRM_TOKEN" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: verify-transfer-01' \
  -d '{"expectedVersion":1,"submissionNo":1,"verifiedAmountIdr":"800"}' \
  "$API/crm/remittance/payments/$PAYMENT_ID/verify"

# Alternatif untuk Payment pending, bukan aksi lanjutan setelah verify.
curl -H "Authorization: Bearer $CRM_TOKEN" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: reject-transfer-01' \
  -d '{"expectedVersion":1,"submissionNo":1,"reason":"Bukti belum cocok"}' \
  "$API/crm/remittance/payments/$PAYMENT_ID/reject"
```

- `CRM_ACCESS` wajib. Verify menerima dana aktual yang dicocokkan dengan mutasi:
  string rupiah bulat positif, maksimum 24 digit, tanpa tanda atau pemisah.
  Alasan reject di-trim, wajib, maksimum 500 karakter, dan terlihat oleh pemilik.
- `200` memuat hasil review, status Bill, window, dan `paymentSummary`. Scope key
  adalah actor + aksi verify/reject + Payment. Payload dinormalisasi sebelum
  fingerprint; replay sukses mengembalikan hasil awal sebelum cek state/flag.
  Beda payload untuk key yang sama, versi/submission stale, atau keputusan baru
  terhadap Payment yang sudah direview menghasilkan `409`.
- Finalisasi mengambil lock Request → Bill → Payment, sesudah lock idempotency.
  Agregasi hanya atas Payment VERIFIED dan menggunakan Decimal. Total di atas
  24 digit ditolak sebelum penulisan. Update Payment/Bill, activity per
  `paymentId` + `submissionNo`, dan hasil idempotency atomik. Review tidak
  mengakses object storage dan tidak mengubah harga, penerima, atau CNY Bill.
- Contoh Bill Rp1.200: verifikasi Rp800 menghasilkan summary
  `{"verifiedTotalIdr":"800","remainingIdr":"400","overpaidIdr":"0"}`.
  Top-up Rp450 yang diverifikasi pada Bill sama memberi total Rp1.250,
  remaining Rp0, overpaid Rp50, dan Bill `PAID`. Bukti pending lainnya masih
  bisa direview; reject setelah lunas tidak menurunkan status atau membuka window.
- Verify kurang membuka `topUpDueAt` selama 24 jam; retry transfer lama tetap
  memakai key lama, transfer tambahan yang benar-benar baru memakai key baru.
  Reject Bill belum lunas mencatat `resubmissionDueAt` 24 jam untuk **bukti
  pengganti** transfer yang sama; tidak memperpanjang hak submit transfer baru.
  Replacement tetap Fase 8. Window tidak mengganti `expiresAt` awal. Deadline
  untuk transfer baru bersifat eksklusif dan `paymentDueAt` null ketika Bill PAID.
- Detail customer/CRM memuat `bill.paymentSummary`, review Payment dan deadline.
  Prioritas APPROVED: PAID → `PROCESSING`; Bill belum lunas dengan bukti pending
  → `WAITING_PAYMENT_REVIEW`; jika tidak dan
  sudah ada Payment → `NEEDS_ACTION` (juga setelah window habis); tanpa Payment
  → `WAITING_PAYMENT` atau `EXPIRED`. Payout belum ada, jadi tidak ada `SUCCESS`.
  Status dokumen dibaca berdasarkan keputusan untuk `paymentId` + `submissionNo`;
  tidak menempelkan status terbaru Payment pada bukti historis.

### Verifikasi dan rollout lokal — 29 Desember 2026

- **403 tes / 22 file** lulus, termasuk 20 tes Payment (12 regresi Fase 6,
  8 review Fase 7). Terbukti: review bersamaan satu dan dua Payment, versi dan
  submission stale, replay, overflow, rollback saat insert audit gagal,
  top-up setelah expiry awal, review setelah lunas, status/filter, dan akses
  privat. Lint tanpa warning, type-check, build dan diff check lulus.
- Migration `20261229160000_remittance_payment_review` menambah nilai enum
  `PAID`, kolom nullable `topUpDueAt`, dan check nominal VERIFIED, tanpa
  backfill. Prisma validate/deploy (32 migration dari DB kosong)/status/diff
  lulus. PostgreSQL disposable, storage fake, tanpa provider live.
- Rehearsal pada DB disposable yang sama: build lokal Fase 6 dengan Prisma
  Client sendiri → migration 31 ke 32 tanpa mengubah checksum lama → Fase 7
  review off → Fase 7 reject dan verify kurang → Fase 6 → Fase 7 top-up/lunas
  → Fase 6 → Fase 7 review off. Fase 6 masih bisa membuat dan membatalkan Request,
  tetapi salah membaca Bill yang sudah direview sebagai `EXPIRED`, menolak
  top-up yang sah (`409`), dan memberi `500` pada replay submit untuk Bill
  PAID. Reader Fase 7 dengan write flag off memulihkan baca/replay tanpa restore.
- Urutan rilis: migration → semua reader dan target rollback kompatibel dengan
  seluruh hasil Fase 7, dengan `REMITTANCE_PAYMENT_REVIEW_ENABLED=false` → baru
  aktifkan review. Setelah ada VERIFIED/REJECTED, jangan rollback ke Fase 6;
  matikan flag review dengan reader kompatibel tetap aktif. Flag Fase 4/6 tidak
  diubah. Runtime SHA/digest aktual dan policy bucket production belum diuji;
  ulangi rehearsal/preflight terhadap artifact aktual sebelum aktivasi.

### Hasil review independen awal Fase 7 — temuan historis, ditutup pada review ulang

- Reviewer mengulang Prisma validate dan seluruh 32 migration pada PostgreSQL 17
  disposable. Full suite existing lulus **403 tes / 22 file**. Lint, type-check,
  build dan checks diff staged/unstaged lulus.
- **P2:** `ensurePayable` pada remittance-payment.service.ts menghitung awal window
  sebagai topUpDueAt terbaru dikurangi 24 jam. Verify kekurangan berikutnya
  memperbarui topUpDueAt, sehingga awal window ikut bergeser. Bukti yang sudah
  diterima sah sebelum perubahan dapat ditolak di finalisasi setelah upload.
- Reproduksi HTTP dengan fake storage dan clock terkontrol, Bill 1.200 IDR:
  dua Payment dibuat sebelum deadline awal; pada expiresAt + 1 detik CS verify
  Payment A 800 IDR, membuka window. Pada +2 detik BE menerima bukti top-up C.
  Selama PUT C, pada +3 detik CS verify Payment B 100 IDR; total masih 900 IDR,
  window diperpanjang. Finalisasi C mengembalikan 409 CONFLICT: Payment proof was
  received outside the payment window, padahal receipt C sah pada window A.
- Test reproduksi tambahan mengharapkan 201, tetapi menerima 409. File spec
  sementara sudah dihapus; test/source existing dan index Git tidak diubah.
  Snippet dan log lokal review tersimpan sementara di /tmp; skenario di atas
  menjadi acuan penambahan regression test permanen oleh agent perbaikan.
- Perbaiki agar perpanjangan deadline tidak secara retroaktif membatalkan receipt
  yang valid. Pertahankan pemeriksaan status/ownership di finalisasi, blok Bill
  PAID, dan jangan justru menerima receipt pada gap ketika belum ada window sah.
  Gunakan eligibility/window server yang konsisten, bukan timestamp dari client.
- Test menggunakan DB disposable, storage fake dan provider live nonaktif. Policy
  bucket/artifact production tidak diverifikasi ulang. Fase 8 belum boleh dimulai
  sebelum perbaikan dan review ulang; hasil 403 tes bukan penerimaan Fase 7.

### Perbaikan race deadline top-up — 29 Desember 2026

- Timestamp receipt tetap diambil dari clock server saat multipart selesai.
  Batas awal dan akhir window diperiksa terhadap snapshot Bill sebelum PUT.
  Finalisasi tidak menghitung ulang kelayakan waktu dengan window yang sudah
  diperpanjang; di bawah lock yang sama, finalisasi tetap mengecek ownership,
  identitas Request, status Bill/Request, flag submit, dan rekening aktif.
- Regression test permanen menjalankan verify B melalui API di dalam fake PUT
  untuk C. Sebelum perbaikan, tes mendapat `409` alih-alih `201`. Setelah
  perbaikan, C tercatat sekali sebagai `PENDING_REVIEW`, replay mengembalikan
  hasil yang sama, dan total VERIFIED tetap Rp900. Receipt pada gap dan tepat
  pada deadline tetap `409`. Jika Bill menjadi `PAID` selama PUT, submit baru
  tetap `409`, file percobaan dibersihkan, dan file lama/replay tetap utuh.
- Full suite setelah build selesai: **406 tes / 22 file**, termasuk 23 tes
  Payment. Lint tanpa warning, type-check, build, dan pemeriksaan diff lulus.
  Tidak ada perubahan schema/migration; Prisma validate, deploy seluruh 32
  migration pada PostgreSQL 17 disposable, migrate status, dan diff tanpa
  drift lulus. Storage fake; provider live nonaktif. Batas rollout/rollback
  tetap berlaku; artifact dan bucket production tidak diverifikasi ulang.

### Hasil review ulang independen Fase 7

- Perbaikan source dan tiga regression test permanen diperiksa. Kelayakan receipt
  dinilai terhadap snapshot sebelum PUT; finalisasi tetap memeriksa state terbaru,
  ownership, flag dan rekening aktif. Temuan P2 race deadline top-up ditutup.
- Reviewer mengulang seluruh **406 tes / 22 file**, termasuk 23 tes Payment,
  pada PostgreSQL 17 disposable baru. Semua lulus, termasuk tiga regresi race/gap/
  Bill PAID. Lint, type-check, build, Prisma validate, seluruh 32 migration, dan
  checks diff staged/unstaged lulus. Perbaikan tidak menambah schema/migration.
- Test memakai storage fake, kredensial sintetis, tanpa dotenv operasional atau
  provider live. Source API/index Git tidak diubah oleh reviewer. Batas bukti
  artifact/rollback serta kebijakan bucket production tetap berlaku.
- Fase 7 diterima untuk checkpoint development. Berikutnya Fase 8 saja, tanpa
  payout/refund atau integrasi UI.

## Fase 8 — Deadline dan perbaikan pembayaran

**Prasyarat:** Fase 7 sudah direview.

- Replacement bukti pada Payment sama, submissionNo baru, bukti lama tetap ada;
  kembali PENDING_REVIEW. CS harus mereview submission yang benar, bukan versi lama.
- Lengkapi 24 jam awal, reject/top-up/reopen, dan penanganan deadline habis.
  Pending review tepat waktu tidak otomatis expired. Gunakan clock terkontrol.
- CS Buka Kembali Upload Bukti mewajibkan alasan dan memberi 24 jam baru pada Bill
  sama; aksi sendiri tidak memverifikasi dana.
- Expired tanpa submit dapat meminta review ulang pada Request sama, kemudian Bill
  baru setelah approve. Bill lama tidak dapat menerima submit seolah masih aktif.
- Customer batal sendiri hanya sebelum membayar dengan konfirmasi belum transfer.
- Provisional: CS dapat mencabut approval sebelum transfer/bukti untuk koreksi dan
  reapprove; Bill lama dibatalkan, Request sama. Begitu ada dana/bukti, blok edit
  Bill langsung dan arahkan penanganan CS, yang dilengkapi di Fase 10.

**Test:** batas waktu tepat pada deadline; submit beradu expiry; pending review
lewat deadline; reject/resubmit same Payment; history file/review; reopen tanpa
auto-verify; expiry/reapproval menghasilkan Bill baru; cancel sebelum bayar dan
blok cancel customer setelah bukti; tidak menggunakan Bill stale.

**Checkpoint:** demo API bukti ditolak -> diganti -> diverifikasi, serta expired
tanpa bukti -> review ulang -> Bill baru. Tidak meminta customer membayar dua kali.

### Kontrak dan checkpoint Fase 8 — 29 Desember 2026

Kelima endpoint baru mewajibkan `Idempotency-Key`. Replay sukses dengan payload
sama mengembalikan hasil asli; payload berbeda pada key yang sama mendapat `409`.
Semua aksi CRM memakai `CRM_ACCESS`. Contoh berikut memakai ID resource dari
detail terbaru dan key baru untuk setiap aksi baru:

| Endpoint | Payload contoh | Hasil |
| --- | --- | --- |
| `POST /remittance/payments/:id/resubmit-proof` | Multipart `expectedVersion=2`, `submissionNo=1`, `proofs=@bukti.png` | `201`, Payment yang sama, `version=3`, `submissionNo=2`, `PENDING_REVIEW` |
| `POST /crm/remittance/bills/:id/reopen-proof-upload` | `{"expectedVersion":2,"mode":"REPLACEMENT","paymentId":"<uuid>","reason":"Mohon bukti lebih jelas"}` | `200`, 24 jam untuk Payment REJECTED tersebut, tanpa membuat Payment baru |
| Endpoint reopen upload yang sama | `{"expectedVersion":3,"mode":"TOP_UP","reason":"Perpanjang waktu untuk selisih"}` | `200`, 24 jam untuk transfer baru hanya bila sudah ada dana VERIFIED dan Bill belum lunas; `paymentId` dilarang |
| `POST /remittance/requests/:id/reopen-review` | `{"expectedVersion":2}` | `200`, Request dan reference sama kembali `PENDING_REVIEW`; Bill lama `EXPIRED` |
| `POST /crm/remittance/requests/:id/reopen-review` | `{"expectedVersion":2,"confirmedNoTransfer":true,"reason":"Konfirmasi ulang harga"}` | `200`, Request sama kembali `PENDING_REVIEW`; Bill lama `CANCELLED` |
| `POST /remittance/requests/:id/cancel` | `{"expectedVersion":2,"confirmedNoTransfer":true}` | `200`, Request dibatalkan beserta Bill yang masih relevan; adanya Payment status apa pun memblokir aksi |

Setelah reopen, CS dapat PATCH bila perlu koreksi kurs, lalu approve dengan
versi hasil PATCH. Tanpa koreksi, approve langsung dengan versi terbaru memakai
`estimatedRate` tersimpan karena reopen mengosongkan `confirmedRate`.
Kontrak versioning approve existing tidak berubah. Tidak ada Bill baru sebelum
approve. List menampilkan Bill relevan; detail menambahkan `historicalBills`
diurutkan `issuedAt DESC, id DESC`. Satu slot live (`AWAITING_PAYMENT`/`PAID`)
per Request dijaga index parsial PostgreSQL. Expiry waktu untuk Bill tanpa bukti
ditampilkan di read; penutupan eksplisit di transaksi reopen menyimpan `EXPIRED`
sebelum slot bebas. Tidak ada job expiry atau reissue otomatis. Bill belum lunas
dengan bukti pending tetap `WAITING_PAYMENT_REVIEW`; underpayment/reject tanpa
bukti pending tetap `NEEDS_ACTION` setelah window habis.

`payments[].replacementDueAt` dan `availableActions` menunjukkan aksi pada
Payment yang tepat; `resubmissionDueAt` pada Bill hanya petunjuk legacy. Interval
receipt server adalah `[openedAt, dueAt)`: perpanjangan yang menyambung menjaga
awal; pembukaan setelah jeda tidak mengisi gap. Untuk reject lama, awal berasal
dari `reviewedAt`; top-up lama memakai `topUpDueAt - 24 jam`. Snapshot sebelum
PUT memutuskan kelayakan receipt, lalu finalisasi memakai lock Request → Bill →
Payment untuk memeriksa ownership/state/version yang masih berlaku. Bukti lama
tidak dihapus; audit per submission tetap menentukan status dokumen. Cleanup
menghapus file percobaan gagal/kalah, bukan file lama atau commit yang tidak pasti.

### Verifikasi lokal, rollout, dan rollback Fase 8

- Full API suite **420 tes / 22 file**, termasuk **37 Payment** (14 skenario
  tambahan) dan tiga regresi race Fase 7. Tes mencakup replacement + stale
  review + replay, deadline −1/0/+1 ms dan gap, perpanjangan selama PUT,
  kehilangan race terhadap cancel/reopen/lunas, rollback DB/storage, serta
  reapproval concurrent dan constraint satu Bill live. Lint, type-check,
  build, dan checks diff lulus. Fake storage, PostgreSQL 17 disposable, provider
  live nonaktif.
- Migration `20261229170000_remittance_payment_lifecycle` menambah enum dan
  kolom window nullable, membuat index parsial live serta index Request/status,
  lalu mengganti uniqueness `requestId`. Prisma validate, deploy, status, dan
  diff tanpa drift lulus. Rehearsal DB terisi menaikkan ledger 32 → 33 dengan
  semua checksum lama utuh, tanpa restore. Snapshot source lokal Fase 7 dibuild
  memakai Prisma Client sendiri: detail, approve lama dan replay submit masih
  berhasil setelah migration sebelum aktivasi. Kandidat flag off membaca data
  lama dan menolak aksi lifecycle baru (`503`).
- Setelah tulis replacement dan penutupan Bill expired oleh kandidat, reader
  Fase 7 memberi `500` pada detail sebelum reissue; sesudah reissue mengembalikan
  `200` pada fixture tetapi tidak menampilkan riwayat. Replay submit lama pada
  Bill pembayaran terpisah tetap berhasil. Kandidat flag off membaca riwayat
  dan me-replay replacement yang sudah berhasil. Reissue resmi hanya boleh
  untuk Bill tanpa Payment: tidak ada replay submit sukses pada Bill yang
  ditutup melalui alur resmi; tidak ada penghapusan row idempotency.
- Rilis: migration → deploy semua reader dan target rollback yang kompatibel,
  `REMITTANCE_PAYMENT_LIFECYCLE_ENABLED=false` → verifikasi artifact/digest
  aktual dan policy bucket privat nonoperasional → aktifkan hanya setelah
  disetujui. Setelah ada state Fase 8, matikan flag jika perlu, **jangan kembali
  ke reader Fase 7**; pertahankan reader kompatibel dan data baru. Snapshot
  lokal bukan artifact production; compatibility artifact aktual belum diuji.

### Hasil review independen Fase 8

- Source replacement/reopen, window per Payment, lifecycle Request/Bill, riwayat
  Bill, constraints, guard/version/idempotency, status/filter, upload/cleanup dan
  tests diperiksa. Tidak ditemukan masalah yang perlu revisi sebelum Fase 9.
- Reviewer mengulang Prisma validate dan seluruh 33 migration pada PostgreSQL 17
  disposable baru. Full API suite lulus: **420 tes / 22 file**, termasuk 37 tes
  Payment dan 16 tes Request. Lint, type-check, build, dan checks diff staged/
  unstaged lulus. Tiga regression test race Fase 7 tetap lulus.
- Uji memakai storage fake dan kredensial sintetis; dotenv operasional/provider
  live dinonaktifkan. Tidak ada perubahan source API atau index Git oleh reviewer.
- Rehearsal artifact production dan policy bucket tidak diulang. Flag lifecycle
  default off dan larangan rollback ke reader Fase 7 setelah state baru tersimpan
  tetap berlaku sesuai laporan implementasi. Tidak ada deployment pada review ini.
- Checkpoint berikutnya hanya Fase 9: payout manual beserta bukti keluar/Success;
  refund dan integrasi UI belum dikerjakan.

## Fase 9 — Payout manual dan Success

**Prasyarat:** Fase 8 sudah direview.

- Tambahkan `RemittancePayoutAttempt` dan `RemittancePayoutProof`.
- Mulai Payout hanya untuk Request APPROVED/Bill PAID; buat PROCESSING memakai
  snapshot Bill. Tidak ada panggilan bank/transfer otomatis.
- SUCCEEDED wajib referensi dan bukti, baru customer Success. Completed dan Success
  tetap hasil yang sama, bukan dua approval/status domain tambahan.
- FAILED boleh attempt baru; UNKNOWN/PROCESSING blok retry dan pembatalan sampai
  hasil jelas. Tambahkan constraints/locking dan pengaman request/Bill terkait.
- Gabungkan bukti masuk dan keluar di View Documents dengan penanda arah, waktu,
  versi/status, dan jumlah file; bukti lama/ditolak/gagal tetap diberi label.
- Response detail menyediakan data untuk Recreate Remit: draft baru, harga terbaru,
  submit/approval baru; tidak membuat endpoint yang otomatis membayar ulang.

**Test:** belum lunas ditolak; sukses tanpa referensi/bukti ditolak; retry FAILED;
UNKNOWN blok duplicate; dua CS mulai/succeed; snapshot tetap; Success hanya setelah
payout; bukti keluar hanya pemilik/CRM; tidak membatalkan/ulang payout yang sukses.

**Checkpoint:** alur inti request -> approval -> bayar -> verify -> payout sukses
bisa diperiksa via API, beserta dua arah bukti dan satu skenario failed/unknown.

### Kontrak dan checkpoint Fase 9 — 29 Desember 2026

| `POST` | Payload | Hasil |
| --- | --- | --- |
| `/crm/remittance/bills/:id/payout-attempts` | JSON `{"expectedVersion":2}` (versi Bill) | `201`, attempt `PROCESSING`, `billVersion` baru, snapshot tujuan dan nominal CNY. Tidak mengirim dana. |
| `/crm/remittance/payout-attempts/:id/succeed` | Multipart `expectedVersion=1`, `transferReference=TX-001`, `proofs=@bukti.png` (ulang field untuk file tambahan) | `200`, `SUCCEEDED`, waktu server dan metadata bukti privat. |
| `/crm/remittance/payout-attempts/:id/fail` | JSON `{"expectedVersion":1,"reason":"Bank mengonfirmasi transfer gagal","confirmedFailed":true}` | `200`, `FAILED`; boleh memulai attempt baru pada Bill sama, memakai versi Bill terkini dan key baru. |
| `/crm/remittance/payout-attempts/:id/mark-unknown` | JSON `{"expectedVersion":1,"reason":"Hasil transfer belum terkonfirmasi"}` | `200`, `UNKNOWN`; tidak boleh mulai lagi. Setelah rekonsiliasi, `fail` atau `succeed` pada ID yang sama dengan versi attempt terbaru dan key baru. |

- Semua POST memakai bearer token `CRM_ACCESS` dan `Idempotency-Key`. Retry
  setelah respons hilang memakai **key dan payload asli**, termasuk versi, isi
  dan urutan file. Replay mengembalikan hasil asli meski flag/state sudah berubah;
  payload berbeda pada key/scope sama memberi `409`. Jangan mengulangi transfer
  manual hanya karena respons HTTP timeout. `confirmedFailed` adalah atestasi CS,
  bukan verifikasi otomatis dari bank.
- Migration `20261229180000_remittance_payout` menambah dua tabel/enum. FK gabungan
  menjaga keterkaitan Bill/Request; satu slot per Request untuk
  `PROCESSING`/`UNKNOWN`/`SUCCEEDED` juga mencegah payout kedua antar Bill.
  Lock Request → Bill → Attempt, audit dan receipt idempotency atomik. PUT berada
  di luar transaksi. Cleanup hanya key baru pada rollback pasti/kalah race;
  saat COMMIT tidak pasti, pertahankan key dan cek receipt/metadata sebelum
  pembersihan manual. Jangan hapus berdasarkan timeout saja.
- `SUCCESS` diturunkan dari `SUCCEEDED`; Request tetap `APPROVED` dan Bill tetap
  `PAID`. Bukti Payment yang sudah masuk tetap dapat direview. `FAILED` tetap
  Processing untuk penanganan CS. Detail menyimpan histori attempt; tidak ada
  endpoint untuk upload bukti pada fail/unknown atau mengubah hasil sukses.
- `GET /remittance/requests/:id/documents` menggabungkan bukti masuk dan keluar
  dengan arah, sumber, waktu dan status. Unduh melalui `contentPath` yang privat;
  hanya pemilik atau `CRM_ACCESS`. `recreateRemit` adalah data draft dari snapshot
  Bill, bukan payload submit siap pakai: konfirmasi/pilih service yang valid
  dan ambil kurs terbaru dari BE sebelum submit dengan key/reference baru.

### Verifikasi lokal, rollout, dan rollback Fase 9

- Full API suite **429 tes / 22 file**, termasuk **46** tes Payment (sembilan
  skenario payout), **16** tes Request, dan regresi race deadline Fase 7. Lint
  tanpa warning, type-check, build, `git diff --check` staged/unstaged, dan
  Prisma validate/deploy/status/diff lulus pada PostgreSQL 17 disposable. Storage
  fake, kredensial sintetis, dan provider kurs live nonaktif.
- Rehearsal menggunakan salinan worktree lokal Fase 8 sebelum edit (base Git
  `e4c4290173f09d3562e7c7953a818fc0c4bc7deb` **beserta** staged, unstaged dan
  untracked yang ada; Prisma client dan build sendiri). Seed data sintetis pada
  schema Fase 8, lalu upgrade 33 → 34 tanpa restore. Reader Fase 8 tetap bisa
  membaca/verifikasi pembayaran setelah migration. Setelah hasil sukses dari
  kandidat, Fase 8 masih memberi `PROCESSING`, menolak filter `SUCCESS` dengan
  `400`, dan tidak menampilkan bukti keluar. Verifikasi Payment yang sudah
  pending tetap bekerja. Kandidat dengan flag off tetap membaca `SUCCESS`,
  mengunduh bukti, dan me-replay sukses pada DB yang sama.
- Aktivasi **belum disetujui**. Terapkan migration → rollout semua reader yang
  memahami payout, termasuk target rollback, dengan `REMITTANCE_PAYOUT_ENABLED=false`
  → aktifkan hanya setelah review. Setelah ada write Fase 9, **jangan kembali
  ke reader Fase 8**. Jika perlu, matikan flag pada reader kompatibel; mutasi
  baru termasuk rekonsiliasi ikut berhenti sampai flag diaktifkan kembali secara
  terkontrol. Jangan anggap attempt terbuka gagal atau mengulang transfer.
- SHA/digest kandidat dan rollback production aktual serta kebijakan bucket privat
  nonoperasional (termasuk prefix `payout-proofs/`) belum diverifikasi. Ulangi
  rehearsal terhadap artifact aktual sebelum aktivasi. Tidak ada deploy, akses
  DB/storage operasional, atau perubahan flag operasional.

### Hasil review independen Fase 9

- Source payout, constraints, lock/version/idempotency, snapshot Bill,
  status/filter Success, dokumen privat, upload/cleanup dan tests diperiksa.
  Tidak ditemukan masalah yang perlu revisi sebelum Fase 10.
- Reviewer mengulang Prisma validate dan seluruh 34 migration pada PostgreSQL 17
  disposable baru. Full API suite lulus: **429 tes / 22 file**, termasuk regresi
  race deadline Fase 7. Lint, type-check, build, dan checks diff staged/unstaged
  juga lulus. Pengulangan tes sempat terblokir batas penggunaan automatic approval
  review; percobaan berikutnya melalui mekanisme persetujuan yang sama berhasil.
- Uji memakai kredensial sintetis dan storage fake, tanpa dotenv operasional atau
  provider live. Tidak ada perubahan source API maupun index Git oleh reviewer.
- Rehearsal artifact production dan policy bucket tidak diulang. Flag payout
  default off dan larangan rollback ke reader Fase 8 setelah write payout tetap
  berlaku sesuai laporan implementasi. Review ini tidak mengaktifkan fitur atau
  melakukan deployment.
- Checkpoint berikutnya hanya Fase 10: refund selesai dan penanganan CS sesuai
  recap; pemeriksaan menyeluruh Fase 11 dan integrasi UI belum dimulai.

## Fase 10 — Refund sederhana dan penanganan CS

**Prasyarat:** Fase 9 sudah direview.

- Tambahkan `RemittanceRefund` dan `RemittanceRefundProof` untuk transfer refund
  aktual yang sudah selesai. Nominal, tujuan, referensi, bukti, pelaku/waktu wajib.
- Tanpa workflow PENDING/COMPLETED/CANCELLED refund, retry attempt, gateway, atau
  wallet. Kebutuhan refund dan sisanya dihitung dari dana VERIFIED dan refund selesai.
- Kelebihan bayar dikembalikan manual; payout tetap nominal CNY awal. Pembatalan
  oleh CS tanpa payout sukses mengembalikan seluruh dana terverifikasi termasuk
  admin, dengan pengaman PROCESSING/UNKNOWN. Bill/Payment tidak dihapus riwayatnya.
- Tambahkan read refund customer dan dokumen refund privat.
- Provisional: aksi CS mencatat bukti/dana yang terlanjur ke rekening nonaktif atau
  memerlukan tindak lanjut setelah deadline. Cek tujuan aktual; jangan memaksa
  transfer ulang, mengubah snapshot diam-diam, atau memindahkan dana antar Bill.

**Test:** fields refund wajib; refund lebih bayar/pembatalan; sisa turun; over-refund
dan dua CS diblokir; idempotency; cancelled Request tidak membuka payout; unknown
tidak dianggap gagal; proof refund private; penanganan rekening lama dengan audit.

**Checkpoint:** satu contoh refund kelebihan dan satu pembatalan melalui CS. Label
provisional tetap dicatat agar stakeholder dapat mengubah edge case nanti.

### Kontrak dan checkpoint Fase 10 — 29 Desember 2026

| `POST` CRM | Payload | Respons |
| --- | --- | --- |
| `/crm/remittance/bills/:id/refunds` | Multipart `expectedVersion` (versi Bill), `amountIdr` (string rupiah bulat positif, maks. 24 digit), `reason`, `refundReference`, `bankName`, `accountNumber`, `accountHolderName`, `proofs` | `201`, catatan refund selesai, `billVersion`, `refundSummary`, metadata bukti privat. Referensi unik per Bill. |
| `/crm/remittance/requests/:id/cancel` | JSON `{"expectedVersion":1,"reason":"Customer mengonfirmasi pembatalan"}` (versi Request) | `200`, Request `CANCELLED`; Bill lunas tetap `PAID`. Payout `PROCESSING`, `UNKNOWN`, atau `SUCCEEDED` memblokir aksi. |
| `/crm/remittance/bills/:id/payments` | Multipart `expectedVersion` (versi Bill), `paymentBankAccountId`, `bankName`, `accountNumber`, `accountHolderName`, `reason`, `proofs` | `201`, `PENDING_REVIEW`; tidak mengonfirmasi penerimaan uang, membuka window, atau mengubah snapshot lama. |

- Ketiganya memakai `CRM_ACCESS` dan `Idempotency-Key`. Replay memakai key dan
  payload asli, termasuk versi dan byte/urutan file. Payload berbeda pada key dan
  scope yang sama mendapat `409`. Saat flag off pembatalan lama tanpa key tetap
  tersedia khusus `PENDING_REVIEW` dengan guard Fase 4; pembatalan baru memerlukan
  key. Review evidence pending setelah pembatalan tetap tersedia dengan flag
  review Payment, termasuk saat flag Fase 10 mati.
- **Contoh lebih bayar:** VERIFIED `1400`, tagihan `1200`; POST refund `80`
  dengan `refundReference=REF-001` memberi `dueIdr=200`, `refundedIdr=80`,
  `remainingIdr=120`. Pakai versi Bill baru untuk mencatat transfer `120` yang
  sudah selesai dengan key dan referensi lain. Jika payout sudah sukses, remit
  tetap `SUCCESS`. **Contoh pembatalan penuh:** VERIFIED `1200` (termasuk admin),
  belum payout dan belum ada refund. Cancel lewat CRM, lalu POST refund `1200`
  dengan versi Bill hasil cancel. `remainingIdr=0`. Verifikasi tambahan yang
  sah setelah cancel menambah kewajiban sebesar dana yang baru terverifikasi.
- Untuk refund sertakan tujuan aktual (mis. `bankName=Bank Contoh`,
  `accountNumber=00070`, `accountHolderName=Customer Contoh`) dan berkas
  `proofs=@bukti.png`. Bukti JPEG/PNG/WebP, 1–5 file, maksimum 5 MiB/file.
  Bukti refund muncul sebagai `COMPANY_TO_CUSTOMER_REFUND` dan hanya dapat
  diunduh oleh pemilik atau CRM melalui `contentPath`; tanpa object key publik.
- Saldo dihitung ulang dengan lock Request → Bill. Refund, bukti, audit, kenaikan
  versi Bill dan receipt atomik. PUT di luar DB; cleanup hanya file percobaan
  baru saat kalah race atau rollback pasti. Jika COMMIT belum pasti, pertahankan
  file dan gunakan replay. API mengendalikan pencatatan saja, bukan transfer
  bank manual di luar sistem. Tidak ada edit/hapus, wallet, attempt, atau gateway.
- **Provisional:** CRM dapat mencatat bukti aktual ke rekening nonaktif, setelah
  deadline efektif, atau jika Bill sudah lunas. CS mencocokkan bank/nomor terhadap
  rekening tercatat, memasukkan nama pemilik aktual yang direkonsiliasi, dan
  mencatat alasan. Verifikasi tetap terpisah. Customer mengikuti guard lama;
  tidak ada perpindahan dana atau reaktivasi Bill historis. Kasus rekening yang
  identitas bank/nomornya sudah ditimpa di master memerlukan penanganan manual.

### Verifikasi lokal, rollout, dan rollback Fase 10

- Full API suite **441 tes / 22 file**, termasuk 12 skenario Fase 10, regresi
  payout dan tiga race deadline Fase 7. Lint tanpa warning, type-check, build,
  diff staged/unstaged, serta Prisma validate/deploy/status/diff lulus. PostgreSQL
  17 disposable, storage fake, provider live nonaktif, kredensial sintetis.
- Rehearsal memakai salinan worktree lokal Fase 9 sebelum edit (base Git
  `e4c4290173f09d3562e7c7953a818fc0c4bc7deb` beserta staged, unstaged dan
  untracked), dengan Prisma client/build terpisah. Upgrade **34 → 35** tanpa
  restore dan tanpa perubahan checksum lama. Reader Fase 9 masih membaca dan
  memverifikasi Payment setelah migration, termasuk verifikasi tambahan setelah
  refund kelebihan. Namun reader itu tidak menampilkan summary/bukti refund
  dan memberi `409` saat review Payment setelah pembatalan Fase 10, meski masih
  melihat Request `CANCELLED` dan Bill `PAID`. Kandidat dapat menyelesaikan review,
  mencatat sisa refund, dan dengan flag off tetap membaca bukti serta replay.
- Migration additive `20261229190000_remittance_refund` menambah dua tabel.
  Urutan rilis: migration → semua reader dan target rollback kompatibel dengan
  `REMITTANCE_REFUND_ENABLED=false` → aktifkan setelah review. Setelah write
  Fase 10, **jangan rollback ke reader Fase 9**. Matikan flag pada reader
  kompatibel bila perlu; informasi refund, bukti, replay, dan review Payment
  pending tidak hilang. SHA/digest artifact produksi aktual dan policy bucket
  privat nonoperasional (termasuk `refund-proofs/`) belum diverifikasi.

### Hasil review independen Fase 10

- Source refund, perhitungan kewajiban/sisa, pembatalan setelah dana masuk,
  penanganan bukti aktual oleh CRM, review Payment setelah pembatalan,
  lock/version/idempotency, dokumen privat, upload/cleanup dan tests diperiksa.
  Tidak ditemukan masalah yang perlu revisi sebelum Fase 11.
- Reviewer mengulang Prisma validate dan seluruh 35 migration pada PostgreSQL 17
  disposable baru. Full API suite lulus: **441 tes / 22 file**, termasuk regresi
  payout dan tiga race deadline Fase 7. Lint, type-check, build, serta checks diff
  staged/unstaged juga lulus.
- Uji memakai kredensial sintetis, storage fake dan provider live nonaktif, tanpa
  dotenv operasional. Reviewer tidak mengubah source API atau index Git.
- Rehearsal compatibility dan policy bucket tidak diulang oleh reviewer. Batas
  laporan implementasi tetap berlaku: flag refund default off, artifact aktual
  belum diverifikasi, dan jangan rollback ke reader Fase 9 setelah write Fase 10.
  Tidak ada deployment atau aktivasi operasional melalui review ini.
- Checkpoint berikutnya hanya Fase 11: pemeriksaan lintas fase dan handoff API.
  Lolos review lokal Fase 10 belum menyatakan API siap rilis atau mengaktifkan
  integrasi mobile/CRM UI.

## Fase 11 — Pemeriksaan menyeluruh dan handoff API

**Prasyarat:** Fase 10 sudah direview.

- Jalankan skenario lintas fase dengan DB test terisolasi dan fake batas eksternal:
  happy path, correction/version, reject/resubmit, under/overpayment, expiry,
  payout retry/unknown, cancellation/refund, serta ownership dokumen.
- Periksa customerStatus/availableActions konsisten dengan guard nyata, financial
  summary dan snapshot tidak berubah, tidak ada stale Bill/dua payout sukses.
- Selesaikan OpenAPI, contoh request/respons/error, env/storage documentation,
  migration/seed instructions, dan contoh langkah manual API tanpa integrasi mobile.
- Jalankan checks penuh yang diperlukan. Review dampak deployment, upgrade dan
  kompatibilitas aplikasi sebelumnya sesuai pedoman release menggunakan DB
  disposable. Catat SHA/artifact runtime sebelumnya bila masuk persiapan rilis;
  jangan menyebut rollback terbukti jika data/bukti target belum tersedia.
- Tidak deploy, promote, merge release, atau membuat UI lewat fase handoff ini.

**Checkpoint:** paket handoff menyatakan kemampuan yang benar-benar sudah diuji,
hasil checks dan batas verifikasinya, serta edge case provisional. Baru setelah
review ini API dapat dinilai siap untuk pekerjaan integrasi terpisah.

### Checkpoint lokal Fase 11 — 29 Desember 2026

- [Panduan handoff API](02-api-handoff.md) memuat kontrak customer/CRM, contoh
  payload dan error, retry, alur manual sandbox, penyimpanan privat, dan rollout.
  Transfer masuk, payout dan refund tetap manual. Tidak ada fitur, integrasi UI,
  endpoint khusus tes, atau migration baru.
- Perbaikan kontrak baca: `SUBMIT_PAYMENT` dan `VERIFY_PAYMENT`/`REJECT_PAYMENT`
  mengikuti flag endpoint masing-masing, tidak ikut disembunyikan saat hanya
  lifecycle off. `paymentDueAt` sekarang null jika Bill efektif expired tanpa
  bukti, sesuai dokumentasi OpenAPI. Guard dan bentuk respons tidak berubah.
- Satu tes API baru menyambungkan saved service → quote → submit → koreksi CRM →
  approval → bukti → verify → PAID → payout → SUCCESS → daftar dokumen. Tes existing
  diperluas untuk regresi deadline/aksi. Suite existing dipakai untuk reject dan
  replacement satu Payment, underpayment dan top-up satu Bill, expired dan Bill
  baru dengan histori utuh, FAILED retry, rekonsiliasi UNKNOWN pada attempt yang
  sama, refund kelebihan, dan cancel → review pending → refund penuh VERIFIED.
- Audit baca mencakup status/filter, versi dan snapshot, summary, historis,
  dokumen privat dan replay saat flag off. Invariant Bill live, payout sukses,
  dan saldo refund diperiksa melalui constraint, lock, dan skenario concurrent
  existing. Tidak ada perubahan keputusan produk.
- Checks lulus: **75 tes terfokus / 2 file**, **442 tes / 22 file** full API,
  lint (0 warning/error), type-check, build, Prisma validate, deploy 35 migration,
  status dan diff tanpa selisih, serta diff staged/unstaged. PostgreSQL 17 lokal
  disposable, kredensial sintetis, storage fake, provider live nonaktif.
- Bukti upgrade 34 → 35 dan keterbatasan reader Fase 9 direview dari rehearsal
  Fase 10, tidak diklaim sebagai pengujian ulang artifact Fase 9. Rehearsal tambahan
  memakai build/client terpisah dari snapshot worktree Fase 10 sebelum edit dan
  kandidat Fase 11, pada DB disposable yang sama di ledger 35 tanpa restore.
  Reader Fase 10 membaca summary/bukti refund dan mereplay refund Fase 11 dengan
  flag refund off. Fase 10 juga berhasil review Payment pending setelah cancel
  oleh Fase 11; kandidat membaca hasilnya dan mencatat sisa refund. Keduanya
  salinan lokal dari worktree `dev`, bukan artifact production.
- **Handoff integrasi:** bahan tersedia untuk review dan pekerjaan integrasi
  terpisah. **Aktivasi production belum siap:** verifikasi SHA/digest kandidat
  dan target rollback aktual, ulangi rehearsal dengan artifact tersebut, uji
  bucket privat nonoperasional untuk ketiga prefix, dan dapatkan persetujuan.
  Setelah write Fase 10 jangan rollback ke reader Fase 9; matikan flag terkait
  pada reader kompatibel bila perlu. Tidak ada perubahan flag operasional.

### Hasil review independen Fase 11

- Perubahan mapping `availableActions` dan deadline efektif, tes alur lintas fase,
  kontrak baca serta panduan handoff diperiksa. Tidak ditemukan masalah runtime
  pada perubahan Fase 11 yang diperiksa.
- Reviewer mengulang Prisma validate dan seluruh 35 migration pada PostgreSQL 17
  disposable baru. Full API suite lulus: **442 tes / 22 file**. Lint, type-check,
  build dan pemeriksaan diff staged/unstaged lulus. Uji memakai kredensial sintetis,
  storage fake, tanpa dotenv operasional dan tanpa provider live.
- Revisi handoff: pernyataan bahwa customer tidak menerima snapshot rekening
  tujuan refund tidak sesuai implementasi. `refundState()` mengembalikan
  `destinationAccountSnapshot` kepada pemilik transaksi; hanya `processedById`
  yang menjadi null pada respons customer. Sesuaikan dokumen dengan kontrak ini;
  jangan mengubah perilaku API atau keputusan produk diam-diam.
- Lengkapi prasyarat smoke manual dengan pengaktifan flag yang diperlukan hanya
  pada proses API sandbox. Enam flag default off; langkah PATCH/approve, submit,
  review, lifecycle, payout dan refund memerlukan flag masing-masing. Urutan
  aktivasi production tetap terpisah dan tidak dijalankan melalui review ini.
- Checkpoint Fase 11 menunggu revisi dokumentasi tersebut. Tidak ada perubahan
  source API atau index Git oleh reviewer. Artifact production, bucket policy dan
  rehearsal compatibility tidak diuji ulang; batas aktivasi sebelumnya tetap berlaku.

### Checkpoint revisi dokumentasi Fase 11

- [Handoff API](02-api-handoff.md) kini sesuai mapper, ownership, dan schema
  OpenAPI: pemilik menerima `destinationAccountSnapshot` dengan
  `processedById: null`; pembaca dengan `CRM_ACCESS` di detail CRM menerima
  keduanya. Bukti tetap privat untuk pemilik atau `CRM_ACCESS`.
- Prasyarat smoke mencantumkan enam flag untuk proses API sandbox, termasuk
  restart proses setelah perubahan environment dan dua flag yang diperlukan
  untuk replacement. Prosedur aktivasi production tetap terpisah; default flag
  dan konfigurasi operasional tidak berubah.
- Deklarasi OpenAPI dan source terkait dicocokkan dengan panduan. Tautan dan
  perintah diperiksa secara statis, serta `git diff --check` untuk staged dan
  unstaged lulus. Tidak ada perubahan source API, migration, atau index; smoke
  dan full suite tidak diulang pada revisi dokumentasi ini. Hasil verifikasi
  lokal sebelumnya dan batas aktivasi production tetap berlaku.
- Berhenti untuk review ulang Fase 11.

### Hasil review ulang dokumentasi Fase 11

- Kedua temuan ditutup. Keterangan snapshot tujuan refund sesuai mapper dan
  deklarasi OpenAPI: pemilik menerima snapshot dengan `processedById: null`,
  detail CRM menerima ID petugas. Prasyarat smoke menjelaskan keenam flag pada
  proses API sandbox dan restart setelah perubahan environment.
- Tautan lokal handoff dan sintaks blok shell diperiksa secara statis;
  pemeriksaan diff staged/unstaged lulus. Smoke manual dan suite API tidak diulang
  untuk revisi dokumentasi ini. Bukti **442 tes / 22 file** berasal dari review
  independen Fase 11 sebelumnya, bukan pengujian baru pada revisi ini.
- Fase 11 lolos review ulang dan handoff tersedia untuk integrasi terpisah.
  Aktivasi production tetap belum siap: artifact kandidat/rollback aktual,
  rehearsal antarartifact dan kebijakan bucket masih perlu diverifikasi.
  Tidak ada perubahan source API, migration, flag operasional, index Git,
  deployment, atau akses DB/storage operasional melalui review ulang ini.

## Review perubahan storage bersama setelah Fase 11

- Koneksi bukti kini memakai konfigurasi `SPACES_*` bersama artikel/avatar.
  Upload baru memakai `SPACES_REMITTANCE_PREFIX` yang tervalidasi; read dan
  cleanup menggunakan key persis, tanpa menambahkan prefix aktif. Uploader
  artikel/avatar tidak berubah; bukti tidak mengirim ACL public-read atau URL CDN.
- Reviewer memeriksa source, staged/unstaged diff, konfigurasi, handoff dan tests.
  Tidak ditemukan revisi kode yang diperlukan. Full API suite diulang dan lulus:
  **453 tes / 23 file**. Lint, type-check, build, Prisma validate, penerapan seluruh
  35 migration, diff staged/unstaged dan tautan lokal handoff juga lulus.
- Pengujian memakai PostgreSQL 17 disposable, kredensial sintetis dan fake
  storage/S3; tanpa dotenv operasional, provider live atau akses bucket aktual.
  Reviewer tidak mengubah source API, konfigurasi operasional maupun index Git.
- Lolos review lokal tidak membuktikan policy bucket/CDN. Sebelum cutover,
  verifikasi penolakan akses anonim pada key bukti lama/baru di bucket
  nonoperasional dan kompatibilitas artifact rollback. Key lama tetap terbaca
  bila objek tersedia pada bucket yang dikonfigurasi; perpindahan bucket
  membutuhkan transisi terpisah, tanpa fallback atau migrasi otomatis.

## Checkpoint penerima bermetode dan QR privat — 29 Desember 2026

- Kandidat lokal di `dev`, lolos review lokal. Migration additive
  `20261229200000_remittance_recipient_qr`: nullable field tujuan dan tabel asset
  privat; tanpa backfill atau perubahan snapshot historis. Lihat [handoff
  penerima](02-api-handoff.md#penerima-bermetode-dan-qr-privat) untuk payload,
  error legacy, retensi, dan rollout. Tidak ada integrasi UI atau perubahan flow finansial.
- PostgreSQL 17 disposable: Prisma validate/generate/deploy/status/diff tanpa
  drift (36 migrations); full API suite **457 tes / 23 file** (`--testTimeout 15000`
  setelah timeout tes Google pada run awal). Lint tanpa warning, type-check,
  build dan diff checks lulus. Fake storage/S3 dan kredensial sintetis, tanpa
  provider live atau akses DB/bucket operasional.
- Rehearsal menggunakan build dan Prisma Client baseline terpisah, dari
  `7f4b51a203c23e9a046811ec7c1bf6ea998e914e` dengan perubahan storage worktree
  sebelum fitur QR (SHA-256 diff unstaged
  `ccba4f8712d5fed41e90fe799af4815fee132255df5d5326cd15e829cee79d35`, plus tes
  Spaces untracked). Kandidat ialah worktree lokal di atas HEAD tersebut.
  Baseline membuat service/Request/Bill legacy sebelum upgrade. Pada DB disposable
  yang sama tanpa restore, ledger 35 → 36, checksum lama tidak berubah. Flag off:
  kedua build membuat dan membaca data, baseline juga mengedit service kandidat.
  Flag on: baseline list mengembalikan HTTP 200 dengan `phone`/`accountIdentifier`
  null dan tanpa `qrAssetId`; detail meneruskan JSON v2 tetapi unduh QR tidak ada
  (`404`). Ini inkompatibilitas kontrak meski detail tidak 500. Flag off lagi pada
  kandidat: Bill v2, QR, dan replay tetap terbaca; submit/edit typed baru ditolak.
- **Bukan bukti artifact production.** Sebelum aktivasi, ulangi dengan artifact
  reader dan rollback aktual, validasi konsumen, dan pastikan bucket nonoperasional
  menolak baca/list anonim di origin/CDN untuk `recipient-qrs` serta bukti lama dan
  baru. Fake storage tidak memverifikasi policy. Jangan aktifkan v2 atau cutover
  storage sebelum prasyarat yang relevan terpenuhi. Tidak ada deploy.

### Hasil review independen penerima bermetode dan QR privat

- Schema/migration, matriks validasi metode, PATCH gabungan, ownership QR,
  upload/read privat, cleanup, koreksi CS, snapshot Request/Bill, recreateRemit
  dan pembatas flag diperiksa. Tidak ditemukan revisi yang diperlukan.
- Reviewer mengulang Prisma validate dan seluruh 36 migration pada PostgreSQL 17
  disposable baru. Full API suite lulus dengan timeout standar:
  **457 tes / 23 file**. Lint, type-check, build, pemeriksaan diff staged/unstaged
  dan tautan lokal dokumentasi juga lulus.
- Tes mencakup empat kombinasi tujuan, legacy provider di luar scope, kepemilikan
  file, pergantian QR tanpa mengubah Bill lama, replay serta kegagalan PUT/DB dan
  COMMIT tidak pasti. Uji memakai kredensial sintetis, fake storage/S3 dan provider
  live nonaktif, tanpa dotenv operasional atau akses bucket aktual.
- Reviewer tidak mengubah source API, migration, index Git, atau flag operasional.
  Rehearsal compatibility artifact dan policy bucket tidak diulang. Flag
  `REMITTANCE_RECIPIENT_V2_ENABLED` tetap default false; reader/rollback aktual
  harus kompatibel dan privasi bucket harus diverifikasi sebelum aktivasi.

## Checks dan paket review setiap fase

Untuk fase yang mengubah perilaku backend, jalankan dari root repository:

```sh
pnpm --filter api lint
pnpm --filter api exec tsc --noEmit -p tsconfig.json
pnpm --filter api build
git diff --check
```

Tambahkan integration/API suite spesifik fase dengan konfigurasi existing, contoh
untuk Fase 1:

```sh
pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/remittance-providers.e2e-spec.ts
```

Jalankan full suite `pnpm --filter api test:e2e` pada pemeriksaan akhir, atau lebih
awal bila mengubah shared runtime/auth/logging/config yang menuntutnya. Jangan
mengulang full suite tanpa perubahan atau masalah baru setelah hasil sudah lulus.
Tidak ada test backend yang perlu dijalankan hanya untuk penulisan dokumen ini.

Paket review fase cukup berisi:

- Scope dan hasil konkret, serta fase mana yang belum tersedia.
- File/migration yang berubah dan contoh request/respons penting.
- Test/check yang benar-benar dijalankan dan hasilnya; blocker bila ada.
- Satu demonstrasi positif dan kegagalan relevan dari checkpoint fase.
- Perubahan keputusan dibanding recap, bila ada; jangan mengubah bisnis diam-diam.

Checkbox/status roadmap hanya diperbarui setelah implementasi dan bukti checks,
bukan karena file plan sudah dibuat. Berhenti pada checkpoint Fase 11 sebelum
pekerjaan integrasi atau persiapan aktivasi terpisah.
