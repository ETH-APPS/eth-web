# Logging project

Cara menjalankan FE/BE, konfigurasi Pino, contoh request, dan panduan menambahkan
log ada di [docs/logging.md](../../docs/logging.md).

## CI API dengan PostgreSQL disposable

[Check API](../../.github/workflows/ci-api.yml) tersedia di source untuk PR
ke `dev`, `staging`, dan `main` yang mengubah API, konfigurasi dependency
root, atau workflow ini; ada juga trigger manual. Job GitHub-hosted memakai
Node 24, pnpm dari `packageManager` root, dan service `postgres:17-bookworm`
baru per job. Datanya di tmpfs, tanpa volume host atau data operasional.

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
Node 24.18.1, pnpm 12.14.0, dan PostgreSQL 17 sintetis. Run GitHub belum terbukti.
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
ikuti [runbook production](../../deploy/cms-production.md#aktivasi-kurs-estimasi-rmb).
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
| POST | `/auth/logout` | Publik | Cabut `refreshToken` (204) |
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
| DELETE | `/cms/articles/assets/:id` | Hapus record dan objek Spaces jika tidak dipakai artikel, draft, atau banner; `409 MEDIA_IN_USE` jika masih dipakai |
| GET, POST | `/cms/categories` | Baca atau buat kategori |
| GET, POST | `/cms/tags` | Baca atau buat tag |
| GET | `/cms/banners` | Baca banner reusable |
| POST | `/cms/banners` | Buat banner sekaligus upload gambar |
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
Tautan yang disimpan diberi `target="_blank"` serta `rel="noopener noreferrer"`.
Token `nofollow` pada anchor body dipertahankan per tautan (tanpa membedakan
kapital), menghasilkan `rel="noopener noreferrer nofollow"`. Token lain tidak
diteruskan. Pilihan disimpan di `bodyHtml`, termasuk pada draft yang belum
disanitasi, tanpa field atau migration baru. Aturan link FAQ tidak berubah.

Upload memakai `multipart/form-data`. Asset artikel memakai field `file` dan
`kind` (`ARTICLE_COVER` atau `ARTICLE_BODY`); banner memakai `title`,
`description`, dan field file `image`. JPEG, PNG, serta WebP diterima sampai
5 MiB. SVG tidak diterima. API membaca format dan dimensi dari isi file sebelum
mengunggahnya ke DigitalOcean Spaces.

Isi konfigurasi `SPACES_*` pada `.env`. `SPACES_ARTICLE_PREFIX` lokal disarankan
`articles/development`; staging dan production memakai prefix masing-masing.
URL CDN disimpan di `MediaAsset`, banner mereferensikan `imageMediaId`, dan
artikel mereferensikan `bannerId`. Secret Spaces tidak boleh dicatat di log atau
repository. Tes API mengganti storage dengan fake sehingga tidak menghubungi
bucket sebenarnya.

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

Seluruh endpoint berikut memerlukan `CMS_ACCESS`. Artikel serta draft dibatasi
pada penulis yang login; kategori, tag, dan banner tetap reusable bersama.

| Method | Path | Fungsi |
| --- | --- | --- |
| GET | `/cms/articles` | Kartu artikel terbit, terjadwal, dan draft milik sendiri, pagination dan statistik |
| GET | `/cms/articles/:id` | Detail privat artikel terjadwal/terbit milik sendiri, termasuk `bodyHtml`, `faq`, `updatedAt`, dan `status` |
| PUT, DELETE | `/cms/articles/:id` | Ganti isi (dan jadwal sebelum tayang) atau hapus artikel sendiri |
| POST, GET | `/cms/article-drafts` | Simpan draft baru atau baca ringkasan draft sendiri |
| GET, PUT, DELETE | `/cms/article-drafts/:id` | Buka, replace dengan `version`, atau hapus draft sendiri |
| POST | `/cms/article-drafts/:id/publish` | Validasi lalu publish dengan `version`; draft baru dapat dijadwalkan |
| POST | `/cms/articles/:id/draft` | Ambil/buat satu draft revisi tanpa mengubah artikel live |

`GET /cms/articles` menerima query `page`, `limit`, `q`, `category`, `tag`, dan
`author` dengan batas yang sama seperti daftar publik. Filter slug digabung AND;
`q` mencari judul atau nama tag tanpa membedakan kapital dan memperlakukan `%`,
`_`, serta backslash sebagai teks biasa. Akses tetap dibatasi ke penulis login,
sehingga slug penulis lain menghasilkan daftar kosong. Urutan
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

`GET /cms/articles/:id` menerima UUID dan hanya tersedia untuk penulis dengan
`CMS_ACCESS` (`404` untuk ID yang tidak ditemukan atau milik penulis lain). Detail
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

Untuk tes API, salin `.env.test.example` ke `.env.test`, gunakan database lokal
terpisah dengan nama berakhiran `_test`, lalu terapkan migration dengan
`DOTENV_CONFIG_PATH=.env.test pnpm --filter api db:migrate:deploy`. Jalankan
`pnpm --filter api test:e2e` dari root. Tes menolak database yang tidak
berakhiran `_test`.

<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ pnpm install
```

## Compile and run the project

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Run tests

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ pnpm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project:

```bash
$ pnpm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/overview) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
