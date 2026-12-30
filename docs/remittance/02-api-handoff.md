# Handoff API remittance MVP

Untuk integrator customer/CRM. Transfer masuk, payout ke penerima, dan refund
ke customer **semuanya manual**. Endpoint hanya menyimpan bukti dan hasil yang
sudah diperiksa; tidak mengirim uang, mengakses mutasi bank, atau menjamin tidak
ada transfer ganda di luar sistem.

## Endpoint dan akses

Gunakan `/docs` atau `/docs-json` pada instance target untuk schema lengkap.
Path berikut relatif terhadap base API. `GET /rmb-rate` publik. Endpoint customer
memerlukan Bearer `CUSTOMER` aktif dan data sendiri; endpoint `/crm` memerlukan
Bearer dengan `CRM_ACCESS`. Dokumen memakai path bersama, pemilik atau
`CRM_ACCESS`; tidak ada endpoint public-media untuk bukti.

| Method dan path customer | Input/hasil utama |
| --- | --- |
| `GET /remittance/providers`, `GET /remittance/payment-bank-accounts` | Master aktif; beberapa rekening dapat aktif bersamaan |
| `GET, POST /remittance/services`; `PATCH /remittance/services/:id` | List atau kelola service sendiri; field tujuan mengikuti provider dan metode (lihat di bawah) |
| `POST /remittance/recipient-qrs` | Upload satu `file` multipart untuk diri sendiri, hasil `qrAssetId` |
| `GET /remittance/recipient-qrs/:id/content` | Unduh QR privat; pemilik atau `CRM_ACCESS` |
| `POST /remittance/requests` | Key wajib; `serviceId`, `inputCurrency`, `inputAmount`, `snapshotVersion` → `201` |
| `GET /remittance/requests[/:id]` | Koleksi atau detail sendiri |
| `POST /remittance/requests/:id/cancel` | Key; versi Request, `confirmedNoTransfer: true`; hanya sebelum transfer/bukti |
| `POST /remittance/requests/:id/reopen-review` | Key; versi Request, empty Bill efektif expired; review ulang, tidak langsung terbit Bill |
| `POST /remittance/bills/:id/payments` | Key; multipart `paymentBankAccountId`, `proofs`; pertama/top-up membuat Payment baru |
| `POST /remittance/payments/:id/resubmit-proof` | Key; multipart versi Payment, `submissionNo`, `proofs`; Payment sama, submission baru |
| `GET /remittance/requests/:id/documents` | Array metadata semua file, termasuk submission lama dan bukti payout/refund |
| `GET /remittance/documents/:kind/:id/content` | Unduh raw lewat `contentPath`; kind `payment-proof`, `payout-proof`, `refund-proof` |

