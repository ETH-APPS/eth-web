# Activity diagram remittance

Diagram mengikuti perilaku API saat ini. Transfer customer, payout, dan refund
tetap dilakukan manual; API mencatat bukti dan hasilnya. Diagram Mermaid berikut
ditampilkan sebagai gambar pada viewer Markdown yang mendukung Mermaid, termasuk
GitHub. Daftar endpoint dan payload lengkap ada di [handoff API](02-api-handoff.md).

## Cara membaca

Kotak menunjukkan aktivitas atau keadaan setelah aktivitas berhasil; belah
ketupat menunjukkan keputusan. Label Customer, CS, dan API menunjukkan pelaku.
Status customer dibaca dari `customerStatus`, bukan ditebak dari satu status tabel.
Semua panah mutasi mengasumsikan izin, ownership, versi, state, dan input valid;
penolakan atau kegagalan tidak otomatis menjalankan langkah berikutnya.

| Data | Yang dicatat | Kapan menjadi banyak |
| --- | --- | --- |
| Request | Satu permintaan remit dan reference | Recreate membuat Request baru; reopen memakai Request yang sama |
| Bill | Tagihan final, kurs, nominal dan deadline | Approval ulang setelah reopen membuat Bill baru; maksimal satu Bill live |
| Payment | Satu transfer masuk dari customer | Transfer tambahan membuat Payment baru pada Bill yang sama |
| Submission bukti | Bukti untuk satu Payment | Ganti bukti ditolak menambah submission, tetap Payment yang sama |
| Payout attempt | Satu percobaan transfer keluar | Setelah gagal terkonfirmasi, CS dapat membuat attempt baru |
| Refund | Satu transfer pengembalian yang sudah selesai | Pengembalian bertahap dicatat sebagai beberapa refund |

Pilih kasus:

