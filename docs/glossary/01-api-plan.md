# Plan API dan database glosarium

**Status 7 Desember 2026: diimplementasikan dan diverifikasi lokal di `dev`; belum dirilis.**
Kontrak aktif ada di [README API](../../apps/api/README.md#glosarium-keyword--artikel)
dan OpenAPI `/docs-json`. Hasil aktual ada pada bagian handoff terakhir.
Instruksi pelaksanaan berikut dipertahankan sebagai konteks. Kerjakan sesudah membaca
[overview](00-overview.md), [AGENTS.md](../../AGENTS.md),
[backend guidelines](../backend-guidelines.md), [README API](../../apps/api/README.md),
dan implementasi artikel/Prisma terbaru sampai selesai. Baca
[logging](../logging.md) bila pekerjaan menyentuh logging. Periksa `git status`,
`git diff`, dan `git diff --cached` sebelum mengedit; pertahankan pekerjaan lain.
Gunakan database lokal/test, bukan staging/production, untuk pengembangan.

## Model data dan migration

Tambahkan `GlossaryEntry` ke [schema Prisma](../../apps/api/prisma/schema.prisma):

| Field | Kontrak |
| --- | --- |
| `id` | UUID primary key. |
| `keyword` | Teks tampilan, 1–180 karakter sesudah normalisasi. |
| `normalizedKeyword` | Unik secara global untuk mencegah variasi kapital/spasi dari keyword yang sama. |
| `articleId` | UUID wajib, foreign key ke `Article.id`; satu artikel boleh memiliki banyak entri. |
| `createdAt`, `updatedAt` | Waktu audit entri; perubahan entri tidak mengubah `Article.updatedAt`. |

Normalisasi untuk unik: Unicode NFKC, trim, rapikan whitespace berurutan menjadi
satu spasi, lalu lowercase. Simpan `keyword` versi rapi untuk tampilan. Tolak
hasil kosong dan duplikat dengan error terarah. Huruf berasal dari karakter
pertama keyword setelah transliterasi aksen Latin sederhana: `A`–`Z`, selain
itu `#`. `#` berada setelah Z pada UI. Tentukan fungsi kecil yang dipakai
seluruh respons agar pengelompokan tidak berbeda antarendpoint.

Relasi ke artikel memakai `onDelete: Restrict` agar keyword tidak hilang diam-diam
dan tidak menjadi tautan putus. Tambah migration baru yang additive; jangan ubah
migration yang sudah di-commit. Perbarui penghapusan artikel existing agar
referensi glosarium menghasilkan 409 `ARTICLE_USED_BY_GLOSSARY`, bukan error
database 500. Tangani juga benturan foreign key saat request bersamaan. Artikel
lain tetap dapat dihapus seperti sebelumnya. Tidak ada backfill dari placeholder
atau artikel lokal; tim konten mengisi entri nyata lewat CMS.

## HTTP dan akses

Gunakan satu `GlossaryController` untuk fitur ini, dengan method CMS dilindungi
guard/permission `CMS_ACCESS` mengikuti pola `@CmsAccess()` existing, dan method
publik tanpa sesi. Service memiliki validasi relasi,
normalisasi, dan query; controller hanya menangani HTTP. Ikuti envelope API
`{request_id, data}` serta error existing, DTO runtime validation, OpenAPI, dan
konvensi NestJS pada backend guidelines. Jangan menambah dependency, response
envelope, atau permission baru hanya untuk fitur ini.

| Method/path | Akses dan respons |
| --- | --- |
| `GET /glossary` | Publik; `data` array entri yang target artikelnya sudah terbit, urut keyword lalu ID. Tanpa data: `[]`. |
| `GET /cms/glossary?page=1&limit=12&q=...` | `CMS_ACCESS`; entri bersama semua penulis, dengan `items` dan `pagination` existing. `q` mencari keyword atau judul artikel, maksimum 200 karakter. |
| `POST /cms/glossary` | `CMS_ACCESS`; `{ "keyword": "CBM", "articleId": "<uuid>" }`, hasil 201. |
| `PUT /cms/glossary/:id` | `CMS_ACCESS`; ganti keyword dan/atau artikel tujuan dengan payload lengkap yang sama, hasil 200. |
| `DELETE /cms/glossary/:id` | `CMS_ACCESS`; hapus satu entri, hasil 204. |

Item publik dan CMS mengirim `id`, `keyword`, `letter`, serta
`article: { id, slug, title }`. Jangan kirim `bodyHtml`, draft, metadata SEO,
atau URL artikel yang disimpan permanen. Web membentuk `/artikel/{slug}` dari
respons. Artikel terbit dan terjadwal dibedakan berdasarkan `publishedAt <=`
waktu request yang sama dengan [public read artikel](../../apps/api/README.md#artikel-cms-dan-pembaca-publik).
Daftar CMS tetap menampilkan entri yang sudah tersimpan; pada rancangan ini
target hanya bisa dipilih ketika terbit, sehingga tidak ada status draft entri.

`GET /cms/glossary` memakai default/batas pagination backend: `page` 1–1.000.000,
`limit` 1–100, default 12. Urut deterministik `normalizedKeyword ASC, id ASC`.
Hitung `items` dan `total` dengan filter serta snapshot database yang sama;
halaman di luar hasil mengembalikan `items: []` dengan halaman yang diminta.
`GET /glossary` tidak dipaginasi karena UI referensi menampilkan seluruh grup
huruf dan pencarian lokal; nilai ukuran respons perlu diukur saat isi nyata
bertambah. Jangan membatasi diam-diam sehingga entri hilang dari UI.
Respons berupa array datar, bukan object berisi grup huruf. Endpoint publik
tidak menerima query (termasuk `q`, `letter`, `page`, dan `limit`); query tak
dikenal ditolak 400. FE menangani pencarian, pilihan huruf, hitungan hasil, dan
“View more” dari array lengkap. Seluruh endpoint glosarium memakai `no-store`.

## Validasi dan kegagalan

- `keyword`: string biasa, 1–180 karakter setelah normalisasi; HTML tidak
  ditafsirkan. `articleId`: UUID valid dan menunjuk artikel yang sudah terbit.
  Artikel yang tidak ada atau belum tayang menghasilkan 400 field
  `articleId: ['INVALID_REFERENCE']` atau `['ARTICLE_NOT_PUBLISHED']`.
- Keyword duplikat menghasilkan 409 `GLOSSARY_KEYWORD_CONFLICT`, termasuk ketika
  dua request bersamaan melewati pemeriksaan awal. Dua keyword berbeda boleh
  menunjuk artikel yang sama.
- ID entri tidak ada menghasilkan 404. Tanpa token 401; tanpa `CMS_ACCESS` 403.
  Query/payload tidak dikenal ditolak sebagai 400 `VALIDATION_ERROR` dengan
  field error seperti kontrak API existing.
- Mutasi gagal tidak boleh meninggalkan entri parsial. Tidak ada upload media,
  storage Spaces, publish terjadwal, ataupun perubahan revision artikel.
- `GET /glossary` menyaring artikel yang belum tayang pada query server. Jangan
  hanya menyembunyikannya di web. Error database tetap error, bukan `data: []`.

## Urutan implementasi dan verifikasi agent API

1. Periksa source `Article`, endpoint publik, auth `@CmsAccess()`, penghapusan
   artikel, test fixture, dan semua diff lokal. Kunci kontrak respons dengan
   agent CMS/web sebelum memulai consumer.
2. Tambah schema, migration, DTO, module/controller/service, mapping respons,
   OpenAPI, serta penanganan artikel yang direferensikan. Format file yang diubah.
3. Tambah integration/API test di `apps/api/test/*.e2e-spec.ts` dengan database
   `*_test` dan storage fake. Uji create/list/update/delete, banyak keyword ke
   satu artikel, duplikat kapital/spasi, pagination/search/sort, 401/403/404,
   invalid/scheduled target, visibilitas publik, ganti judul artikel, dan
   penolakan hapus artikel yang masih dipakai. Pastikan HTML body/kartu artikel
   existing tidak berubah.
4. Terapkan migration pada database test sebelum tes. Jalankan tes API terkait,
   `pnpm --filter api lint`, `pnpm --filter api build`,
   `pnpm --filter api exec tsc --noEmit -p tsconfig.json`, `db:validate`, dan
   `git diff --check`. Jika shared runtime berubah, jalankan full API suite
   sesuai backend guidelines.
5. Perbarui README API untuk kontrak yang benar-benar sudah tersedia. **Kirim
   laporan handoff** mengikuti [format wajib](00-overview.md#format-laporan-wajib-dari-setiap-agent-pelaksana),
   termasuk nama migration, contoh JSON, hasil tes, status migration lokal,
   dan hal yang masih perlu diperiksa agent berikutnya.

Agent pemeriksa mengecek migration, FK/delete behavior, OpenAPI, respons HTTP,
tes serta diff aktual sebelum menyatakan API siap untuk CMS dan web. Source lokal
atau tes lulus belum membuktikan migration sudah terpasang di environment rilis.

## Hasil implementasi dan handoff API

**7 Desember 2026, source lokal `dev`; belum di-commit/push atau dirilis.**
HEAD awal/terakhir tetap `b851d338218c958de0f68f1fddbf9aa85a96432a`;
perubahan fitur berada pada worktree, tanpa staging perubahan lain.
Tahap ini hanya mengimplementasikan API/database. CMS dan web tetap belum
diubah. Worktree bersih saat mulai; perubahan dokumentasi sebelumnya sudah
tersimpan dalam riwayat repository dan tidak ditimpa/reset.

### Perubahan dan kontrak aktual

- `prisma/schema.prisma` dan migration `20261207120000_glossary_entries`:
  tabel baru, unique `normalizedKeyword`, index `articleId`, serta FK Restrict.
  Tidak ada backfill atau perubahan isi/tanggal artikel.
- `src/glossary/`: module, satu controller publik/CMS, service, helper keyword,
  DTO input/query/response, serta OpenAPI. Module didaftarkan pada `AppModule`.
- `src/articles/article.service.ts` dan controller: penghapusan artikel
  menerjemahkan pelanggaran FK menjadi 409 `ARTICLE_USED_BY_GLOSSARY`;
  pemeriksaan kepemilikan artikel tetap berlaku. FK menjadi proteksi atomik
  sehingga tidak bergantung pada pre-check yang dapat dilewati request bersamaan.
- `test/glossary.e2e-spec.ts`: 45 tes HTTP dengan NestJS/Prisma/PostgreSQL nyata.
  Object storage diganti boundary fake yang menolak akses tak terduga.
- README API, indeks, overview, serta plan consumer diperbarui dengan kontrak
  array datar dan kebutuhan filter FE yang disepakati; belum ada implementasi UI.

Contoh lengkap respons publik tersedia di
[README API](../../apps/api/README.md#glosarium-keyword--artikel).
Semua endpoint dan batas mengikuti bagian kontrak di atas. Kontrak ringkas:

```json
{"request_id":"example","data":[]}
```

```json
{"request_id":"example","data":{"items":[],"pagination":{"page":1,"limit":12,"total":0,"totalPages":0}}}
```

```json
{"request_id":"example","error":{"code":"GLOSSARY_KEYWORD_CONFLICT","message":"Glossary keyword is already in use"}}
```

```json
{"request_id":"example","error":{"code":"VALIDATION_ERROR","message":"Payload Validation Failed","fields":{"articleId":["ARTICLE_NOT_PUBLISHED"]}}}
```

DELETE entri sukses adalah 204 tanpa body. Data entri yang sama dipakai respons
create, update, CMS list, dan public list. Tidak ada field author pemilik entri
atau endpoint detail entri terpisah. Form edit dapat memakai item daftar CMS.

### Bukti verifikasi lokal

Database disposable lokal `eth_glossary_20261207_test` memakai PostgreSQL 18.4.
Seluruh 11 migration diterapkan di sana, termasuk migration glosarium. Env tes
sementara disimpan di luar repository; scheduler disabled dan tanpa key provider.
Tidak ada perubahan database development, staging, atau production.

| Pemeriksaan dari root | Hasil |
| --- | --- |
| `pnpm --filter api db:generate` | Lulus. |
| `pnpm --filter api db:migrate:deploy` dengan `DOTENV_CONFIG_PATH` env tes terisolasi | Seluruh 11 migration berhasil diterapkan. |
| `pnpm --filter api exec prisma migrate status` dengan env tes yang sama | Schema up to date. |
| `pnpm --filter api exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Tidak ada drift. |
| `pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/glossary.e2e-spec.ts` dengan `API_TEST_ENV_FILE` env tes | 45/45 lulus. |
| `pnpm --filter api test:e2e` dengan env tes yang sama | 211/211 tes, 10 file lulus. |
| `pnpm --filter api build` | Lulus. |
| `pnpm --filter api exec tsc --noEmit -p tsconfig.json` | Lulus, termasuk file tes. |
| `pnpm --filter api lint` | Lulus tanpa warning/error pada hasil akhir. |
| Prettier `--check` pada seluruh source/test TS yang berubah | Lulus. |
| Pemeriksaan target tautan Markdown lokal pada README API, indeks, dan empat plan glosarium | Tidak ada file tujuan hilang. |
| `git diff --check` dan `git diff --cached --check` | Lulus. |

Tes membuktikan normalisasi NFKC/spasi/kapital, batas panjang setelah
normalisasi, huruf aksen/non-Latin/angka, teks HTML tetap teks, banyak keyword
ke satu artikel, update atomik, serta unique conflict create/update bersamaan.
CMS list diuji search keyword/judul, wildcard literal, sort, default/batas
pagination, empty/beyond page, dan pengelolaan lintas penulis tanpa AuthorProfile.
401/403/404, ID/payload/query invalid, draft/scheduled reference, filter publik
server, dan kegagalan DB 500 juga diuji. Body/kartu artikel tetap sama setelah
mutasi glosarium; draft revisi belum mengubah tujuan live dan judul baru artikel
langsung terbaca pada respons relasi tanpa mengganti keyword/slug.

Delete artikel yang masih dirujuk diuji melalui Prisma dan HTTP; menghapus satu
dari dua entri masih menolak delete artikel. Setelah relasi terakhir dipindah,
artikel dapat dihapus dan entri yang dipindah tetap ada. Tiga percobaan create
entri bersamaan dengan delete artikel hanya menghasilkan pasangan yang valid:
201/409 atau 400/204, tanpa orphan atau error database 500.

Tinjauan akhir mencocokkan schema/migration, pemetaan field OpenAPI, guard per
method, select respons ringan, query snapshot, serta penanganan FK dengan
kontrak dan hasil HTTP. Database disposable dan file env privat sementara
dibersihkan setelah verifikasi; laporan tes lokal berada di
`/tmp/eth-glossary-focused.log` dan `/tmp/eth-glossary-full-api.log` pada mesin ini.
Ini bukan review independen atau bukti penerimaan environment rilis.

### Cara melanjutkan dan batas verifikasi

Untuk mengulang tes, siapkan database lokal disposable baru berakhiran `_test`,
salin env test ke file privat di luar Git, arahkan `DATABASE_URL` ke database itu,
dan pastikan scheduler disabled/tanpa key. Terapkan migration dengan
`DOTENV_CONFIG_PATH=<path-env-test> pnpm --filter api db:migrate:deploy`, lalu
jalankan tes dengan `API_TEST_ENV_FILE=<path-env-test>`. Suite membuat dan
membersihkan fixture miliknya; tidak memanggil Spaces atau provider nyata.

CMS berikutnya memakai public `GET /articles` sebagai pemilih global artikel
terbit dan `/cms/glossary` untuk mutasi/list bersesi. Jangan memakai daftar
artikel privat milik satu penulis sebagai sumber pilihan. Tampilkan error 409
hapus artikel agar editor memindahkan/menghapus keyword lebih dahulu.

Belum ada BFF/form/menu CMS, pengelompokan/search/render SSR web, browser,
screenshot, atau matriks viewport pada tahap ini. Referensi pengguna adalah
tiga screenshot desktop, belum frame Figma mobile 390 dan desktop 1440.
Belum diuji di staging, belum mengisi konten final, dan belum menerapkan migration
atau merilis aplikasi di environment rilis. Migration harus tersedia sebelum
API baru; rollback image mempertahankan tabel/entri, bukan drop schema.