| Method dan path CRM | Input/hasil utama |
| --- | --- |
| `GET, POST /crm/remittance/providers`; `PATCH /crm/remittance/providers/:id` | Kelola provider |
| `POST /crm/remittance/providers/:id/logo` | Upload/ganti logo publik, satu `logo` multipart |
| `POST /crm/remittance/customers/:customerId/recipient-qrs` | Upload `file` untuk customer target; CS dicatat sebagai pengunggah |
| `GET, POST /crm/remittance/payment-bank-accounts`; `PATCH /crm/remittance/payment-bank-accounts/:id` | Kelola `bankName`, `accountNumber`, `accountHolderName`, `isActive` |
| `GET /crm/remittance/requests[/:id]` | Koleksi/detail lintas customer, detail termasuk aktivitas internal |
| `PATCH /crm/remittance/requests/:id` | Versi Request; koreksi tujuan, `receiveAmountCny`, `confirmedRate`; belum terbit Bill |
| `POST /crm/remittance/requests/:id/approve` | Versi Request; terbitkan Bill final |
| `POST /crm/remittance/requests/:id/cancel` | Key dan versi Request + `reason`; aturan tanpa key legacy hanya saat flag refund off untuk review awal |
| `POST /crm/remittance/requests/:id/reopen-review` | Key; versi Request, `reason`, `confirmedNoTransfer: true`; Bill kosong saja |
| `POST /crm/remittance/payments/:id/verify` atau `/reject` | Key; versi Payment, `submissionNo`; `verifiedAmountIdr` atau `reason` |
| `POST /crm/remittance/bills/:id/reopen-proof-upload` | Key; versi Bill, `reason`, `mode` (`TOP_UP` atau `REPLACEMENT` dengan `paymentId`) |
| `POST /crm/remittance/bills/:id/payments` | Key; multipart versi Bill, `paymentBankAccountId`, bank/nomor/nama pemilik aktual, `reason`, `proofs`; hasil masih pending |
| `POST /crm/remittance/bills/:id/payout-attempts` | Key; versi Bill; `201 PROCESSING`, belum ada transfer otomatis |
| `POST /crm/remittance/payout-attempts/:id/mark-unknown` atau `/fail` | Key; versi attempt, `reason`; `/fail` juga `confirmedFailed: true` |
| `POST /crm/remittance/payout-attempts/:id/succeed` | Key; multipart versi attempt, `transferReference`, `proofs`; hanya setelah nyata sukses |
| `POST /crm/remittance/bills/:id/refunds` | Key; multipart versi Bill, `amountIdr`, `reason`, `refundReference`, `bankName`, `accountNumber`, `accountHolderName`, `proofs`; `201` mencatat transfer selesai |

## Konfigurasi provider dan logo CRM

`POST /crm/remittance/providers` menerima objek lengkap. `code` permanen;
`isActive` dan `sortOrder` opsional (default `true` dan `0`). Contoh OpenAPI:

```json
{"code":"alipay","name":"Alipay","category":"E_WALLET","supportedRecipientMethods":["QR","PHONE"],"isActive":true,"sortOrder":0}
```

Untuk create sungguhan pilih code baru. `PATCH /crm/remittance/providers/:id`
parsial: `{"supportedRecipientMethods":["QR"]}` mengganti seluruh daftar dan
menghapus pilihan `PHONE`; `{"isActive":false}` memblokir submit baru tanpa
mengubah metode. Field yang tidak dikirim tetap. Daftar adalah enum unik, tidak
diturunkan dari `code` atau `category`. Create wajib nonempty; `[]` hanya dapat
dipertahankan pada provider yang masih legacy, bukan untuk mengosongkan provider
typed. Migration mengisi hanya `alipay: [QR, PHONE]`, `wechat-pay: [QR]`,
`bank-of-china: [BANK_ACCOUNT]`; semua provider existing lain tetap `[]`.

Logo tidak diterima pada create/PATCH. Upload/ganti melalui:

```sh
curl -H "Authorization: Bearer $CRM_TOKEN" \
  -F 'logo=@logo.png;type=image/png' "$BASE/crm/remittance/providers/$PROVIDER_ID/logo"
```

Satu PNG atau WebP nonanimasi, maksimum 5 MiB. `201` mengembalikan provider
dengan `logoUrl` baru. List customer/CRM dan `service.provider` juga menampilkan
`logoUrl` (`null` bila belum ada) dan daftar metode saat ini; tidak ada storage
key. Snapshot Request/Bill tidak mengambil konfigurasi atau logo live.

Logo menggunakan uploader media publik dengan `SPACES_*` existing, termasuk
`SPACES_CDN_BASE_URL`, dan `SPACES_REMITTANCE_LOGO_PREFIX` berbentuk
`remittance-provider-logos/<environment>`. Objek memakai key unik dan cache
immutable. Penggantian terserialisasi per provider. Setelah commit terkonfirmasi,
logo sebelumnya dibersihkan best effort; bila status commit tidak pasti, kedua
objek dipertahankan. Rekonsiliasi objek yatim dengan referensi `logoStorageKey`
setelah write in-flight selesai; jangan gunakan TTL pada prefix logo aktif.
Logo bukan dokumen transfer; QR dan bukti tetap di namespace privat. Fake S3
membuktikan bentuk command/ACL, bukan policy nyata: sebelum rollout, cek logo
dapat dibaca anonim via CDN, dan QR/bukti tetap ditolak anonim di origin/CDN
pada bucket nonoperasional. Jangan ubah policy live dalam rehearsal.

