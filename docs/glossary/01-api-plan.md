# Plan API dan database glosarium

**Revisi 8 Desember 2026: API artikel opsional sudah diimplementasikan dan diuji lokal.**
Lihat [README API](../../apps/api/README.md#glosarium-keyword--artikel), OpenAPI
`/docs-json`, dan [handoff nullable](#handoff-api-nullable-8-desember-2026) untuk
hasil aktual. [Handoff 7 Desember](#hasil-implementasi-dan-handoff-api)
disimpan sebagai riwayat versi artikel wajib, bukan bukti dukungan null.
Kerjakan sesudah membaca
[overview](00-overview.md), [AGENTS.md](../../AGENTS.md),
[backend guidelines](../backend-guidelines.md), [README API](../../apps/api/README.md),
dan implementasi artikel/Prisma terbaru sampai selesai. Baca
[logging](../logging.md) bila pekerjaan menyentuh logging. Periksa `git status`,
`git diff`, dan `git diff --cached` sebelum mengedit; pertahankan pekerjaan lain.
Gunakan database lokal/test, bukan staging/production, untuk pengembangan.

## Model data dan migration

Sesuaikan `GlossaryEntry` existing di [schema Prisma](../../apps/api/prisma/schema.prisma):

| Field | Kontrak |
| --- | --- |
| `id` | UUID primary key. |
| `keyword` | Teks tampilan, 1–180 karakter sesudah normalisasi. |
| `normalizedKeyword` | Unik secara global untuk mencegah variasi kapital/spasi dari keyword yang sama. |
| `articleId` | UUID nullable, foreign key ke `Article.id`; null berarti keyword belum mempunyai artikel tujuan. Satu artikel boleh memiliki banyak entri. |
| `article` | Relasi Prisma `Article?`, mengikuti `articleId` nullable; bukan kolom JSON baru. |
| `createdAt`, `updatedAt` | Waktu audit entri; perubahan entri tidak mengubah `Article.updatedAt`. |

Normalisasi untuk unik: Unicode NFKC, trim, rapikan whitespace berurutan menjadi
satu spasi, lalu lowercase. Simpan `keyword` versi rapi untuk tampilan. Tolak
hasil kosong dan duplikat dengan error terarah. Huruf berasal dari karakter
pertama keyword setelah transliterasi aksen Latin sederhana: `A`–`Z`, selain
itu `#`. `#` berada setelah Z pada UI. Tentukan fungsi kecil yang dipakai
seluruh respons agar pengelompokan tidak berbeda antarendpoint.

Ubah field menjadi `articleId String? @db.Uuid` dan relasi menjadi `Article?`.
Buat **migration baru**, misalnya bernama `glossary_optional_article`, yang
melonggarkan NOT NULL pada `GlossaryEntry.articleId`. Jangan mengedit migration
`20261207120000_glossary_entries` yang sudah ada. Perubahan SQL intinya:

```sql
ALTER TABLE "GlossaryEntry" ALTER COLUMN "articleId" DROP NOT NULL;
```

Pertahankan unique keyword, index articleId, seluruh data/relasi existing,
serta FK `onDelete: Restrict`. Tidak ada backfill artikel/keyword rekaan atau
kolom status/`isPlaceholder`. Migration `20261208120000_glossary_optional_article`
telah diuji pada database disposable, belum pada environment rilis.

Proteksi 409 `ARTICLE_USED_BY_GLOSSARY` pada penghapusan artikel tetap berlaku,
termasuk benturan FK bersamaan. Editor dapat melepas tujuan dengan PUT
`articleId: null`, memindahkan tujuan, atau menghapus entri dahulu. Entri yang
sudah null tidak lagi menghalangi delete artikel asal. Jangan mengganti FK
menjadi SetNull/Cascade atau melepas rujukan otomatis saat delete artikel.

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
| `GET /glossary` | Publik; `data` array lengkap entri tanpa artikel **atau** dengan target artikel sudah terbit, urut normalizedKeyword lalu ID. Tanpa data: `[]`. |
| `GET /cms/glossary?page=1&limit=12&q=...` | `CMS_ACCESS`; entri bersama semua penulis, dengan `items` dan `pagination` existing. `q` mencari keyword atau judul artikel, maksimum 200 karakter. |
| `POST /cms/glossary` | `CMS_ACCESS`; keyword wajib, articleId opsional/nullable. `{ "keyword": "CBM" }`, `articleId: null`, atau UUID artikel terbit valid; hasil 201. |
| `PUT /cms/glossary/:id` | `CMS_ACCESS`; replacement dengan keyword dan articleId **keduanya wajib hadir**. articleId boleh null untuk melepas tujuan; hasil 200. |
| `DELETE /cms/glossary/:id` | `CMS_ACCESS`; hapus satu entri, hasil 204. |

Item publik dan CMS mengirim `id`, `keyword`, `letter`, serta
`article: { id, slug, title } | null`. Field `article` selalu hadir; jangan
hilangkan field atau mengirim object artikel kosong saat tidak ada tujuan.
Jangan kirim `bodyHtml`, draft, metadata SEO,
atau URL artikel yang disimpan permanen. Web membentuk `/artikel/{slug}` dari
respons. Artikel terbit dan terjadwal dibedakan berdasarkan `publishedAt <=`
waktu request yang sama dengan [public read artikel](../../apps/api/README.md#artikel-cms-dan-pembaca-publik).
Daftar CMS tetap menampilkan semua entri tersimpan, termasuk tanpa tujuan.
Tidak ada status draft/publish entri. Pencarian keyword tetap menemukan entri
null; pencarian judul artikel hanya mencocokkan relasi yang ada. Jangan memakai
inner join/filter artikel wajib yang menghilangkan keyword null dari items/total.

### Omission dan null pada input

| Operasi | articleId tidak dikirim | articleId null | articleId UUID |
| --- | --- | --- | --- |
| POST | Simpan tanpa tujuan (SQL NULL). | Simpan tanpa tujuan (SQL NULL). | Validasi artikel terbit lalu simpan relasi. |
| PUT replacement | Tolak 400 field articleId `REQUIRED`; jangan menebak niat editor. | Lepas relasi; keyword/ID entri tetap ada. | Pasang/ganti relasi setelah validasi artikel terbit. |

String kosong bukan null dan tidak boleh dinormalisasi diam-diam menjadi null.
Gunakan DTO create/update yang mencerminkan perbedaan ini, tanpa menambah
endpoint PATCH. Validator UUID hanya dilewati untuk nilai null yang diizinkan;
jangan memakai `@IsOptional()` pada PUT sehingga omission ikut lolos. OpenAPI
harus mendokumentasikan required/nullable dan respons article null dengan tepat.

Contoh simpan keyword dahulu dan responsnya (UUID ilustrasi):

```json
{"keyword":"Sea Freight"}
```

```json
{"request_id":"example","data":{"id":"2f015b3e-e733-45c5-85b7-812509b80709","keyword":"Sea Freight","letter":"S","article":null}}
```

Untuk menambahkan artikel kemudian, PUT `{ "keyword": "Sea Freight",
"articleId": "<uuid-artikel-terbit>" }`; untuk melepasnya kembali, PUT
`{ "keyword": "Sea Freight", "articleId": null }`. Daftar publik memakai item
yang sama di dalam `data: [...]`; daftar CMS di dalam `data.items`.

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
  ditafsirkan. Jika articleId non-null, ia harus UUID valid dan menunjuk artikel terbit.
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
- Query publik memakai kondisi OR: `articleId IS NULL` atau relasi dengan
  `publishedAt <= waktu request`. Entri yang masih menunjuk artikel belum tayang
  tetap dikeluarkan dari publik; jangan menyamarkannya menjadi article null.
  Error database tetap error, bukan `data: []`.
- Perubahan null → artikel → null hanya mengubah entri, bukan konten, revision,
  `publishedAt`, atau `Article.updatedAt`. Kegagalan pasang tujuan tidak boleh
  menghapus relasi lama atau keyword. Validasi relasi dilewati hanya untuk null.

## Urutan implementasi dan verifikasi agent API

1. Periksa source `Article`, endpoint publik, auth `@CmsAccess()`, penghapusan
   artikel, test fixture, dan semua diff lokal. Kunci kontrak respons dengan
   agent CMS/web sebelum memulai consumer.
2. Sesuaikan schema, tambah migration pelonggaran NOT NULL, dan ubah DTO,
   service/query, mapping respons, serta OpenAPI pada module/controller existing.
   Pertahankan penanganan artikel yang direferensikan. Format hanya file berubah.
3. Tambah integration/API test di `apps/api/test/*.e2e-spec.ts` dengan database
   `*_test` dan storage fake. Uji create/list/update/delete, banyak keyword ke
   satu artikel, duplikat kapital/spasi, pagination/search/sort, 401/403/404,
   invalid/scheduled target non-null, visibilitas publik, ganti judul artikel, dan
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

## Penerimaan tambahan untuk artikel opsional

Checklist coverage HTTP/DB; hasil aktual dicatat pada handoff nullable:

- Upgrade database yang sudah berisi entri bertujuan: ID, keyword, tujuan, dan
  tanggal audit existing tetap sama setelah migration. Null dapat disimpan
  setelah migration; pemasangan ulang migration tidak mengubah isi.
- POST hanya keyword dan POST articleId null sukses 201; PUT null sukses 200.
  PUT tanpa articleId ditolak 400, sedangkan POST tanpa keyword tetap 400.
  String kosong/UUID invalid/tipe salah/draft/scheduled tetap ditolak bila disuplai.
- Lifecycle tanpa tujuan → artikel terbit → tanpa tujuan, keyword yang sama
  tetap unik melintasi kedua keadaan; kegagalan update tidak menulis sebagian.
- Daftar publik/CMS berisi campuran null dan object serta hanya-null;
  pagination/search/count/sort tidak menghilangkan entri null. Article yang belum
  tayang tetap disaring; mapper tidak crash dan tidak mengirim detail privat.
- Proteksi delete selama rujukan aktif, lalu sukses setelah detach; entri tetap
  ada sebagai placeholder. Uji create/attach/detach melawan delete bersamaan.
- OpenAPI nullable object dan omission/required tepat; `Article.updatedAt`,
  revision, kartu dan HTML artikel tetap tidak berubah oleh mutasi glosarium.

Laporan handoff revisi harus memuat nama migration baru, contoh null/object,
hasil command aktual, status database tes, serta kesiapan consumer CMS/web.
Jalankan checks backend di atas; angka tes versi sebelumnya bukan hasil revisi ini.

## Kompatibilitas rilis dan rollback

Source API/CMS lama mengasumsikan relasi wajib; respons null dan row SQL NULL
dapat menyebabkan error mapper/Prisma/UI lama. API baru tetap menerima payload
UUID dari CMS lama, tetapi itu tidak membuat CMS lama aman membaca entri null.

1. Verifikasi API nullable dan migration baru pada database lokal/test terisolasi.
2. Siapkan CMS nullable, kemudian verifikasi integrasi nyata di staging sebelum
   editor mulai menyimpan placeholder. Workflow tetap API/migration lalu CMS.
   Refresh tab CMS lama setelah rilis agar bundle yang membaca article wajib
   tidak dipakai untuk daftar yang sudah berisi null.
3. Isi keyword di CMS environment tujuan; integrasi/aktivasi web menyusul sesuai
   persetujuan konten. Database staging tidak disalin otomatis ke production.
4. Setelah ada row null, jangan rollback ke image yang mewajibkan article,
   memulihkan NOT NULL, menghapus entri, atau memasang artikel rekaan otomatis.
   Gunakan versi rollback yang mendukung nullable atau perbaikan maju. Pemulihan
   data/relasi ke kontrak lama memerlukan rencana eksplisit dan backup yang sesuai.

Dokumen ini tidak mengotorisasi deployment, menjalankan migration environment
rilis, atau mengubah data production.

## Handoff API nullable 8 Desember 2026

**Untuk review sebelum tahap CMS.** Source lokal di `dev`, HEAD
`49c133c8671b14eeb7f78ad221ff88c5e7fdb0e7`; tidak di-stage, di-commit,
di-push, atau dirilis. Perubahan unstaged yang sudah ada di indeks dokumentasi
serta plan CMS/web dipertahankan. Tidak ada perubahan aplikasi CMS/web.

- `apps/api/prisma/schema.prisma` dan migration baru
  `20261208120000_glossary_optional_article`: `articleId` UUID nullable dan
  `article` opsional. SQL hanya `DROP NOT NULL`; migration 7 Desember tidak berubah.
- `apps/api/src/glossary/`: DTO create/update terpisah, respons OpenAPI
  object/null yang selalu hadir, query publik tanpa tujuan **atau** target terbit,
  dan validasi target hanya saat non-null. Transaksi, FK `Restrict`, pencarian,
  snapshot pagination CMS, auth `CMS_ACCESS`, envelope, dan `no-store` dipertahankan.
- `apps/api/src/articles/article.controller.ts`: hanya deskripsi OpenAPI delete
  yang menyebut detach; implementasi proteksi dan kode 409 tetap sama.
- `apps/api/test/glossary.e2e-spec.ts` dan
  `apps/api/test/fixtures/glossary-before-nullable.sql`: tes HTTP dan fixture
  upgrade. README API mendokumentasikan kontrak dan risiko kompatibilitas.

Contoh `POST /cms/glossary` (`201`), dengan hasil yang sama jika dikirim `articleId: null`:

```json
{"keyword":"CBM"}
```

```json
{"request_id":"example","data":{"id":"2f015b3e-e733-45c5-85b7-812509b80709","keyword":"CBM","letter":"C","article":null}}
```

Contoh `PUT /cms/glossary/2f015b3e-e733-45c5-85b7-812509b80709` (`200`):

```json
{"keyword":"CBM","articleId":"f4155bb9-caf5-4dc6-bf17-78b78fb62640"}
```

```json
{"request_id":"example","data":{"id":"2f015b3e-e733-45c5-85b7-812509b80709","keyword":"CBM","letter":"C","article":{"id":"f4155bb9-caf5-4dc6-bf17-78b78fb62640","slug":"panduan-sea-freight","title":"Panduan Sea Freight"}}}
```

Untuk detach, kirim PUT `{"keyword":"CBM","articleId":null}`. PUT tanpa field
tersebut menghasilkan 400 `VALIDATION_ERROR` dengan `fields.articleId: ["REQUIRED"]`.
GET publik kosong tetap `data: []`; daftar CMS memakai `data.items` dan
`data.pagination` dengan `total: 0, totalPages: 0` jika tidak ada hasil.

### Hasil aktual dan cara mengulang

PostgreSQL 18.4 lokal, database disposable `eth_glossary_nullable_20261208_test`;
storage fake, scheduler nonaktif, tanpa kredensial provider nyata.

| Pemeriksaan dari root | Hasil |
| --- | --- |
| `pnpm --filter api db:generate` dan `pnpm --filter api db:validate` | Lulus. |
| `pnpm --filter api db:migrate:deploy` | 11 migration lama dahulu, lalu migration nullable sebagai migration ke-12. Snapshot dua entri legacy dan artikel tujuan identik sebelum/sesudah, termasuk ID, relasi, dan timestamp dengan mikrodetik. Deploy ulang tidak menerapkan ulang migration atau mengubah snapshot. |
| `pnpm --filter api exec prisma migrate status` | Schema up to date. |
| `pnpm --filter api exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Tidak ada drift. Katalog DB mengonfirmasi tipe UUID nullable, index/unique/PK, serta FK `ON DELETE RESTRICT`. |
| `pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/glossary.e2e-spec.ts` | 51/51 lulus. |
| `pnpm --filter api test:e2e` | 217/217 lulus, 10 file; termasuk regresi artikel dan draft. |
| `pnpm --filter api lint` | 0 warning/error. |
| `pnpm --filter api build` dan `pnpm --filter api exec tsc --noEmit -p tsconfig.json` | Lulus. |
| Prettier source/test TypeScript berubah, `git diff --check` dan `git diff --cached --check` | Lulus. |

HTTP menguji omission/null POST, field wajib PUT, attach/detach tanpa perubahan
artikel, daftar campuran dan seluruhnya null, filter target belum tayang, search
dan pagination, validasi/akses, serta unique conflict dan rollback update gagal.
Create, attach, dan detach masing-masing diuji melawan delete bersamaan sebanyak
tiga percobaan. Tes menerima urutan transaksi yang sah dan memeriksa hasil akhir;
tes ini tidak memaksa setiap kemungkinan urutan lock. Regresi respons kartu
dan HTML artikel juga dijalankan ulang.

Untuk mengulang HTTP, buat DB PostgreSQL lokal disposable baru berakhiran `_test`
dan file env privat berdasarkan `apps/api/.env.test.example` (scheduler disabled,
tanpa kredensial provider). Pastikan `DATABASE_URL` shell tidak menimpa file itu.

```sh
unset DATABASE_URL
export DOTENV_CONFIG_PATH=/path/absolut/ke/test.env
export API_TEST_ENV_FILE="$DOTENV_CONFIG_PATH"
pnpm --filter api db:migrate:deploy
pnpm --filter api exec prisma migrate status
pnpm --filter api exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
pnpm --filter api db:generate
pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/glossary.e2e-spec.ts
pnpm --filter api test:e2e
```

Untuk mengulang upgrade data lama, gunakan DB disposable **terpisah**. Salin
schema pra-revisi dan migration sampai `20261207120000_glossary_entries`, termasuk
`migration_lock.toml`, ke direktori sementara; gunakan `prisma migrate deploy
--config <config-prisma-sementara>` yang menunjuk salinan itu dan URL tes yang sama.
Jalankan `apps/api/test/fixtures/glossary-before-nullable.sql` lewat `psql` dengan
`ON_ERROR_STOP=1`. Snapshot `SELECT row_to_json(g) FROM "GlossaryEntry" g ORDER BY id;`
dan `SELECT row_to_json(a) FROM "Article" a ORDER BY id;` sebelum migration, sesudah
deploy dengan config repo, dan sesudah deploy ulang; bandingkan ketiganya. Jangan
pakai fixture upgrade di database HTTP yang menguji daftar kosong.

Belum ada smoke CMS → NestJS/PostgreSQL, browser, atau verifikasi staging/production
untuk revisi ini. Setelah review, CMS perlu menerima `article: null`, selalu
mengirim `articleId` saat PUT, dan menawarkan detach sebagai solusi 409. Jangan
izinkan editor membuat row null pada environment rilis sebelum consumer siap.
API/CMS lama belum tentu dapat membaca row null; rollback harus tetap mendukung
nullable atau memakai perbaikan maju, tanpa menghapus keyword, memasang artikel
rekaan, atau memulihkan NOT NULL secara otomatis.

## Hasil implementasi dan handoff API

**Riwayat versi artikel wajib, 7 Desember 2026.** Bagian berikut menyimpan hasil
pelaksanaan sebelumnya apa adanya. Pernyataan kontrak/hasil di sini berlaku
untuk versi itu; tidak menggantikan rencana nullable 8 Desember di atas dan
tidak membuktikan revisi baru sudah lulus tes atau dirilis.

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
