# Plan teknis apps/api — kurs estimasi RMB

Status: **API terverifikasi lokal dan direview; belum dirilis**. Mulai dari
[urutan lintas project](00-implementation-plan.md). Kontrak wire di bagian 4
dipakai persis oleh CMS dan web. Bukti verifikasi dan batas aktivasi ada di bagian 9.

## 1. Bacaan dan source existing

Baca penuh [AGENTS](../../AGENTS.md), [backend guidelines](../backend-guidelines.md),
[logging](../logging.md), [API README](../../apps/api/README.md),
dan [keputusan fitur](../rmb-exchange-rate-plan.md).

Periksa source berikut sebelum mengedit:

- `apps/api/src/app.module.ts`: registrasi feature module dan global ValidationPipe.
- `apps/api/src/database/prisma.service.ts` dan `prisma/schema.prisma`:
  Prisma PostgreSQL, lifecycle, model dan relasi user existing.
- `src/http/api-response.interceptor.ts`: envelope `{ request_id, data }`.
- `src/http/validation-exception.ts`, `src/openapi/`: format error dan Swagger.
- `src/articles/cms-access.decorator.ts`: pola AccessGuard + CMS_ACCESS.
  Untuk fitur baru, gunakan decorator lokal dengan metadata yang sama;
  jangan membuat ketergantungan domain kurs ke module artikel.
- `src/articles/article-media-reference-lock.ts`: contoh advisory transaction lock.
- `test/public-articles.e2e-spec.ts`, `test/cms-articles.e2e-spec.ts`:
  Nest testing, Supertest, database khusus `_test`, dan cleanup.

## 2. Peta file target

Semua path pada tabel relatif terhadap `apps/api/`.

| File | Pekerjaan |
| --- | --- |
| `src/rmb-rate/rmb-rate.module.ts` | Import AuthModule/DatabaseModule; register controller, service, provider client, scheduler |
| `src/rmb-rate/rmb-rate.controller.ts` | Satu controller untuk tiga route public/CMS, guard per method |
| `src/rmb-rate/rmb-rate.service.ts` | Read snapshot konsisten, usia sumber, update margin/version, commit hasil provider |
| `src/rmb-rate/rmb-rate-provider.ts` | Satu boundary HTTP provider, timeout dan validasi unknown JSON |
| `src/rmb-rate/rmb-rate-scheduler.ts` | Tick, due slot/retry, claim/budget atomik; teardown timer |
| `src/rmb-rate/rmb-rate-schedule.ts` | Fungsi kalender Jakarta dan jumlah slot mendatang tanpa network |
| `src/rmb-rate/rmb-rate-cms-access.decorator.ts` | Auth metadata identik kebutuhan CMS_ACCESS existing |
| `src/rmb-rate/dto/update-rmb-rate.dto.ts` | Validasi marginRupiah dan expectedVersion |
| `src/rmb-rate/dto/rmb-rate-response.dto.ts` | Public/CMS response DTO dan Swagger |
| `src/rmb-rate/configure-rmb-rate-budget.ts` | CLI provision/reconcile periode kuota tanpa HTTP provider |
| `src/app.module.ts` | Tambahkan RmbRateModule tanpa mengubah module lain |
| `prisma/schema.prisma`, `prisma/migrations/<timestamp>_rmb_rate/` | Model, constraints, seed pengaturan awal |
| `.env.example`, `package.json`, `README.md` | Config tanpa secret, CLI budget, kontrak dan operasi |
| `test/rmb-rate.e2e-spec.ts`, `test/rmb-rate-scheduler.e2e-spec.ts` | HTTP/integrasi scheduler dengan provider fake |

Jangan membuat base repository/service atau mapper terpisah untuk object kecil.
Import TS lokal memakai ekstensi `.js`. Tidak perlu dependency scheduler baru;
gunakan lifecycle Nest dan timer Node untuk runner sederhana di bawah.

## 3. Model database dan migration

Gunakan empat model; nama SQL mengikuti Prisma existing. Rate acuan disimpan
decimal; margin adalah integer rupiah. Semua tanggal `Timestamptz(6)`.