**Rollout/rollback:** terapkan migration additive, lalu ganti semua reader dan
writer sebelum mengedit metode atau upload logo. Tahan mutasi provider saat
versi tercampur; pertahankan flag existing, khususnya `REMITTANCE_RECIPIENT_V2_ENABLED`.
Baseline lama tidak bisa menegakkan konfigurasi database. Setelah write baru,
jangan rollback ke baseline tersebut: tahan write lewat routing/maintenance
atau perbaiki ke depan dengan reader/writer kompatibel. Mematikan flag v2 tidak
menyembunyikan metadata atau membatalkan upload dan dapat menghentikan operasi
typed yang memang digate; jangan drop kolom atau hapus logo sebagai rollback.

## Penerima bermetode dan QR privat

`GET /remittance/providers` (dan respons provider CRM) menyediakan
`supportedRecipientMethods`; `[]` berarti kontrak legacy. Metadata menunjukkan
kemampuan provider, **bukan** bahwa fitur write telah diaktifkan. Gunakan ID dari
list provider; WePay menunjuk code existing `wechat-pay`, bukan provider baru.

Contoh `POST /remittance/services` setelah aktivasi (ganti placeholder dengan UUID):

```json
{"providerId":"<alipay>","recipientMethod":"QR","fullName":"Penerima A","qrAssetId":"<asset-A>"}
{"providerId":"<alipay>","recipientMethod":"PHONE","fullName":"Penerima A","phone":"+86 000 0000 0000"}
{"providerId":"<wechat-pay>","recipientMethod":"QR","fullName":"Penerima B","qrAssetId":"<asset-B>"}
{"providerId":"<bank-of-china>","recipientMethod":"BANK_ACCOUNT","fullName":"Pemilik Rekening","bankName":"Bank of China","accountNumber":"00001234"}
```

