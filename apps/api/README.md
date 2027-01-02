# ETH Cargo API

Backend NestJS + Prisma untuk autentikasi, konten CMS, glosarium, serta
pengaturan tarif dan kurs. Mulai dari [peta deployment](../../docs/deployment-map.md)
untuk membedakan CI dengan database sementara dan deployment database VM.

Cara menjalankan FE/BE, konfigurasi Pino, contoh request, dan panduan menambahkan
log ada di [docs/logging.md](../../docs/logging.md).

## CI API dengan PostgreSQL disposable

[Check API](../../.github/workflows/ci-api.yml) tersedia di source untuk PR
ke `dev`, `staging`, dan `main` yang mengubah API, konfigurasi dependency
root, atau workflow ini; ada juga trigger manual. Job GitHub-hosted memakai
Node 24, pnpm dari `packageManager` root, dan service `postgres:17-bookworm`
baru per job. Datanya di tmpfs, tanpa volume host atau data operasional.

```mermaid
flowchart TD
    PR["PR sesuai filter API"] --> JOB["Job GitHub-hosted"]
    JOB --> PG[("PostgreSQL 17<br/>Fixture sementara")]
    PG --> PREP["Guard fixture<br/>Validate + generate"]
    PREP --> STATIC["Lint dan typecheck"]
    STATIC --> MIG["Migration fixture"]
    MIG --> TEST["Spec + HTTP / integrasi"]
    TEST --> BUILD["Build API"]
    BUILD --> CLEAN["Cleanup service fixture"]
```

Untuk mengulang dari root salinan source tanpa `.env` atau `.env.test`, gunakan
container baru dengan label `io.ethcargo.api-ci=true`, tmpfs
`/var/lib/postgresql/data:rw,size=256m`, dan healthcheck seperti di workflow.
Publikasikan port `5432/tcp` ke port acak di `127.0.0.1`; isi
`API_CI_DB_CONTAINER` dengan ID penuh container baru dan `API_CI_DB_PORT`
dengan port hasil mapping tersebut. Jangan arahkan ke PostgreSQL pengguna.
Setelah container sehat, jalankan dengan Node 24 dan pnpm versi repository:

```sh
pnpm --filter api install --frozen-lockfile &&
  bash apps/api/ci/run.sh db:validate &&
  bash apps/api/ci/run.sh db:generate &&
  bash apps/api/ci/run.sh lint &&
  bash apps/api/ci/run.sh exec tsc --noEmit -p tsconfig.json &&
  bash apps/api/ci/run.sh db:migrate:deploy &&
  bash apps/api/ci/run.sh test &&
  bash apps/api/ci/run.sh test:e2e &&
  bash apps/api/ci/run.sh build
```

Helper memeriksa identitas, health, dan port container lalu menyusun URL
`127.0.0.1:<port-fixture>/eth_api_ci_test` dengan kredensial sintetis sesuai
workflow. Prisma dan Vitest diarahkan ke `/dev/null` untuk dotenv; credential
provider tidak diwariskan. Scheduler RMB live nonaktif; suite existing memakai
fake Google, storage, dan RMB pada boundary yang diuji. Suite e2e tetap serial
antarfile. `migrate deploy` menyediakan data awal import-guide, RMB, dan tarif
kargo; fixture upgrade glossary lama tidak dijalankan. Hapus hanya container
fixture setelah selesai. Tidak ada tes browser atau akses layanan runtime.

