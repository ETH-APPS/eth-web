# Planning remittance MVP — recap

Status: **recap keputusan produk dan rancangan teknis**. Fase 1–11 lolos review
lokal, termasuk review ulang dokumentasi Fase 11. Handoff integrasi tersedia;
aktivasi production masih memerlukan verifikasi dan persetujuan terpisah.
[Handoff API](02-api-handoff.md) mendokumentasikan visibilitas snapshot tujuan
refund untuk pemilik dan setup smoke sandbox tanpa feature flag remittance.
Revisi ini tidak mengubah perilaku API atau status kesiapan aktivasi production.
Dokumen ini menggantikan usulan/alternatif sebelumnya dalam percakapan. Tidak ada
schema Prisma, migration, endpoint, UI, commit, atau push yang dibuat melalui
pekerjaan planning ini. Implementasi akan dilakukan terpisah.

Referensi awal: `eth-mobile/docs/REMITTANCE_FLOW.md` pada repository mobile saudara,
serta gambar flow mobile yang diberikan pengguna. Keputusan terbaru di sini
menggantikan bagian referensi/mock yang berbeda. Nama field, path, tipe database,
dan pengaman teknis adalah rancangan untuk direview saat implementasi.

Pelaksanaan mengikuti [fase implementasi bertahap](01-implementation-phases.md).
Kerjakan satu fase per checkpoint agar hasil bisa diperiksa pengguna; jangan
mengimplementasikan seluruh recap sekaligus.

## 1. Scope dan keputusan produk

