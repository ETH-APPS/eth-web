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
| `GET, POST /remittance/services`; `PATCH /remittance/services/:id` | List atau kelola service sendiri; `providerId`, `accountIdentifier`, `phone`, `fullName` opsional |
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
   suite, atau bucket **privat nonoperasional** khusus smoke manual. Jalankan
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

- Konfigurasi `REMITTANCE_PROOF_STORAGE_{REGION,ENDPOINT,BUCKET,ACCESS_KEY_ID,SECRET_ACCESS_KEY}`
  terpisah dari public media. Proses API perlu put/get/delete scoped ke
  `payment-proofs/`, `payout-proofs/`, `refund-proofs/`; tanpa public ACL/policy
  atau CDN. 1–5 file JPEG/PNG/WebP, maksimal 5 MiB/file, field berulang `proofs`;
  konten divalidasi. Unduh raw dengan token, safe headers dan `no-store`.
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
  policy bucket nonoperasional termasuk penolakan akses anonim dan akses aplikasi
  ketiga prefix. **Jangan rollback ke reader sebelum Fase 10 setelah write Fase 10.**
  Matikan flag pada reader kompatibel bila perlu. Lihat
  [checkpoint Fase 11](01-implementation-phases.md#fase-11--pemeriksaan-menyeluruh-dan-handoff-api)
  untuk batas bukti lokal; ini bukan approval production.