- [1. Alur utama](#1-alur-utama)
- [2. Pembayaran cukup, kurang, atau lebih](#2-pembayaran-cukup-kurang-atau-lebih)
- [3. Bukti ditolak dan upload pengganti](#3-bukti-ditolak-dan-upload-pengganti)
- [4. Expired dan pembukaan kembali](#4-expired-dan-pembukaan-kembali)
- [5. Payout sukses, gagal, atau belum pasti](#5-payout-sukses-gagal-atau-belum-pasti)
- [6. Pembatalan](#6-pembatalan)
- [7. Refund manual](#7-refund-manual)
- [8. Respons hilang dan retry](#8-respons-hilang-dan-retry)

## 1. Alur utama

```mermaid
flowchart TD
  A([Mulai]) --> B["Customer: pilih atau buat service penerima"]
  B --> C["Customer: isi IDR atau CNY<br/>Ambil estimasi dari API"]
  C --> D["Customer: submit Request Remit"]
  D --> E["API: Request PENDING_REVIEW<br/>Belum ada Bill atau Payment"]
  E --> F{"CS: perlu koreksi?"}
  F -->|Ya| G["CS: PATCH tujuan, nominal, atau kurs<br/>Status tetap PENDING_REVIEW"]
  G --> H["CS: approve dengan versi Request terbaru"]
  F -->|Tidak| H
  H --> I["API: pilih confirmedRate bila ada<br/>Jika null, gunakan estimatedRate tersimpan"]
  I --> J["API: Request APPROVED<br/>Terbit Bill AWAITING_PAYMENT, 24 jam"]
  J --> K["Customer: WAITING_PAYMENT<br/>Lihat tagihan dan pilih rekening perusahaan"]
  K --> L["Customer: transfer manual lalu kirim bukti"]
  L --> M["API: Payment PENDING_REVIEW<br/>Customer WAITING_PAYMENT_REVIEW"]
  M --> N["CS: cocokkan dana masuk dan verify"]
  N --> O["Jika total VERIFIED cukup: Bill PAID<br/>Customer PROCESSING"]
  O --> P["CS: buat payout attempt PROCESSING"]
  P --> Q["CS: transfer manual ke penerima"]
  Q --> R["CS: succeed dengan referensi dan bukti keluar"]
  R --> S(["Payout SUCCEEDED<br/>Customer SUCCESS"])
```

Diagram ini memakai kasus penerima lengkap, bukti tepat waktu, dana cukup, dan
transfer keluar berhasil. Cabang lain ada di bagian berikutnya. PATCH tidak wajib
sebelum approve; membuka halaman atau timer tidak mengubah status transaksi.
Setelah sukses, Request tetap `APPROVED` dan Bill tetap `PAID`.

Urutan endpoint: `POST /remittance/requests` → opsional
`PATCH /crm/remittance/requests/:id` → `POST /crm/remittance/requests/:id/approve` →
`POST /remittance/bills/:id/payments` → `POST /crm/remittance/payments/:id/verify`
→ `POST /crm/remittance/bills/:id/payout-attempts` →
`POST /crm/remittance/payout-attempts/:id/succeed`.

## 2. Pembayaran cukup, kurang, atau lebih

```mermaid
flowchart TD
  A["Payment PENDING_REVIEW"] --> B["CS: periksa mutasi rekening<br/>Isi nominal aktual, bukan sekadar nominal tagihan"]
  B --> C{"Bukti dan dana sesuai?"}
  C -->|Tidak| D["CS: reject + alasan<br/>Lanjut diagram bukti ditolak"]
  C -->|Ya| E["CS: verify<br/>API jumlahkan seluruh Payment VERIFIED pada Bill"]
  E --> F{"Total VERIFIED dibanding tagihan?"}
  F -->|Kurang| G["Bill yang sama belum lunas<br/>Buka window top-up 24 jam"]
  G --> H["Customer: transfer sisa dan upload bukti<br/>Buat Payment baru pada Bill yang sama"]
  H --> A
  F -->|Sama| I["Bill PAID<br/>CS boleh mulai payout"]
  F -->|Lebih| J["Bill PAID<br/>Catat overpaidIdr"]
  J --> I
  J --> K["CS: kembalikan kelebihan manual<br/>Lanjut diagram refund"]
```

Top-up memakai `POST /remittance/bills/:id/payments`, dengan key baru untuk
transfer baru. Nominal CNY dan harga Bill tidak berubah karena kurang/lebih bayar.
Kelebihan tidak menghalangi remit sesuai nominal CNY awal. Jika bukti lain masih
pending dan Bill belum lunas, customer tetap `WAITING_PAYMENT_REVIEW`; tanpa
bukti pending, kekurangan tampil sebagai `NEEDS_ACTION`. Detail menyediakan
`bill.paymentSummary` sebagai acuan.

Verify/reject memakai `expectedVersion` dan `submissionNo` Payment yang sedang
direview. `verifiedAmountIdr` diisi CS berdasarkan dana aktual yang diterima.
Review bukti yang sudah pending tetap dapat diselesaikan setelah Bill lunas.

## 3. Bukti ditolak dan upload pengganti

```mermaid
flowchart TD
  A["CS: reject Payment pending dengan alasan"] --> B["Payment REJECTED<br/>Window replacement 24 jam sejak penolakan"]
  B --> C{"Window pengganti masih berlaku?"}
  C -->|Ya| D["Customer: pilih bukti pengganti<br/>Tidak mencatat transfer baru"]
  C -->|Tidak| E["Customer: hubungi CS"]
  E --> F["CS: reopen-proof-upload<br/>Mode REPLACEMENT + paymentId + alasan"]
  F --> G["Window pengganti dibuka lagi 24 jam<br/>Bill dan Payment tetap sama"]
  G --> D
  D --> H["Customer: resubmit-proof pada Payment yang sama"]
  H --> I["API: submissionNo dan versi Payment naik<br/>Payment PENDING_REVIEW; customer WAITING_PAYMENT_REVIEW"]
  I --> J["CS: periksa submission terbaru"]
  J --> K{"Hasil review?"}
  K -->|Ditolak| A
  K -->|Diverifikasi| L["Lanjut perhitungan dana cukup atau kurang"]
```

Resubmit: `POST /remittance/payments/:paymentId/resubmit-proof`, multipart
`expectedVersion`, `submissionNo` yang sedang ditolak, dan `proofs`. Bukti lama
tetap tersedia; stale review atas submission lama ditolak. Rekening Payment tidak
berubah. Replacement hanya diizinkan selama Request/Bill masih menerima perbaikan;
Bill lunas atau dibatalkan tidak otomatis dibuka kembali.

Window replacement bukan izin transfer baru. Transfer sisa menggunakan alur
top-up dan menghasilkan Payment baru, seperti bagian 2.

## 4. Expired dan pembukaan kembali

```mermaid
flowchart TD
  A["Waktu pembayaran awal lewat"] --> B{"Sudah ada Payment?"}
  B -->|Tidak| C["Customer EXPIRED<br/>Request masih APPROVED"]
  C --> D["Customer: reopen-review pada Request yang sama"]
  D --> E["Bill lama disimpan EXPIRED<br/>Request kembali PENDING_REVIEW"]
  E --> F["CS: review ulang<br/>PATCH bila perlu koreksi kurs atau tujuan"]
  F --> G["CS: approve ulang"]
  G --> H["Terbit Bill baru dengan 24 jam baru<br/>Reference Request tetap sama"]
  B -->|Bill belum lunas dan ada bukti pending| I["Customer WAITING_PAYMENT_REVIEW<br/>CS tetap dapat review setelah deadline"]
  B -->|Ada kekurangan VERIFIED| J{"Window top-up masih berlaku?"}
  J -->|Ya| K["Customer: transfer sisa + Payment baru<br/>Bill sama; customer WAITING_PAYMENT_REVIEW"]
  J -->|Tidak| L["CS: reopen-proof-upload mode TOP_UP<br/>Window 24 jam, Bill yang sama"]
  L --> K
  B -->|Ada bukti REJECTED| M["Ikuti window replacement per Payment<br/>Lihat diagram bukti ditolak"]
```

Diagram memisahkan kondisi untuk memudahkan membaca; pada satu Bill bisa ada
beberapa Payment dengan hasil berbeda. Bukti yang sudah diterima tepat waktu
tetap dapat direview. Window yang berbeda tidak saling menggantikan izin aksinya.
Pembatalan tetap `CANCELLED`, dan hanya payout sukses menjadi `SUCCESS`. Jika
Bill sudah `PAID`, status customer tetap `PROCESSING` sampai payout sukses;
tidak ada top-up baru, tetapi review bukti pending tetap boleh. Payment pada
Bill historis tidak menentukan status Bill aktif. Request `PENDING_REVIEW`
berarti review Request awal/ulang, bukan review bukti.

Reopen tanpa pembayaran: `POST /remittance/requests/:id/reopen-review`.
Perpanjangan top-up/replacement:
`POST /crm/remittance/bills/:id/reopen-proof-upload`. Keduanya perlu key dan versi
resource terkait. Jangan memakai Bill historis untuk upload atau transfer baru.
Bill baru hanya diterbitkan oleh approval, bukan otomatis oleh waktu atau reopen.

Bukti harus selesai diterima server sebelum deadline, dengan batas akhir
eksklusif. Waktu upload ke object storage dan waktu review tidak membuat receipt
yang sah menjadi terlambat. Bukti baru pada gap sebelum window dibuka ditolak.

## 5. Payout sukses, gagal, atau belum pasti

```mermaid
flowchart TD
  A["Request APPROVED, Bill PAID<br/>Total VERIFIED cukup"] --> B["CS: buat payout attempt<br/>Status PROCESSING, belum ada bukti keluar"]
  B --> C["CS: lakukan transfer manual"]
  C --> D{"Hasil transfer keluar?"}
  D -->|Berhasil terkonfirmasi| E["CS: succeed<br/>Referensi + bukti transfer keluar wajib"]
  E --> F(["Attempt SUCCEEDED<br/>Customer SUCCESS"])
  D -->|Gagal terkonfirmasi| G["CS: fail<br/>Alasan + confirmedFailed true"]
  G --> H["Attempt FAILED<br/>CS boleh membuat attempt baru dengan key baru"]
  H --> B
  D -->|Belum pasti| I["CS: mark-unknown + alasan<br/>Attempt UNKNOWN"]
  I --> J["CS: rekonsiliasi dengan bank atau layanan<br/>Jangan mengulang transfer"]
  J --> K{"Sudah ada kepastian?"}
  K -->|Belum| J
  K -->|Berhasil| E
  K -->|Gagal| G
```

Mulai memakai `POST /crm/remittance/bills/:billId/payout-attempts` dengan versi
Bill. Respons memberikan `data.id` dan `data.version` attempt; histori juga ada
di `data.bill.payoutAttempts[]` pada GET detail. Aksi `/succeed`, `/fail`, dan
`/mark-unknown` menggunakan ID dan versi **attempt**, bukan versi Bill/Request.
UNKNOWN diselesaikan pada attempt yang sama. Semua POST payout membutuhkan key.

Payout PROCESSING, UNKNOWN, atau SUCCEEDED menghalangi attempt baru dan pembatalan
Request. Hanya FAILED yang membuka kesempatan mencoba lagi. API menjaga catatan
dan konkurensi; CS tetap harus mencegah pengulangan transfer manual di luar API.

## 6. Pembatalan

```mermaid
flowchart TD
  A["Ada permintaan batal"] --> B{"Siapa yang membatalkan?"}
  B -->|Customer| C{"Belum transfer dan belum ada Payment?"}
  C -->|Ya, Request eligible| D["Customer: cancel<br/>confirmedNoTransfer true"]
  D --> E["Request CANCELLED<br/>Bill terkait ditutup jika ada"]
  C -->|Sudah transfer atau ada bukti| F["Hubungi CS<br/>Jangan cancel sendiri"]
  F --> G["CS: periksa kondisi transaksi"]
  B -->|CS| G
  G --> H{"Ada payout PROCESSING, UNKNOWN, atau SUCCEEDED?"}
  H -->|Ya| I["Pembatalan ditolak<br/>Rekonsiliasi payout yang belum pasti"]
  H -->|Tidak, Request eligible| J["CS: cancel dengan alasan, key, dan versi Request"]
  J --> K["Request CANCELLED<br/>Bill PAID tetap PAID; Bill belum lunas ditutup"]
  K --> L["CS: selesaikan review Payment yang sudah pending"]
  L --> M["Dana VERIFIED yang harus dikembalikan<br/>Lanjut diagram refund"]
```

Customer: `POST /remittance/requests/:id/cancel`. CS:
`POST /crm/remittance/requests/:id/cancel`. Pembatalan CS dengan key dapat menangani
dana masuk sebelum payout; dana tidak hilang dari pencatatan. Payout yang sudah
sukses tidak dapat dibatalkan melalui flow ini. Jika hasil UNKNOWN akhirnya gagal,
CS dapat mencatat FAILED terlebih dahulu; pemeriksaan state dilakukan lagi.

Pengecualian legacy: CS dapat cancel `PENDING_REVIEW` tanpa key, tetapi jalur ini
tidak memiliki receipt replay dan tidak berlaku untuk Request yang sudah approved.
Jika koreksi diperlukan setelah approval, CS dapat memakai `/reopen-review` dengan
alasan dan `confirmedNoTransfer: true`, hanya bila belum ada Payment/transfer.
Bill lama menjadi CANCELLED, lalu approval ulang menerbitkan Bill baru.

## 7. Refund manual

```mermaid
flowchart TD
  A["CS: lihat refundSummary Bill"] --> B{"Alasan kewajiban refund?"}
  B -->|Lebih bayar pada Bill PAID| C["Kewajiban: total VERIFIED dikurangi tagihan<br/>Nominal remit dan SUCCESS tidak berubah"]
  B -->|Request CANCELLED secara sah| D["Kewajiban: seluruh dana VERIFIED<br/>Termasuk bagian admin yang telah dibayar"]
  C --> E["API: kurangi refund yang sudah dicatat"]
  D --> E
  E --> F{"remainingIdr masih positif?"}
  F -->|Tidak| G(["Tidak ada refund tersisa saat ini"])
  F -->|Ya| H["CS: transfer refund manual<br/>Penuh atau sebagian, maksimal sisa kewajiban"]
  H --> I["CS: catat refund selesai<br/>Nominal, alasan, rekening tujuan, referensi, bukti"]
  I --> J["API: simpan refund dan perbarui summary"]
  J --> E
```

Endpoint: `POST /crm/remittance/bills/:billId/refunds`, multipart dengan versi Bill
terbaru dan key. API hanya mencatat transfer yang sudah selesai; tidak mengirim
uang atau membuat proses refund bank otomatis. Nominal tidak boleh melebihi sisa
kewajiban. Jika ada Payment pending setelah pembatalan, dana yang kemudian
diverifikasi menambah kewajiban; baca summary terbaru sebelum refund berikutnya.

Rekonsiliasi transfer masuk terlambat, rekening nonaktif, atau setelah Bill lunas
dapat dicatat CS lewat `POST /crm/remittance/bills/:id/payments` pada Bill live yang
eligible, lalu diverifikasi terpisah. Endpoint ini tidak menghidupkan Bill historis.

## 8. Respons hilang dan retry

```mermaid
flowchart TD
  A["Kirim mutasi yang mendukung Idempotency-Key"] --> B{"Respons diterima?"}
  B -->|Sukses| C["Baca ulang detail untuk state dan versi terbaru"]
  B -->|Timeout atau hasil belum pasti| D["Pertahankan aktor, endpoint, key dan payload asli<br/>File: byte dan urutan tetap sama"]
  D --> E["Retry permintaan yang sama<br/>Bukan mengulang transfer uang"]
  E --> F{"Hasil retry?"}
  F -->|Receipt sukses sudah ada| G["API mengembalikan respons awal<br/>Tidak membuat catatan atau kredit kedua"]
  F -->|Belum ada receipt| H["API memeriksa kelayakan saat ini<br/>Berhasil atau ditolak sesuai state dan deadline"]
  G --> C
  H --> C
  B -->|409 versi atau state| I["Baca detail, evaluasi ulang tindakan<br/>Jangan otomatis mengganti versi dan mengirim ulang"]
  B -->|409 key dengan payload berbeda| J["Periksa permintaan sebelumnya<br/>Jangan otomatis mengganti key"]
```

PATCH, approve, dan cancel CRM legacy tanpa key tidak menyimpan receipt idempotency.
Jika responsnya hilang, baca detail dan timeline sebelum memutuskan tindakan baru.
Tidak semua 409 berarti deadline habis. Receipt replay adalah hasil awal, sehingga
state terbaru harus dibaca lagi. Bila POST bukti sudah sukses tetapi GET berikutnya
gagal, ulangi GET; jangan membuat Payment baru hanya untuk memperbaiki tampilan.

## Acuan ID, versi, dan dokumen

| Aksi | ID di path | Sumber expectedVersion pada detail GET |
| --- | --- | --- |
| PATCH, approve, cancel, reopen Request | `data.id` | `data.version` |
| Verify/reject Payment | `data.bill.payments[].id` | `payments[].version`, juga kirim `submissionNo` saat ini |
| Resubmit bukti Payment | ID Payment | Versi Payment dan submission yang ditolak |
| Reopen window, mulai payout, catat refund | `data.bill.id` | `data.bill.version` |
| Succeed/fail/unknown payout | `data.bill.payoutAttempts[].id` | `payoutAttempts[].version` |

Submit Payment awal hanya memerlukan `paymentBankAccountId` dan `proofs` multipart,
serta key; tidak mengirim `expectedVersion` atau nominal terverifikasi.
Setiap mutasi dapat menaikkan versi resource; baca respons/detail terbaru sebelum
tindakan berikutnya. Gunakan `availableActions` sebagai petunjuk, bukan jaminan.

`GET /remittance/requests/:requestId/documents` menggabungkan bukti privat:

- `CUSTOMER_TO_COMPANY`: bukti Payment customer.
- `COMPANY_TO_RECIPIENT`: bukti payout perusahaan ke penerima.
- `COMPANY_TO_CUSTOMER_REFUND`: bukti refund.

Unduh melalui `contentPath` dengan autentikasi pemilik atau `CRM_ACCESS`.
QR penerima tidak termasuk bukti transfer. Logo provider pada detail dibaca dari
`data.recipientData.provider.logoUrl`; logo publik tidak mengubah privasi dokumen.
