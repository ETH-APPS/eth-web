# Plan API artikel dan CMS

Ikuti urutan di [rencana fase](00-phases.md). Dokumen ini adalah ruang kerja agent
backend. Kontrak yang sudah diimplementasikan di OpenAPI menjadi sumber untuk
[agent frontend](02-frontend-plan.md). Sebelum mengubah `apps/api`, baca
`docs/backend-guidelines.md`, implementasi relevan, serta staged dan unstaged
diff. Ikuti pola NestJS, Prisma, autentikasi, respons, dan tes API yang ada.

Keputusan 27 November 2026: frontend CMS memiliki [rencana tersendiri](../cms/01-frontend-plan.md)
di `apps/cms`. Urutan rilis mengikuti [fase CMS](../cms/00-phases.md) dan
[deployment CMS/API/database](../cms/02-deployment-plan.md): CMS/API dirilis lebih
dahulu melalui staging dan `main`; konsumsi API oleh website publik menyusul.
Dokumen ini tetap menjadi sumber kontrak backend, bukan lokasi duplikasi rencana UI.

> Pembaruan kolaborasi tim SEO: semua anggota dengan `CMS_ACCESS` dapat mengelola
> artikel dan draft lintas penulis; identitas penulis asli dipertahankan.
> Pembatasan pemilik pada bagian historis di dokumen ini tidak lagi menjadi
> kontrak aktif. Dashboard, respons draft, dan handoff consumer mengikuti
> [kontrak dashboard dan kolaborasi CMS](../cms/06-dashboard-api-handoff.md).

## CTA sidebar artikel global