- Untuk QR, upload dulu: `curl -H "Authorization: Bearer $TOKEN" -F 'file=@qr.png;type=image/png' "$BASE/remittance/recipient-qrs"`. Respons `201` berisi `qrAssetId`, `mimeType`, `sizeBytes`, `uploadedAt`, `contentPath`; bukan object key atau URL CDN. CRM memakai route untuk customer target dan dapat mengunduh lewat path yang sama. Hanya satu gambar JPEG/PNG/WebP nonanimasi, maksimal 5 MiB; payload terlalu besar → `413`. Tidak ada decode QR atau validasi akun ke provider.
- `PATCH` memvalidasi gabungan perubahan dan tujuan saat ini. Saat berganti provider/metode typed, kirim metode dan seluruh field tujuan yang diwajibkan; tujuan lama tidak diwariskan. Jangan sertakan field yang tidak relevan. `accountIdentifier` hanya untuk legacy dan nullable untuk tujuan baru. `recipientMethod: null` di respons menandai legacy; API tidak menebak metode.
- Submit Request tetap dengan `serviceId`, quote dan Idempotency-Key. Setelah aktivasi, service legacy pada provider dengan daftar nonempty menghasilkan `409 REMITTANCE_RECIPIENT_UPDATE_REQUIRED`: lengkapi service lalu submit kembali. Jika metode service sudah dihapus, submit baru ditolak `400 VALIDATION_ERROR` dengan `fields.recipientMethod: ["UNSUPPORTED_METHOD"]`. Saved service dan snapshot lama tetap terbaca. Replay sukses tetap mengembalikan receipt asli.
- Approval memakai kelengkapan snapshot historis, bukan daftar metode saat ini. CS dapat melengkapi tujuan lama tanpa mengaktifkan kembali metode pada saved service. Jika CS memilih provider atau metode lain, pilihan baru wajib aktif dan didukung serta memenuhi field tujuan metodenya.
- CS dapat mengirim field tujuan yang sama pada PATCH Request, bersama `expectedVersion`. Bila tujuan asal typed, koreksi tetap sinkron bila metodenya cocok atau melakukan penggantian tujuan lengkap, tanpa mengubah Request lain. Koreksi legacy tidak menurunkan saved service yang sudah dimutakhirkan ke typed.
- `recipientData` dan `recipientSnapshot` baru memakai `schemaVersion: 2` (bukan `snapshotVersion` kurs) dengan `provider`, `recipientMethod`, `fullName`, `phone`, `bankName`, `accountNumber`, dan `qrAssetId`. Field yang tidak relevan null. Bentuk legacy tidak memiliki `schemaVersion` dan masih memuat `accountIdentifier`.
- Contoh ganti QR: approve Bill dengan `<asset-A>`, upload gambar baru untuk memperoleh `<asset-B>`, lalu `PATCH /remittance/services/<service-id>` dengan `{"qrAssetId":"<asset-B>"}`. Submit baru mengambil B; Bill/payout lama tetap mengambil A, yang masih bisa diunduh. `recreateRemit` membawa snapshot A; bila saved service typed sudah berbeda, `serviceId` pada draft menjadi `null`. Simpan tujuan draft itu sebagai service yang valid sebelum quote/submit/approval baru; jangan otomatis memakai ID service yang kini menunjuk B.
- QR bukan bukti transfer dan tidak muncul di daftar/hitungan dokumen transfer. Tidak ada endpoint hapus, penggantian objek in-place, atau GC. Jangan pasang TTL pada `recipient-qrs`; retensi berlaku juga setelah QR tidak lagi dirujuk saved service. Bila commit upload belum pasti, pertahankan objek; rekonsiliasi manual terhadap `RemittanceRecipientQr` setelah aktivitas in-flight selesai.

**Rollout reader dahulu.** Terapkan migration additive, jalankan reader kompatibel dengan `REMITTANCE_RECIPIENT_V2_ENABLED=false` (default), dan pastikan semua instance serta artifact rollback memahami QR dan snapshot baru. Baru aktifkan setelah approval dan verifikasi policy bucket. Kalau perlu menghentikan write baru, matikan flag pada reader kompatibel: baca QR dan replay tetap tersedia; data v2 tidak kembali menjadi legacy. Jangan rollback ke reader sebelum fitur ini setelah write v2. Tidak ada perubahan default enam flag existing.

## Kontrak baca, harga, waktu, dan retry

- JSON sukses `{ "request_id": "…", "data": … }`; error
  `{ "request_id": "…", "error": { "code": "…", "message": "…" } }`.
  `400 VALIDATION_ERROR` dapat memuat `fields`, misalnya
  `{"inputAmount":["INVALID_PRECISION"]}`. `401` token tidak sah, `403` izin
  tidak cukup, `404` objek tidak ada/tidak terlihat, `409` konflik versi, state,
  deadline, estimasi atau payload key, `503` fitur/rate/storage tidak tersedia.
  Jangan parsing teks message sebagai kode.
- Filter Request `status` (domain), `customerStatus` (tampilan), `reference`
  (exact, case-sensitive), `createdFrom` inklusif / `createdBefore` eksklusif
  (ISO UTC); CRM juga `customerId`, `providerId`. Filter digabung AND. Default
  `page=1&limit=12`, maksimal `limit=100`, urut `createdAt DESC, id DESC`.
- `customerStatus`: `CANCELLED` menang; payout sukses → `SUCCESS`; Bill lunas
  atau bukti pending → `PROCESSING`; bukti ditolak/dana kurang → `NEEDS_ACTION`;
  sisanya review awal/ulang, `WAITING_PAYMENT` atau `EXPIRED`. Payout gagal/belum
  pasti bukan `SUCCESS`. Refund kelebihan tidak mengubah `SUCCESS`.