| Model | Field inti dan constraint |
| --- | --- |
| `RmbRateSnapshot` | `id UUID`, `bankCode`, `currency`, `rateType`, `sellRate Decimal(14,2)`, `sourceFetchedAt`, `receivedAt`; index sourceFetchedAt; immutable |
| `RmbRateSettings` | singleton `id = bca-cnh-tt-counter`, `marginRupiah Int default 90`, `marginVersion Int default 1`, `marginUpdatedAt`, `marginUpdatedById UUID?`, `currentSnapshotId UUID?` |
| `RmbRateBudgetPeriod` | `id UUID`, `startsAt`, `endsAt`, `limit Int = 100`, `externalUsed Int`, `attemptsUsed Int default 0`, `exhausted Boolean default false`, `reconciledAt`; unique startsAt |
| `RmbRateFetchAttempt` | `id UUID`, `slotAt`, `attemptNumber Int` (0 utama, 1 retry), `budgetPeriodId UUID`, `status`, `startedAt`, `finishedAt?`, `retryAt?`, `failureCode?`, `httpStatus?`, `snapshotId?`; unique `[slotAt, attemptNumber]`; index status/retryAt |

Constraint migration: margin >= 0; version >= 1; limit 100; usage >= 0;
startsAt < endsAt; sellRate > 0; attemptNumber IN (0,1). User pengubah nullable
dengan SetNull saat user dihapus; tambahkan inverse relation pada User.
currentSnapshotId mengacu snapshot, bukan copy angka source di settings.
Pastikan tidak ada periode kuota tumpang tindih pada CLI di dalam transaksi
berlock; scheduler menolak bekerja jika periode ambigu.

Seed singleton margin 90 di migration secara idempotent, tanpa snapshot atau
key. Tidak menulis nilai kurs 2700 ke database production. Jangan memberi
`@updatedAt` untuk marginUpdatedAt: job pengambilan hanya memperbarui pointer
snapshot dan tidak boleh mengubah tanggal/version perubahan margin.

Status percobaan minimum: `IN_FLIGHT`, `SUCCEEDED`, `FAILED_RETRYABLE`,
`FAILED_FINAL`, `UNKNOWN`. Kuota sudah dikonsumsi secara lokal sejak claim;
tidak pernah dikembalikan untuk error/crash yang hasil network-nya tidak pasti.
RetryAt disimpan pada attempt utama yang gagal retryable. Tidak perlu row
attempt baru untuk slot yang dilewati tanpa network.

Migration dan schema harus diuji di database terisolasi. Tabel baru additive;
jangan mengubah model artikel/cargo selain inverse relation User yang diperlukan.

## 4. Kontrak HTTP yang harus dipakai semua project

Controller mengembalikan data biasa; interceptor existing membungkus sekali.
Semua route kurs mengirim `Cache-Control: no-store`. Timestamp ISO UTC.
Decimal string fixed dua digit, bukan number/BigInt/exponent.

### GET /rmb-rate — publik