Satu konfigurasi per environment untuk gambar di bawah daftar isi. Kontrak
multipart, contoh, respons dan error ada di [README API](../../apps/api/README.md#cta-sidebar-artikel-global)
dan `/docs-json`. Endpoint ini tidak mengubah `Article`, `ArticleDraft`, banner
isi atau gambar mobile. Simpan dengan versi terakhir; cleanup pengganti memakai
reference lock galeri dan FK media `ON DELETE RESTRICT`. Penghapusan object lama
hanya dilakukan setelah commit jika tidak lagi direferensikan. Baseline posisi
dan ukuran sidebar tidak diubah pada tahap backend ini.

Rehearsal khusus singleton untuk review rilis, setelah SHA kandidat dan target
rollback runtime dikonfirmasi:

```sh
node apps/api/test/migration-compat/run.mjs "$PRODUCTION_API_SHA" "$CANDIDATE_SHA" --sidebar-cta
```

Rehearsal lokal pada 24 Desember 2026 lulus untuk source baseline
`e92da23343b6f9e6a630e939418738fd72e30a9e` (image `eth-cms-api:e92da23343b6`
tercatat pada [audit production 19 Desember](../audit/closure-2026-12-19.md))
dan working tree kandidat di atas `f2d86b8a6356cb6f89d9c76167aca6a33d749cad`.
Tiga fase dijalankan langsung pada satu PostgreSQL 17 loopback disposable
dengan client Prisma masing-masing versi dan fake storage, tanpa restore.
Ledger bertambah dari 16 menjadi 22 migration tanpa mengubah entri lama.
Kandidat membaca artikel lama tanpa perubahan, menemukan tepat satu record
awal tanpa media, lalu menulis CTA. Setelah itu baseline berhasil membaca dan
mengedit artikel serta membuat banner. Penghapusan media CTA di galeri oleh
baseline gagal `500 INTERNAL_ERROR` karena FK, sebelum storage disentuh;
gambar dan setting tetap utuh. Baseline belum mengenali `409 MEDIA_IN_USE`
untuk kasus ini dan tidak melayani endpoint CTA baru. Ini bukan bukti bahwa
rollback image memulihkan fitur CTA. Identitas image production yang saat ini
aktif belum terkonfirmasi; ulangi rehearsal dengan SHA runtime dan commit
kandidat yang tepat sebelum mengandalkan rollback image.

Urutan kesiapan: migration additive → API → satu pengaturan CMS → isi konfigurasi
awal → cutover web. Tidak ada rilis pada tugas ini. Selama transisi `data: null`
dapat mempertahankan gambar statis; 5xx bukan status belum dikonfigurasi. Perubahan
setting kemudian cukup dibaca ulang dari endpoint global, bukan rebuild atau
update per artikel. Environment tetap terpisah.

## Kontrak aktif FAQ per artikel

API mendukung FAQ opsional pada create/edit artikel, draft baru/revisi, dan
publish langsung maupun terjadwal. Kontrak aktif ada di [README API: FAQ per
artikel](../../apps/api/README.md#faq-per-artikel) dan OpenAPI `/docs-json`;
keputusan teknis dan handoff CMS ada di [rencana FAQ](03-faq-api-plan.md).
Detail dan respons mutasi artikel memuat `faq` (objek tersanitasi atau `null`),
sedangkan kartu dan ringkasan tidak. PUT yang tidak menyertakan `faq`
mempertahankan nilai sebelumnya; kirim `null` untuk menghapusnya. FAQ mentah yang
belum lengkap hanya tersedia pada detail draft terautentikasi, dan publish tetap
melakukan validasi ketat. Belum ada perubahan CMS, web, atau deployment FAQ.

## Tanggal perubahan konten

Anchor di `bodyHtml` dapat menyertakan token `noopener`, `noreferrer`,
`nofollow`, dan `sponsored` per tautan. Keempat checkbox dapat diatur secara
independen sesuai brief SEO; Noopener/Noreferrer tidak lagi dikunci otomatis.
Tautan baru di CMS memakai Noopener/Noreferrer sebagai nilai awal yang bisa
diubah. API mempertahankan hanya token yang dikirim dalam urutan di atas,
dengan `target="_blank"`. Tanpa atribut `rel`, API mempertahankan default lama
`noopener noreferrer`; `rel=""` berarti melepas semua token dan tetap kosong
setelah sanitasi ulang. `follow` tidak diteruskan. Perubahan token yang tersimpan
mengikuti aturan perubahan konten di bawah. Kontrak aktif dan batas rollback ke
sanitizer lama ada di [README API](../../apps/api/README.md#artikel-cms-dan-pembaca-publik).

**Verifikasi awal Sponsored, 1 Januari 2027 (sebelum koreksi checkbox independen):** 124 tes API artikel pada tiga
suite lulus dengan PostgreSQL 17 UTF-8 disposable dan storage fake. Chrome CMS
memeriksa pilihan per tautan, simpan/buka ulang draft, publish revisi, dan
pelepasan Sponsored tanpa melepas Nofollow. Tes BFF/SSR serta navigasi Chrome
web memeriksa atribut HTML. Matriks CMS/web mencakup 320, 390, 768, 1023, 1024,
1280, 1440 px dan layar pendek; screenshot dialog 390/1440 berada di
`/tmp/eth-sponsored-cms-artifacts/link-{390,1440}.png`. Tidak ada frame Figma;
dialog mengikuti komponen existing dan referensi screenshot pengguna.

Smoke lokal tambahan mengirim HTML hasil editor Chrome melalui BFF CMS bersesi
ke NestJS/PostgreSQL, membaca kembali melalui API publik dan BFF web, lalu
memeriksa HTML awal SSR. Sponsored tetap tersimpan sampai revisi yang melepasnya
diterbitkan; web menampilkan hasil baru tanpa rebuild. Ini bukti lokal, bukan
verifikasi staging/production atau kompatibilitas image rollback runtime.

**Aturan tanggal perubahan konten, 3 Desember 2026:** `Article.updatedAt` hanya
berubah ketika judul, ringkasan, metadata SEO, cover/alt, body, key points, atau
FAQ tersimpan berubah. Kategori, tag, banner, jadwal saja, dan simpan konten sama
mempertahankan tanggal lama. PUT dan publish revisi memakai aturan bersama;
`revision` tetap naik untuk pemeriksaan konflik, sedangkan draft mempunyai
tanggal simpan sendiri. Detail kontrak ada di
[README API](../../apps/api/README.md#manajemen-artikel-dan-draft).

## Jadwal terbit artikel baru

`POST /cms/articles` dan publish draft artikel baru dapat menerima `scheduledAt`
opsional. Jadwal memakai `Article.publishedAt`; tidak ada cron, queue, atau status
persisten tambahan. Daftar CMS menampilkan `SCHEDULED` beserta waktu tayangnya,
sedangkan aturan publik tetap `publishedAt <= waktu request`. Kontrak dan batas
fitur ada di [README API](../../apps/api/README.md#jadwal-terbit-artikel-baru).

## Pembaruan manajemen artikel — 2 Desember 2026

API kini menyediakan edit/hapus artikel, draft baru/revisi, serta daftar CMS
berpagination. Kontrak aktif dan dampak migration revisi dicatat di
[README API](../../apps/api/README.md#manajemen-artikel-dan-draft) serta OpenAPI.
Bagian fase create MVP di bawah menyimpan cakupan awal; kalimat yang menyebut
edit/hapus/draft belum tersedia tidak menggantikan kontrak manajemen terbaru.
Status deployment tetap mengikuti [ringkasan deployment](../../deploy/README.md),
bukan checklist deployment API historis di bagian bawah dokumen ini.

Perbaikan audit menjaga slug artikel terbit tetap, menolak publish draft revisi
bila artikel asal berubah, memvalidasi nilai sesudah trim dan ID media HTML,
memeriksa decode gambar, serta menyelaraskan batas request dengan HTML 500.000
karakter. Statistik dan kartu daftar CMS memakai filter/snapshot yang sama;
filter penulis tetap tidak membuka akses ke artikel akun lain.

Satu `ArticleModule` dan `ArticleController` tetap dipakai. `ArticleDraftService`
memiliki lifecycle draft, `ArticleCmsService` memiliki query daftar CMS,
`ArticleBodyService` memiliki sanitasi HTML/media isi, sedangkan
`ArticleMediaService` dan `ArticleObjectStorage` menangani upload serta storage.
Mapping kartu draft dan respons tetap berupa fungsi dalam mapper fitur.

Verifikasi perbaikan: 98 tes API pada 7 suite lulus, termasuk 25 kasus regresi
manajemen artikel. Seluruh committed migration diterapkan ke database PostgreSQL
sementara yang terpisah lalu database dihapus sesudah tes; Spaces memakai fake.
Lint, build, type-check, format file berubah, dan diff check lulus. Ini verifikasi
lokal, bukan bukti migration atau aplikasi sudah dirilis ke VM.

## Standardisasi validasi dan error

Ikuti [konvensi validasi dan error backend](../backend-guidelines.md#validation-and-error-conventions).
DTO dan `ValidationPipe` menangani bentuk input; service tetap memeriksa referensi
database, kepemilikan media, dan aturan publikasi. Upload serta publish tetap
memakai kontrak endpoint yang ada.

- [x] Satukan pembentukan field validation exception dari adapter DTO global,
  `ArticleService`, dan `ArticleMediaService` ke `fieldValidationException()` di
  `src/http/validation-exception.ts`.
- [x] Pertahankan status dan kode error existing saat merapikan helper. Gunakan
  nama field request yang benar untuk error upload (`file` untuk asset artikel,
  `image` untuk ilustrasi banner), lalu verifikasi respons melalui tes API.
- [x] Pisahkan mapping respons artikel, taksonomi, banner, dan media ke satu
  `article-response.mapper.ts` karena mapping media dipakai oleh service artikel
  dan media, serta mapping respons artikel cukup besar. Ini mengikuti aturan
  penempatan mapping di pedoman backend; fitur lain tidak wajib membuat mapper.
  Hapus helper `displayName`, `normalizedName`, `slugify`, serta validasi URL
  profil dari service artikel. Judul cukup di-trim;
  normalisasi nama dan pembentukan slug tetap dilakukan di create taksonomi
  untuk menjaga perilaku unik kategori/tag.

Verifikasi standardisasi: seluruh 57 tes API pada 6 suite lulus, termasuk tes
regresi gambar banner, validasi DTO login, publikasi dengan profil tersimpan,
normalisasi taksonomi, serta field respons publik; lint, build, dan type-check
backend juga lulus. Tes memakai database khusus `_test` dan object storage fake.

## Keputusan produk yang harus dipertahankan

- Delivery API mencakup create flow CMS, daftar/detail artikel publik, serta
  kategori dan tag publik.
  Edit, hapus, draft, jadwal terbit, dan panel manajemen akun belum dibuat.
- Satu artikel memiliki tepat satu kategori, nol atau lebih tag, key points
  berjumlah bebas, satu banner (default bila tidak memilih), dan penulis dari
  akun CMS yang login. `publishedAt` diisi saat create; migrasi tujuh artikel
  mempertahankan tanggal asli.
- Isi artikel baru disimpan sebagai HTML semantik. Paragraf dan H2/H3 boleh
  memakai `text-align` dengan nilai `left`, `center`, `right`, atau `justify`; style lain,
  script, dan event handler ditolak. Tautan HTTP(S) dan path internal yang
  diawali `/` diterima; URL berbahaya ditolak. Gambar isi tetap harus merujuk
  media body milik penulis. Dukungan import artikel lama untuk H4 ditentukan
  terpisah saat fase migrasi.
- Banner CTA reusable menyimpan judul, deskripsi, ilustrasi, media mobile/alt
  opsional, dan override tujuan `linkUrl` opsional. Semua artikel pemakai
  membaca banner terkini lewat `bannerId`; tidak ada snapshot URL pada artikel
  atau draft. Link banner terpisah dari CTA sidebar global. WhatsApp bawaan dan
  perilaku email tetap milik frontend.
- Kontrak multipart dan respons ada di [README API](../../apps/api/README.md#banner-artikel-multipart-dan-respons).
  Urutan kesiapan: migration/API, lalu CMS, kemudian web. Kebijakan render dan
  verifikasi ada di [handoff frontend](02-frontend-plan.md#handoff-link-banner-artikel).
- Nama, jabatan, bio, dan LinkedIn penulis berasal dari profil akun. Akun,
  profil, dan izin CMS untuk sekarang diprovisi langsung di database; tidak ada
  endpoint publik untuk memberi izin CMS. Validasi field profil, termasuk URL
  LinkedIn, menjadi tanggung jawab provisioning/proses simpan profil. Publish
  artikel hanya memastikan profil penulis sudah ada, tanpa memvalidasi ulang
  URL profil. Selama provisioning masih manual, pemeriksaan URL juga manual.
- Staging dan production sementara berbagi bucket Spaces `cargoindo` di `sgp1`
  dengan prefix objek berbeda. Credential tidak ditulis di source, log,
  respons API, atau plan. Pemisahan bucket/credential adalah fase lanjutan.
- Struktur backend memakai satu `ArticleModule` untuk artikel, kategori, tag,
  banner, dan media artikel, dengan satu `ArticleController` untuk route publik
  dan CMS. `@CmsAccess()` hanya dipasang pada method CMS. Prefix route `/cms`
  menandai akses CMS.

## Fase 0 — Kontrak dan konfigurasi lokal

- [x] Dokumentasikan request/response OpenAPI untuk seluruh endpoint CMS create
   flow, multipart upload, serta daftar/detail publik. Respons tetap memakai
   envelope API existing.
- [x] Tetapkan batas 5 MiB serta validasi MIME, format, dan dimensi dari isi
   file. JPEG, PNG, dan WebP diterima; SVG ditolak pada MVP. `vector` pada UI
   adalah ilustrasi yang diekspor menjadi PNG/WebP.
- [x] Konfigurasi koneksi Spaces melalui environment privat: endpoint `sgp1`,
   bucket, prefix environment, dan URL publik/CDN. Gunakan key objek acak/unik
   agar upload tidak menimpa aset lama. Gunakan database dan prefix lokal
   terpisah dari production.
- [x] **Fase 0 API selesai:** kontrak OpenAPI dapat dipakai agent frontend dan
  konfigurasi lokal berhasil tanpa secret masuk repository.

## Fase 1 — Izin CMS, taksonomi, banner, media

- [x] Pertahankan `UserRole` CUSTOMER/STAFF yang sudah dipakai alur kargo.
   Tambahkan pemberian izin CMS yang terpisah dari role tunggal tersebut,
   sehingga satu akun nantinya dapat memiliki akses CMS dan CRM sekaligus.
   Pemeriksaan izin harus dilakukan backend pada setiap endpoint tulis CMS.
- [x] Simpan data profil penulis pada akun: nama dari data user, jabatan, bio
   singkat,
   dan URL LinkedIn yang valid. Siapkan prosedur provisioning manual dengan
   password yang di-hash dan izin CMS; jangan mengandalkan SQL password polos.
   Gunakan endpoint login yang ada. Sediakan pembacaan profil akun login yang
   cukup untuk shell CMS.
- [x] Tambah model kategori dan tag dengan nama/slug unik. Tambah banner dengan
   title, description, media ilustrasi, serta penanda default yang konsisten.
   Tambah metadata media: object key, URL, MIME, ukuran, dimensi, jenis, dan
   pembuat. Binary file tidak disimpan di PostgreSQL.
- [x] Tambah endpoint CMS terproteksi untuk create/list kategori, tag, banner,
   dan upload media. Media library/list media belum termasuk MVP. Konflik
   slug/nama dan ID referensi tidak valid
   menghasilkan error terarah. Upload yang berhasil harus dapat dipakai pada
   create artikel/banner; upload yang gagal tidak menghasilkan record media
   yang tampak siap pakai.
- [x] Tambah list kategori/tag/banner untuk pilihan form CMS. Endpoint publik
   baru ditambahkan bersama read API artikel.
- [x] Tambah tes API untuk login/izin CMS, create/list data pendukung, serta
  upload valid dan invalid.
- [x] Kelompokkan implementasi dalam satu `ArticleModule`; pisahkan lifecycle
  media ke `ArticleMediaService` agar service artikel tetap fokus.
- [x] **Fase 1 API selesai:** semua tes fase lulus dan objek media yang dibuat
  dapat dibaca melalui URL yang dikembalikan.

## Fase 2A — Artikel create CMS

### Model dan validasi

- [x] Implementasikan `Article`: ID, slug unik, title, meta description, cover
  media + alt,
  body HTML, key points berurutan, author ID, category ID, banner ID,
  publishedAt, updatedAt, dan relasi banyak tag. Tidak perlu status draft
  palsu pada MVP. Tambahkan field status ketika alur draft/jadwal benar-benar
  dikerjakan.
- [x] Validasi slug yang dibuat dari judul di form dan bisa diubah sebelum
  publish, lalu pastikan nilainya unik di API. Setelah terbit, slug tetap.
  Simpan slug dan tanggal tujuh
  artikel lama apa adanya saat migrasi.
- [x] Validasi field wajib, panjang input, keberadaan profil penulis, relasi media/kategori/
  tag/banner, duplikasi tag, dan isi HTML. Tolak elemen/atribut berbahaya;
  jangan menerima CSS dari editor. Setiap gambar isi memiliki referensi media
  yang sah dan alt text.
- [x] Buat artikel beserta relasi tag secara atomik. `authorId` selalu dari token,
  bukan dari body request. Kembalikan konflik slug sebagai 409, input salah
  sebagai 400, tanpa kredensial sebagai 401, tanpa izin CMS sebagai 403,
  dan slug tidak ada sebagai 404.

### Endpoint CMS yang diimplementasikan

| Kebutuhan | Endpoint | Akses |
| --- | --- | --- |
| Login existing | `POST /auth/login` | Publik |
| Profil login, permission, profil penulis | `GET /auth/me` | Bearer token |
| Upload cover/body | `POST /cms/articles/assets` | Akun berizin CMS |
| Buat/list kategori | `POST /cms/categories`, `GET /cms/categories` | Akun berizin CMS |
| Buat/list tag | `POST /cms/tags`, `GET /cms/tags` | Akun berizin CMS |
| Buat/list banner | `POST /cms/banners`, `GET /cms/banners` | Akun berizin CMS |
| Terbitkan artikel | `POST /cms/articles` | Akun berizin CMS |

- [x] Implementasikan seluruh endpoint CMS pada tabel di atas.
- [x] Tambah tes publish artikel, duplicate slug, referensi salah, default
  banner, permission, sanitasi HTML, dan kompensasi object storage.
- [x] **Fase 2A API selesai:** artikel dibuat atomik dan langsung memiliki
  `publishedAt`; endpoint pembacanya dikerjakan di Fase 2B.

## Fase 2B — Public read API

- [x] Tambah `GET /articles` dengan pagination stabil, pencarian, serta filter
  kategori, tag, dan penulis. Respons daftar hanya membawa data kartu.
- [x] Tambah `GET /articles/:slug` dengan body HTML, key points, kategori/tag,
  banner, media, dan profil penulis. Slug tidak ada menghasilkan 404.
- [x] Tambah `GET /categories` dan `GET /tags` publik; sumber slug dinamis untuk
  sitemap memakai pagination `GET /articles`.
- [x] Tambah tes pagination, filter, pencarian, detail, 404, dan memastikan hanya
  artikel terbit yang keluar.
- [x] **Fase 2B API selesai:** artikel baru dapat dibaca frontend tanpa build
  ulang dan kontraknya tercatat di OpenAPI.

Endpoint daftar/detail, kategori, dan tag publik tersedia dalam satu
`ArticleController`, termasuk artikel baru yang langsung terbaca setelah create.
Migrasi tujuh artikel lama dan integrasi frontend/sitemap dikerjakan terpisah.

Verifikasi akhir Fase 2B API: 57 tes pada 6 suite lulus melalui
`pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts --no-file-parallelism`;
lint, build, type-check, dan `git diff --check` juga lulus. Eksekusi paralel sempat
melewati batas waktu pada dua tes Auth; pengulangan suite berurutan lulus.

### Kontrak GET /articles dan GET /articles/:slug

Kedua endpoint publik tanpa Bearer token. Endpoint `/cms/*` tetap membutuhkan
login dan permission `CMS_ACCESS`, walaupun berada dalam controller yang sama.

| Query daftar | Aturan |
| --- | --- |
| `page` | Integer 1–1.000.000, default 1 |
| `limit` | Integer 1–100, default 12 |
| `q` | Maksimal 200 karakter; substring judul atau nama tag, tanpa membedakan kapital, spasi awal/akhir diabaikan; `%`, `_`, dan backslash dicari sebagai karakter biasa |
| `category` | Slug kategori, bukan ID atau nama tampilan |
| `tag` | Slug tag, bukan ID atau nama tampilan |
| `author` | Slug profil penulis, bukan user ID |

Filter slug menggunakan huruf kecil, angka, dan tanda hubung, maksimal 180
karakter. Filter yang diisi digabung dengan AND; pencarian judul/tag memakai OR
di dalam kondisi tersebut. Filter valid yang tidak cocok menghasilkan daftar
kosong. Query tidak valid atau field query tak dikenal menghasilkan 400 dengan
`error.code=VALIDATION_ERROR` dan rincian `fields`.

Daftar diurutkan `publishedAt DESC, id DESC`. ID memecahkan urutan ketika tanggal
sama. Pagination nomor halaman tidak menjamin posisi tetap bila ada artikel
baru/dihapus di antara request. Item dan total satu respons dibaca dengan snapshot
database yang sama.

Respons daftar memakai envelope existing:

```json
{
  "request_id": "example-request-id",
  "data": {
    "items": [],
    "pagination": { "page": 1, "limit": 12, "total": 0, "totalPages": 0 }
  }
}
```

Setiap item memuat `id`, `slug`, `title`, `metaDescription`, `publishedAt`,
`updatedAt`, `cover`, `coverImageAlt`, `category`, `tags`, dan ringkasan `author`
(`id`, `name`, `slug`). Tidak ada `bodyHtml`, `keyPoints`, banner, atau bio penulis
pada kartu. Detail memakai respons create artikel yang sama, ditambah `bodyHtml`
tersanitasi beserta referensi gambar isi dan `updatedAt`; profil penulis serta
banner/ilustrasinya lengkap. DTO OpenAPI menyatakan semua field tersebut.

Tambahan metadata SEO artikel: `POST /cms/articles` menerima `seoTitle` (string
opsional, maksimal 180 karakter), `seoDescription` (string opsional, maksimal
320 karakter), dan `seoKeywords` (array opsional, maksimal 20 string dengan
panjang tiap item maksimal 100 karakter). Nilainya disimpan terpisah dari
`title`, `metaDescription`/ringkasan, serta tag artikel. Jika tidak dikirim,
kedua override SEO bernilai `null` dan keywords `[]`; untuk output SEO, klien
memakai judul/ringkasan sebagai fallback. Respons create dan detail publik
mengembalikan ketiga field SEO. Respons kartu daftar tetap ringkas dan tidak
membawa field SEO tambahan. CMS form untuk field SEO ditambahkan pada fase
frontend berikutnya.

Artikel publik adalah record dengan
`publishedAt <= waktu request`; tanggal masa depan tidak keluar dari daftar atau
detail. Slug yang tidak ada maupun belum terbit sama-sama menghasilkan 404
`NOT_FOUND`. Jadwal terbit artikel baru memanfaatkan filter pembacaan ini.

Untuk sumber slug dinamis sitemap, baca `GET /articles?page=1&limit=100` sampai
`pagination.totalPages`, lalu gunakan `slug`, `publishedAt`, dan `updatedAt` pada
kartu. Sitemap frontend sudah memakai API ini; migrasi seluruh artikel lama
tetap perlu diselesaikan.

### Kontrak GET /article-homepage

Endpoint publik ini menyediakan section halaman `/artikel` dalam satu request,
tanpa mengubah kontrak `GET /articles` maupun detail berdasarkan slug. Path
terpisah juga menjaga slug artikel seperti `overview` tetap dapat dibaca.

Query yang diterima hanya `page` dan `limit`, dengan default dan batas yang
sama seperti `GET /articles`. Keduanya **hanya** memengaruhi `allArticles`;
carousel tidak bergeser ketika pengguna mengganti halaman daftar bawah.
Pencarian dan filter tetap memakai `GET /articles`; field query lain pada
homepage ditolak dengan 400 `VALIDATION_ERROR`.

Envelope sukses tetap `request_id` dan `data`, dengan bentuk `data` berikut:

```ts
{
  featured: ArticleCard[]
  popular: ArticleCard[]
  categories: {
    category: { id: string; name: string; slug: string }
    items: ArticleCard[]
    pagination: { page: 1; limit: 6; total: number; totalPages: number }
  }[]
  allArticles: {
    items: ArticleCard[]
    pagination: { page: number; limit: number; total: number; totalPages: number }
  }
}
```

`ArticleCard` memakai field kartu `GET /articles` yang sama, termasuk cover,
ringkasan, tanggal, kategori, tag, dan nama penulis; tidak memuat HTML isi atau
banner. Aturan section:

- `featured`: maksimal 3 artikel terbaru untuk hero.
- `popular`: maksimal 5 artikel terbaru, mengikuti `articles.slice(0, 5)` di
  web existing. Ini fallback terbaru, bukan ranking pembaca. Statistik view
  serta pemilihan featured editorial belum tersedia dan tidak ditambahkan pada
  tahap ini. Artikel boleh muncul pada beberapa section.
- `categories`: kategori CMS dinamis, diurutkan `name ASC, id ASC`. Setiap section
  berisi maksimal 6 artikel terbaru dan total artikel terbit kategori tersebut.
  Kategori kosong atau yang hanya mempunyai artikel masa depan tidak muncul.
  Untuk melanjutkan section, gunakan
  `GET /articles?category=<category.slug>&page=2&limit=6`.
- `allArticles`: semua artikel terbit dengan pagination. Halaman melampaui
  hasil tetap dikembalikan sesuai nomor yang diminta dengan `items: []`.

Semua artikel diurutkan `publishedAt DESC, id DESC` dan memakai batas waktu
`publishedAt <= waktu request` yang sama. Seluruh section serta total dibaca
dalam satu transaksi `RepeatableRead`. Bila belum ada artikel terbit,
`featured`, `popular`, `categories`, dan `allArticles.items` kosong;
`allArticles.pagination.total` dan `totalPages` bernilai 0.

Web sekarang memakai Axios + TanStack Vue Query dengan SSR/hydration untuk
homepage, katalog, detail, pencarian/tag, dan profil penulis. Section kategori
memakai kategori CMS dinamis. Filter beberapa tag serta sorting existing tetap
lokal atas katalog yang diambil dari seluruh halaman API (100 kartu per request);
pagination UI masih lokal. Detail dan sitemap juga bersumber dari API.
Konfigurasi serta batasan integrasi ada di [README web](../../apps/web/README.md#artikel-dari-api).
Migrasi seluruh artikel lokal dan konfigurasi deployment tetap perlu diselesaikan
sebelum peralihan environment rilis; tidak ada fallback konten hardcode.

### Kontrak GET /categories dan GET /tags

Keduanya publik tanpa Bearer token dan berada dalam `ArticleController` yang sama.
Respons menggunakan envelope existing dengan array `data` berisi `id`, `name`,
dan `slug`. Semua kategori/tag dikembalikan, termasuk yang belum dipakai artikel,
dengan urutan `name ASC, id ASC`. Daftar tidak dipaginasi; bila belum ada data,
hasilnya `data: []`.

Endpoint ini memakai fungsi list service yang sama dengan CMS. Field internal
seperti `normalizedName` dan `createdAt` tidak dikirim. Slug hasil daftar langsung
dipakai pada filter `category`/`tag` di `GET /articles`. Pembuatan kategori/tag
tetap melalui `POST /cms/categories` atau `POST /cms/tags` dengan izin CMS.

### Migrasi manual tujuh artikel

- [ ] Petakan setiap entry `articleCatalog.ts`, HTML di `content/articles/`, dan
   media di `public/images/articles/` ke model baru. Catat count, slug, tanggal,
   dan checksum/hasil perbandingan isi sebelum alih sumber.
- [ ] Buat kategori awal yang sesuai, tag lama, banner default, profil Baariq,
   lalu import tujuh artikel melalui prosedur terkontrol dengan tanggal asli.
   Media lama boleh mempertahankan URL publik yang masih valid jika metadata
   media dapat merepresentasikannya; jangan memaksa upload ulang tanpa alasan.
- [ ] Jalankan import lokal dan staging lebih dahulu; production setelah backup.
   Prosedur harus aman dijalankan ulang tanpa duplikasi slug/relasi.
- [ ] Jangan menghapus data sumber lokal sampai frontend publik berbasis API dan
   seluruh URL lama diverifikasi.

## Verifikasi dan serah-terima ke agent frontend

- [x] Tes fokus create flow CMS di `apps/api/test/cms-articles.e2e-spec.ts`:
  login/izin, create/list kategori/tag/banner, upload valid/invalid, publish,
  duplicate slug, referensi salah, HTML berbahaya, dan cleanup object.
- [x] Jalankan `pnpm --filter api test:e2e`, `pnpm --filter api lint`,
  `pnpm --filter api build`, `pnpm --filter api exec tsc --noEmit -p tsconfig.json`,
  serta `git diff --check` dari root sesuai `docs/backend-guidelines.md`.
- [ ] Serahkan spesifikasi OpenAPI, contoh respons daftar/detail, daftar validasi,
  cara memperoleh akun CMS lokal, dan env yang dibutuhkan tanpa nilai secret.
  Web sudah memakai API; selesaikan migrasi seluruh konten lama dan konfigurasi
  environment sebelum merilis peralihan sumber data.

## Fase 5 — Deploy API yang belum ada

`apps/api` sekarang belum masuk deployment VM.

- [ ] Siapkan service dan healthcheck API serta PostgreSQL staging.
- [ ] Siapkan migrasi schema, backup/restore, environment privat, route
  subdomain, dan alur deploy branch `staging`.
- [ ] Gunakan database/volume/konfigurasi/prefix Spaces staging tersendiri meski
  VM dan bucket sama.
- [ ] Verifikasi migrasi dan data sebelum web diarahkan ke API baru.
- [ ] Siapkan rollback yang tidak menghapus artikel yang baru terbit.
- [ ] Siapkan deployment API dan PostgreSQL production dari `main`.
- [ ] **Fase 5 API selesai:** healthcheck, migrasi, backup, deploy, dan rollback
  staging serta production sudah diuji dan hasilnya dicatat.

Setelah rilis pertama, tambah API edit/hapus, draft/jadwal, dan profil penulis
dinamis sebagai pekerjaan terpisah. Jangan memakai helper web production untuk
staging.