- Baca ulang detail sebelum mutasi. `availableActions` adalah petunjuk pada
  `serverTime`, bukan daftar seluruh endpoint atau jaminan berhasil. Lihat juga
  aksi per Payment/attempt. `expectedVersion` menunjuk resource di kolom input
  di atas, bukan selalu Request (misalnya start payout memakai Bill, sukses
  memakai attempt); pakai angka JSON atau field teks multipart. Review bukti
  menggunakan `submissionNo` saat ini. Jangan ulang otomatis pada stale `409`.
- `historicalBills` tetap menyimpan Bill sebelumnya; jangan pakai ID lama untuk
  membayar Bill baru. `recipientSnapshot`, harga final dan `issuedAt` tidak ikut
  perubahan master/quote. `ratesRecordAt` adalah waktu approve. Snapshot rekening
  Payment berasal dari master atau tujuan aktual yang direkonsiliasi CRM, bukan
  input rekening bebas dari customer.
- Detail Request menampilkan `destinationAccountSnapshot` pada setiap catatan
  refund untuk customer pemilik transaksi dan pembaca dengan `CRM_ACCESS` di
  detail CRM. `processedById` bernilai `null` pada respons customer; detail CRM
  menampilkan ID petugas. Customer lain tidak dapat membaca detail Request (`404`).
  Bukti refund tetap privat untuk pemilik atau `CRM_ACCESS`; unduh melalui
  `contentPath`, bukan object key.
- CNY/principal dua desimal; input IDR rupiah bulat **sebelum admin**, bukan
  budget total. `receiveCny = roundHalfUp(inputIdr/rate, 2)` untuk input IDR.
  `totalIdr = roundHalfUp((receiveCny + 50.00) × rate, 0)`; hitung dari Decimal,
  jangan membulatkan komponen secara terpisah lalu menjumlahkannya. Contoh CNY
  `10.00` × kurs `20.00` + admin `50.00` CNY → tagihan IDR `1200`. Quote resmi
  memakai sumber CNH; transaksi tujuan CNY. Kirim string nominal tanpa separator,
  exponent atau float. BE menghitung ulang dari snapshot. Jika
  `REMITTANCE_ESTIMATE_CHANGED`, ambil estimasi baru dan konfirmasi user sebelum
  kirim payload/key baru.
- `paymentSummary` menghitung total VERIFIED, kekurangan dan kelebihan dari
  tagihan; refund tidak mengurangi fakta dana masuk. `refundSummary` menghitung
  `dueIdr`, `refundedIdr`, `remainingIdr`: lebih bayar `max(verified−tagihan,0)`;
  pembatalan sah seluruh VERIFIED (termasuk admin); kurangi refund selesai pada
  Bill yang sama. Jangan transfer refund lagi hanya karena respons hilang.
- Batas awal 24 jam sejak approve. Bukti customer harus **selesai diterima**
  server sebelum batas (eksklusif); waktu PUT/review tidak menghitung keterlambatan.
  Pending tidak expired hanya karena CS belum review. Top-up memakai Bill yang
  sama dan window sendiri; replacement memakai Payment yang sama dan
  `payments[].replacementDueAt`, bukan `resubmissionDueAt` legacy. Setelah
  deadline, tindak lanjut CRM; jangan pindahkan dana atau gunakan Bill historis.
- Untuk operasi ber-key, buat satu key per niat (`[A-Za-z0-9._~-]`, 1–128 karakter).
  Jika respons hilang, ulang **aktor, endpoint, key, payload dan versi asli**;
  multipart memakai byte/urutan file yang sama. Receipt sukses mengembalikan
  hasil asli, bukan state terbaru, bahkan setelah flag write off; key sama
  dan payload berbeda → `409`. Setelah replay baca ulang detail. Untuk koreksi
  dan approve tanpa key, baca detail/timeline dulu dan cocokkan hasil; jangan
  mengirim ulang dengan versi baru tanpa keputusan operator.