**Verifikasi lokal, 16 Desember 2026:** rangkaian di atas lulus pada macOS dengan
Node 24.18.1, pnpm 12.14.0, dan PostgreSQL 17 sintetis. Run GitHub kemudian
dikonfirmasi sukses pada penerimaan 17 Desember; lihat
[bukti runner dan batas pemeriksaan](../../docs/audit/api-ci-review-2026-12-16.md#penerimaan-github--diperiksa-17-desember-2026-0852-wib).
Required status checks dan aturan merge tidak diubah atau diverifikasi.

## Rehearsal lokal kompatibilitas migration

Gunakan **source artifact API yang sedang berjalan di production** sebagai
baseline, bukan `HEAD^`, `origin/main`, atau marker source rilis. Pada snapshot
17 Desember 2026, artifact API/CMS berasal dari
`c3d32e51e876a3b75e9a108e819bcf5194f8a30c`; marker source rilisnya
`d8005331fbdec3e2642b83265c035418231c294e`. Lihat
[checklist migration](../../docs/deployment/release-flow.md#checklist-migration-sebelum-rilis).

Dari root repository di macOS atau Linux, dengan Git, `tar`, Node 24, pnpm versi `packageManager`
pada kedua revisi, dan Docker **lokal** di `/var/run/docker.sock` dengan image
`postgres:17-bookworm` sudah tersedia:

```sh
node apps/api/test/migration-compat/run.mjs \
  c3d32e51e876a3b75e9a108e819bcf5194f8a30c \
  36a457f7eece5489e9a43dfb0fa9b21b7e5a8a08
```

Untuk rilis berikutnya, ganti kedua SHA dengan commit penuh yang benar. Kedua
object harus tersedia lokal. Runner memakai `git archive`, bukan checkout;
perubahan lokal tidak ikut kecuali konfigurasi dan skenario tes khusus ini.
Masing-masing salinan memasang dependency berdasarkan lockfile sendiri dan
generate Prisma Client sendiri. Opsional: `API_COMPAT_PNPM_STORE` menunjuk ke
store pnpm berisi dependency yang sudah di-cache (path absolut; cache
diprioritaskan, registry tetap mungkin diperlukan untuk metadata/dependency).
Jika kedua lockfile sudah diverifikasi sebelumnya dan store lengkap, opsi
`--offline-verified-lockfile` memakai store itu tanpa mengulang verifikasi
metadata registry pnpm. Versi dan integrity lockfile tetap dipakai; opsi ini
bukan untuk lockfile yang belum diverifikasi. Dependensi native/Prisma yang
belum tersedia di cache masih dapat memerlukan pengunduhan tooling.
Tambahkan `--check-api` untuk lint, typecheck, build, tes spec, dan suite e2e
existing. Suite existing memakai container kedua, bukan database rehearsal.

Runner membuat PG17 tmpfs dengan port acak di `127.0.0.1`. Sebelum operasi DB,
runner memeriksa identitas container, image, tmpfs, mapping, dan (setelah init)
identitas database. Tidak menggunakan dotenv, credential shell, DB existing,
atau dump production. Scheduler live dimatikan; boundary Google, object
storage, dan provider RMB dalam rehearsal diganti fixture yang gagal bila
dipanggil. Hanya resource milik run ini yang dibersihkan. Setiap command
berjalan di process group tersendiri. Timeout, `SIGINT`, atau `SIGTERM`
memicu `SIGTERM` ke group itu, dengan eskalasi ke `SIGKILL` setelah dua
detik bila perlu. Runner menunggu hingga dua detik lagi untuk konfirmasi.
Cleanup tidak menghapus snapshot atau melanjutkan penghapusan container jika
group belum dipastikan berhenti; log mencantumkan PGID, path snapshot, dan
label container yang perlu diperiksa. Ini tidak mencakup proses yang sengaja
pindah group/session atau penghentian paksa runner itu sendiri (`SIGKILL`).
Simpan stdout/stderr untuk bukti review. Kegagalan migration, startup,
assertion, pembatalan, atau cleanup berakhir nonzero.

Untuk banner mobile, pilih skenario `--banner` (bukan skenario default glossary):

```sh
node apps/api/test/migration-compat/run.mjs "$PRODUCTION_API_SHA" "$CANDIDATE_SHA" --banner
```

Rehearsal lokal 23 Desember 2026 menjalankan ketiga fase HTTP banner pada satu
PostgreSQL 17 disposable tanpa restore. Baseline source API yang tercatat pada
[penerimaan 19 Desember](../../docs/audit/closure-2026-12-19.md) adalah
`e92da23343b6f9e6a630e939418738fd72e30a9e`, dengan client Prisma yang dibuat dari
source tersebut. Kandidat adalah working tree perubahan banner di atas
`f2d86b8a6356cb6f89d9c76167aca6a33d749cad`, belum memiliki SHA commit sendiri;
fase dijalankan langsung dengan konfigurasi fixture, bukan lewat command
`git archive` untuk kandidat di atas. Ledger bertambah dari 16 ke 21 migration
tanpa mengubah checksum lama. API lama membuat banner/artikel, kandidat membaca
data lama dengan mobile null dan menambah mobile, lalu API lama membuat banner
dan mengganti desktop serta mengedit artikel tanpa merusak mobile. Percobaan
hapus media mobile oleh API lama ditolak FK sebelum storage disentuh; API lama
belum mengembalikan `409 MEDIA_IN_USE` untuk kasus itu. Bukti ini tidak memastikan
image API production yang aktif saat promosi. Konfirmasi SHA artifact runtime
dan ulangi terhadap commit kandidat sebelum mengandalkan rollback image.

Regresi lifecycle lokal, tanpa Docker atau database:

```sh
node --test apps/api/test/migration-compat/command-scope.test.mjs
```

Urutan: `migrate deploy` baseline → baseline membuat artikel dan dua keyword
(terhubung dan nullable) lewat HTTP → hentikan baseline → `migrate deploy`
kandidat pada DB yang sama → kandidat membaca daftar, mengedit keyword
terhubung, dan membuat keyword nullable → hentikan kandidat → jalankan
baseline kembali, **tanpa restore atau down migration**. Baseline membaca
artikel dan data hasil kandidat, menautkan keyword yang sebelumnya nullable,
dan memeriksa ulang bahwa ID, nilai, serta relasi dari kandidat tetap utuh.
Record awal bawaan migration bukan data pengguna dan diperbolehkan.

Kedua SHA di contoh memiliki konfigurasi Prisma, schema, dan migration yang
identik. Ini adalah jalur **tanpa migration baru** (`migrate deploy` kandidat
tidak menambah entri ledger), bukan bukti kompatibilitas perubahan schema
masa depan. Untuk migration fitur lain, tambahkan skenario HTTP bertahap
serupa pada konfigurasi tes khusus dan daftar file yang disalin runner: buat
data lama melalui baseline, baca/tulis representasi kandidat, lalu cek bacaan
dan tulisan baseline serta keutuhan data kandidat. Jangan mengandalkan skenario
glosarium untuk fitur yang tidak diperiksa.

Rehearsal berurutan ini belum membuktikan dua versi menulis bersamaan,
durasi/lock pada data besar, atau rollback konfigurasi/seluruh deployment.
Tes hanya lokal, bukan gate CI atau jaminan semua migration berikutnya cocok.

## Image migration deployment

Target `migration` pada [Dockerfile](Dockerfile) memakai runtime Node terpisah
dari build API. Paket private
[`@eth/api-migration`](../../packages/api-migration/package.json) hanya
mendeklarasikan Prisma CLI dan dotenv dengan versi tooling yang sama dengan
API; lockfile root tetap menjadi sumber resolusi frozen. Dependency baru atau
upgrade tooling harus menjaga kedua manifest tetap selaras.
Pemisahan mengikuti paket portable dari
[pnpm deploy](https://github.com/pnpm/pnpm/blob/main/pnpm/docs/cli/deploy.md).

Image akhirnya berisi dependency CLI, `prisma.config.ts`, schema dan migration,
tanpa source API, output Nest, pnpm store atau seluruh build workspace. Proses
tetap berjalan sebagai `node` dan menjalankan
`node node_modules/prisma/build/index.js migrate deploy` langsung. Working
directory target migration kini `/app`; helper/Compose tidak bergantung pada
path lama `/repo/apps/api`. Runtime tidak memasang paket, tidak menjalankan
Prisma generate dan tidak memerlukan akses registry. OpenSSL tetap tersedia.
Permission input migration dinormalisasi saat COPY untuk release worktree
yang memakai umask ketat, tanpa `chmod -R` seluruh repository.

Tag/label release dan alur promosi staging tetap dikelola helper existing.
Target `build`/`runtime` API, schema dan SQL migration tidak diubah oleh
pemisahan ini. [Prisma migrate deploy](https://www.prisma.io/docs/cli/v7/migrate/deploy)
tetap menerapkan migration committed, bukan restore database atau membuat
down migration.

Verifikasi lokal dari root repository, dengan image Node/PostgreSQL tersedia:

```sh
docker build --target migration --tag eth-cms-api-migrate:candidate --file apps/api/Dockerfile .
bash deploy/tests/test-migration-image.sh eth-cms-api-migrate:candidate BASELINE_MIGRATION_IMAGE
```

Ganti argumen kedua dengan image migration baseline lokal yang sudah tersedia
dan berisi tabel ArticleTag untuk data sintetis upgrade. Tes memakai Docker
Unix socket lokal, network internal, PostgreSQL 17 tmpfs baru, tanpa publish
port atau URL database dari operator. Tes memeriksa database kosong, upgrade
dengan data contoh, ledger migration, idempotensi, non-root, ketiadaan build
tree dan error koneksi. Container/network fixture dibersihkan setelah selesai;
database operasional tidak menjadi target. Ini bukan verifikasi VM x86_64,
ukuran layer unik antarsemua rilis, atau kompatibilitas schema aplikasi lama.

**Verifikasi lokal 18 Desember 2026:** konteks source yang sama dibangun dengan
Dockerfile lama dan baru pada Linux arm64/Node 24. Image migration turun dari
**2.355.458.867 byte** menjadi **700.031.754 byte** (sekitar **70,28%**).
Angka image ini bukan prediksi ruang bebas VM karena layer dapat berbagi.
Tes PostgreSQL 17 lulus untuk 16 migration pada DB kosong, upgrade baseline
empat ke 16 migration dengan ArticleTag sintetis tetap utuh, serta rerun pada
DB lengkap tanpa perubahan ledger. Baseline Dockerfile lama dengan 16 migration
juga lulus sebagai target setup upgrade. Source config/schema/SQL cocok dengan
checksum file di image, termasuk build ulang dari config/file 0600 dan folder
0700. Error koneksi menghasilkan exit nonzero dengan P1001. Kontrol image lama
ditolak oleh pemeriksaan build tree.

Pada salinan bersih terpisah, frozen install, schema validate/generate, lint,
typecheck, 14 tes unit, 222 tes HTTP/integrasi dan build API lulus. Target
runtime Docker API juga berhasil dibangun dan memuat modul Nest tanpa jaringan.
Ini belum deploy atau penerimaan VM x86_64. Image fixture lokal dipertahankan
untuk review; PostgreSQL/network tes dibersihkan dan postgres-local tidak diubah.

## Database lokal

Backend menggunakan PostgreSQL dan Prisma. Siapkan database lokal, lalu salin
`apps/api/.env.example` ke `apps/api/.env` dan isi `DATABASE_URL` dengan kredensial
lokal. File `.env` tidak masuk Git.

Dari root repository:

```sh
pnpm --filter api db:validate
pnpm --filter api exec prisma migrate status
pnpm --filter api db:migrate:deploy
pnpm --filter api db:generate
```

Perintah di atas mengecek dan menerapkan migration yang sudah ada ke database
pada `DATABASE_URL` dari environment shell atau `apps/api/.env`. Gunakan
`pnpm --filter api db:migrate:dev` ketika membuat migration baru setelah mengubah
schema. `db:generate` dan `build` hanya menghasilkan Prisma Client; keduanya
tidak memasang tabel ke database.

Tes API memakai `apps/api/.env.test` dan database terpisah berakhiran `_test`.
Migration yang sudah terpasang di database tes belum tentu terpasang di database
pengembangan. Jika pgAdmin menampilkan `relation "Article" does not exist`, cek
status migration dan pastikan host, port, database, serta schema sama dengan
konfigurasi API. Untuk konfigurasi lokal saat ini: `localhost:5432`, database
`eth_apps`, schema `public`; refresh daftar tabel di pgAdmin setelah migration.

Profil penulis disimpan di tabel `AuthorProfile`, sedangkan izin CMS/CRM di
`UserPermissionGrant`, keduanya terhubung melalui `userId`. Field relasi Prisma
`User.authorProfile` dan `User.permissionGrants` tidak menjadi kolom langsung
pada tabel PostgreSQL `User`. Record profil dan izin tetap diprovisi manual.
Pemasangan schema juga terpisah dari migrasi isi tujuh artikel lama.

Migration tersimpan di `apps/api/prisma/migrations`. Saat deployment, gunakan
`pnpm --filter api db:migrate:deploy` untuk menerapkan migration yang sudah
di-commit.

## Glosarium keyword → artikel

`GlossaryEntry` menyimpan keyword dengan `articleId` opsional; banyak keyword
boleh menuju artikel yang sama. Terapkan migration baru
`20261208120000_glossary_optional_article` sebelum menjalankan API nullable.
Migration hanya melepas NOT NULL; migration `20261207120000_glossary_entries`,
data lama, relasi, tanggal audit, unique constraint, index, dan FK tetap utuh.

| Method/path | Kontrak |
| --- | --- |
| `GET /glossary` | Publik, array lengkap tanpa pagination/query. Memuat entri tanpa tujuan atau dengan target `publishedAt <= waktu request`. Entri bertarget belum tayang disaring, bukan diubah ke null. Kosong menghasilkan `data: []`. |
| `GET /cms/glossary?page=1&limit=12&q=...` | `CMS_ACCESS`, bersama lintas penulis dan tanpa syarat AuthorProfile. `q` mencari substring keyword atau judul artikel tanpa membedakan kapital. |
| `POST /cms/glossary` | `CMS_ACCESS`, keyword wajib. `articleId` boleh absen, `null`, atau UUID artikel terbit. Hasil 201. |
| `PUT /cms/glossary/:id` | `CMS_ACCESS`, replacement dengan kedua field wajib; `articleId: null` melepas tujuan. Hasil 200. |
| `DELETE /cms/glossary/:id` | `CMS_ACCESS`, hasil 204 tanpa body; artikel tujuan tetap ada. |

Semua endpoint mengirim `Cache-Control: no-store` dan envelope existing.
Item publik/CMS/mutasi hanya berisi `id`, `keyword`, `letter`, dan
`article`, yang selalu hadir sebagai `{ id, slug, title }` atau `null`.
Contoh respons publik (UUID ilustrasi):

```json
{
  "request_id": "example-request-id",
  "data": [
    {
      "id": "2f015b3e-e733-45c5-85b7-812509b80709",
      "keyword": "CBM",
      "letter": "C",
      "article": null
    },
    {
      "id": "c525eafe-604b-4e36-9b76-4d09836e017d",
      "keyword": "Sea Freight",
      "letter": "S",
      "article": {
        "id": "f4155bb9-caf5-4dc6-bf17-78b78fb62640",
        "slug": "panduan-sea-freight",
        "title": "Panduan Sea Freight"
      }
    }
  ]
}
```

BE menyediakan seluruh entri dalam array datar, bukan kelompok huruf atau HTML.
Consumer web mengelompokkan berdasarkan `letter`, mencari keyword secara lokal,
dan membentuk `/artikel/{slug}` hanya untuk entri dengan tujuan. Huruf diturunkan
server dari karakter pertama keyword setelah pelipatan aksen Latin sederhana;
selain A–Z memakai `#`, yang ditempatkan setelah Z di web. Judul tujuan mengikuti
artikel live; draft revisi belum mengubahnya.

Keyword dinormalisasi Unicode NFKC, trim, dan whitespace berurutan menjadi satu
spasi sebelum validasi panjang 1–180 karakter. Unik global setelah lowercase;
duplikat, termasuk request bersamaan, mendapat 409 `GLOSSARY_KEYWORD_CONFLICT`.
Teks HTML pada keyword tetap teks biasa, bukan HTML untuk dirender. Input/query
tak dikenal ditolak 400 `VALIDATION_ERROR`. Target hilang/draft menghasilkan
field `articleId: ["INVALID_REFERENCE"]`; target terjadwal
`articleId: ["ARTICLE_NOT_PUBLISHED"]`. ID entri tidak ada menghasilkan 404;
tanpa token 401, tanpa izin 403.

Contoh create tanpa tujuan: `{"keyword":"CBM"}` atau
`{"keyword":"CBM","articleId":null}`. Untuk memasang tujuan, kirim PUT
`{"keyword":"CBM","articleId":"f4155bb9-caf5-4dc6-bf17-78b78fb62640"}`
dengan UUID artikel terbit; untuk melepasnya, kirim PUT dengan `articleId: null`.
PUT tanpa `articleId` menghasilkan 400 `VALIDATION_ERROR` dengan
`fields: {"articleId":["REQUIRED"]}`. String kosong juga ditolak, bukan dianggap
null. OpenAPI `/docs-json` membedakan field opsional di POST dan wajib di PUT.

Daftar CMS memakai `items` dan `pagination: { page, limit, total, totalPages }`:
page 1–1.000.000, limit 1–100, default 1/12, `q` maksimal 200 karakter.
`%`, `_`, dan backslash dicari sebagai teks literal. Item dan total dibaca pada
satu snapshot `RepeatableRead`; halaman melampaui hasil tetap memakai page yang
diminta dan `items: []`. Daftar publik dan CMS diurutkan
`normalizedKeyword ASC, id ASC`. Tidak ada batas entri tersembunyi pada publik.
Kegagalan database tetap error, bukan daftar kosong sukses.

Foreign key memakai `ON DELETE RESTRICT`. `DELETE /cms/articles/:id` menghasilkan
409 `ARTICLE_USED_BY_GLOSSARY` selama masih ada rujukan; lepas atau pindahkan
tujuannya, atau hapus entri dahulu. Setelah detach, keyword tetap ada. FK juga
menjaga konsistensi ketika create/attach/detach bersamaan dengan delete artikel.
Mutasi glosarium tidak mengubah konten, revision, atau `Article.updatedAt`, dan
tidak mengakses Spaces/provider eksternal.

Tes HTTP: `pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts
test/glossary.e2e-spec.ts`. Gunakan database disposable `*_test` dan migration
terpasang, sesuai [plan/handoff API](../../docs/glossary/01-api-plan.md).
Penyesuaian nullable di CMS/web tidak termasuk tahap API ini. API/CMS lama belum
tentu aman setelah ada row null. Setelah itu gunakan rollback yang mendukung
nullable atau perbaikan maju; jangan menghapus keyword tanpa tujuan, memasang
artikel rekaan, atau memulihkan NOT NULL secara otomatis. Tes lokal tidak
membuktikan migration sudah terpasang di environment rilis.

## Tarif pengiriman kargo

Pengaturan tarif kalkulator kargo terpisah dari kurs RMB. `GET /cargo-rates`
publik mengembalikan konfigurasi FCL, LCL, dan AIR. `GET /cms/cargo-rates` dan
`PUT /cms/cargo-rates/:service` memerlukan `CMS_ACCESS`; update memakai
`expectedVersion` agar edit yang usang ditolak. Mode per layanan adalah input
manual, harga tetap, atau dropdown opsi tarif. Kontrak dan migration ada di
[pengaturan harga pengiriman](../../docs/cargo-shipping-rates.md).

## Kurs estimasi RMB

`GET /rmb-rate` publik; `GET /cms/rmb-rate` dan `PATCH /cms/rmb-rate`
memerlukan Bearer token dengan `CMS_ACCESS` (tanpa AuthorProfile). Ketiganya
memakai `Cache-Control: no-store`, envelope existing, dan kontrak di
[plan API](../../docs/rmb-rate/01-api-plan.md#4-kontrak-http-yang-harus-dipakai-semua-project)
serta `/docs-json`. Tidak ada route untuk fetch atau seed. Read dan PATCH hanya
mengakses PostgreSQL. Kurs publik adalah sell BCA CNH TT Counter + margin
(awal Rp90/yuan), dengan fee `"50.00"` yuan terpisah. Tanpa sumber: 503
`RMB_RATE_UNAVAILABLE`; usia sumber >= 72 jam: 503 `RMB_RATE_EXPIRED`.

Contoh PATCH: `{"marginRupiah":100,"expectedVersion":1}` → 200 dengan shape CMS
GET dan `marginVersion: 2`. Jika versi sudah berubah: 409
`RMB_MARGIN_VERSION_CONFLICT`; muat ulang sebelum mencoba lagi. CMS tetap bisa
menyimpan margin ketika kurs publik tidak tersedia. Preview kedaluwarsa hanya
untuk staf; bukan kurs yang dapat dipakai untuk estimasi baru.

### Konfigurasi server

| Env | Default dan fungsi |
| --- | --- |
| `RMB_RATE_DEPLOYMENT_ENV` | `development`; juga menerima `staging` atau `production`. `NODE_ENV` bukan pemicu scheduler. |
| `RMB_RATE_SCHEDULER_ENABLED` | `false`; `true` hanya valid di `production` dengan konfigurasi dan key valid. |
| `API_CO_ID_AUTH_HEADER` | `x-api-co-id`; alternatif `x-api-key`. Hanya satu header dikirim. |
| `API_CO_ID_KEY` | Kosong saat disabled; isi hanya pada konfigurasi privat API setelah preflight. |

Scheduler mencoba slot Senin–Jumat 09:00, 11:00, dan 14:00 Jakarta (termasuk
hari libur yang jatuh pada weekday); tidak mengejar slot terlewat. Satu retry
untuk jaringan/timeout/408/5xx, pada jendela 60 detik mulai 10 menit setelah
percobaan utama selesai. Tidak retry jika akan mengurangi cadangan semua slot
utama mendatang. Kuota (termasuk gagal dan `UNKNOWN`) diperhitungkan sebelum
request. HTTP 429 menutup periode, tanpa reset otomatis saat restart.

### Operasional budget dan rilis

Build dahulu. Arahkan `DATABASE_URL` ke environment tujuan, lalu jalankan
(tanggal dan pemakaian di bawah hanya contoh sintaks, bukan jadwal akun):

```sh
pnpm --filter api build
pnpm --filter api rmb-rate:budget --starts-at=2027-01-01T00:00:00Z --ends-at=2027-02-01T00:00:00Z --external-used=7
```

CLI tidak memanggil provider. Selalu pakai periode reset akun `[start, end)`
yang telah dikonfirmasi, dalam ISO UTC (`Z`). `external-used` adalah total hit
di luar ledger pada periode itu (termasuk Postman/preflight), bukan saldo
tersisa. Ulangi command dengan batas periode yang sama untuk rekonsiliasi.
Total penggunaan tidak boleh melewati 100; periode tidak boleh overlap.
Rekonsiliasi tidak mengurangi `attemptsUsed` atau membuka `exhausted`.
Provisi periode berikutnya **sebelum** batas reset akun. Tanpa satu periode
aktif yang jelas, scheduler tidak mengirim request.

Compose CMS/API sudah menjalankan migration sebelum API dan memakai `api.env`
per environment. Rilis awal dengan scheduler tetap disabled. Untuk aktivasi,
ikuti [runbook production](../../docs/deployment/cms-production.md#aktivasi-kurs-estimasi-rmb).
Rollback image tidak perlu menghapus tabel, mereset margin, atau menghapus ledger.

Untuk verifikasi staging, gunakan fixture di database staging saja dengan
scheduler disabled dan tanpa key. SQL berikut menambahkan sumber hanya jika
belum ada pointer dan tidak menyentuh margin (jangan jalankan di production):

```sql
BEGIN;
WITH settings AS (
  SELECT id FROM "RmbRateSettings"
  WHERE id = 'bca-cnh-tt-counter' AND "currentSnapshotId" IS NULL FOR UPDATE
), fixture AS (
  INSERT INTO "RmbRateSnapshot" (id, "bankCode", currency, "rateType", "sellRate", "sourceFetchedAt", "receivedAt")
  SELECT gen_random_uuid(), 'bca', 'CNH', 'tt-counter', 2841.15, now(), now() FROM settings
  RETURNING id
)
UPDATE "RmbRateSettings" SET "currentSnapshotId" = fixture.id FROM fixture
WHERE "RmbRateSettings".id = 'bca-cnh-tt-counter';
COMMIT;
```

Suite API memakai `.env.test` atau `API_TEST_ENV_FILE` untuk file env tes
alternatif. Gunakan database disposable berakhiran `_test`, terapkan migration
terlebih dahulu, dan jalankan `pnpm --filter api test:e2e`. Suite mematikan
scheduler live; tes RMB menggunakan provider/transport fake dan clock terkontrol.

## Auth dan pengajuan kargo (Fase 1)

Jalankan API dengan `pnpm --filter api dev` dari root. Dokumentasi interaktif
tersedia di [Swagger UI](http://localhost:3001/docs), dan spesifikasi OpenAPI
JSON di `http://localhost:3001/docs-json`. Untuk mencoba auth di Swagger:

1. Buka `POST /auth/register`, klik **Try it out**, isi data pelanggan, lalu
   **Execute**. Gunakan email berbeda jika sudah pernah mendaftar.
2. Salin `data.accessToken` dari respons, klik **Authorize**, dan masukkan token
   tersebut pada skema Bearer.
3. Coba `GET /auth/me`. `refreshToken` dipakai pada `POST /auth/refresh` atau
   `POST /auth/logout`, bukan pada tombol Authorize.

Swagger UI hanya alat mencoba API. Akun dan token yang dibuat tetap tersimpan
di database lokal `eth_apps`.

### Format respons API

Respons sukses menggunakan `request_id` dan `data`. Untuk daftar yang belum
dipaginasi, `data` berupa array. `request_id` sama dengan header `x-request-id`.

```json
{
  "request_id": "0f24a86d-37d4-4bb5-a987-042d79430376",
  "data": {
    "id": "e1dcc78e-0e71-4a5e-ad44-933643bfb9ce",
    "status": "PENDING_REVIEW"
  }
}
```

Respons gagal tetap memakai status HTTP yang sesuai, dengan rincian di `error`:

```json
{
  "request_id": "0f24a86d-37d4-4bb5-a987-042d79430376",
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Payload Validation Failed",
    "fields": { "boxCount": ["MIN_VALUE"] }
  }
}
```

`fields` hanya ada bila error terkait field input. `POST /auth/logout` berhasil
dengan status 204 dan body kosong. Swagger di `/docs` dan spesifikasi `/docs-json`
menampilkan format respons ini sehingga dapat diimpor ke Postman.

Set `JWT_ACCESS_SECRET` acak minimal 32 byte pada `.env`. Untuk akun staf lokal,
set `STAFF_EMAIL`, `STAFF_FIRST_NAME`, dan `STAFF_PASSWORD` (minimal 8 karakter)
sebagai environment variable sementara, lalu jalankan `pnpm --filter api build`
dan `pnpm --filter api staff:create` dari root. Perintah ini membuat akun staf
baru; alamat email yang sudah terdaftar akan ditolak. Jangan simpan password
staf di repository. Pelanggan mendaftar sendiri melalui API.

| Method | Path | Akses | Fungsi |
| --- | --- | --- | --- |
| POST | `/auth/register` | Publik | Daftar pelanggan dengan email, nama depan, password, dan `acceptedTerms: true` |
| POST | `/auth/login` | Publik | Login email/password |
| POST | `/auth/refresh` | Publik | Tukar `refreshToken` dan rotasi token |
| POST | `/auth/logout` | Publik | Cabut keluarga sesi `refreshToken` (204) |
| POST | `/auth/google` | Publik | Daftar atau masuk pelanggan dengan Google ID token |
| POST | `/auth/google/link` | Pelanggan | Tautkan Google ke akun email/password yang sedang login (204) |
| GET | `/auth/me` | Bearer | Profil ringkas akun |
| POST, GET | `/cargo-requests` | Pelanggan | Kirim dan lihat pengajuan sendiri |
| GET, PUT | `/cargo-requests/:id` | Pelanggan | Lihat atau kirim ulang setelah diminta revisi |
| GET | `/staff/cargo-requests` | Staf | Antrean; filter opsional `?status=PENDING_REVIEW` |
| GET | `/staff/cargo-requests/:id` | Staf | Detail pengajuan |
| POST | `/staff/cargo-requests/:id/review` | Staf | `decision`: `APPROVED`, `NEEDS_REVISION`, atau `REJECTED` |

Body pengajuan berisi `shippingMethod` (`FCL`, `LCL`, atau `AIR`), `cargoType`,
`heightCm`, `lengthCm`, `widthCm`, `boxWeightKg`, `boxCount`, dan `notes` opsional.
Alasan `reason` wajib untuk keputusan revisi atau penolakan. Access token berlaku
15 menit; refresh token berlaku 30 hari dan disimpan sebagai hash. PIN mobile
belum menjadi bagian dari auth server.

### Refresh token reuse dan rate limit auth

Setiap login membuat keluarga refresh token yang terpisah. Rotasi mempertahankan
`familyId`, mencabut token lama, dan membuat satu token pengganti dalam transaksi.
Memakai ulang token yang sudah dicabut menghasilkan 401 `UNAUTHORIZED` dan
mencabut seluruh refresh token aktif dalam keluarga tersebut. Pencabutan di-commit
sebelum mengirim 401. Sesi login lain, termasuk milik pengguna yang sama, tetap
aktif. Token lama yang sudah expired tetapi pernah dirotasi tetap memicu deteksi
reuse selama keluarga masih aktif.

Rotasi, reuse, dan logout menggunakan PostgreSQL advisory transaction lock per
keluarga, termasuk antar-instance API. Dua refresh bersamaan dengan token yang
sama menghasilkan satu 200 dan satu 401; token hasil 200 ikut dicabut oleh deteksi
reuse. Tidak ada grace period. Caller harus mengoordinasikan refresh agar satu
token hanya dikirim sekali. Logout idempotent dan mencabut keluarga sesi meskipun
caller membawa token generasi lama. Access token yang sudah diterbitkan tetap
berlaku sampai expiry 15 menit; perubahan ini mencabut refresh token.

Semua endpoint POST auth berikut memakai fixed window yang dimulai saat request
pertama. Request berhasil, gagal, dan payload tidak valid menghabiskan budget.
Retry yang ditolak tidak memperpanjang window. `GET /auth/me` tetap memakai
autentikasi existing dan tidak mengambil budget ini.

| Endpoint | Batas per IP | Batas per email | Window |
| --- | --- | --- | --- |
| `/auth/register` | 20 | — | 1 jam |
| `/auth/login` | 60 | 10 | 15 menit |
| `/auth/google` | 30 | — | 1 menit |
| `/auth/google/link` | 10 | — | 1 menit |
| `/auth/refresh` | 120 | — | 1 menit |
| `/auth/logout` | 120 | — | 1 menit |

Budget per endpoint terpisah. Email login di-trim dan diubah ke lowercase untuk
key limit, berlaku juga untuk email yang belum terdaftar. Counter di PostgreSQL
di-update atomik dan dibagikan semua instance API; restart proses tidak
menghapusnya. Kegagalan storage tidak melewati guard. Key counter berupa HMAC
dengan konteks khusus dan `JWT_ACCESS_SECRET`, tanpa email/IP mentah. Mengganti
secret mengganti namespace counter, selain dampak existing pada JWT.

IP berasal dari Express `request.ip`, yang secara default adalah socket peer.
API tidak mempercayai `X-Forwarded-For`, `X-Real-IP`, atau `CF-Connecting-IP` dari
caller. Request melalui CMS/BFF berbagi budget IP peer tersebut; batas per email
login tetap independen. Jangan mengaktifkan `trust proxy: true` untuk mengatasi
ini. Jika deployment membutuhkan IP pengguna asli, konfigurasi proxy tepercaya
dan sanitasi header harus ditinjau sesuai topologi jaringan lebih dahulu.

Request yang melewati batas menerima HTTP 429 dengan `error.code:
AUTH_RATE_LIMITED`, header `Retry-After` dalam detik, dan `Cache-Control: no-store`.
Format envelope dan `request_id` tetap sama. Counter expired dibersihkan secara
bertahap saat request auth, paling banyak 1.000 record per menit per proses;
expiry tetap diperiksa oleh operasi upsert walaupun cleanup belum berjalan.

Migration `20261226070000_auth_session_protection` menambah kolom nullable
`RefreshSession.familyId`, index-nya, dan tabel `AuthRateLimit`. Terapkan migration
sebelum API baru. Sesi lama yang masih aktif diadopsi ke keluarga saat rotasi
pertama; hubungan antartoken yang sudah dirotasi versi lama tidak dapat dipulihkan.
Jangan menghapus riwayat keluarga yang masih memiliki token aktif, karena record
tersebut diperlukan untuk mendeteksi replay.

#### Cleanup riwayat refresh session

- Cleanup menghapus **seluruh keluarga** hanya jika `max(expiresAt) <= waktu
  server − 30 × 24 jam` (batas inklusif). Cutoff dihitung sekali per batch.
  Logout atau revoke tidak mempercepat penghapusan. Contoh: dua token dengan
  expiry 45 dan 30 hari lalu bisa dihapus bersama; bila expiry terakhir 29 hari
  lalu, keduanya disimpan meski sudah dicabut. Ini sengaja konservatif.
- Identitas keluarga adalah `familyId ?? id`. Root legacy yang diacu keturunan
  tetap dihitung bersama keturunannya. Hubungan lama yang tidak diketahui tidak
  ditebak atau di-backfill. Jika riwayat sudah dibersihkan, token lama tetap
  mendapat 401 pada refresh tanpa pencatatan reuse keluarga; logout tetap 204.
- Default: satu batch per jam per proses, pertama setelah satu jam; set
  `AUTH_REFRESH_CLEANUP_ENABLED=false` untuk mematikan penjadwalan. Tidak ada
  endpoint dan cleanup tidak dijalankan dari request auth. Satu batch memeriksa
  satu halaman hingga 100 row kandidat, urut `(expiresAt, id)`, lalu
  mendeduplikasi keluarga. Cursor maju melewati riwayat yang dipertahankan dan
  kembali ke awal setelah halaman terakhir. Lock dan transaksi berlaku untuk
  satu keluarga sekaligus, dengan pemeriksaan ulang setelah lock. Run satu
  proses tidak overlap; shutdown menghentikan jadwal dan menunggu batch aktif.
- Retensi bukan batas umur sesi atau jaminan penghapusan 30 hari dari `createdAt`.
  Keluarga yang terus berotasi dapat tumbuh tanpa batas tetap; seluruh riwayatnya
  diperlukan untuk reuse detection. Backlog, lock, dan siklus halaman juga dapat
  menunda penghapusan setelah cutoff. Masa berlaku access/refresh tidak berubah.
- Log job: `auth.refresh_cleanup_completed` untuk penghapusan (jumlah keluarga,
  row, durasi) atau `auth.refresh_cleanup_failed` untuk kegagalan (durasi);
  tidak ada token, hash, identitas pengguna, atau detail sesi. Kegagalan transaksi
  tidak menghapus sebagian keluarga; keluarga yang sudah di-commit sebelumnya
  dalam batch tetap terhapus. Pantau kegagalan berulang dan backlog secara terpisah.
- Migration `20261229210000_refresh_session_cleanup_index` menambah indeks
  `(expiresAt, id)` dengan `CREATE INDEX CONCURRENTLY`, tanpa backfill. Terapkan
  migration sebelum menjalankan cleanup. Mematikan job atau rollback kode tidak
  mengembalikan keluarga expired yang sudah dihapus; tidak perlu membuang indeks.

Verifikasi lokal PostgreSQL 17.12: pada 200.000 row sintetis (2.000 row di sisi
cutoff), probe halaman pertama sebelum indeks membaca 2.000 row dan melakukan
top-N sort. Dengan indeks, probe membaca 100 row langsung dalam urutan indeks.
Query kandidat lengkap menggunakan indeks expiry dan lookup keluarga; angka ini
bukan estimasi durasi atau backlog di production. Rehearsal tanpa restore memakai
build/client terpisah dari baseline lokal `7f4b51a203c23e9a046811ec7c1bf6ea998e914e`
plus perubahan remittance existing. Ledger 36 → 37 dengan checksum lama utuh.
Kandidat menghapus satu keluarga expired dan mempertahankan ancestor expired
keluarga aktif; baseline masih bisa login/rotasi, serta mendeteksi reuse ancestor
dan mencabut keturunan buatan kandidat. Ini bukan pengujian artifact production;
konfirmasi baseline yang benar-benar berjalan sebelum promosi.

Review independen cleanup: source, shared family lock, retensi, keyset batch,
legacy dan tes race diperiksa tanpa temuan revisi. Pengulangan pada PostgreSQL 17
disposable lulus **467 tes / 24 file**, termasuk **10 tes cleanup**; Prisma validate,
deploy 37 migration, lint, type-check, build dan diff checks juga lulus. Pengujian
memakai kredensial sintetis, tanpa dotenv operasional atau provider live. Artifact
production dan rehearsal compatibility tidak diuji ulang oleh reviewer. Pekerjaan
provider yang sedang berjalan tidak termasuk persetujuan review cleanup ini.

Schema tetap menerima write versi sebelumnya dengan `familyId: NULL`, tetapi
aplikasi lama tidak meneruskan keluarga token maupun menegakkan rate limit.
Karena itu mixed-version runtime atau rollback ke versi lama kehilangan jaminan
proteksi baru. Selesaikan penggantian semua instance sebelum menerima proteksi
baru sebagai aktif. Jangan mengandalkan rollback image sebagai pemulihan
keamanan ini. Konfirmasi artifact production dan uji kompatibilitas sebelum
promosi mengikuti [pedoman backend](../../docs/backend-guidelines.md#database-migrations-and-rollback-compatibility).

Test `auth-security.e2e-spec.ts` memakai dua instance API dan PostgreSQL nyata
untuk reuse lintas generasi, race refresh/logout, isolasi sesi, sesi legacy,
counter atomik, batas per akun/IP/endpoint, spoofing header, expiry window dan
kontrak 429. Setup e2e mereset counter antar-test pada database `*_test` agar
fixture localhost tidak berbagi budget antar-use-case; guard dan batas production
tetap aktif di dalam setiap test. Skenario migration `--auth` menjalankan
baseline → migration → kandidat → baseline dengan client masing-masing, tanpa
restore. Gunakan runner existing setelah kedua SHA tersedia:

```sh
node apps/api/test/migration-compat/run.mjs BASELINE_ARTIFACT_SHA CANDIDATE_SHA --auth
```

Pilih baseline dari artifact API yang benar-benar berjalan, bukan nama branch.
Skenario auth juga membuktikan batas rollback: client lama dapat membaca dan
merotasi sesi kandidat, tetapi token penggantinya tidak memiliki lineage baru.

**Verifikasi lokal 26 Desember 2026:** lint, build, type-check, 14 test spec,
322 test integrasi/API (termasuk 17 test keamanan auth baru), dan 4 test lifecycle
runner lulus. Rehearsal `--auth` juga lulus pada PostgreSQL 17 tmpfs: 16 migration
baseline → 24 migration kandidat, lalu pembacaan/penulisan oleh aplikasi baseline
dengan generated client-nya sendiri, tanpa restore. Baseline
`e92da23343b6f9e6a630e939418738fd72e30a9e` berasal dari
[snapshot artifact production 19 Desember](../../docs/audit/closure-2026-12-19.md#penerimaan-production).
Kandidat rehearsal adalah object snapshot
`ab8279c64ef168690abd404d77a7c80abe1caa3f`, dari working tree berbasis
`2cd84e39c5bd11a25c62bb34c212972c21bd49d1`; snapshot ini tidak memindahkan branch
atau index pengguna. Source runtime/migration kandidat cocok dengan working tree
yang diuji; paragraf bukti ini ditambahkan setelah rehearsal. Identitas artifact
production **saat rilis berikutnya belum dikonfirmasi**. Cocokkan ulang baseline
dan final candidate SHA sebelum promosi; hasil ini bukan approval deployment
atau bukti proteksi baru tetap berlaku bila kembali ke kode lama.

## Profil CMS dan avatar

`PATCH /cms/profile` memperbarui akun yang sedang login. Endpoint memerlukan
Bearer token dengan `CMS_ACCESS` dan hanya menerima `multipart/form-data`.
Form CMS tersedia melalui **nama/inisial akun di kanan atas** (`/profile`), melalui proxy bersesi
`PATCH /api/cms/profile`; lihat [panduan CMS](../cms/README.md#profil-akun-dan-avatar).
Gunakan akun dan storage
development saat mencoba request; mutation ini benar-benar menyimpan perubahan.

| Bagian multipart | Kontrak |
| --- | --- |
| `profile` | Opsional, string JSON object berisi perubahan profil, maksimal 64 KiB. |
| `avatar` | Opsional, satu file JPEG/PNG/WebP maksimal 5 MiB. Format, MIME, dimensi dan decode piksel diperiksa; maksimal 40 juta piksel. |

Contoh request (token dibaca dari environment lokal, jangan tempel token ke Git):

```sh
curl --request PATCH http://localhost:3001/cms/profile \
  --header "Authorization: Bearer $CMS_ACCESS_TOKEN" \
  --form-string 'profile={"firstName":"Widya","lastName":"Nuraini","authorProfile":{"jobTitle":"Content Writer","bio":"Menulis panduan impor.","linkedinUrl":""}}' \
  --form 'avatar=@/path/to/avatar.webp;type=image/webp'
```

Kirim `profile` saja untuk edit data, `avatar` saja untuk ganti foto, atau
keduanya untuk menyimpan bersama. Dalam JSON `profile`, field yang tidak dikirim
dipertahankan, termasuk field nested `authorProfile`. Field yang dapat ditulis:

| Field JSON | Aturan |
| --- | --- |
| `firstName` | String 2–100 karakter setelah trim; tidak menerima null. |
| `lastName` | String maksimal 100 karakter setelah trim; null atau kosong melepas nama belakang. |
| `authorProfile.jobTitle` | String 1–120 karakter setelah trim. |
| `authorProfile.slug` | String 1–180 karakter: huruf kecil/angka dipisah tanda hubung. Unik terhadap slug aktif dan riwayat URL penulis. |
| `authorProfile.bio` | Teks biasa 1–2.000 karakter setelah trim; line break di dalam teks dipertahankan. |
| `authorProfile.linkedinUrl` | URL HTTPS `linkedin.com/in/...` atau `www.linkedin.com/in/...`, maksimal 2.048 karakter; string kosong melepas tautan. |
| `removeAvatar` | Boolean; true melepas foto dan tidak boleh digabung dengan file avatar. |

JSON harus berupa object, bukan null/array/primitive; `authorProfile` juga tidak
menerima null. Request tanpa perubahan ditolak. Email, password, permission,
role, ID, `avatarUrl`, dan `avatarObjectKey` tidak dapat ditulis.
Tidak ada provisioning AuthorProfile otomatis. Akun tanpa AuthorProfile boleh
mengubah nama/foto, tetapi edit detail penulis menghasilkan 409
`AUTHOR_PROFILE_REQUIRED`. Request yang sukses memakai 200 dan
`Cache-Control: no-store`:

```json
{
  "request_id": "example-request-id",
  "data": {
    "id": "fa81fc25-129a-40fc-a413-517a886b2b98",
    "email": "writer@example.test",
    "firstName": "Widya",
    "lastName": "Nuraini",
    "avatarUrl": "https://cdn.example.test/avatars/development/user-id/avatar-id.webp",
    "role": "STAFF",
    "permissions": ["CMS_ACCESS"],
    "authorProfile": {
      "slug": "widya-nuraini",
      "jobTitle": "Content Writer",
      "bio": "Menulis panduan impor.",
      "linkedinUrl": ""
    }
  }
}
```

Login, refresh, Google auth, dan `GET /auth/me` memakai shape akun yang sama,
dengan `avatarUrl: string | null`. `authorProfile` tetap nullable. Hapus avatar
memakai multipart `profile={"removeAvatar":true}` dan mengembalikan shape sama
dengan `avatarUrl: null`; penghapusan ulang tetap berhasil. Detail artikel dan
panduan membaca nama/foto/profil penulis terbaru pada request berikutnya tanpa
mengubah slug, `Article.revision`, tanggal artikel, atau snapshot panduan.

Error mengikuti envelope existing. Validasi JSON/profil/file memakai 400
`VALIDATION_ERROR`; misalnya `fields["profile.authorProfile.bio"]`,
`fields.profile: ["INVALID_JSON"]`, atau `fields.avatar: ["INVALID_IMAGE"]`.
Tanpa token 401, tanpa izin 403, file terlalu besar 413, content type selain
multipart 415. Multipart malformed/kelebihan field/file ditolak 400 oleh parser.
Storage gagal menghasilkan 503 `AVATAR_STORAGE_UNAVAILABLE`; pesan 5xx tetap
disamarkan oleh filter global. Tidak ada retry mutation otomatis.

### Penyimpanan, migration, dan rilis profil

Bucket, credential, endpoint dan CDN memakai `SPACES_*` existing. Tambahkan
`SPACES_AVATAR_PREFIX` privat pada `api.env` masing-masing environment:
`avatars/development`, `avatars/staging`, atau `avatars/production`. Jangan
samakan prefix antar-environment atau dengan prefix media artikel. Konfigurasi
avatar diperiksa saat upload/cleanup; edit data saja tidak memanggil bucket.
File publik mempunyai key `<prefix>/<userId>/<uuid>.<ext>` dan URL baru pada
setiap penggantian. Avatar tidak masuk galeri `MediaAsset` artikel.

Migration `20261222130000_add_user_avatar_object_key` menambahkan
`User.avatarObjectKey` nullable tanpa backfill; kolom ini internal dan tidak
dikembalikan ke klien. Terapkan migration sebelum menjalankan API baru.
`avatarUrl` existing, termasuk URL eksternal yang diprovisi sebelumnya, tetap
dipertahankan sampai editor mengganti atau melepasnya. File eksternal tanpa
object key tidak dihapus; API tidak menebak delete key dari URL.

API memvalidasi input dan mengunggah foto baru sebelum transaksi database.
Nama, profil penulis, URL dan key foto kemudian disimpan dalam satu transaksi
dengan row lock per akun. Perubahan bersamaan pada field yang sama mengikuti
penyimpanan terakhir; endpoint tidak membawa version untuk mendeteksi form basi.
Jika upload gagal, data lama tetap. Jika transaksi gagal, API mencoba menghapus
upload baru. Setelah commit, objek lama milik akun pada prefix avatar dibersihkan.
Cleanup best effort: kegagalannya dicatat tanpa membatalkan perubahan yang
sudah tersimpan. Crash proses atau kegagalan cleanup dapat meninggalkan file
tanpa referensi; belum ada antrean/garbage collector otomatis. CDN/browser cache
dan versi historis bucket tidak dipurge oleh penghapusan objek.

Sebelum promosi, ikuti checklist kompatibilitas migration dengan artifact API
yang benar-benar sedang berjalan di production. Penambahan kolom nullable
bukan bukti rollback aman. Identitas runtime production terbaru belum dibaca
dalam pekerjaan lokal ini, dan tes fresh database tidak menggantikan rehearsal
baseline → kandidat → baseline memakai client masing-masing. Jangan drop kolom
atau menghapus avatar sebagai bagian dari rollback image. Rilis tetap melalui
PR dev → staging → main dan penerimaan pengguna; pekerjaan ini belum deploy.

Tes HTTP terfokus menggunakan database disposable `*_test` dan storage fake:

```sh
pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/profile.e2e-spec.ts
```

Verifikasi lokal 22 Desember 2026: 19 migration berhasil diterapkan pada
PostgreSQL 17 tmpfs baru. Tes profil 46 kasus dan seluruh suite HTTP/integrasi
268 kasus lulus; 14 spec existing, lint, build, type-check dan `git diff --check`
juga lulus. Cakupan profil meliputi data+foto, partial update, hapus foto,
izin, format/ukuran/decode gambar, rollback transaksi termasuk kegagalan commit,
cleanup gagal, serta penggantian foto bersamaan. Storage memakai simulasi,
tanpa bucket/provider nyata atau database operasional. Belum menguji upload
Spaces nyata, UI CMS, staging/production atau kompatibilitas rollback dengan
artifact production yang sedang berjalan.

### Slug penulis yang dapat diubah

`profile.authorProfile.slug` pada PATCH profil dapat diubah dengan izin CMS.
Slug sebelumnya disimpan sebagai alias dan tidak dapat dipakai ulang, termasuk
oleh pemilik semula, untuk menghindari siklus redirect yang sudah di-cache.
Konflik mengembalikan 409 `AUTHOR_SLUG_CONFLICT` dengan field
`profile.authorProfile.slug`. Nama/foto/detail penulis tidak ikut tersimpan jika
klaim slug gagal. Klaim slug diserialkan lintas akun; provisioning manual juga
harus memeriksa slug aktif dan alias sebelum memilih slug.

Migration `20261222140000_author_slug_history` menambahkan
`AuthorProfile.previousSlugs` dan memindahkan dua alias historis yang dikenal ke
riwayat profil terkait, tanpa membuat akun baru. `GET /authors/:slug` publik
mengembalikan `{ request_id, data: { slug } }` berisi slug kanonis terbaru untuk
slug aktif maupun alias, atau 404 jika tidak ditemukan. Tidak mengekspos riwayat
alias atau data akun privat. Web memakai resolver ini sebelum merender profil
dan `/search`, dengan redirect 301 yang mempertahankan query. Rilis migration/API
sebelum CMS dan web; jangan menghapus riwayat URL saat rollback.

Verifikasi akhir lokal 23 Desember 2026 selesai: seluruh 279 tes HTTP/integrasi
API (termasuk 57 profil/slug), 14 spec existing, lint, build dan type-check lulus.
CMS HTTP 37 lulus/1 skip browser tarif existing; browser CMS dan web, SSR
redirect, serta smoke CMS → API/PostgreSQL → web juga lulus. Dua rename dari CMS
dibuktikan menghasilkan satu-hop 301 dari setiap alias ke profil 200, dengan
canonical/query benar dan Article tidak berubah. [Bukti dan batas pemeriksaan](../../docs/cms/05-profile-slug-verification.md).
Tidak ada perbaikan kode aplikasi pada verifikasi akhir; fixture tes diperluas.
Kompatibilitas artifact production belum direhearsal. Migration development
lokal yang disebut sebelumnya bukan migration staging/production.

## Dashboard CMS

`GET /cms/dashboard` menyediakan satu snapshot lintas penulis: total artikel,
banner reusable, kategori/tag, recent articles, dan perubahan konten terbaru.
Memerlukan Bearer token dan `CMS_ACCESS`, dengan `Cache-Control: no-store`.
Preview memakai limit masing-masing 1–20; default artikel/kategori/perubahan 5,
tag 7. Tidak ada angka tren/perbandingan periode.

`GET /cms/dashboard/articles` dan `GET /cms/dashboard/changes` memakai `page`
(default 1) dan `limit` (default 12, maksimal 100). Total artikel menghitung
published + scheduled + draft baru; draft revisi tidak dihitung dua kali.
Feed perubahan memakai timestamp kondisi resource saat ini, bukan audit log
permanen. Batasan field, sorting, contoh respons, mapping aksi UI, dan perubahan
akses artikel didokumentasikan di [handoff dashboard CMS](../../docs/cms/06-dashboard-api-handoff.md).
Tidak ada migration; consumer dashboard CMS dikerjakan terpisah sesudah API.

## Artikel: CMS dan pembaca publik

Endpoint CMS memerlukan Bearer token dari `POST /auth/login` dan permission
`CMS_ACCESS`. Akun, permission, profil penulis, dan banner default untuk tahap
awal diprovisi langsung di database. `GET /auth/me` mengembalikan
`permissions` serta `authorProfile` di samping data akun existing.
Implementasi kategori, tag, banner, media, dan publikasi berada dalam satu
`ArticleModule` dan satu `ArticleController`; `@CmsAccess()` melindungi method
CMS. Prefix `/cms` menunjukkan akses endpoint, bukan modul terpisah.

Endpoint publik tanpa autentikasi:

| Method | Path | Fungsi |
| --- | --- | --- |
| GET | `/article-homepage` | Hero, populer, artikel per kategori, dan semua artikel untuk halaman `/artikel` |
| GET | `/articles` | Daftar kartu artikel, pagination, pencarian, dan filter |
| GET | `/articles/:slug` | Detail artikel, HTML, gambar, banner, dan profil penulis |
| GET | `/article-sidebar-cta` | Satu pengaturan CTA sidebar global, atau `data: null` sebelum dikonfigurasi |
| GET | `/categories` | Semua kategori artikel, diurutkan berdasarkan nama |
| GET | `/tags` | Semua tag artikel, diurutkan berdasarkan nama |

Contoh: `GET /articles?page=1&limit=12&q=ekspor&tag=dokumen-pengiriman`.
Filter `category`, `tag`, dan `author` memakai slug dan digabung dengan AND;
`q` mencari substring judul atau nama tag tanpa membedakan kapital. Pagination
mengembalikan `data.items` dan `data.pagination` (`page`, `limit`, `total`,
`totalPages`), dengan urutan terbaru lalu ID sebagai pemecah tanggal yang sama.
Hanya record dengan `publishedAt <= sekarang` yang keluar. Slug tidak ada atau
belum terbit menghasilkan 404. Rincian query, batas, dan contoh respons ada di
[kontrak public read API](../../docs/article-cms/01-api-plan.md#kontrak-get-articles-dan-get-articlesslug)
dan OpenAPI `/docs-json`.

`GET /article-homepage?page=1&limit=12` mengembalikan `data.featured` (maksimal
3 kartu), `data.popular` (maksimal 5 kartu), `data.categories` (section tiap
kategori CMS yang memiliki artikel terbit), dan `data.allArticles` (daftar
berpagination). Query `page` dan `limit` hanya mengatur `allArticles`, memakai
default/batas yang sama dengan `GET /articles`. Section kategori berisi
`category`, `items` (maksimal 6 kartu), dan `pagination`; lanjutkan dengan
`GET /articles?category=<slug>&page=2&limit=6`. Semua section memakai urutan
artikel terbaru dan satu snapshot database. `popular` mengikuti perilaku web
existing, **belum** memakai statistik pembaca. Rincian bentuk respons dan
catatan integrasi ada di [kontrak homepage artikel](../../docs/article-cms/01-api-plan.md#kontrak-get-article-homepage).

`GET /categories` dan `GET /tags` mengembalikan array pada `data`, berisi `id`,
`name`, dan `slug`, dengan urutan `name ASC, id ASC`. Keduanya memakai list
taksonomi yang sama dengan CMS, termasuk kategori/tag yang belum dipakai artikel.
Gunakan slug hasilnya sebagai filter `category` atau `tag` pada `GET /articles`.
Pembuatan kategori/tag tetap melalui endpoint CMS yang memerlukan izin.

Untuk sumber sitemap, baca `GET /articles?page=1&limit=100`, lanjutkan sampai
`pagination.totalPages`, lalu gunakan `slug`, `publishedAt`, dan `updatedAt` dari
setiap kartu. Sitemap web sekarang memakai sumber API ini; migrasi seluruh
artikel lama belum selesai.

Endpoint CMS:

| Method | Path | Fungsi |
| --- | --- | --- |
| POST | `/cms/articles/assets` | Upload cover atau gambar isi artikel |
| GET | `/cms/articles/assets` | Daftar aset, opsional `kind`, `page`, `limit`, dan `status` (`ACTIVE` default atau `ARCHIVED`), terbaru lebih dulu |
| PATCH | `/cms/articles/assets/:id` | Ubah `displayName` (kosong untuk reset) atau `archived` (boolean). Tidak mengubah file maupun URL |
| DELETE | `/cms/articles/assets/:id` | Hapus record dan objek Spaces jika tidak dipakai artikel, draft, banner, atau CTA sidebar global; `409 MEDIA_IN_USE` jika masih dipakai |
| GET, POST | `/cms/categories` | Baca atau buat kategori |
| GET, POST | `/cms/tags` | Baca atau buat tag |
| GET | `/cms/banners` | Baca banner reusable |
| POST | `/cms/banners` | Buat banner dan upload gambar desktop, dengan gambar mobile opsional |
| PUT, DELETE | `/cms/banners/:id` | Ubah banner; hapus hanya jika tidak dipakai artikel |
| GET, PUT | `/cms/article-sidebar-cta` | Baca atau simpan pengaturan CTA sidebar global dengan versi terakhir |
| POST | `/cms/articles` | Buat artikel; terbitkan sekarang atau jadwalkan |

`POST /cms/articles` menerima `seoTitle` (maksimal 180 karakter),
`seoDescription` (maksimal 320 karakter), dan `seoKeywords` (array maksimal
20 kata/frasa, masing-masing maksimal 100 karakter) sebagai field opsional.
Ketiganya tersimpan terpisah dari `title`, `metaDescription` (ringkasan), dan
tag artikel. Bila tidak dikirim, `seoTitle` dan `seoDescription` bernilai `null`,
sedangkan `seoKeywords` berupa array kosong. Respons create dan
`GET /articles/:slug` mengembalikan ketiga field tersebut. Saat merender SEO,
gunakan `title` dan `metaDescription` sebagai fallback bila override SEO `null`.
Daftar kartu `GET /articles` tetap memakai kontrak sebelumnya. Rincian field dan
validasi tersedia di OpenAPI `/docs` atau `/docs-json`.

Isi `bodyHtml` boleh memuat tautan HTTP(S) atau path internal yang diawali `/`.
Paragraf dan heading H2/H3 boleh memakai `text-align: left`, `center`, `right`,
atau `justify`. API menolak URL berbahaya, style lain, script, dan event handler.
Tautan yang disimpan diberi `target="_blank"`. Token `noopener`, `noreferrer`,
`nofollow`, dan `sponsored` pada anchor body dipertahankan per tautan (tanpa
membedakan kapital), dinormalisasi dalam urutan tersebut tanpa duplikasi.
Keempatnya dapat dipilih secara independen. Atribut `rel` yang tidak dikirim
tetap memakai default lama `noopener noreferrer`; kirim `rel=""` untuk melepas
semua token secara eksplisit. Nilai kosong dipertahankan pada hasil sanitasi
agar pilihan tetap kosong ketika dipublish atau dibuka ulang. Token lain,
termasuk `follow`, tidak diteruskan. Pilihan disimpan di `bodyHtml`, termasuk pada
draft yang belum disanitasi, tanpa field atau migration baru. Aturan link FAQ
tidak berubah.

API yang mendukung keempat pilihan harus siap sebelum CMS yang mengizinkan
pengaturannya digunakan. API lama masih bisa membaca HTML ini, tetapi dapat
menghapus `sponsored` dan memasang ulang `noopener noreferrer` saat menyimpan
ulang atau menerbitkan revisi. Rollback ke API lama tidak mempertahankan pilihan
baru pada penulisan berikutnya; pertahankan dukungan sanitizer ini saat
menyiapkan perbaikan atau rollback. Tidak ada backfill artikel. Kompatibilitas
image runtime production belum diuji; tes lokal bukan bukti rollback rilis.

Upload memakai `multipart/form-data`. Asset artikel memakai field `file` dan
`kind` (`ARTICLE_COVER` atau `ARTICLE_BODY`). JPEG, PNG, dan WebP diterima hingga
5 MiB per file. API memeriksa MIME, format, dimensi, dan decode piksel penuh.

Isi konfigurasi `SPACES_*` pada `.env`. `SPACES_ARTICLE_PREFIX` lokal disarankan
`articles/development`; staging dan production memakai prefix masing-masing.
URL CDN disimpan di `MediaAsset`; secret Spaces tidak boleh dicatat di log atau
repository. Tes API mengganti operasi storage dengan fake, tanpa akses bucket.

### Banner artikel: multipart dan respons

Semua route CMS banner tetap memerlukan `CMS_ACCESS`. Kirim setiap field paling
banyak sekali. Limit parser untuk POST dan PUT: maksimal dua file (satu `image`
dan satu `mobileImage`, masing-masing 5 MiB), lima field teks (8 KiB per field
sebelum validasi DTO), dan tujuh part total. POST hanya mengenal empat field
teks; PUT mengenal lima. Batas total BFF CMS banner tetap 11 MiB. Limit endpoint
upload lain tidak berubah.

| Field | `POST /cms/banners` | `PUT /cms/banners/:id` |
| --- | --- | --- |
| `title`, `description` | Wajib, masing-masing maks. 180 dan 1.000 karakter | Tetap wajib |
| `image` | File desktop wajib | Opsional; jika tidak dikirim, gambar desktop dipertahankan |
| `mobileImage` | File opsional | Opsional; menambah atau mengganti gambar mobile, dan membutuhkan alt baru |
| `mobileImageAlt` | Wajib dengan file mobile; dilarang tanpa file | Wajib dengan file baru; alt saja boleh jika gambar mobile sudah ada. Jika tidak dikirim, alt lama dipertahankan kecuali saat menghapus |
| `removeMobileImage` | Tidak didukung | Opsional, literal `true` atau `false`. `true` melepas gambar dan mengosongkan alt, termasuk jika sudah kosong; tidak boleh dikirim bersama file atau alt mobile. `false` tidak melepas gambar |
| `linkUrl` | Opsional; tidak dikirim atau blank menyimpan `null` | Opsional; tidak dikirim mempertahankan nilai terkini, blank menghapus override (`null`) |

`linkUrl` menerima URL HTTP(S) absolut dengan hostname, atau path internal yang
diawali tepat satu `/`. Query dan fragment diperbolehkan, termasuk URL WhatsApp
HTTPS. Nilai di-trim dan dibatasi 2.048 karakter. URL malformed, protocol-relative,
backslash, karakter kontrol pada URL nonblank, whitespace internal, dan escape
persen yang rusak ditolak. API tidak menghubungi tujuan. JSON `null`, array,
serta string `null` dan `undefined` bukan cara mengosongkan link. Field berulang
dan field tak dikenal (termasuk `target`, `rel`, `nofollow`, `openInNewTab`)
ditolak. Error validasi URL mengacu pada `error.fields.linkUrl`.

Contoh PUT multipart tanpa file (judul dan deskripsi tetap wajib):

```sh
curl -X PUT "$API_URL/cms/banners/$BANNER_ID" \
  -H "Authorization: Bearer $CMS_TOKEN" \
  -F 'title=Konsultasi impor' \
  -F 'description=Tim kami siap membantu.' \
  --form-string 'linkUrl=/layanan?from=banner#konsultasi'
```

Untuk menghapus override, kirim `--form-string 'linkUrl='`. Untuk mempertahankannya,
jangan kirim part `linkUrl`. Update link tanpa perubahan gambar tidak mengunggah,
menghapus, atau mengganti media. Menghapus gambar mobile tidak menghapus link.

Alt di-trim, tidak boleh kosong, dan maksimal 300 karakter. Field ambigu atau
kombinasi tidak valid ditolak. Error validasi file mobile memakai `mobileImage`.
File banner di atas 5 MiB ditolak sebelum upload ke storage dengan `413`,
`error.code: PAYLOAD_TOO_LARGE`, dan `error.fields.image: ["MAX_SIZE"]` atau
`error.fields.mobileImage: ["MAX_SIZE"]` sesuai field yang melebihi batas.
Kedua gambar memakai `BANNER_ILLUSTRATION` dan object key unik di
`<SPACES_ARTICLE_PREFIX>/banners/<uuid>.<ext>`, bucket `SPACES_BUCKET` serta
`SPACES_CDN_BASE_URL` yang sama melalui `ArticleMediaService` →
`ArticleObjectStorage` → `SpacesStorage`. Tidak ada konfigurasi storage baru.

Contoh objek `data` banner dengan gambar mobile (ID dan URL sintetis):

```json
{
  "id": "00000000-0000-4000-8000-000000000001",
  "title": "Konsultasi impor",
  "description": "Tim kami siap membantu.",
  "isDefault": false,
  "image": { "id": "00000000-0000-4000-8000-000000000002", "kind": "BANNER_ILLUSTRATION", "url": "https://cdn.example.test/articles/test/banners/desktop.webp", "mimeType": "image/webp", "sizeBytes": 2048, "width": 800, "height": 600 },
  "mobileImage": { "id": "00000000-0000-4000-8000-000000000003", "kind": "BANNER_ILLUSTRATION", "url": "https://cdn.example.test/articles/test/banners/mobile.webp", "mimeType": "image/webp", "sizeBytes": 1024, "width": 480, "height": 280 },
  "mobileImageAlt": "Ilustrasi layanan impor",
  "linkUrl": "/layanan?from=banner#konsultasi"
}
```

Tanpa gambar mobile, objek yang sama tetap menyertakan `image` desktop dan
`"mobileImage": null, "mobileImageAlt": null`. Bentuk ini juga dipakai untuk
banner pada detail artikel publik/CMS, mutasi artikel, detail draft, dan kartu
draft CMS. Kartu publik/homepage tetap tanpa banner. Artikel/draft tetap
merujuk `bannerId`; semua pemakai membaca link banner terkini tanpa menulis
ulang artikel atau draft, termasuk revision dan tanggal artikel. `linkUrl`
selalu ada pada objek banner dan bernilai `null` jika tidak ada override.

Media yang masih dirujuk tidak bisa dihapus lewat galeri (`409 MEDIA_IN_USE`).
Menghapus banner yang dipakai artikel tetap ditolak (`409 BANNER_IN_USE`).
Menghapus banner yang tidak dipakai tidak menghapus media desktop **atau**
mobile. Saat mengganti/melepas gambar, media lama yang tak terpakai dibersihkan
setelah referensi berubah dan transaksi berhasil; kegagalan cleanup storage
tidak membatalkan perubahan yang sudah commit.

Migration additive `20261223120000_add_article_banner_mobile_image` menambah
kolom media nullable dan FK `ON DELETE RESTRICT`. Migration
`20261224130000_add_article_banner_link_url` menambah `VARCHAR(2048)` nullable;
banner lama mendapat `null` tanpa backfill WhatsApp. Urutkan rilis: migration
→ API → CMS → web. Untuk rehearsal dengan artifact production terkonfirmasi
dan SHA kandidat, gunakan:

```sh
node apps/api/test/migration-compat/run.mjs "$PRODUCTION_API_SHA" "$CANDIDATE_SHA" --banner-link
```

Rehearsal source lokal pada 24 Desember 2026 memakai baseline audit
`e92da23343b6f9e6a630e939418738fd72e30a9e` dan kandidat worktree di atas
`7ee1bf27144c6d8f1b589abb43859c056684232c`. Prisma Client masing-masing versi
menjalankan tiga fase pada satu PostgreSQL 17 disposable tanpa restore. Ledger
bertambah 16 → 23 tanpa mengubah checksum lama. Kandidat membaca banner lama
dengan link `null`, menyimpan link tanpa storage, dan perubahan teks/gambar
oleh API lama tidak menghapus link. Ini bukan bukti artifact production aktif:
konfirmasi SHA/digest runtime dan ulangi dengan kandidat rilis sebelum
mengandalkan rollback image.

Handoff: CMS menambah input link opsional tanpa pilihan tab atau nofollow.
Web memasang URL yang sama hanya pada tombol desktop **Konsultasi Gratis**,
gambar mobile/tablet, atau tombol fallback bila gambar mobile tidak ada atau
gagal dimuat. Jika `linkUrl` kosong, gambar mobile tetap noninteraktif dan
tombol desktop/fallback tetap memakai WhatsApp bawaan frontend. Semua tautan
CTA banner, termasuk WhatsApp bawaan, wajib memakai `target="_blank"` dan
`rel="nofollow noopener noreferrer"`. Ilustrasi dan area banner desktop tidak
menjadi tautan; email, layout dan ukuran banner tetap. Backend tidak merender
anchor; atribut wajib diverifikasi di raw HTML SSR dan browser pada tahap web.

### CTA sidebar artikel global

Migration `20261224120000_article_sidebar_cta_settings` membuat satu record per
database, dengan key tetap `ARTICLE_SIDEBAR_CTA`, versi `0`, editor/media/alt/link
`null` dan `openInNewTab: false`. Tidak ada media yang dibuat saat migration.
Pengaturan ini terpisah dari banner isi artikel dan gambar mobile. Menyimpan
pengaturan tidak mengubah artikel, draft, revisi, tanggal atau cache artikel.

Ketiga route memakai `Cache-Control: no-store` pada respons sukses. Publik
`GET /article-sidebar-cta` mengembalikan `200` dengan `data: null` jika record
awal belum punya gambar. Jika sudah terisi, `data` berisi `key`, `image`,
`imageAlt`, `linkUrl`, `openInNewTab`, dan `updatedAt`. `image` memakai bentuk
media artikel biasa, tanpa `objectKey` atau metadata editor. `GET` dan `PUT`
`/cms/article-sidebar-cta` membutuhkan Bearer token dengan `CMS_ACCESS`, bukan
profil penulis atau kepemilikan artikel. Keduanya mengembalikan bentuk CMS yang
sama, termasuk `version` dan `updatedById` (dari akun login pada PUT). Kondisi
awal CMS tetap objek dengan versi 0 dan gambar `null`. Record yang hilang atau
kegagalan baca menghasilkan `500`, bukan `data: null`; GET tidak menulis data.

| Field multipart PUT | Aturan |
| --- | --- |
| `version` | Wajib; digit desimal nonnegatif (maks. `2147483647`), ambil dari respons CMS terakhir. Simpan sukses menaikkan versi satu kali. |
| `imageAlt` | Wajib pada setiap simpan; trim, 1–300 karakter. Dapat diubah tanpa file. |
| `image` | Satu JPEG, PNG atau WebP hingga 5 MiB. Wajib saat simpan pertama; absen berikutnya mempertahankan gambar. File baru menggantinya. Tidak ada aksi hapus/nonaktif. |
| `linkUrl` | Opsional; trim, maks. 2048 karakter. Absen mempertahankan link (awal `null`); kirim string kosong/whitespace untuk melepas. HTTP(S) absolut dengan hostname atau path internal dengan tepat satu `/` awal; query dan hash boleh. Tolak scheme lain, URL protocol-relative, whitespace internal, backslash, kontrol pada URL dan format rusak. URL disimpan sebagai data tanpa fetch. |
| `openInNewTab` | Opsional; literal `true` atau `false`. Jika absen dan link akhir ada, pertahankan pilihan sebelumnya. Jika link akhir kosong, hasilnya `false`; `true` eksplisit ditolak. |

Kirim setiap field paling banyak sekali: maks. satu file, empat field teks
(masing-masing maks. 8 KiB sebelum validasi DTO), lima bagian, dan nama field
maks. 32 byte. Field lain, termasuk `key`, editor, `target` dan `rel`, ditolak.
`400` untuk multipart/field/file tidak valid; `401` bila tidak terautentikasi;
`403` bila tidak berizin; `415` untuk tipe selain multipart. File lebih dari
5 MiB: `413 PAYLOAD_TOO_LARGE`, `error.fields.image: ["MAX_SIZE"]`. Versi basi:
`409 ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT`; baca ulang pengaturan sebelum
mencoba menyimpan lagi. Gagal upload atau tulis DB: `500`, simpan tidak berlaku.
Kegagalan cleanup object lama pascacommit tidak membatalkan simpan sukses.

Contoh simpan pertama (kirim `linkUrl=` pada PUT berikutnya untuk melepas link):

```sh
curl -X PUT "$API_BASE/cms/article-sidebar-cta" -H "Authorization: Bearer $TOKEN" \
  -F version=0 -F 'imageAlt=Konsultasi impor dengan ETH Cargo' \
  -F 'image=@sidebar.webp;type=image/webp' \
  -F 'linkUrl=https://wa.me/6212345?text=Halo%20ETH' -F openInNewTab=true
```

Contoh respons CMS `200` (publik menghilangkan `version` dan `updatedById`):

```json
{
  "request_id": "example-request-id",
  "data": {
    "key": "ARTICLE_SIDEBAR_CTA",
    "version": 1,
    "image": { "id": "00000000-0000-4000-8000-000000000001", "kind": "BANNER_ILLUSTRATION", "url": "https://cdn.example.test/articles/test/banners/00000000-0000-4000-8000-000000000002.webp", "mimeType": "image/webp", "sizeBytes": 2048, "width": 640, "height": 480 },
    "imageAlt": "Konsultasi impor dengan ETH Cargo",
    "linkUrl": "https://wa.me/6212345?text=Halo%20ETH",
    "openInNewTab": true,
    "updatedAt": "2026-12-24T12:00:00.000Z",
    "updatedById": "00000000-0000-4000-8000-000000000003"
  }
}
```

Sebelum konfigurasi, contoh publik: `{"request_id":"example-request-id","data":null}`.
File melewati `validateImage` (MIME, format, dimensi, decode piksel penuh) dan
`ArticleMediaService` → `ArticleObjectStorage` → `SpacesStorage`. Object key
unik memakai `<SPACES_ARTICLE_PREFIX>/banners/<uuid>.<ext>`, bucket
`SPACES_BUCKET`, serta `SPACES_CDN_BASE_URL` existing; tidak ada env atau rule
bucket baru. Media yang masih dipakai CTA ditolak galeri sebelum akses storage.

Handoff: migration → API → satu halaman pengaturan CMS → konfigurasi awal →
cutover web. Satu file 5 MiB muat dalam batas total multipart CMS default 6 MiB.
Web membaca endpoint global; `data: null` boleh memakai gambar statis lama
selama transisi, sedangkan gangguan API bukan status belum dikonfigurasi.
Jika link terisi, consumer merender anchor; untuk tab baru gunakan
`noopener noreferrer`. Jangan menyimpan data ini per artikel. Setelah cutover,
perubahan berlaku pada pembacaan berikutnya tanpa rebuild web. Lihat
[rehearsal singleton dan batas kompatibilitasnya](../../docs/article-cms/01-api-plan.md#cta-sidebar-artikel-global).

### Manajemen artikel dan draft

`Article.updatedAt` adalah waktu perubahan konten artikel. Waktunya berubah
bila nilai tersimpan untuk judul, ringkasan, metadata SEO, cover/alt, body,
key points, atau FAQ benar-benar berubah setelah normalisasi dan sanitasi.
Mengganti kategori, tag, banner, atau hanya jadwal terbit tidak mengubah tanggal
ini; menyimpan kembali konten yang sama juga mempertahankan tanggal sebelumnya.
Aturan ini berlaku pada PUT artikel dan publish draft revisi. Simpan draft tetap
memperbarui `ArticleDraft.updatedAt` tanpa mengubah artikel live.

Setiap update artikel yang berhasil tetap menaikkan `revision`, termasuk
perubahan kategori/tag/banner atau simpan ulang tanpa perubahan konten, agar
draft yang berangkat dari revisi lama tetap ditolak. Urutan daftar CMS artikel
live berdasarkan `updatedAt` sekarang mengikuti perubahan konten, sehingga edit
pengelompokan saja tidak memindahkan kartu ke urutan terbaru. Tidak ada backfill
tanggal historis atau migration baru untuk aturan ini.

Seluruh endpoint berikut memerlukan `CMS_ACCESS`. Semua anggota CMS dapat
melihat, mengedit, menerbitkan, dan menghapus artikel/draft lintas penulis.
Penulis asli tetap dipertahankan; kategori, tag, banner, dan media artikel
terdaftar dapat dipakai bersama. Upload tetap mencatat akun pengunggah.

| Method | Path | Fungsi |
| --- | --- | --- |
| GET | `/cms/articles` | Kartu artikel terbit, terjadwal, dan draft seluruh tim, pagination dan statistik |
| GET | `/cms/articles/:id` | Detail privat artikel terjadwal/terbit semua penulis, termasuk `bodyHtml`, `faq`, `updatedAt`, dan `status` |
| PUT, DELETE | `/cms/articles/:id` | Ganti isi (dan jadwal sebelum tayang) atau hapus artikel tim |
| POST, GET | `/cms/article-drafts` | Simpan draft baru atau baca ringkasan draft seluruh tim |
| GET, PUT, DELETE | `/cms/article-drafts/:id` | Buka, replace dengan `version`, atau hapus draft tim |
| POST | `/cms/article-drafts/:id/publish` | Validasi lalu publish dengan `version`; draft baru dapat dijadwalkan |
| POST | `/cms/articles/:id/draft` | Ambil/buat satu draft revisi tanpa mengubah artikel live |

`GET /cms/articles` menerima query `page`, `limit`, `q`, `category`, `tag`, dan
`author` dengan batas yang sama seperti daftar publik. Filter slug digabung AND;
`q` mencari judul atau nama tag tanpa membedakan kapital dan memperlakukan `%`,
`_`, serta backslash sebagai teks biasa. Query `author` memfilter penulis yang
diminta, termasuk penulis lain; tanpa filter seluruh tim terlihat. Urutan
`updatedAt DESC, id DESC, status DESC`; pagination
nomor halaman tetap dapat bergeser bila data berubah di antara request.

Respons membawa `items`, `pagination`, dan `stats`. Kartu draft memakai
`status: DRAFT` dengan cover/kategori/banner nullable; kartu artikel memakai
`status: SCHEDULED` sebelum `publishedAt`, lalu `PUBLISHED` mulai waktu tersebut.
Kartu tidak membawa HTML atau payload draft. Statistik `draft`, `published`,
`scheduled`, dan hitungan per kategori mengikuti filter yang sama dengan
items, mencakup seluruh hasil sebelum pagination. Kategori kosong tetap mempunyai
hitungan nol. Semua data dibaca dalam satu snapshot `RepeatableRead`. Database
menggabungkan kedua sumber sebelum pagination; aplikasi hanya memuat kartu serta
referensi pada halaman yang diminta. OpenAPI mendokumentasikan kedua bentuk kartu.

Semua field draft boleh belum lengkap. `PUT` mengganti seluruh payload (kecuali
[FAQ yang tidak dikirim](#faq-per-artikel)) dan menaikkan `version`; versi
simpan/publish yang basi mendapat 409
`ARTICLE_DRAFT_VERSION_CONFLICT`. HTML draft belum disanitasi: referensi media
rusak tidak menghalangi membuka draft untuk diperbaiki, tetapi publish mengembalikan
400 `VALIDATION_ERROR` pada `bodyHtml`. Banner reusable dari penulis lain tetap
tersedia saat membuka draft.

Publikasi membuat/mengubah artikel dan menghapus draft secara atomik. Draft revisi
mencatat revisi artikel asal. Bila artikel live telah berubah, publish ditolak 409
`ARTICLE_REVISION_CONFLICT` dan draft tetap tersimpan. Buka artikel terbaru lalu
buat draft revisi baru; jangan mengulang publish draft basi. Slug artikel terbit
tetap: perubahan slug melalui PUT atau publish revisi ditolak 409
`ARTICLE_SLUG_IMMUTABLE` agar URL lama tetap berlaku.

Migration `20261202090000_article_revision_guard` menambahkan `Article.revision`
dan `ArticleDraft.baseArticleRevision`. Terapkan migration sebelum menjalankan
kode baru. Draft revisi lama tanpa catatan revisi asal tetap dapat dibaca/disalin,
tetapi publish ditolak sampai draft dibuat ulang dari artikel terbaru. Migration
sengaja tidak menebak revisi asal dan tidak menghapus isi draft. Draft artikel baru
(tanpa `articleId`) tetap dapat dipublish setelah validasi lengkap.

HTML dibatasi 500.000 karakter, sedangkan total body JSON dibatasi 4 MiB untuk
mengakomodasi UTF-8 dan JSON escaping. Field artikel/banner wajib tidak boleh
kosong setelah trim. Upload harus lolos pemeriksaan format, dimensi, dan decode
piksel gambar utuh sebelum objek dikirim ke Spaces; gambar terpotong ditolak.

### Jadwal terbit artikel baru

Kirim `scheduledAt` secara opsional pada `POST /cms/articles` atau pada
`POST /cms/article-drafts/:id/publish` untuk draft artikel baru. Kirim timestamp
ISO dengan detik dan offset eksplisit, misalnya `2027-01-04T09:00:00+07:00`.
Tanpa field ini, artikel terbit langsung seperti sebelumnya. Waktu yang tidak
lagi di masa depan ditolak dengan 400 `VALIDATION_ERROR` (`MUST_BE_FUTURE`).
Draft revisi menolak jadwal (`NEW_ARTICLE_ONLY`). Validasi publish dan reservasi
slug terjadi saat disimpan.

API menyimpan waktu tayang di `publishedAt` tanpa worker atau migrasi schema.
Daftar, homepage, detail publik, dan sitemap tidak memuat artikel sebelum
waktunya. URL media Spaces tetap publik bagi siapa pun yang mengetahui URL-nya.

#### Edit artikel terjadwal

`GET /cms/articles/:id` menerima UUID dan tersedia untuk semua anggota dengan
`CMS_ACCESS` (`404` untuk ID yang tidak ditemukan). Detail
setara dengan detail publik, ditambah `status: SCHEDULED | PUBLISHED`, dan tidak
boleh di-cache oleh perantara.

`PUT /cms/articles/:id` tetap menerima payload artikel lengkap dengan slug yang
sama. Hilangkan `scheduledAt` untuk menyimpan isi tanpa mengubah `publishedAt`;
`null` bukan nilai yang valid. Jika dikirim, format dan validasi waktu mengikuti
create. Isi dan jadwal baru tersimpan secara atomik selama artikel belum tayang.
Jika waktu tayang sudah tercapai, perubahan jadwal ditolak dengan `409
ARTICLE_ALREADY_PUBLISHED`. Baca ulang detail privat sebelum menyimpan isi tanpa
`scheduledAt`. Konflik penulisan bersamaan tetap menghasilkan `409
ARTICLE_REVISION_CONFLICT`; PUT tidak mendeteksi semua form lama yang dikirim
setelah penulisan lain selesai.

### FAQ per artikel

Kirim `faq` bersama payload artikel atau draft yang sudah ada; tidak ada endpoint
FAQ mandiri. Contoh fragmen request:

```json
{
  "faq": {
    "subtitle": "Pertanyaan seputar pengiriman",
    "description": "Panduan singkat untuk pengirim.",
    "items": [
      {
        "question": "Dokumen apa yang diperlukan?",
        "answerHtml": "<p>Baca <a href=\"/artikel/panduan\">panduan dokumen</a>.</p>"
      }
    ]
  }
}
```

| Operasi | `faq` tidak dikirim | `faq: null` | Objek `faq` |
| --- | --- | --- | --- |
| Create artikel | Tanpa FAQ | Tanpa FAQ | Simpan FAQ tersanitasi |
| PUT artikel | Pertahankan FAQ live | Hapus FAQ live | Ganti seluruh FAQ |
| Create draft | Tidak ada key FAQ | Simpan niat hapus | Simpan objek yang boleh belum lengkap |
| PUT draft | Pertahankan key/nilai FAQ yang tersimpan | Simpan niat hapus | Ganti seluruh FAQ draft |
| Publish draft baru | Tanpa FAQ | Tanpa FAQ | Validasi dan sanitasi FAQ |
| Publish draft revisi | Pertahankan FAQ live jika key tidak ada di draft | Hapus FAQ live | Validasi dan ganti FAQ live |

Publish draft tetap hanya menerima `version` dan, untuk artikel baru, opsional
`scheduledAt`; FAQ diambil dari draft yang tersimpan. Draft revisi baru menyalin
FAQ live termasuk `null`. Guard version/revision, slug dan akses tetap berlaku.

Publish mensyaratkan `subtitle` 1–180 serta 1–20 item berurutan. `question`
1–300 karakter. `description` opsional, maksimal 1.000 karakter. Ketiga field
teks dihitung setelah trim. Saat mengganti objek FAQ, deskripsi yang tidak
dikirim atau kosong setelah trim dihapus dari data tersimpan dan respons tanpa
menonaktifkan FAQ. `answerHtml` maksimal 10.000 karakter input dan harus berisi teks
bermakna setelah sanitasi. Draft boleh menyimpan field yang absen, string kosong,
array kosong, atau HTML yang belum valid, tetapi tetap memeriksa tipe, batas
maksimum, dan field tak dikenal. `null` hanya berlaku untuk seluruh bagian FAQ,
bukan untuk field di dalamnya. Batas total JSON tetap 4 MiB (413 bila terlampaui).

Jawaban mendukung `p`, `strong`, `em`, `br`, `a`, `ul`, `ol`, `li`; hanya tautan
boleh memiliki `href`, `target`, dan `rel`. URL harus HTTP(S) absolut dengan
hostname atau path berawalan satu `/`, tanpa whitespace, karakter kontrol, atau
backslash. API tidak mengecek keberadaan halaman tujuan. Link tersimpan selalu
memakai `target="_blank" rel="noopener noreferrer"`. Field lainnya adalah teks
biasa. Jangan render `payload.faq` dari draft sebagai HTML tepercaya.

Respons create, update, publish, dan `GET /articles/:slug` selalu memuat
`data.faq` berupa objek tersanitasi atau `null`. Detail publik tetap 404 sebelum
jadwal terbit. Kartu publik, homepage, daftar CMS dan ringkasan draft tidak
memuat FAQ. HTML keluaran bisa lebih panjang daripada input karena normalisasi.
Contoh fragmen respons artikel tanpa FAQ: `{"data":{"faq":null}}`. Untuk FAQ
aktif, `data.faq` berbentuk objek seperti contoh request, tetapi tautan jawaban
telah dinormalisasi. Error validasi mengikuti envelope existing, misalnya:

```json
{
  "request_id": "example-request-id",
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Payload Validation Failed",
    "fields": { "faq.items.0.answerHtml": ["UNSUPPORTED_HTML"] }
  }
}
```

Migration `20261203120000_article_faq` menambah kolom nullable `Article.faq`
(JSONB) tanpa backfill. Artikel lama tetap tanpa FAQ (SQL NULL); draft lama tetap
memakai payload JSON yang ada. Terapkan migration sebelum menjalankan API baru.
Schema detail, publish, dan draft tersedia di `/docs-json`.

### Google Sign-In untuk mobile

Isi `GOOGLE_WEB_CLIENT_ID` dari OAuth Client bertipe **Web application** di
Google Cloud. Backend memakai ID ini untuk memverifikasi Google ID token dari
aplikasi mobile; client secret dan callback URL web tidak digunakan. Jika belum
diisi, login email/password tetap berjalan dan endpoint Google mengembalikan
`GOOGLE_AUTH_NOT_CONFIGURED`.

Aplikasi mobile mengirim `POST /auth/google` dengan body `{ "idToken": "..." }`.
Jika akun Google baru, API mengembalikan `TERMS_ACCEPTANCE_REQUIRED`; setelah
pelanggan menerima syarat, kirim ulang dengan `acceptedTerms: true`. Respons
berhasil memakai `data.user`, `data.accessToken`, dan `data.refreshToken` yang
sama seperti login email/password. Google ID token tidak dipakai sebagai Bearer
token ETH Cargo.

Jika email sudah terdaftar dengan password, responsnya `ACCOUNT_LINK_REQUIRED`.
Pelanggan masuk lewat password dahulu, lalu kirim Google ID token ke
`POST /auth/google/link` dengan Bearer access token ETH Cargo. Staf tidak dapat
masuk atau menautkan akun lewat Google pada tahap ini. Konfigurasi OAuth mobile
dan development build dijelaskan dalam README `eth-mobile`.

Test `google-token-verification.e2e-spec.ts` menguji endpoint dengan verifier
production dan `google-auth-library` tetap terhubung. Hanya pengambilan public
key Google yang diganti dengan key RSA sintetis lokal. Cakupannya meliputi
identity valid, audience/issuer salah, expiry/issue time, claim wajib, email
verified, signature/key ID salah, token malformed, kegagalan mengambil key,
konfigurasi kosong, serta login → me → refresh → logout. Tidak memakai akun
Google pengguna, credential provider, atau database development. Test bisnis
linking akun tetap ada di `google-auth.e2e-spec.ts`.

Verifikasi lanjutan 26 Desember 2026: **339 test integrasi/API lulus**, termasuk
17 test verifier baru; lint, type-check, dan build lulus. Ini memverifikasi
implementasi backend menggunakan token/key sintetis, bukan login langsung ke
Google atau kebenaran konfigurasi consent/origin di Google Cloud. Login Google
nyata tetap memerlukan autentikasi dan persetujuan pemilik akun. Halaman tester
browser sementara sudah dihentikan dan dihapus; tidak menjadi bagian aplikasi.

Untuk tes API, salin `.env.test.example` ke `.env.test`, gunakan database lokal
terpisah dengan nama berakhiran `_test`, lalu terapkan migration dengan
`DOTENV_CONFIG_PATH=.env.test pnpm --filter api db:migrate:deploy`. Jalankan
`pnpm --filter api test:e2e` dari root. Tes menolak database yang tidak
berakhiran `_test`.

## Development dan verifikasi dari root

Ikuti [setup lokal](../../docs/development.md) dan konfigurasi database pada
bagian di atas. Gunakan pnpm versi repository, bukan contoh starter framework.

| Kebutuhan | Command dari root repository |
| --- | --- |
| Install | `pnpm install --frozen-lockfile` |
| Development API | `pnpm --filter api dev` |
| Lint | `pnpm --filter api lint` |
| Typecheck | `pnpm --filter api exec tsc --noEmit -p tsconfig.json` |
| Build, termasuk generate Prisma Client | `pnpm --filter api build` |
| Spec existing | `pnpm --filter api test` |
| HTTP/integrasi dengan database test terpisah | `pnpm --filter api test:e2e` |

Tes database mengikuti guard dan konfigurasi test yang dijelaskan di atas.
Untuk rangkaian tanpa dotenv pengguna, gunakan fixture disposable pada bagian
[CI API](#ci-api-dengan-postgresql-disposable). Pengujian tidak diarahkan ke
DB staging/production atau dump pelanggan.

## Deployment

Rilis API di project ini memakai Docker dan helper stack, melalui dev → PR
staging → PR main. API/migration/CMS production memakai artifact staging yang
sesuai; tidak memakai perintah deployment generik starter NestJS. Lihat
[diagram promosi artifact](../../docs/deployment-map.md#saat-kandidat-masuk-production-bedakan-tiga-identitas)
dan [runbook production](../../docs/deployment/cms-production.md).

Pedoman perubahan backend ada di [backend guidelines](../../docs/backend-guidelines.md).
Konfigurasi Pino dan cara membaca log ada di [logging](../../docs/logging.md).