- Revisi penerima setelah Fase 11: Alipay (`alipay`) memilih QR atau PHONE;
  WePay adalah WeChat Pay (`wechat-pay`), QR saja; Bank of China
  (`bank-of-china`) memakai BANK_ACCOUNT. Satu service menyimpan satu tujuan.
  `fullName` wajib pada ketiganya, dan untuk bank berarti nama pemilik rekening.
  Rekening adalah string; tidak ada lookup, OCR, atau decoding QR. Alibaba,
  1688, dan Taobao tetap memakai kontrak legacy. Lihat [kontrak dan rollout
  penerima QR](02-api-handoff.md#penerima-bermetode-dan-qr-privat); bagian schema
  MVP di bawah mencatat bentuk awal, bukan bentuk baru untuk provider tersebut.
- Transfer masuk customer dan transfer keluar perusahaan semuanya manual.
- Enam provider aktif di awal: Alipay, Bank of China, WeChat Pay, Alibaba, 1688,
  Taobao. CS/Admin dapat mengelola provider dan rekening perusahaan di CRM.
- Customer memilih service tersimpan yang sudah mencakup provider dan penerima,
  atau membuatnya dahulu. Master provider dan service customer tetap dua tabel.
- Istilah final `RemittanceService` menggantikan usulan `RemittanceRecipient`;
  bukan dua tabel terpisah. Customer memilih tujuan menggunakan satu `serviceId`.
- Draft request cukup lokal. Request backend dibuat hanya saat Request Remit.
- Form nominal dapat diedit dari IDR atau CNY, saling menghitung otomatis memakai
  kurs BE. Estimasi kurs, nominal, admin, dan total tersedia sebelum submit.
- Admin **50 CNY** di luar nominal yang diterima penerima; tidak ada voucher MVP.
- Angka limit 900 juta pada gambar hanya UI yang akan dihapus, bukan limit BE.
  Validasi nominal positif dan batas representasi teknis tetap diterapkan.
- CS dapat memperbaiki provider, penerima, nominal, dan kurs setelah konfirmasi
  customer lewat WhatsApp. Tidak ada flow Minta Perbaikan/resubmit koreksi customer.
- Koreksi tujuan oleh CS pada Request sekaligus memperbarui service tersimpan
  asal. Request lain tetap memakai salinan tujuan masing-masing; Bill historis
  tidak berubah. Perubahan nominal/kurs tidak menjadi atribut service tersimpan.
- Simpan Perubahan dan Approve adalah aksi berbeda. Approve membuat Bill final;
  PATCH hanya diperlukan jika ada koreksi. Tidak perlu persetujuan harga tambahan
  dari customer.
- Waiting Payment menampilkan Bill; tombol Payment membuka Complete Payment.
- Customer memilih rekening perusahaan dan submit bukti di Complete Payment.
  Membuka form/memilih rekening belum membuat Payment.
- Banyak rekening perusahaan dapat aktif **bersamaan**. Tidak ada aturan hanya
  satu rekening utama aktif atau kewajiban menggunakan BCA saja.
- Submit bukti diterima BE membuat Payment PENDING_REVIEW dan status customer
  WAITING_PAYMENT_REVIEW selama Bill belum lunas.
- CS memverifikasi nominal aktual diterima. Payout hanya setelah Bill lunas.
- CS menekan Mulai Payout, mentransfer manual, lalu memasukkan referensi dan bukti
  transfer keluar sebelum menandai berhasil.
- Completed/Remittance Sent dan detail Success mewakili satu hasil payout sukses.
  Timer, WhatsApp, dan navigasi aplikasi tidak mengubah status bisnis.
- Dokumen masuk, keluar, dan refund transaksi sendiri dapat dilihat customer.
  Dokumen lama/ditolak tetap terlihat dengan label yang jelas.
- Pengelolaan akun/role, warehouse, integrasi mobile, realtime/push, payment gateway,
  integrasi bank China, voucher, dan lookup/autofill akun tidak dikerjakan di MVP ini.

## 2. Flow utama

Diagram per kasus, termasuk kurang/lebih bayar, replacement, expired, payout,
pembatalan, refund, serta retry tersedia di
[activity diagram remittance](03-activity-diagrams.md).

```mermaid
flowchart TD
  A[Pilih atau tambah service tersimpan] --> B[Isi nominal IDR atau CNY\nEstimasi kurs BE + admin + total]
  B --> C[Request Remit\nRequest PENDING_REVIEW]
  C --> D[CS review\nKoreksi opsional lewat PATCH]
  D -->|Tidak dapat diproses + alasan| X[Request CANCELLED]
  D -->|Approve| E[Request APPROVED\nBill AWAITING_PAYMENT\n24 jam]
  E --> F[Waiting Payment: rincian final]
  F --> G[Complete Payment\nPilih rekening + transfer + bukti]
  G --> H[Payment PENDING_REVIEW\nCustomer WAITING_PAYMENT_REVIEW]
  H --> I[CS memeriksa dana aktual]
  I -->|Bukti ditolak| J[Payment REJECTED\nUpload pengganti pada Payment sama]
  J --> H
  I -->|Dana kurang| K[Payment VERIFIED\nTransfer tambahan pada Bill sama]
  K --> H
  I -->|Dana cukup atau lebih| L[Bill PAID]
  L --> M[CS Mulai Payout\nPayout PROCESSING]
  M -->|Referensi + bukti + hasil sukses| N[Payout SUCCEEDED\nCustomer Success]
```

Opening/refocus/timer tidak otomatis membuat request, menyetujui, mengirim bukti,
memverifikasi dana, atau menandai payout berhasil. UI membaca status otoritatif BE.

## 3. Harga, waktu, dan sumber kurs

### Perhitungan

- Input CNY menentukan nominal penerima. Input IDR adalah nilai konversi sebelum
  admin, bukan budget total termasuk admin.
- Input IDR -> `receiveAmountCny = roundHalfUp(inputIdr / rate, 2)`.
- Input CNY -> konversi IDR dihitung dari CNY dikali kurs.
- `totalPayableIdr = roundHalfUp((receiveAmountCny + 50.00) * confirmedRate, 0)`.
- CNY dua desimal; total IDR rupiah bulat. Perhitungan Decimal, bukan floating point.
  Pembulatan CNY saat konversi input IDR terpisah dari pembulatan total satu kali
  di hasil akhir. Konversi balik dapat berselisih beberapa rupiah dari IDR input.
- Bill mengambil nominal CNY dua desimal yang disepakati, bukan angka mock yang
  tidak konsisten. API mengirim angka finansial sebagai decimal string.
- Jika CS hanya mengubah kurs, CNY tetap dan IDR berubah otomatis. CS tetap boleh
  mengoreksi nominal CNY secara eksplisit sebelum approval.
- Kurs global baru tidak mengubah Bill yang sudah diterbitkan.

### Sumber estimasi dan receipt

- Reuse endpoint kurs BE existing `GET /rmb-rate`, termasuk `estimatedRate`,
  `adminFeeRmb`, `snapshotVersion`, `sourceFetchedAt`, dan `validUntil`.
- Rate existing memakai referensi BCA CNH; jangan mengubah metadata sumber menjadi
  CNY. Label mata uang tujuan remit tetap CNY. CS menetapkan kurs final transaksi.
- BE memvalidasi input dan menghitung sendiri; nilai kurs/total kiriman client
  bukan sumber otoritatif.
- Rancangan teknis submit: kirim `snapshotVersion` dan input asli IDR/CNY. Jika
  estimasi berbeda/kedaluwarsa, kembalikan conflict `REMITTANCE_ESTIMATE_CHANGED`
  atau unavailable bila belum ada kurs valid; tidak diam-diam mengganti rincian
  estimasi yang dilihat customer. Refresh estimasi, lalu ulang submit memakai key
  baru untuk payload baru. Replay idempotency yang sudah berhasil didahulukan
  sebelum memeriksa perubahan kurs/status saat ini.
- Waktu sumber estimasi disimpan di Request. Pada Bill final, Rates Record adalah
  **waktu CS approve**, menggunakan issuedAt, bukan sourceFetchedAt kurs awal.
- Rancangan tipe: CNY Decimal(20,2), kurs Decimal(14,2), IDR Decimal(24,0), timestamp
  Timestamptz(6). Ini batas teknis penyimpanan, bukan janji batas bisnis tertentu.
  Uji rentang hasil perkalian agar overflow ditolak sebelum menulis DB.

## 4. Schema domain

Semua ID internal UUID. `?` berarti nullable. Tabel baru bersifat additive.
Tidak ada sistem tabel revisi request lengkap; input awal dan koreksi ditelusuri
lewat ActivityLog, sedangkan Bill menyimpan snapshot final.

### 4.1 RemittanceProvider — master global

`id`, `code` unique, `name`, `category` BANK/E_WALLET/PLATFORM, `isActive`,
`sortOrder`, `createdAt`, `updatedAt`, `supportedRecipientMethods` (daftar enum
yang dikelola CRM), dan `logoStorageKey` (opsional, internal).

`code` permanen, bukan sumber aturan metode. Backfill awal hanya Alipay, WePay,
dan Bank of China; provider lain tetap `[]` (legacy). Logo CRM opsional dan API
hanya mengembalikan `logoUrl` atau `null`; integrasi UI bukan scope ini. Provider
nonaktif memblokir request baru, termasuk dari service tersimpan; transaksi
yang sudah ada tetap dapat ditangani. Lihat [kontrak provider CRM](02-api-handoff.md#konfigurasi-provider-dan-logo-crm).

### 4.2 RemittanceService — service/penerima tersimpan customer

`id`, `customerId`, `providerId`, `accountIdentifier`, `fullName?`, `phone`,
`createdAt`, `updatedAt`.

- Customer dapat memiliki beberapa service tersimpan pada provider sama.
- accountIdentifier adalah nomor rekening untuk bank atau ID akun untuk service
  lain. Jangan menyamakan nomor rekening perusahaan dengan rekening penerima.
- Nama boleh kosong saat customer menyimpan, tetapi sebelum approve harus lengkap
  bersama provider, akun/rekening, dan telepon. Tidak ada lookup nama otomatis.
- Field cabang/kode bank khusus ditambahkan nanti bila kebutuhan CS sudah jelas;
  tidak diwajibkan berdasarkan asumsi. Validasi format spesifik tidak dikarang.
- Koreksi tujuan Request dan update service asal dilakukan atomik, bila service
  asal masih ada dan milik customer yang sama. Jangan menciptakan ulang service
  yang sudah tidak ada. Request lain tidak diubah.

### 4.3 RemittanceRequest — transaksi dan data kerja review

| Field | Fungsi |
| --- | --- |
| id | Internal UUID |
| reference | Identitas manusia unik, tetap sepanjang umur Request |
| customerId | Pemilik Request |
| serviceId? | Service tersimpan asal; create wajib memilih service milik customer |
| providerId | Provider tujuan kerja, ditentukan BE dari service; bukan input ID terpisah customer |
| recipientData | JSON fullName, accountIdentifier, phone untuk transaksi ini |
| receiveAmountCny | Nominal CNY kerja yang dapat dikoreksi CS sebelum approve |
| estimatedRate | Kurs BE saat submit awal |
| estimatedRateSourceAt | Waktu sumber kurs awal |
| estimatedRateVersion | snapshotVersion kurs estimasi untuk trace |
| adminFeeCny | 50.00 untuk MVP |
| estimatedTotalPayableIdr | Total estimasi awal termasuk admin |
| confirmedRate? | Kurs koreksi opsional dari CS; saat approve diisi dengan kurs final (kurs koreksi jika ada, jika tidak `estimatedRate` tersimpan) |
| version | Integer kontrol edit bersamaan, bukan nomor revisi bisnis |
| cancelledById?, cancelledAt?, cancellationReason? | Pembatalan; alasan wajib untuk aksi CS |
| createdAt, updatedAt | Waktu pencatatan |

Status: **PENDING_REVIEW / APPROVED / CANCELLED**.

Catatan aktivitas create menyimpan input asli (mata uang dan nominal input,
provider/penerima/CNY dan rincian estimasi hasil validasi BE). Estimasi awal tidak
berubah ketika CS mengoreksi data kerja. Preview koreksi dihitung, tidak perlu
kolom total preview. Invoice final ada pada Bill. Tidak ada field rekening
penerimaan perusahaan di Request.

### 4.4 RemittanceBill — snapshot final dan tagihan

`id`, `requestId`, `billNumber` unique, `status`, `recipientSnapshot` JSON,
`receiveAmountCny`, `confirmedRate`, `adminFeeCny`, `totalPayableIdr`, `issuedById`,
`issuedAt`, `expiresAt`, `resubmissionDueAt?`, `topUpDueAt?`, `version`, `updatedAt`.

Snapshot penerima: providerId, providerCode, providerName, fullName,
accountIdentifier, phone. Field bank tambahan ikut snapshot bila kelak dibutuhkan.

Status: **AWAITING_PAYMENT / PAID / EXPIRED / CANCELLED**.

- Bill terbit pada Approve, bersama perubahan Request dan ActivityLog dalam satu
  transaksi database. Request dapat punya Bill historis, satu payable Bill aktif.
- Harga/penerima/issuedAt/expiresAt awal dikunci. Status dan window upload boleh
  berubah sesuai workflow. resubmissionDueAt terpisah dari expiresAt awal.
- Total verified/remaining/overpaid dihitung dari Payment; tidak perlu kolom saldo
  yang diisi bebas oleh CS. PAID jika jumlah dana VERIFIED >= totalPayableIdr.
- Bill PAID tetap mencatat fakta pelunasan meskipun kemudian ada refund. Request
  cancellation dan refund tidak menghapus riwayat dana masuk.

### 4.5 PaymentBankAccount — rekening penerimaan perusahaan

`id`, `bankName`, `accountNumber` string, `accountHolderName`, `isActive`,
`createdAt`, `updatedAt`.

- Boleh banyak rekening dan semuanya aktif bersamaan. BCA hanya contoh umum.
- CS/Admin mengelola; rekening pernah dipakai tidak dihapus permanen.
- Customer memilih saat Complete Payment. Daftar menampilkan rekening aktif.
- Payment menyimpan FK dan snapshot detail rekening saat submit, sehingga riwayat
  tidak mengikuti perubahan master sesudahnya.
- Pengguna menegaskan banyak rekening aktif, bukan menetapkan aturan identitas
  rekening immutable. Hindari menimpa tujuan rekening yang sedang ditampilkan
  customer; untuk pergantian identitas rekening, rekomendasi operasional adalah
  membuat rekening baru dan menonaktifkan yang lama. Ini bukan pembatasan baru
  bahwa hanya satu rekening boleh aktif.
- Bukti transfer terlanjur ke rekening nonaktif dapat dicatat/ditangani CS pada
  Bill terkait, dengan detail tujuan transfer aktual. Bukan meminta transfer ulang.

### 4.6 RemittancePayment — satu transfer masuk nyata

`id`, `billId`, `paymentBankAccountId`, `bankAccountSnapshot` JSON, `status`,
`verifiedAmountIdr?`, `reviewedById?`, `reviewedAt?`, `rejectionReason?`, `version`,
`createdAt`, `updatedAt`; relasi banyak `proofs`.

Status: **PENDING_REVIEW / REJECTED / VERIFIED**.

- Baru dibuat saat Send Payment Proof diterima; bukan saat halaman dibuka atau
  rekening dipilih. Nominal aktual diisi CS setelah memeriksa mutasi rekening.
- Transfer tambahan = Payment baru. Bukti pengganti transfer sama = Payment sama,
  submissionNo baru; kembali PENDING_REVIEW. Jangan menghitung uang dua kali.
- Underpayment tetap VERIFIED pada nominal aktual; Bill belum lunas sampai cukup.
- ReviewedBy/At adalah review terakhir; riwayat per pengiriman/keputusan disimpan
  dalam ActivityLog dengan paymentId dan submissionNo, tidak ditimpa.
- Snapshot rekening mengikuti detail transfer yang diketahui BE/CS. Jangan menerima
  JSON rekening arbitrary dari customer sebagai data otoritatif. Untuk penanganan
  rekening lama/nonaktif, CS mencocokkan detail tujuan aktual dari bukti/mutasi.

### 4.7 RemittancePaymentProof — file bukti masuk

`id`, `paymentId`, `submissionNo`, `storageKey`, `originalFilename?`, `mimeType`,
`sizeBytes`, `uploadedById`, `uploadedAt`.

Satu submissionNo mengelompokkan 1–5 file pada satu pengiriman. Versi lama tidak
dihapus/ditimpa. Status review relevan dibaca dari riwayat keputusan submission,
bukan memberi seluruh file lama status review terbaru Payment.

### 4.8 RemittancePayoutAttempt — satu percobaan transfer keluar

`id`, `billId`, `attemptNo`, `status`, `processedById`, `transferReference?`,
`failureReason?`, `completedAt?`, `version`, `createdAt`, `updatedAt`; banyak proofs.

Status: **PROCESSING / SUCCEEDED / FAILED / UNKNOWN**.

- Ini nama final; tidak ada tabel RemittanceTransferAttempt tambahan.
- Mulai Payout hanya pada Bill PAID dan Request APPROVED; tidak otomatis dipicu
  verifikasi Payment. Tujuan/nominal diambil dari Bill, bukan service terbaru.
- SUCCEEDED wajib nomor referensi dan minimal satu bukti, lalu customer Success.
- FAILED boleh attempt baru, same Bill dan dana masuk; tidak ada admin tambahan.
- UNKNOWN harus diperiksa hasilnya sebelum retry; PROCESSING/UNKNOWN memblokir
  attempt baru dan pembatalan sampai hasil transfer jelas.
- Maksimal satu attempt terbuka/tidak pasti dan satu attempt sukses per Bill.
  Tidak boleh dua Bill pada Request sama masing-masing menghasilkan payout sukses.

### 4.9 RemittancePayoutProof — file bukti keluar

`id`, `payoutAttemptId`, `storageKey`, `originalFilename?`, `mimeType`, `sizeBytes`,
`uploadedById`, `uploadedAt`.

Mendukung banyak file; mengganti/menambah bukti tidak berarti transfer baru.
Bukti dan perubahannya tetap dapat ditelusuri melalui ActivityLog.

### 4.10 RemittanceRefund — catatan refund selesai, sederhana

**Tidak membuat antrean status refund PENDING/COMPLETED/CANCELLED pada MVP.**
Sesuai arahan terakhir pengguna, cukup catat refund yang benar-benar sudah
ditransfer. Ini menyederhanakan usulan 10 yang belum disepakati enum-nya.

`id`, `billId`, `amountIdr`, `reason`, `destinationAccountSnapshot` JSON,
`refundReference`, `processedById`, `refundedAt`, `createdAt`; banyak proofs.

- Satu record = satu transfer refund aktual yang selesai. Nominal, tujuan,
  referensi, dan bukti wajib sebelum record berhasil dibuat.
- Bila belum ditransfer, belum ada record refund selesai. Tampilkan sisa yang
  perlu dikembalikan sebagai nilai turunan, tanpa status workflow baru.
- Lebih bayar: kewajiban refund = verifiedTotal - totalPayableIdr.
- Pembatalan tanpa payout berhasil: kewajiban refund = seluruh dana VERIFIED,
  termasuk komponen admin. Kurangi refund selesai untuk menghitung sisa kewajiban.
- Tolak refund melebihi sisa kewajiban; cegah dua CS mengembalikan saldo sama.
- Beberapa record hanya bila memang beberapa transfer refund nyata. Tidak membuat
  attempt retry/approval/refund gateway atau dompet saldo pada MVP.
- Customer dapat melihat refund selesai dan sisa yang belum dikembalikan. Remit
  Success dapat tetap Success sambil menunggu pengembalian kelebihan.
- Catatan transfer aktual tidak dihapus/diedit bebas sebagai cara membalik uang.
  Kesalahan pencatatan yang membutuhkan koreksi akuntansi di luar alur sederhana
  ditangani sebagai pengembangan berikutnya, bukan transfer refund otomatis.
- Referensi refund unik per Bill. Guard saldo dan idempotency mencegah pencatatan
  berlebih melalui API, bukan transfer manual di luar sistem.

### 4.11 RemittanceRefundProof — file bukti refund selesai

`id`, `refundId`, `storageKey`, `originalFilename?`, `mimeType`, `sizeBytes`,
`uploadedById`, `uploadedAt`.

### 4.12 RemittanceActivityLog — timeline transaksi

`id`, `requestId`, `actorId?`, `action`, `metadata` JSON, `createdAt`.

Append-only, log aktivitas bisnis penting; bukan log setiap halaman dibuka.
Metadata memuat ID Bill/Payment/submissionNo/Payout/refund terkait, alasan, dan
nilai sebelum/sesudah koreksi. Aktor kosong untuk sistem. Timeline utama CRM;
response customer hanya mengekspos informasi yang relevan, bukan seluruh metadata
internal. Jangan menulis rekening/PII/bukti ke log HTTP umum tanpa kebutuhan.

### Relasi inti

```mermaid
erDiagram
  RemittanceProvider ||--o{ RemittanceService : provider
  User ||--o{ RemittanceService : owns
  User ||--o{ RemittanceRequest : requests
  RemittanceService o|--o{ RemittanceRequest : source
  RemittanceRequest ||--o{ RemittanceBill : bills
  RemittanceRequest ||--o{ RemittanceActivityLog : timeline
  RemittanceBill ||--o{ RemittancePayment : incoming
  PaymentBankAccount ||--o{ RemittancePayment : receives
  RemittancePayment ||--o{ RemittancePaymentProof : proofs
  RemittanceBill ||--o{ RemittancePayoutAttempt : outgoing
  RemittancePayoutAttempt ||--o{ RemittancePayoutProof : proofs
  RemittanceBill ||--o{ RemittanceRefund : refunds
  RemittanceRefund ||--|{ RemittanceRefundProof : proofs
```

Jumlah tabel tidak berarti setiap request langsung membuat semua row. Saat submit
hanya Request + aktivitas + pencatatan idempotency; Bill saat approve; Payment dan
bukti saat submit; Payout saat Mulai Payout; Refund hanya bila benar-benar terjadi.

## 5. customerStatus dan response detail

Enum wire: PENDING_REVIEW, WAITING_PAYMENT, WAITING_PAYMENT_REVIEW, PROCESSING,
NEEDS_ACTION, SUCCESS, EXPIRED, CANCELLED. Tidak ada NEEDS_REVISION atau COMPLETED terpisah.

Urutan penentuan utama:

1. Request CANCELLED -> CANCELLED; info refund terpisah.
2. Ada payout SUCCEEDED -> SUCCESS; refund kelebihan tidak mengubah Success.
3. Bill aktif PAID -> PROCESSING, walaupun ada Payment pending tambahan atau
   payout PROCESSING/UNKNOWN/FAILED.
4. Request APPROVED, Bill aktif belum lunas, ada Payment PENDING_REVIEW ->
   WAITING_PAYMENT_REVIEW. Berlaku juga untuk replacement dan top-up yang
   diterima tepat waktu setelah deadline kemudian terlewati.
5. Tanpa Payment pending, bukti ditolak/dana kurang -> NEEDS_ACTION.
   Deadline habis berarti tindak lanjut CS, bukan tagihan awal baru otomatis.
6. Tanpa Payment pada Bill aktif -> WAITING_PAYMENT atau EXPIRED sesuai deadline.
7. Request PENDING_REVIEW -> PENDING_REVIEW, termasuk proses ulang Bill expired.

Mobile memakai `data.customerStatus`. Payment PENDING_REVIEW berbeda dari Request
PENDING_REVIEW; Payment pada Bill historis tidak menentukan status Bill aktif.

Payout FAILED tanpa hasil sukses tetap tahap penanganan CS/PROCESSING; tampilkan
pesan operasional yang sesuai tanpa menjanjikan dana sudah terkirim. Request
APPROVED pada tahap lanjut tidak berubah menjadi status pembayaran/payout.

Detail response menyediakan request/reference, customerStatus, service/recipient,
Bill yang relevan beserta billNumber, confirmedRate, issuedAt/ratesRecordAt,
receiveAmountCny, convertedAmountIdr, adminFeeCny, totalPayableIdr, payment summary
(verified/remaining/overpaid), refund summary (due/refunded/remaining), deadline
efektif, serverTime, dan availableActions yang dihitung BE. Aksi tetap divalidasi
BE; availableActions bukan otorisasi untuk melewati guard/state checks.

View Documents menyediakan daftar file dengan direction CUSTOMER_TO_COMPANY /
COMPANY_TO_RECIPIENT / COMPANY_TO_CUSTOMER_REFUND, ID sumber, waktu, submissionNo
bila relevan, status review/attempt yang benar, label lama/diganti/ditolak/gagal,
dan metadata akses privat. Jumlah dokumen adalah jumlah file, bukan jumlah Payment.

Recreate Remit tetap tersedia saat `WAITING_PAYMENT_REVIEW`, `PROCESSING`, dan
`SUCCESS`; mengisi draft
baru dari penerima/nominal sebelumnya, kurs terbaru, submit/reference dan approval
baru. Jangan mengirim request baru otomatis hanya karena tombol dibuka. Tidak
mendaur ulang bukti/pembayaran/approval. New Remit memulai draft biasa.

## 6. Deadline dan pengecualian

### Aturan yang disepakati

- Awal pembayaran: 24 jam sejak issuedAt/approval; batas bukti diterima BE, bukan
  batas CS menyelesaikan review. Submit tepat waktu tidak expired saat menunggu CS.
- Expired tanpa submit: customer meminta proses ulang pada Request sama, status
  PENDING_REVIEW; CS boleh mengoreksi harga sebelum approve ulang -> Bill baru +
  24 jam.
  Bill lama tetap EXPIRED, tidak dapat digunakan untuk bukti/bayar baru.
- Reject bukti: Payment sama, Bill/kurs/admin sama, 24 jam baru sejak reject.
  Deadline otoritatif `payments[].replacementDueAt`; `resubmissionDueAt` pada
  Bill adalah petunjuk legacy. `expiresAt` awal tidak berubah.
- Reopen upload oleh CS: alasan wajib, tambah 24 jam sejak aksi, Bill sama; mode
  `REPLACEMENT` menargetkan satu Payment REJECTED, sedangkan `TOP_UP` membutuhkan
  dana VERIFIED dan Bill belum lunas. Aksi tidak memverifikasi dana, mereset
  riwayat, atau mengubah Payment REJECTED sebelum bukti baru diterima.
- Underpayment: CS verifikasi dana aktual, total masih kurang -> top-up Payment
  baru pada Bill sama. `topUpDueAt` adalah 24 jam sejak CS mengonfirmasi kekurangan;
  window ini terpisah dari window penggantian bukti yang ditolak. Lewat waktu perlu
  tindak lanjut CS dan bisa reopen. Dana diterima tidak dihapus akibat deadline.
- Overpayment: Bill lunas, remit tetap nominal CNY disetujui; selisih refund manual.
- Customer dapat batal sendiri sebelum transfer/bukti, dengan pernyataan belum
  membayar. Setelah transfer atau submit bukti, wajib melalui CS.
- CS dapat menutup PENDING_REVIEW yang tidak dapat diproses dengan alasan wajib,
  misalnya nominal atau service tujuan tidak didukung. Customer melihat alasannya.

### Provisional — diizinkan pengguna, belum dibahas lengkap stakeholder

- Koreksi setelah approve sebelum transfer/bukti: CS membatalkan Bill lama,
  mengembalikan Request sama ke review, lalu mengoreksi dan approve ulang. Bill baru
  punya deadline 24 jam. Wajib memastikan tidak ada transfer/bukti/dana masuk,
  bukan hanya melihat belum ada row VERIFIED. Catat alasan dan konfirmasi CS.
- Begitu dana/bukti masuk, Bill tidak diedit langsung. CS menentukan penyelesaian;
  rancangan MVP membatasi ke lanjut sesuai Bill atau pembatalan/refund, bukan
  repricing otomatis yang mendaur ulang dana ke Bill baru.
- Rekening nonaktif yang terlanjur dibayar: CS menerima bukti lewat aksi internal
  dengan tujuan transfer aktual, tetap manual verifikasi. Aksi tidak membuat Bill
  expired menjadi aktif diam-diam; kasus transfer terlambat membutuhkan tindak
  lanjut dan window yang dibuka CS, bukan menagih ulang otomatis.
- Keputusan provisional Fase 10: catat bukti aktual pada Bill terkait yang masih
  live secara domain, termasuk setelah deadline atau setelah lunas. CS harus
  mencocokkan bank/nomor dengan master rekening (boleh nonaktif) dan mencatat nama
  pemilik aktual. Tidak ada perubahan deadline dari pencatatan bukti. Gunakan
  reopen upload existing bila perlu window baru; Bill historis tidak dibuka.
- Pembatalan dengan dana masuk: hanya CS, belum ada payout sukses, dan tidak ada
  payout PROCESSING/UNKNOWN. Jika ada, rekonsiliasi hasil dulu. Refund penuh dana
  VERIFIED termasuk admin, wajib catatan referensi/bukti sebelum dianggap kembali.
- Bill PAID tetap PAID sebagai fakta pelunasan; Request CANCELLED menentukan remit
  dibatalkan. Bill belum PAID dapat CANCELLED sambil mempertahankan Payment aktual.
- Hasil transfer nyata selalu diperiksa sebelum retry/pembatalan. Late payment,
  koreksi finansial setelah payout berhasil, atau reversal tidak diotomatisasi.

## 7. Rancangan API

Path relatif terhadap base API existing; nama final diselaraskan saat implementasi.
Gunakan envelope existing `{ request_id, data }`, timestamp ISO UTC, decimal string,
no-store untuk data transaksi/akun, DTO validation dan error existing.

### Customer (authenticated, data sendiri)

| Method/path | Fungsi |
| --- | --- |
| GET /remittance/providers | Provider aktif, urut sortOrder lalu code |
| GET /remittance/services | Service tersimpan sendiri beserta provider; provider nonaktif ditandai; pagination `page`/`limit` |
| POST /remittance/services | Simpan service/penerima baru milik user aktif |
| PATCH /remittance/services/:id | Edit service sendiri; tidak mengubah snapshot transaksi |
| GET /rmb-rate | Reuse estimasi BE existing, tanpa mengubah kontrak web |
| POST /remittance/requests | Submit awal, Idempotency-Key wajib |
| GET /remittance/requests | Riwayat sendiri, filter/status/pagination |
| GET /remittance/requests/:id | Detail otoritatif dan availableActions |
| POST /remittance/requests/:id/cancel | Batal sendiri sebelum membayar, pernyataan belum transfer |
| POST /remittance/requests/:id/reopen-review | Proses ulang expired pada Request sama; bukan koreksi penerima customer |
| GET /remittance/payment-bank-accounts | Daftar rekening perusahaan aktif; dapat banyak sekaligus |
| POST /remittance/bills/:id/payments | Bukti transfer pertama/top-up nyata -> Payment baru |
| POST /remittance/payments/:id/resubmit-proof | Replacement transfer sama -> Payment sama |
| GET /remittance/requests/:id/documents | Daftar dokumen kedua arah + refund, versi/status |
| GET /remittance/documents/:kind/:id/content | Akses file privat setelah ownership check |

Payload create Request rancangan: serviceId, inputCurrency IDR/CNY, inputAmount
string, snapshotVersion. BE menghitung CNY/total dan menyimpan estimasi/input asli;
customer tidak menentukan customerId, kurs final, status, rekening perusahaan,
verifiedAmount atau providerId terpisah.

Payload submit Payment: paymentBankAccountId + 1–5 bukti, tidak ada nominal aktual
terverifikasi dari client. Top-up endpoint sama menghasilkan Payment baru.

### CRM (CRM_ACCESS untuk CS/Admin, bukan role-management baru)

| Method/path | Fungsi |
| --- | --- |
| GET /crm/remittance/requests | Antrean dan riwayat semua remit |
| GET /crm/remittance/requests/:id | Detail termasuk timeline/review/payout/refund |
| PATCH /crm/remittance/requests/:id | Opsional jika tidak ada koreksi; simpan koreksi + sinkron service asal; expectedVersion |
| POST /crm/remittance/requests/:id/approve | Validasi final + Bill atomik; expectedVersion; tanpa lookup kurs global atau cek expiry quote |
| POST /crm/remittance/requests/:id/cancel | Tutup request tidak layak/batal melalui CS; alasan wajib |
| POST /crm/remittance/requests/:id/reopen-review | Cabut Bill belum dibayar untuk review ulang; provisional |
| POST /crm/remittance/payments/:id/verify | Nominal aktual diterima wajib; expectedVersion/submissionNo |
| POST /crm/remittance/payments/:id/reject | Alasan wajib + window 24 jam; expectedVersion/submissionNo |
| POST /crm/remittance/bills/:id/reopen-proof-upload | Alasan wajib + 24 jam; Bill sama |
| POST /crm/remittance/bills/:id/payments | CS catat bukti masuk tujuan rekening lama/nonaktif; provisional |
| POST /crm/remittance/bills/:id/payout-attempts | Mulai Payout setelah lunas |
| POST /crm/remittance/payout-attempts/:id/succeed | Referensi + bukti wajib |
| POST /crm/remittance/payout-attempts/:id/fail | Hasil gagal terkonfirmasi + alasan |
| POST /crm/remittance/payout-attempts/:id/mark-unknown | Hasil belum pasti, blok retry |
| POST /crm/remittance/bills/:id/refunds | Catat refund aktual selesai: nominal, tujuan, referensi, bukti |
| GET/POST/PATCH /crm/remittance/providers[/:id] | List, tambah, kelola master provider |
| GET/POST/PATCH /crm/remittance/payment-bank-accounts[/:id] | List, tambah, kelola banyak rekening |

Notasi `[/:id]` di atas hanya ringkasan: GET/POST collection, PATCH resource by ID.
Akses dokumen CRM melewati guard CRM_ACCESS dan lookup domain yang sama; tidak
menggunakan public media URL atau mengharuskan CS menjadi customer pemilik.
Aktor/waktu selalu diambil BE dari auth dan server clock, bukan dipercaya client.

### File privat, validasi, dan pagination

- Untuk MVP, mutasi submit/resubmit/succeed/refund dapat multipart dengan metadata
  dan file dalam request yang sama. Tidak perlu membuat produk upload staging baru.
- Image JPG/JPEG, PNG, WebP, 1–5 file **per pengiriman**, maksimum **5 MB/file**.
  Validasi signature/decode/type/size/count pada boundary; bukan hanya ekstensi.
- Storage privat, key acak, metadata DB, safe filename/headers. Akses baca harus
  mengecek pemilik transaksi atau CRM_ACCESS sebelum mengirim file/link terbatas.
  Bukti memakai koneksi dan bucket `SPACES_*` bersama artikel/avatar, tetapi
  upload baru memakai `SPACES_REMITTANCE_PREFIX` dan tidak memakai `public-read`,
  public media URL atau CDN. Prefix bukan kontrol akses: policy bucket wajib
  melindungi key baru dan lama. Baca/hapus memakai `storageKey` persis dalam
  bucket yang sama; beda bucket memerlukan rencana transisi terpisah. Lihat
  [konfigurasi dan transisi storage](02-api-handoff.md#storage-privat).
- Storage write dan DB tidak satu transaksi: validasi dulu; bersihkan file baru
  bila transaksi DB gagal atau replay tidak memerlukan file baru. Jangan menghapus
  file bukti terdahulu saat replacement. Uji kegagalan storage/DB dan retry.
- List mengikuti repo: page default 1, limit default 12, maksimum 100; order
  createdAt DESC/id DESC, filter status/customerStatus, reference, dan rentang waktu;
  CRM dapat menambah customer/provider. Count/items konsisten, tanpa mengekspos PII
  customer lain atau seluruh body/proof untuk list cards.
- Status/error: 400 VALIDATION_ERROR, 401, 403/404 sesuai visibility, 409 untuk
  stale state/version/duplikasi key beda payload. 503 bila estimasi BE unavailable.
- Frontend kelak cukup read/poll detail, tanpa backend websocket/push MVP.

## 8. Atomicity, idempotency, dan constraints

- Idempotency-Key wajib pada create Request dan submit transfer baru/replacement.
  Terapkan juga pada mutasi finansial/payout/refund yang bisa terulang karena
  respons hilang. Scope mencakup actor + operasi/resource + key.
- Sama key/isi sama -> resource/hasil yang sama; beda payload -> 409. Untuk file,
  fingerprint menggunakan isi file/urutan canonical, bukan multipart boundary.
- Simpan record idempotency di DB dalam transaksi yang sama dengan hasil domain;
  concurrent requests tunggu/conflict/replay tanpa menciptakan row/dana ganda.
  Jangan mengandalkan cache process atau disable tombol. Tidak ada auto purge
  record sukses MVP yang memungkinkan key lama membuat transaksi keuangan baru.
- Tabel teknis rancangan `RemittanceIdempotency`: id, actorId, scope, key,
  requestFingerprint, resourceType, resourceId, createdAt; unique actorId/scope/key.
  Bukan tabel transaksi/revisi tambahan untuk customer.
- Update CS memakai expectedVersion; stale edit/approve/review -> 409, bukan
  menimpa koreksi baru atau meng-approve versi data yang belum dilihat CS.
- Lock Request/Bill saat approve/reopen/verify/start payout/refund agar invariant
  lintas tabel tetap konsisten. Penghitungan verified/refund tidak terjadi dua kali.
- Constraint: reference/billNumber/code unik; provider FK valid; satu payable Bill
  per Request; unique billId/attemptNo; satu open/unknown dan satu successful payout
  per Bill; request tanpa payout sukses sebelum bill pengganti/refund pembatalan.
- Indeks customerId/status/createdAt pada Request, requestId/status pada Bill,
  billId/status pada Payment/Payout, paymentId/submissionNo pada Proof, requestId/
  createdAt pada Log. Tentukan partial indexes/checks di migration sesuai Postgres.
- Check nominal/kurs positif, fee nonnegative, verified/refund > 0 bila diisi;
  nilai CNY/IDR tidak dibulatkan diam-diam untuk payload presisi yang tidak valid.
- Tidak menghapus riwayat finansial lewat cascade master provider/service/rekening;
  pertahankan snapshot dan gunakan Restrict/SetNull sesuai sumber historis.

## 9. Urutan implementasi untuk agent lain

Gunakan [roadmap 11 fase dan checkpoint](01-implementation-phases.md) sebagai
urutan pelaksanaan. Jangan membuat semua model/migration di awal; tambahkan
hanya yang dibutuhkan fase tersebut. Test dan OpenAPI dibuat bersama fase,
bukan ditumpuk pada akhir. Setelah satu fase selesai dan hasil dilaporkan,
berhenti untuk review pengguna sebelum melanjutkan fase berikutnya.

Implementasi mengikuti [AGENTS](../../AGENTS.md),
[backend guidelines](../backend-guidelines.md), [logging](../logging.md) bila
relevan, API README, dan source/diff existing. Preserve pekerjaan lain, reuse
auth/Prisma/response/validation, dan jangan seed nomor rekening contoh sebagai
rekening production. Tidak membuat UI mobile/CMS/CRM atau role-management
melalui fase implementasi API ini.

Perubahan role bisnis tidak memerlukan enum UserRole baru agar fitur remit berjalan;
gunakan CRM_ACCESS existing sesuai izin CS/Admin. Pemetaan role internal dapat
menjadi pekerjaan terpisah tanpa mengubah aturan pemilik data customer.

## 10. Rencana test dan batas verifikasi

Gunakan integration/API tests Nest + Vitest + Supertest dan Postgres test terisolasi
sesuai pedoman backend. Tidak memerlukan live transfer, akun Google, provider kurs
live, atau rekening sungguhan; ganti boundary eksternal dengan fake deterministik.

| Kelompok | Skenario utama |
| --- | --- |
| Master dan ownership | Enam provider, nonaktif blok create baru, beberapa rekening aktif, customer tidak mengakses service/request/file milik orang lain, CRM guard |
| Input dan estimasi | IDR/CNY dua arah, fee 50, rounding setengah, overflow, presisi invalid, stale/unavailable rate, client tidak memaksakan kurs/total |
| Request | Submit bukan save draft, replay/concurrent Idempotency-Key, payload berbeda 409, stable reference, log input awal |
| CS correction | Simpan tanpa Bill, service tersimpan ikut update, request lain tidak ikut berubah, stale version ditolak |
| Approval | Kelengkapan/rate valid, snapshot final, CS actor/time, Bill 24 jam, rollback bila gagal, dua approve hanya satu Bill |
| Payment | Open form tidak create, submit membuat Payment/proofs, retry tidak ganda, transfer tambahan row baru, replacement same Payment/new submission |
| Proof/security | Jumlah/size/content/type invalid, bukti privat, tidak memakai key arbitrary/orang lain, storage/DB failure cleanup, versi lama tetap ada |
| Deadline | Submit tepat waktu, pending review lewat expiry tetap aman, expired tanpa submit, reject/reopen 24 jam, race submit/expiry, stale Bill ditolak |
| Verification | Nominal aktual wajib, alasan reject wajib, total verified konsisten, underpay/top-up, overpay, concurrent/repeated review tidak double credit |
| Payout | Belum lunas ditolak, mulai terpisah, referensi dan bukti wajib, failed retry, unknown block retry, race/repeated succeed, Success hanya setelah hasil sukses |
| Status/read | Review Request, tunggu bayar, tunggu verifikasi bukti, processing setelah lunas, needs action, success/cancel/expiry, receipt memakai Bill, Rates Record issuedAt |
| Documents | Bukti masuk/keluar/refund, arah/status lama yang benar, count file konsisten, privacy customer/CRM |
| Cancellation | Customer sebelum bayar, CS setelah dana masuk tanpa payout, block PROCESSING/UNKNOWN, fakta pembayaran tidak dihapus |
| Refund | Record hanya dengan transfer lengkap, sisa refund turun, full cancellation incl admin, overpay, cegah over-refund/concurrent duplicate |
| Provisional | Reopen review sebelum bayar, tujuan rekening nonaktif ditangani CS, tidak memindahkan dana/approval diam-diam antar Bill |
| Compatibility | Migration additive pada DB disposable, candidate dan aplikasi sebelumnya tetap bisa read/write sesuai pedoman release |

Saat implementasi: jalankan suite relevan, lint, typecheck, build; full suite bila
perubahan shared runtime menuntutnya. Sebelum release catat artifact/SHA production
sebelumnya, dampak deployment/migration, compatibility rollback dan bukti uji sesuai
pedoman. Agent tidak merge/promote staging/main sendiri.

**Verifikasi recap ini hanya dokumentasi.** Tidak ada migration, test API, atau
perubahan runtime yang dijalankan, sehingga belum boleh disebut fitur siap integrasi.

## 11. Hasil jawaban batch terakhir

| No | Jawaban / keputusan |
| --- | --- |
| 1 | Rates Record waktu approve CS: disetujui |
| 2 | Dokumen lama/ditolak tetap terlihat berlabel: disetujui |
| 3 | Refund terlihat customer: disetujui |
| 4 | Recreate sesuai flow: disetujui |
| 5 | Koreksi setelah approve: gunakan rekomendasi, provisional karena edge case |
| 6 | Rekening nonaktif terlanjur ditransfer: gunakan rekomendasi CS, provisional |
| 7 | Banyak rekening perusahaan, semuanya dapat aktif; bukan keputusan membatasi satu rekening |
| 8 | Underpayment 24 jam + reopen/follow-up: disetujui |
| 9 | CS cancellation sebelum payout sukses + refund penuh: disetujui; detail edge case provisional |
| 10 | Pengguna menunda pembahasan enum refund, meminta sesederhana mungkin: cukup record transfer refund selesai, tanpa antrean status baru |