## Smoke manual tanpa mobile (hanya sandbox)

Sebelum memulai, set enam flag berikut pada **environment proses API sandbox**
yang melayani `BASE`, bukan pada shell yang hanya menjalankan `curl`:

```dotenv
REMITTANCE_REVIEW_ENABLED=true
REMITTANCE_PAYMENT_SUBMIT_ENABLED=true
REMITTANCE_PAYMENT_REVIEW_ENABLED=true
REMITTANCE_PAYMENT_LIFECYCLE_ENABLED=true
REMITTANCE_PAYOUT_ENABLED=true
REMITTANCE_REFUND_ENABLED=true
```

Flag tersebut masing-masing membuka koreksi/approve, submit bukti dan top-up,
verify/reject, aksi lifecycle (cancel sebelum bayar, reopen, replacement),
payout, serta refund dan penanganan CS terkait. Replacement memerlukan flag
lifecycle **dan** submit. Jika proses sudah berjalan, hentikan dan jalankan ulang
proses API sandbox dengan environment yang diperbarui; mengedit file env atau
mengekspor variabel di terminal lain tidak mengubah environment proses lama.
Lakukan hal yang sama ketika mematikan flag untuk menguji replay. Gunakan
instance dan data sandbox yang sama. Ini setup pengujian, bukan prosedur
aktivasi production; default flag dan konfigurasi operasional tidak diubah.

