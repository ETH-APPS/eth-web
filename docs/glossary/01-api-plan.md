# Plan API dan database glosarium

**Status: rencana, belum diimplementasikan.** Kerjakan sesudah membaca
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