200, contoh nilai dummy:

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
    "snapshotVersion": "<snapshot-uuid>:<margin-version>"
  }
}
```

Tidak mengirim key, raw provider body, user pengubah, atau margin terpisah ke
publik. Dua kali read dengan snapshot sumber dan margin sama mempunyai
snapshotVersion sama; waktu baca bukan bagian version.

503 jika currentSnapshotId kosong: `RMB_RATE_UNAVAILABLE`.
503 jika `now >= sourceFetchedAt + 72 jam`: `RMB_RATE_EXPIRED`.
Error mengikuti envelope existing:

```json
{
  "request_id": "example-request-id",
  "error": { "code": "RMB_RATE_EXPIRED", "message": "RMB estimate rate has expired" }
}
```

### GET /cms/rmb-rate — CMS_ACCESS

200 walaupun belum ada sumber/kedaluwarsa. `data`:

```ts
{
  marginRupiah: number;          // integer, default 90
  marginVersion: number;
  marginUpdatedAt: string;
  marginUpdatedById: string | null;
  sourceStatus: 'AVAILABLE' | 'UNAVAILABLE' | 'EXPIRED';
  source: null | {
    bankCode: 'bca'; currency: 'CNH'; quoteCurrency: 'IDR'; rateType: 'tt-counter';
    sellRate: string; sourceFetchedAt: string; receivedAt: string; validUntil: string;
  };
  effectiveRate: string | null; // preview berdasarkan source + margin, termasuk source expired
  schedule: { timezone: 'Asia/Jakarta'; weekdays: number[]; times: string[] };
}
```

weekdays = `[1,2,3,4,5]` dengan Senin=1; times = `["09:00","11:00","14:00"]`.
Preview expired diberi label tidak tersedia untuk estimasi; tidak membuat public
GET menjadi sukses. Tidak ada kebutuhan budget editor di CMS.

### PATCH /cms/rmb-rate — CMS_ACCESS

Body persis `{ "marginRupiah": 100, "expectedVersion": 1 }`.
DTO: `IsInt`, margin Min(0)/Max(2147483647), expectedVersion Min(1).
Max adalah batas storage Int, bukan batas maksimum bisnis stakeholder.
Unknown fields ditolak ValidationPipe existing; jangan menerima rate bank,
timestamp, fee, schedule, actorId, atau currentSnapshotId dari browser.

Update kondisional `WHERE singletonId AND marginVersion = expectedVersion`,
increment marginVersion, marginUpdatedAt dan actor dari `@CurrentUser()`.
Jika tidak cocok, 409 `RMB_MARGIN_VERSION_CONFLICT`. Balas 200 dengan shape
CMS GET terbaru dalam transaksi yang konsisten. Mutation tidak memanggil provider.
Tidak mensyaratkan AuthorProfile dan tidak membatasi ke penulis tertentu.
401 tanpa sesi/token; 403 tanpa CMS_ACCESS; 400 format field existing.

Contoh PATCH sukses (GET CMS berikutnya mengembalikan shape yang sama):

```json
{
  "request_id": "example-request-id",
  "data": {
    "marginRupiah": 100,
    "marginVersion": 2,
    "marginUpdatedAt": "2026-12-04T02:05:00.000Z",
    "marginUpdatedById": "e1dcc78e-0e71-4a5e-ad44-933643bfb9ce",
    "sourceStatus": "AVAILABLE",
    "source": {
      "bankCode": "bca", "currency": "CNH", "quoteCurrency": "IDR", "rateType": "tt-counter",
      "sellRate": "2841.15", "sourceFetchedAt": "2026-12-04T02:00:00.000Z",
      "receivedAt": "2026-12-04T02:00:02.000Z", "validUntil": "2026-12-07T02:00:00.000Z"
    },
    "effectiveRate": "2941.15",
    "schedule": { "timezone": "Asia/Jakarta", "weekdays": [1, 2, 3, 4, 5], "times": ["09:00", "11:00", "14:00"] }
  }
}
```

PATCH dengan `expectedVersion: 1` berikutnya mendapat 409:

```json
{
  "request_id": "example-request-id",
  "error": {
    "code": "RMB_MARGIN_VERSION_CONFLICT",
    "message": "RMB margin version has changed; reload the settings"
  }
}
```

### Ketentuan pembacaan dan penyimpanan

- Baca settings beserta current snapshot sebagai satu query relasional atau
  transaksi RepeatableRead, bukan dua query terpisah yang dapat tercampur.
- Gunakan Prisma Decimal untuk penjumlahan; output `toFixed(2)`.
- Provider commit hanya memperbarui pointer source, bukan margin.
- Lock singleton settings pada transaksi commit source sebelum membandingkan
  timestamp/pointer dan memperbaruinya. Perbandingan di luar transaksi saja
  tidak cukup: dua response dapat selesai dengan urutan terbalik.
- Jangan memindahkan pointer ke timestamp yang lebih tua. Timestamp sama dengan
  nilai sama berarti source tak berubah; timestamp sama dengan nilai berbeda
  ditolak sebagai data bertentangan. Catat attempt tanpa meremajakan validitas.

## 5. Boundary provider

Gunakan `node:https` dengan timeout 10 detik dan redirect ditolak;
URL tetap `https://use.api.co.id/api/bank-rates?bank_code=bca`, bukan input CMS.
Pada Node 24, native fetch dapat mengirim ulang HTTP 421 secara internal.
Satu request HTTPS tanpa pooling menjaga satu hit per claim tanpa dependency
baru. Parse hasil sebagai unknown dan narrow.

1. Klasifikasi status HTTP sebelum membaca body sebagai data kurs.
2. Pastikan is_success true, bank_code bca, rate object, tt-counter object,
   CNH sell positif finite dengan maksimal dua desimal dan muat Decimal(14,2).
   Normalisasi kapitalisasi currency saja; jangan fallback mata uang/jenis rate.
3. last_fetched_at harus integer milliseconds valid, tidak di masa depan saat
   diterima; gunakan clock yang sama untuk validasi/test. Hilang/invalid ditolak.
4. Buat/commit source setelah valid. Data yang sudah melewati 72 jam boleh
   dicatat sebagai hasil pengambilan tetapi tetap tidak tersedia untuk public
   estimate; jangan mengubah umur menjadi receivedAt.
5. Jangan log header, key, body utuh, atau exception client yang membawa config.

Transient = jaringan/timeout/408/5xx. 401/403/429/4xx lain dan data invalid
tidak retry. 429 juga menandai budget periode exhausted. Kesalahan autentikasi
dicatat untuk operator; tidak mengganti key/header otomatis.