1. Gunakan PostgreSQL disposable, kredensial sintetis dan storage fake untuk
   suite, atau bucket nonoperasional yang policy-nya melindungi bukti khusus
   smoke manual. Gunakan konfigurasi [storage privat](#storage-privat). Jalankan
   `pnpm --filter api exec prisma migrate deploy` dan `pnpm --filter api build`
   dengan env sandbox eksplisit. Migration `20261228120100_seed_remittance_providers`
   sudah seed enam provider; tidak ada seed rekening. Buat rekening dummy via
   CRM dan pakai identitas customer/CRM sandbox. Gunakan `/auth/login` untuk
   token; lihat [setup API](../../apps/api/README.md) untuk provisioning staff.
   Matikan scheduler (`RMB_RATE_SCHEDULER_ENABLED=false`, deployment env
   `development`, tanpa `API_CO_ID_KEY`); untuk quote manual isi fixture lokal
   `RmbRateSnapshot` (bca/CNH/tt-counter, timestamp sekarang, kurs sintetis),
   tautkan `RmbRateSettings.currentSnapshotId` singleton `bca-cnh-tt-counter`.
   Migration seed settings bukan seed quote. Jangan pakai kredensial live.
2. Dengan Bearer customer, list provider, buat service, ambil `/rmb-rate`,
   lalu `POST /remittance/requests`, `Idempotency-Key: smoke-request-1`, JSON
   `{"serviceId":"<service UUID>","inputCurrency":"CNY","inputAmount":"10.00","snapshotVersion":"<quote snapshotVersion>"}`.
   Simpan `data.id`, `data.version` dan cek `data.customerStatus=PENDING_REVIEW`.
3. Dengan token CRM, PATCH Request pakai
   `{"expectedVersion":1,"fullName":"Penerima Sandbox","confirmedRate":"20.00"}`;
   approve pakai versi hasil PATCH. Simpan ID/versi Bill, lihat tagihan `1200`
   dan `WAITING_PAYMENT` pada detail customer.
4. Unggah PNG sintetis; isi `BASE`, `BILL`, `CUSTOMER` dan `ACCOUNT` dari sandbox:

   ```sh
   curl -sS "$BASE/remittance/bills/$BILL/payments" \
     -H "Authorization: Bearer $CUSTOMER" -H 'Idempotency-Key: smoke-pay-1' \
     -F "paymentBankAccountId=$ACCOUNT" -F 'proofs=@sandbox.png;type=image/png'
   ```

   Dengan token CRM verify Payment:
   `{"expectedVersion":1,"submissionNo":1,"verifiedAmountIdr":"1200"}`
   dan key baru. Detail menunjukkan Bill `PAID`, remit `PROCESSING`. Start payout
   dengan versi Bill terbaru, lalu succeed multipart dengan versi attempt,
   `transferReference` dummy dan gambar sintetis; cek `SUCCESS` dan unduh dua
   dokumen dengan Authorization. Customer lain harus mendapat `404`.
5. Pakai Request terpisah untuk uji reject → replacement (ID Payment tetap),
   verify kurang → top-up (ID Bill tetap), expiry → reopen/approve (ID Bill baru),
   `UNKNOWN` → rekonsiliasi attempt sama → hanya jika gagal terkonfirmasi buat
   attempt baru. Coba lebih bayar dan refund sebagian/sisanya, serta cancel
   sebelum payout dan review bukti pending → refund penuh. Setelah flag write
   dimatikan cek detail, dokumen, replay exact dan penolakan write baru terkait.

## Storage privat

- Pakai `SPACES_REGION`, `SPACES_ENDPOINT` (HTTPS), `SPACES_BUCKET`,
  `SPACES_ACCESS_KEY_ID`, dan `SPACES_SECRET_ACCESS_KEY` yang sama dengan
  artikel/avatar. Runtime baru tidak membaca `REMITTANCE_PROOF_STORAGE_*`.
  Pertahankan `SPACES_ARTICLE_PREFIX` dan `SPACES_AVATAR_PREFIX` seperti semula.
  Tambahkan salah satu nilai prefix sesuai environment:

  ```dotenv
  SPACES_REMITTANCE_PREFIX=remittance/development
  # Staging: remittance/staging
  # Production: remittance/production
  ```

- Upload baru membuat `<prefix>/payment-proofs/<uuid>`,
  `<prefix>/payout-proofs/<uuid>`, `<prefix>/refund-proofs/<uuid>`, atau
  `<prefix>/recipient-qrs/<uuid>`.
  Prefix wajib saat upload baru, maksimal 972 karakter setelah trim, dengan
  segmen ASCII huruf/angka/`_`/`-` dipisah satu `/`; tanpa slash awal/akhir,
  segmen kosong, traversal atau escape. Jika invalid, upload baru mendapat
  `503` sebelum PUT. Flag `REMITTANCE_*_ENABLED` tetap default `false` dan
  mengatur fitur, bukan koneksi storage.
- Perbarui environment proses API lalu restart; untuk Compose `env_file`,
  buat ulang container API dengan konfigurasi baru (restart container saja
  tidak memuat env baru). Ikuti prosedur perubahan konfigurasi deployment
  yang disetujui; pemeriksaan recovery existing dapat meminta maintenance
  untuk perubahan env yang belum diizinkan eksplisit. Pertahankan env lama
  yang dibutuhkan artifact rollback sampai kompatibilitas terverifikasi.
- Shared bucket **bukan** shared akses publik. Bukti tidak mengirim ACL
  `public-read`, memakai `Cache-Control: private, no-store`, dan tidak
  menggunakan public media URL atau CDN. Artikel/avatar tetap memakai jalur
  publik existing. Prefix hanya namespace, bukan pembatas akses: policy
  tidak boleh memberi baca/list anonim untuk key bukti atau QR, termasuk prefix
  lama, atau mengeksposnya lewat CDN. Verifikasi GET anonim ke origin dan CDN
  gagal dan listing anonim tidak menampilkan key. Pastikan unduh QR dan bukti
  melalui API berizin berhasil dan media publik tetap berfungsi;
  lakukan pada bucket nonoperasional sebelum rilis. Kredensial API perlu
  put/get/delete yang sesuai. Policy aktual belum diubah atau diverifikasi.
- Baca dan hapus memakai `storageKey` persis tanpa menambahkan prefix aktif.
  Bukti lama tetap dapat diakses bila objek masih ada di `SPACES_BUCKET`.
  Jika bucket bukti sebelumnya berbeda, `storageKey` tidak menyimpan bucket
  asal. **Jangan cutover sebelum ada rencana transisi:** inventarisasi key dan
  bucket asal, siapkan dan verifikasi objek privat dengan key identik di bucket
  tujuan, dan pastikan kandidat serta target rollback bisa membaca bukti lama
  dan baru. Sesuaikan konfigurasi rollback atau hentikan cutover jika tidak
  kompatibel. Tidak ada fallback lintas bucket atau pemindahan otomatis.
- Bukti tetap 1–5 file JPEG/PNG/WebP, maksimal 5 MiB/file, field berulang
  `proofs`; konten divalidasi. Unduh raw dengan token, `attachment`, dan
  `no-store`, hanya untuk pemilik atau `CRM_ACCESS`.
- PUT dan COMMIT tidak atomik lintas storage/DB. Jika COMMIT belum pasti, retry
  receipt asli, **jangan hapus objek**. Untuk rekonsiliasi orphan, operator
  berizin periksa kegagalan cleanup/commit, cocokkan object key terhadap **ketiga**
  tabel proof pada DB otoritatif, tunggu in-flight upload/retry selesai dan
  periksa ulang sebelum menghapus orphan terkonfirmasi sesuai kebijakan retensi.
  Objek yang masih direferensikan, bukti lama, dan hasil yang belum pasti jangan
  dihapus. Objek referensi yang hilang merupakan insiden terpisah, bukan orphan.
  Tidak ada GC endpoint atau job otomatis MVP.

## Aktivasi production (bukan langkah smoke)

- Default enam flag `false`. Setelah migration dan **seluruh** reader serta
  target rollback kompatibel, aktifkan bertahap setelah approval:
  `REMITTANCE_REVIEW_ENABLED` → `REMITTANCE_PAYMENT_SUBMIT_ENABLED` →
  `REMITTANCE_PAYMENT_REVIEW_ENABLED` → `REMITTANCE_PAYMENT_LIFECYCLE_ENABLED` →
  `REMITTANCE_PAYOUT_ENABLED` → `REMITTANCE_REFUND_ENABLED`. Config backend
  memisahkan flag; urutan ini prosedur rollout, bukan enforcement dependency.
  Submit Request/master dan read existing bukan sakelar global. Replay sukses
  tidak membuka write baru; saat refund off dan review tetap aktif, bukti pending
  pada Request yang sudah dibatalkan masih dapat direview.
- Provisional: CRM koreksi setelah approve hanya jika memastikan belum transfer
  dan belum ada bukti; CRM catat bukti rekening nonaktif/terlambat/lunas hanya
  pada Bill terkait yang live dan setelah cocokkan tujuan aktual. Bill historis
  atau identitas bank/nomor master yang sudah ditimpa tidak dipulihkan otomatis.
  Cancel tidak diizinkan jika payout `PROCESSING`, `UNKNOWN`, `SUCCEEDED`;
  selesaikan rekonsiliasi manual. Tidak ada gateway/bank integration, wallet,
  settlement/reversal otomatis, workflow refund, realtime, UI, atau integrasi mobile.
- Sebelum aktivasi, cocokkan SHA dan digest image yang benar-benar akan berjalan
  (kandidat dan rollback), ulang rehearsal disposable antarartifact, dan validasi
   policy bucket bersama nonoperasional termasuk penolakan akses anonim ke
   key lama dan semua subprefix baru, termasuk `recipient-qrs`, serta akses aplikasi. Selesaikan transisi
   bila bucket asal berbeda. **Jangan rollback ke reader sebelum Fase 10 setelah write Fase 10.**
  Matikan flag pada reader kompatibel bila perlu. Lihat
  [checkpoint Fase 11](01-implementation-phases.md#fase-11--pemeriksaan-menyeluruh-dan-handoff-api)
  untuk batas bukti lokal; ini bukan approval production.