Header berasal dari config server `API_CO_ID_AUTH_HEADER`, allowlist hanya
`x-api-co-id` atau `x-api-key`; default dokumentasi `x-api-co-id`.
Verifikasi satu header terpilih pada akun sebenarnya sebelum live. Secret
`API_CO_ID_KEY` tidak ditulis dalam plan/env example. Provider bersifat unofficial
dan endpoint berlabel deprecated; rujukan resminya ada pada rencana utama.

## 6. Konfigurasi dan budget periode

Tambahkan env example tanpa credential nyata:

```dotenv
RMB_RATE_DEPLOYMENT_ENV=development
RMB_RATE_SCHEDULER_ENABLED=false
API_CO_ID_AUTH_HEADER=x-api-co-id
API_CO_ID_KEY=
```

Deployment env allowlist development/staging/production. NODE_ENV=production
sendiri tidak cukup: staging juga memakai production build. Scheduler live
hanya jika deployment env production, enabled true, dan key/config valid.
Jika enabled true tetapi env bukan production, fail-fast konfigurasi.
Default disabled tidak memerlukan key dan tidak menghubungi provider.

Budget dihitung berdasarkan record periode eksplisit `[startsAt, endsAt)` dari
reset akun yang diverifikasi, bukan dugaan tanggal 1/WIB. Sediakan CLI lokal
bernama script `rmb-rate:budget` (build dahulu) dengan parameter start/end ISO,
external-used dan limit tetap 100. CLI tidak memanggil provider. CLI mencatat
externalUsed sebagai total pemakaian di luar ledger, bukan sisa dari 100;
attemptsUsed tidak boleh diturunkan oleh rekonsiliasi. Tolak periode overlap,
usage negatif, atau jumlah usage > limit.

Operator memprovisi periode berikutnya sebelum periode aktif berakhir, dengan
batas reset akun yang benar. Jika periode tidak ada/ambigu, **tidak ada network
request**, log konfigurasi budget, dan snapshot tetap mengikuti aturan 72 jam.
Ini merupakan kebutuhan operasi yang harus dijelaskan pada API README/runbook;
implementer tidak boleh diam-diam melakukan reset counter saat restart.
Jika kemudian reset kalender provider sudah terbukti dan ingin mengotomatiskan
provision periode, catat perubahan operasi tersebut sebelum mengaktifkannya.

Interface CLI yang perlu dibuat dan didokumentasikan:

```text
pnpm --filter api rmb-rate:budget --starts-at=<ISO-UTC> --ends-at=<ISO-UTC> --external-used=<integer>
```

Jalankan command setelah build. Bila periode yang sama ada, CLI hanya boleh
memperbarui externalUsed/reconciledAt dengan lock; jangan mereset attemptsUsed
atau exhausted otomatis. Perubahan batas periode yang sudah mempunyai attempt
ditolak. Jadwal pemeliharaan periode berikutnya harus tercatat pada runbook.

## 7. Algoritma scheduler dan retry

Runner Injectable memakai OnModuleInit/OnModuleDestroy. Saat enabled, pasang
timer 30 detik dengan catch error, non-overlap tick per proses, dan teardown.
Tidak menjalankan fetch langsung di onModuleInit. `tick(now)` harus bisa
dipanggil testing module tanpa mengaktifkan timer/menambah route test.

Kalender memakai Asia/Jakarta secara eksplisit. Slot utama hanya berlaku pada
menit 09:00/11:00/14:00 Senin–Jumat. Tick di menit 09:01 tidak mengejar slot 09:00.
Unique slot memastikan dua tick pada menit yang sama tidak menggandakan request.
Retry due ketika now >= retryAt dan < retryAt + 60 detik; yang terlewat tidak
di-catch-up. retryAt = finishedAt utama + 10 menit, bukan primary slot + 10 menit.

Untuk setiap kandidat, jalankan transaksi singkat:

1. Lock row periode budget aktif (`SELECT ... FOR UPDATE` melalui parameterized
   Prisma query) sebelum membaca count atau claim attempt.
2. Periksa exhausted false, candidate slot belum mempunyai attemptNumber yang
   sama, dan untuk retry: parent FAILED_RETRYABLE serta belum pernah retry.
3. Remaining = limit - externalUsed - attemptsUsed.
4. Utama memerlukan remaining >= 1. Retry memerlukan
   `remaining >= 1 + futurePrimarySlotCount(now, periodEnd)`.
   Hitung semua slot setelah now dalam periode akun, termasuk siang hari ini,
   dengan kalender Jakarta; jangan hanya menghitung sisa hari penuh.
5. Insert attempt IN_FLIGHT, increment attemptsUsed, commit.

HTTP request **di luar transaksi DB**. Tidak ada network sebelum commit. Setelah
hasil diterima, transaksi baru menyimpan status, source bila valid, dan retryAt
hanya untuk primary transient. Anggaran retry diklaim saat retry benar-benar
dijalankan, bukan saat parent gagal.

Jika process mati sesudah claim, attempt tetap sudah terhitung. Mark attempt
IN_FLIGHT yang melewati batas konservatif (mis. satu menit, melebihi timeout)
sebagai UNKNOWN, tanpa mengirim ulang attempt itu atau menjadwalkan retry baru.
Data source yang sudah committed tetap dipertahankan. Tidak mungkin menjamin
exactly-once lintas DB dan provider; desain ini memilih menghindari request ganda.

Saat shutdown hentikan timer dan tunggu/abort request yang sedang berjalan;
tidak menambahkan retry dari abort shutdown. Log aman menyebut slotAt,
attemptNumber, failureCode, status, dan usage; gunakan logger aplikasi existing.

## 8. Urutan pengerjaan dan tests

1. Migration/schema + DTO/kontrak + service read/PATCH, scheduler disabled.
2. HTTP tests public/CMS termasuk envelope/OpenAPI/security, default 90,
   no snapshot, expired tepat 72 jam, validUntil, integer margin/unknown field.
3. Conflict test: dua PATCH expectedVersion sama → satu 200, satu 409.
   Provider update dan margin update bersamaan tidak kehilangan perubahan.
4. Provider fake boundary: CNH sell, bad JSON, buy-only, missing timestamp,
   stale/backward timestamp, 401/429/408/5xx/timeout. Snapshot valid tidak tertimpa.
5. Scheduler integration memakai Prisma nyata di database `_test`, clock
   terkontrol, dan fake provider yang menghitung request. Jalankan dua runner
   bersamaan untuk membuktikan satu claim/request dan increment budget.
6. Uji primary/retry window, Jumat→Senin, tidak weekend, saldo 10/11 dengan
   sepuluh future slots, restart dengan IN_FLIGHT, tidak catch-up, kuota exhausted,
   periode tidak ada/overlap, dan environment nonproduction.
7. CLI budget dan konfigurasi diselesaikan; fixtures test dibuat langsung dalam
   DB terisolasi, bukan memanggil provider. Seed staging menggunakan prosedur
   fixture terkontrol tanpa key production dan tanpa overwrite margin existing.

Semua new tests `.e2e-spec.ts` sesuai guideline; tidak perlu standalone unit
test per helper. Tidak memasang endpoint publik untuk menjalankan job atau seed.

Checks dari root:

```sh
pnpm --filter api db:validate
pnpm --filter api lint
pnpm --filter api build
pnpm --filter api exec tsc --noEmit -p tsconfig.json
pnpm --filter api test:e2e
git diff --check
```

Gunakan database terisolasi dan terapkan migration di sana sebelum suite.
Laporkan command yang benar-benar dijalankan, hasil, dan celah integrasi nyata.

## 9. Handoff ke project berikutnya

- [x] Migration `20261204120000_rmb_rate` dan sembilan migration sebelumnya
  lulus di PostgreSQL 18.4 `eth_rmb_api_stage_test`; deploy ulang tidak ada
  pending migration dan `prisma migrate diff` tidak mendeteksi drift.
- [x] `db:validate`, `lint` (0 warning/error), `build`, `exec tsc --noEmit -p
  tsconfig.json`, dan `git diff --check` lulus. Full `test:e2e` lulus 166/166
  pada 9 file (34 tes RMB); provider/transport fake. Satu percobaan sebelumnya
  timeout pada tes auth existing; rerun tanpa build paralel lulus.
- [x] Contoh GET/PATCH/error ada di bagian 4 dan [README API](../../apps/api/README.md#kurs-estimasi-rmb);
  OpenAPI dan akses CMS tanpa AuthorProfile diuji lewat HTTP.
- [x] CLI budget didokumentasikan. Smoke CLI hasil build di database terisolasi:
  provision, update pemakaian, dan penolakan overlap lulus.
- [x] SQL fixture staging dari README diuji dua kali di database terisolasi:
  satu snapshot dibuat, pengulangan tidak membuat snapshot baru, margin tetap.
- [x] Review API selesai sebelum tahap CMS, sesuai handoff pengguna.
- [ ] Staging/production belum dirilis. Header efektif akun dan periode reset
  belum diverifikasi. Tidak ada hit akun nyata.
