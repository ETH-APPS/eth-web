# Rencana API FAQ per artikel

**Disusun 3 Desember 2026. Status: API diimplementasikan lokal di `dev`; belum dirilis.**
Kontrak aktif ada di [README API](../../apps/api/README.md#faq-per-artikel) dan
OpenAPI `/docs-json`. Dokumen ini menyimpan keputusan awal dan handoff; CMS dan
web publik dikerjakan pada tahap selanjutnya.

Rencana pelaksanaan consumer dilanjutkan di [FAQ CMS](04-faq-cms-plan.md),
kemudian [FAQ web publik](05-faq-web-plan.md). Bagian baseline/rancangan awal
di bawah menyimpan konteks sebelum implementasi; kontrak aktif dan bukti lokal
mengikuti README API serta bagian handoff terakhir.

## Kebutuhan dan batas pekerjaan

Setiap artikel dapat memiliki FAQ yang berbeda, tersimpan di database. Pertanyaan
berupa teks biasa; jawaban mendukung rich text dan tautan yang disisipkan pada
teks, seperti editor isi artikel. FAQ bersifat opsional dan mengikuti lifecycle
artikel: create, edit, simpan/buka draft, publish draft, revisi, jadwal, serta hapus.

Referensi visual pengguna mengikuti FAQ marketing existing: judul FAQ dan
pengantar di kiri, accordion di kanan pada desktop. Komponen referensi ada di
[Faq.vue](../../apps/web/app/components/marketing/sections/Faq.vue). Saat ini
komponen tersebut merender jawaban teks biasa dari konstanta. API artikel belum
mempunyai field FAQ. Penempatan section dan detail UI ditetapkan dalam rencana
web; gambar desktop tersebut belum menjadi referensi Figma mobile dan desktop.

Arah teknis dan batas angka di bawah adalah rekomendasi untuk implementasi,
bukan klaim fitur atau desain sudah disetujui/dikerjakan. Tidak ada endpoint FAQ
mandiri, FAQ bersama antarartikel, pencarian FAQ, upload media FAQ, atau perubahan
FAQ statis halaman layanan dalam cakupan ini.

## Instruksi wajib untuk agent pelaksana

**Sebelum menulis kode, baca semua dokumen terkait berikut sampai selesai.**
Jangan langsung mengimplementasikan dari checklist terakhir atau screenshot.

| Urutan | Dokumen dan tujuan |
| --- | --- |
| 1 | [AGENTS.md](../../AGENTS.md), lalu cari instruksi turunan pada direktori yang akan diubah. Ikuti aturan branch, pelestarian perubahan lokal, dan approval rilis. |
| 2 | [Indeks dokumentasi](../README.md) dan [development](../development.md), untuk menemukan konteks serta command workspace yang benar. |
| 3 | [Backend guidelines](../backend-guidelines.md) dan [logging](../logging.md). Pedoman NestJS, validasi, error, pengujian integration/API, dan verifikasi wajib diikuti. Jangan menambah log HTML jawaban atau payload form. |
| 4 | [README API](../../apps/api/README.md), khususnya artikel, manajemen draft/revisi, jadwal, dan format respons; tetap baca keseluruhan konteks aplikasi. |
| 5 | [Fase artikel](00-phases.md), [plan API artikel](01-api-plan.md), [plan frontend artikel](02-frontend-plan.md), dan dokumen ini. |
| 6 | [README CMS](../../apps/cms/README.md), [fase CMS](../cms/00-phases.md), [frontend CMS](../cms/01-frontend-plan.md), dan [deployment CMS](../cms/02-deployment-plan.md), untuk memahami consumer serta sesi/proxy. |
| 7 | [README web](../../apps/web/README.md), [arsitektur frontend](../frontend-architecture.md), [responsive guidelines](../responsive-guidelines.md), dan [arsip konten artikel](../../apps/web/app/content/README.md), untuk memahami SSR, sumber data, dan batas perubahan UI. |
| 8 | [Status deployment](../../deploy/README.md) dan [alur rilis](../deployment/release-flow.md). Baca dokumen operasional lain yang dirujuk jika pekerjaan menyentuh rilis. |
| 9 | [Progres SEO](../seo/progress.md), [rencana SEO](../seo/next-plan.md), [metadata checklist](../seo/metadata-checklist.md), [metadata handoff](../seo/metadata-handoff.md), dan [riwayat audit](../seo/audit-history.md), sebagai konteks handoff web. |

Dokumen fase/audit memuat riwayat yang belum seluruhnya direkonsiliasi. Contoh:
kalimat lama bahwa draft/edit belum tersedia tidak menggantikan implementasi dan
pembaruan kontrak terbaru. Bedakan source lokal, hasil tes, dan kondisi VM;
laporkan pertentangan yang memengaruhi pekerjaan, jangan menandai checklist lama
selesai hanya karena kode baru tersedia.

Sebelum mengedit, periksa `git status`, `git diff`, dan `git diff --cached`.
Kerjakan rutin di `dev`, pertahankan pekerjaan lain, dan jangan menjalankan
migration terhadap staging/production sebagai bagian pengujian lokal. Promosi
melalui PR `dev` → `staging` → `main`; pengguna melakukan review/approval/merge.
Dokumen rencana ini sendiri bukan instruksi menjalankan deployment.

## Baseline implementasi yang harus diperiksa

- [Schema Prisma](../../apps/api/prisma/schema.prisma): artikel live berada di
  `Article`; draft menyimpan form pada `ArticleDraft.payload` JSON, dilindungi
  `version` serta `baseArticleRevision` untuk revisi.
- [ArticleController](../../apps/api/src/articles/article.controller.ts): satu
  controller untuk publik dan CMS; `@CmsAccess()` dipasang pada method CMS.
- [ArticleService](../../apps/api/src/articles/article.service.ts): validasi
  publish bersama pada `prepareArticleFields()`, transaksi create/update,
  slug immutable, dan kenaikan `revision`.
- [ArticleDraftService](../../apps/api/src/articles/article-draft.service.ts):
  allowlist field, snapshot revisi, validasi draft saat publish, dan transaksi
  artikel + penghapusan draft. `validateDraftPayload()` saat ini membuang semua
  nilai `null`; perilaku ini perlu diperhatikan untuk penghapusan FAQ eksplisit.
- [Mapper artikel](../../apps/api/src/articles/article-response.mapper.ts) dan
  [daftar CMS](../../apps/api/src/articles/article-cms.service.ts): respons detail
  dan kartu dibedakan; daftar tidak mengambil seluruh payload draft.
- [Sanitasi isi artikel](../../apps/api/src/articles/article-body.service.ts):
  pola validasi tautan/HTML sudah ada, tetapi sanitizer body juga menangani gambar
  dan database, sehingga jangan langsung memakainya sebagai kontrak FAQ.
- [Adapter validasi](../../apps/api/src/http/validation-exception.ts): saat ini
  hanya membaca error level atas, belum meratakan `ValidationError.children`.
- DTO di [folder artikel](../../apps/api/src/articles/dto), konfigurasi HTTP,
  OpenAPI, package scripts, dan ketiga suite artikel pada bagian pengujian.

## Kontrak data yang direncanakan

Tambahkan satu properti opsional `faq` pada input artikel. Bila aktif, bentuknya:

```json
{
  "faq": {
    "subtitle": "Pertanyaan seputar Airwaybill",
    "description": "Jawaban tentang fungsi dan penggunaan Airwaybill.",
    "items": [
      {
        "question": "Apa perbedaan Airwaybill dan Bill of Lading?",
        "answerHtml": "<p>Airwaybill digunakan untuk kargo udara. Baca <a href=\"/artikel/apa-itu-waybill\">panduan dokumen pengiriman</a> untuk informasi terkait.</p>"
      }
    ]
  }
}
```

Contoh tautan hanya ilustrasi kontrak; API tidak menjamin route contoh tersedia.
API tidak melakukan HTTP fetch atau pengecekan keberadaan halaman tujuan.

- Label section `FAQ` tetap milik presentasi frontend. `subtitle` dan
  `description` adalah pengantar yang bisa berbeda per artikel, berupa teks biasa.
- Setiap item mempunyai `question` teks biasa serta `answerHtml`. Urutan array
  adalah urutan tampil; tidak ada ID/slug FAQ atau field posisi yang terpisah.
- Pada respons artikel lengkap, `faq` selalu hadir sebagai objek valid atau
  `null`. Artikel lama tanpa FAQ menghasilkan `faq: null`.
- Pada respons draft, `payload.faq` dapat belum lengkap dan belum disanitasi.
  Ini data editor terautentikasi, bukan HTML untuk ditampilkan di web publik.

### Validasi publish

Gunakan nested DTO dengan `class-validator`, `class-transformer`, dan Swagger
existing. Jangan menerima JSON bebas hanya karena penyimpanannya JSONB.

| Field | Batas rancangan awal |
| --- | --- |
| `faq` | Opsional/nullable; jika objek, harus lengkap dan valid. Array/string/boolean bukan objek FAQ yang sah. |
| `faq.subtitle` | String, 1–180 karakter setelah trim. |
| `faq.description` | String, 1–1.000 karakter setelah trim. |
| `faq.items` | Array berisi 1–20 item; urutan dipertahankan. |
| `faq.items[i].question` | String, 1–300 karakter setelah trim. |
| `faq.items[i].answerHtml` | String, maksimal 10.000 karakter input per jawaban; hasil sanitasi harus mempunyai teks bermakna. |

Gunakan panjang input untuk batas HTML; validasi ulang kekosongan setelah
sanitasi, termasuk whitespace, `&nbsp;`, dan paragraf kosong. Jangan mengubah
format jawaban di luar aturan sanitasi. Field tak dikenal pada objek FAQ/item
ditolak dengan 400, sama seperti input artikel lainnya. `faq.items: []` pada
publish ditolak; gunakan `faq: null` untuk menonaktifkan seluruh section.

Batas JSON request existing tetap 4 MiB, mencakup seluruh artikel dan FAQ.
Mencapai batas masing-masing field tidak menjamin gabungan payload di bawah
batas request setelah UTF-8 dan JSON escaping. Payload melebihi batas request
tetap mendapat 413; jangan menaikkan limit global tanpa kebutuhan terukur.

### Aturan omission, null, dan replace

API direncanakan tersedia lebih dahulu daripada CMS/web. Karena CMS existing
belum mengenal `faq`, omission tidak boleh menghapus FAQ yang sudah tersimpan.
Ini pengecualian terbatas untuk field FAQ pada kontrak PUT replace existing;
aturan field artikel lain tetap berlaku.

| Operasi | `faq` tidak dikirim | `faq: null` | `faq: { ... }` |
| --- | --- | --- | --- |
| Create artikel | Simpan tanpa FAQ. | Simpan tanpa FAQ. | Validasi, sanitasi, simpan FAQ. |
| Update artikel | Pertahankan FAQ existing. | Hapus FAQ dari artikel. | Ganti seluruh section FAQ secara atomik. |
| Create draft baru | Tidak ada FAQ pada payload. | Simpan niat tanpa FAQ. | Simpan objek draft yang boleh belum lengkap. |
| Update draft | Pertahankan `payload.faq` existing jika ada. | Simpan null sebagai niat menghapus FAQ saat publish. | Ganti seluruh section FAQ pada payload draft. |
| Publish draft baru | Terbit tanpa FAQ. | Terbit tanpa FAQ. | Validasi ketat dan sanitasi FAQ. |
| Publish draft revisi | Pertahankan FAQ artikel asal, tetap dengan pemeriksaan revisi. | Hapus FAQ artikel asal. | Ganti FAQ artikel asal setelah validasi ketat. |

Jangan mengubah omission menjadi `null` lewat default DTO, mapper input, atau
fungsi pembersih payload. Khusus `faq`, pertahankan null pada
`validateDraftPayload()` agar niat hapus tidak hilang. Merge omission pada update
draft harus membaca payload lama dan melakukan write dengan pemeriksaan
`version` dalam transaksi yang sama; jangan melewati optimistic locking.

Draft lama yang tidak memiliki field FAQ tetap bisa dibuka/disimpan/publish.
Aturan `ARTICLE_DRAFT_VERSION_CONFLICT`, `ARTICLE_REVISION_CONFLICT`, dan
`ARTICLE_SLUG_IMMUTABLE` tetap berlaku. Jangan merekonstruksi revisi asal untuk
draft legacy yang sebelumnya memang ditolak guard revisi.

## Penyimpanan dan migration

Rekomendasi: tambahkan `Article.faq Json?` yang dipetakan Prisma ke PostgreSQL
JSONB, nullable tanpa konten default. Satu section FAQ dibaca/ditulis bersama
artikel; tidak ada kebutuhan query/item CRUD mandiri, sehingga tabel relasi FAQ
tambahan belum diperlukan. Draft memakai `payload.faq` pada JSON existing.

- Buat migration baru yang hanya menambah kolom nullable; jangan mengubah
  migration yang sudah di-commit. Tidak ada backfill FAQ rekaan untuk artikel lama.
- Perlakukan tanpa FAQ sebagai SQL NULL (`Prisma.DbNull` pada write jika
  diperlukan), bukan objek kosong atau JSON `null` sebagai representasi kedua.
- Bentuk JSON harus ditentukan melalui tipe/DTO serta mapping eksplisit.
  Narrow `Prisma.JsonValue` dengan pemeriksaan bentuk; hindari `as unknown as`,
  `any`, atau mengembalikan JSON database mentah ke publik tanpa kontrak.
- Simpan FAQ bersama field artikel dan relasi tag dalam transaksi existing.
  Perubahan FAQ ikut menaikkan `Article.revision` dan memperbarui `updatedAt`.
- Snapshot `createDraftFromArticle()` harus menyalin FAQ saat itu, termasuk null.
  Perubahan FAQ lewat revisi belum terlihat publik sampai publish berhasil.
- Hapus artikel ikut menghapus FAQ karena berada di record yang sama. Tidak ada
  object Spaces atau cleanup media baru pada fitur ini.
- Terapkan migration di database lokal/test sebelum kode yang membaca kolom
  baru dijalankan. Uji database berisi artikel/draft sebelum penambahan fitur.

## Sanitasi jawaban dan tautan

Jawaban memakai HTML semantik terbatas: `p`, `strong`, `em`, `br`, `a`, `ul`,
`ol`, dan `li`. Ini cukup untuk paragraf, bold/italic, daftar, dan link. Heading,
gambar, tabel, iframe, video, script, serta style/alignment tidak termasuk
kontrak jawaban FAQ tahap pertama.

- Pakai dependency `sanitize-html` existing. Tolak elemen/atribut berbahaya,
  event handler, style, serta elemen di luar allowlist dengan field error;
  jangan diam-diam mengubah jawaban berbahaya menjadi publish yang tampak sukses.
- Atribut tautan hanya `href` serta `target`/`rel` yang dinormalisasi server.
  Elemen lain tidak menerima atribut. Pertanyaan/pengantar diperlakukan sebagai
  teks biasa oleh consumer, bukan dimasukkan ke `v-html`.
- Terima URL HTTP(S) absolut dengan hostname, atau path internal berawalan satu
  `/`. Tolak `javascript:`, `data:`, `vbscript:`, URL protocol-relative `//...`,
  backslash, karakter kontrol, dan whitespace pada URL. Periksa juga bentuk
  berbahaya setelah parsing HTML/entity decoding, bukan hanya string mentah.
- Normalisasi link tersimpan mengikuti artikel existing:
  `target="_blank" rel="noopener noreferrer"`. Input tidak boleh menggantinya
  dengan target/rel yang menghilangkan proteksi tersebut.
- Sanitasi yang sama dipakai direct create, direct update, publish draft baru,
  dan publish draft revisi. HTML jawaban tidak disanitasi ulang secara berbeda
  pada masing-masing endpoint.
- Simpan draft yang belum lengkap atau HTML-nya belum layak publish agar bisa
  diperbaiki. Terapkan batas tipe/ukuran saat save draft; jalankan sanitasi dan
  pemeriksaan konten lengkap saat publish. UI editor tidak boleh merender raw
  draft sebagai HTML tepercaya pada preview.

Letakkan fungsi murni normalisasi/sanitasi FAQ di folder artikel, misalnya
`article-faq.ts`. Fungsi ini tidak membutuhkan Prisma/storage sehingga belum
perlu service, module, repository, atau sanitizer framework baru. Jangan
memperluas/mengubah allowlist HTML isi artikel sebagai efek samping fitur FAQ.

## Endpoint dan respons

Gunakan endpoint artikel existing; tidak membuat `/faqs` atau controller baru.

| Endpoint | Perubahan yang direncanakan |
| --- | --- |
| `POST /cms/articles` | Terima FAQ opsional dan kembalikan FAQ tersanitasi pada respons create (201), termasuk create terjadwal. |
| `PUT /cms/articles/:id` | Update/hapus FAQ mengikuti aturan omission/null; kepemilikan dan slug tetap. Respons sukses tetap 200. |
| `POST /cms/article-drafts` | Simpan `payload.faq` yang boleh belum lengkap; respons tetap 201. |
| `GET /cms/article-drafts/:id` | Kembalikan `payload.faq` tanpa menghilangkan urutan atau niat null. |
| `PUT /cms/article-drafts/:id` | Simpan FAQ dengan `version`, termasuk omission-preserve dan null-delete intent. |
| `POST /cms/articles/:id/draft` | Salin FAQ ke draft revisi tanpa mengubah artikel live. |
| `POST /cms/article-drafts/:id/publish` | Sanitasi/validasi FAQ, tulis artikel, hapus draft atomik; respons 200 memuat FAQ tersanitasi. |
| `GET /articles/:slug` | Tambah `faq` objek/null hanya pada artikel yang sudah terbit. |
| Endpoint delete artikel/draft | Lifecycle FAQ mengikuti record induk; kode status existing tetap. |

`GET /articles`, `/article-homepage`, `/cms/articles`, dan ringkasan
`GET /cms/article-drafts` tetap ringkas tanpa FAQ/HTML jawaban. Jangan menambah
FAQ pada `articleCardSelect`, query gabungan kartu CMS, atau statistik. Filter,
sorting, dan pencarian existing tetap; isi FAQ belum menjadi field pencarian.

FAQ terjadwal mengikuti `publishedAt <= sekarang` yang sama dengan artikel.
Sebelum waktu tayang, detail publik tetap 404; jangan menyediakan pembacaan FAQ
publik yang dapat melewati filter tersebut. Semua endpoint CMS tetap memerlukan
`CMS_ACCESS`, dan pengelolaan artikel/draft tetap milik penulis login.

### Error dan OpenAPI

Gunakan envelope existing dengan `request_id` dan `error`; service memakai
`fieldValidationException()`. Error nested harus menunjuk field yang dapat
dipetakan CMS, contohnya:

```json
{
  "request_id": "example-request-id",
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Payload Validation Failed",
    "fields": {
      "faq.items.0.answerHtml": ["UNSUPPORTED_HTML"],
      "faq.items.1.question": ["REQUIRED"]
    }
  }
}
```

Ratakan `ValidationError.children` menjadi dotted path pada adapter existing
secara kecil dan terarah; pertahankan nama field/kode error non-nested. Jangan
membuat envelope atau hierarchy exception baru. Jika diperlukan, tambahkan
mapping constraint array/nested yang benar-benar dipakai; jangan menghasilkan
`fields.faq: []` ketika nested validation gagal. Sanitizer memakai path item
yang sama dengan DTO; gunakan `REQUIRED` atau `UNSUPPORTED_HTML` sesuai penyebab.

OpenAPI harus mendokumentasikan input publish, input draft yang lebih longgar,
nullable response, aturan omission-preserve, batas field, allowed HTML/link, dan
contoh error nested. Jangan hanya menambahkan property pada TypeScript tanpa
runtime validation dan schema Swagger.

Periksa juga opsi validasi di `validateDraftPayload()`: nested field tak dikenal
pada publish draft harus ditolak seperti direct publish, bukan terhapus diam-diam
oleh `whitelist`. Uji kedua jalur; pertahankan kompatibilitas field existing.

## Urutan implementasi API

- [x] Baca konteks wajib, periksa kode terbaru dan staged/unstaged diff.
- [x] Tambah nullable JSONB FAQ serta migration baru; generate Prisma Client.
- [x] Tambah nested DTO FAQ publish/draft serta dokumentasi response FAQ.
- [x] Tambah normalisasi/sanitasi FAQ dan error nested tanpa mengubah kontrak
  HTML body atau error field existing.
- [x] Hubungkan create/update/detail mapper; terapkan omission-preserve pada
  update artikel dan simpan FAQ dalam transaksi existing.
- [x] Tambahkan `faq` ke allowlist payload draft, snapshot revisi, serta jalur
  save/read/publish; pertahankan null dan version/revision guard.
- [x] Periksa respons list/statistik tetap ringkas serta jadwal tetap tersembunyi.
- [x] Tambah/jalankan pengujian berikut, lalu perbarui README API dan kontrak
  aktif pada [plan API artikel](01-api-plan.md) sesuai hasil sebenarnya.
- [x] Catat hasil migration/test, keterbatasan, dan handoff CMS. Centang hanya
  pekerjaan yang implementasi dan verifikasinya sudah selesai.

## Pengujian dan verifikasi wajib

Gunakan integration/API tests Nest + Vitest + Supertest, database terpisah
berakhiran `_test`, dan fake object storage. Extend suite existing
[create CMS](../../apps/api/test/cms-articles.e2e-spec.ts),
[public read](../../apps/api/test/public-articles.e2e-spec.ts), dan
[management](../../apps/api/test/article-management.e2e-spec.ts), atau tambah
suite `.e2e-spec.ts` khusus FAQ jika skenarionya lebih mudah dibaca. Jangan
memanggil database/Spaces production dan jangan mengganti semua service internal
dengan mock yang hanya membuktikan urutan pemanggilan.

| Area | Skenario yang harus dibuktikan melalui HTTP dan efek database |
| --- | --- |
| Kompatibilitas | Create tanpa FAQ dan artikel hasil migration mengembalikan null. PUT artikel dari klien lama tanpa FAQ mempertahankan FAQ existing. |
| Konten per artikel | Dua artikel menyimpan FAQ berbeda; multi-item, urutan, karakter Indonesia/Unicode, bold/italic/daftar, link internal dan HTTP(S) bertahan pada public read. |
| Update/hapus | Replace FAQ mengganti urutan/isi; null menghapus; field artikel lain tetap benar; revision/updatedAt berubah dan revisi basi ditolak. |
| Validasi nested | Tipe FAQ/item salah, field tak dikenal, item kosong, pertanyaan/pengantar whitespace, jawaban tanpa teks, dan batas jumlah/panjang menghasilkan 400 dengan field path yang sesuai. |
| Sanitasi/link | Tolak script/event/style, heading/gambar/tabel, protocol berbahaya, protocol-relative, backslash/kontrol, serta entity-obfuscated URL. Verifikasi target/rel hasil tersimpan dan HTML yang dikembalikan. |
| Draft | Simpan/buka FAQ belum lengkap; update tanpa FAQ mempertahankan payload lama; null tetap tersimpan; publish FAQ invalid gagal dan draft tidak hilang. |
| Revisi | Snapshot FAQ sama dengan live saat draft dibuat; edit draft belum mengubah live; publish valid mengganti/menghapus FAQ atomik. Konflik version/base revision tetap menjaga draft dan live. |
| Draft legacy | Draft tanpa field FAQ tetap bekerja; publish revisi tanpa FAQ mempertahankan FAQ live. Guard draft legacy tanpa base revision tetap berlaku. |
| Jadwal | Direct create dan publish draft baru dengan FAQ tetap 404 sebelum waktunya, lalu detail menampilkan FAQ setelah waktunya tanpa worker baru. |
| Akses | Tanpa token 401, tanpa CMS permission 403, artikel/draft penulis lain tetap tidak bisa dimutasi, dan draft mentah tidak bocor ke endpoint publik. |
| Respons ringan | Kartu publik/homepage/CMS dan ringkasan draft tidak membawa FAQ atau HTML jawaban; filter/pagination/statistik existing tetap benar. |
| OpenAPI/error bersama | Schema nested dan nullable tepat; seluruh error field non-nested existing tetap kompatibel sesudah adapter nested diubah. |
| Batas request | FAQ dan body artikel tunduk pada ukuran JSON total existing; pelanggaran batas field 400, pelanggaran total request 413, tanpa perubahan parsial database. |

Jalankan dari root repository sesuai backend guidelines:

```sh
pnpm --filter api db:validate
pnpm --filter api test:e2e
pnpm --filter api lint
pnpm --filter api build
pnpm --filter api exec tsc --noEmit -p tsconfig.json
git diff --check
```

Terapkan committed migrations ke database test terlebih dahulu menggunakan
konfigurasi test yang diperiksa, bukan DATABASE_URL production. Bila adapter
validasi bersama diubah, **seluruh suite API** wajib dijalankan, termasuk auth
dan fitur lain. Tes fokus boleh digunakan selama pengembangan; hasil fokus
tidak menggantikan full suite untuk perubahan runtime bersama. Laporkan command
yang benar-benar dijalankan, hasilnya, serta hambatan tooling/database.

Untuk pekerjaan yang hanya menulis/mengubah dokumen rencana ini, cukup periksa
tautan, konsistensi instruksi/command, dan `git diff --check`; tidak perlu
menjalankan migration, build, atau tes aplikasi.

## Handoff setelah API siap

### Bukti lokal — 3 Desember 2026

- Migration `20261203120000_article_faq` hanya menambah nullable JSONB. Pada
  PostgreSQL 17 lokal, fixture artikel dan draft dibuat sebelum migration.
  Sesudah migration, FAQ artikel itu SQL NULL; revisi, isi, versi dan payload
  draft tidak berubah. Detail HTTP artikel lama 200 dengan `faq: null`.
- Semua 9 migration juga berhasil diterapkan di database `_test` terpisah yang
  bersih. `pnpm --filter api test:e2e --no-file-parallelism` lulus: **112 tes,
  7 suite**, dengan fake object storage. Run paralel awal mengalami dua timeout
  auth dan satu perbandingan homepage ketika suite lain menulis artikel di DB
  yang sama. Konfigurasi runner repository tidak diubah.
- `db:generate`, `db:validate`, lint, build, type-check (termasuk tes), dan
  `git diff --check` lulus. Startup API hasil build, readiness, detail legacy,
  dan `/docs-json` diverifikasi lokal. Tidak ada deployment atau migration pada
  staging/production.

### Integrasi CMS berikutnya

Gunakan [contoh payload dan error](../../apps/api/README.md#faq-per-artikel)
dan skema di `/docs-json`. Petakan error seperti `faq.items.0.answerHtml` ke
indeks item saat submit. Kirim `null` untuk mematikan section; omission pada
PUT hanya untuk mempertahankan state yang sudah tersimpan. Jangan render HTML
draft mentah. Editor perlu menghitung batas input, bukan panjang HTML keluaran
setelah API menambahkan atribut link.

Agent API menyerahkan OpenAPI, contoh request/response null/aktif, contoh error
nested, kebijakan sanitasi/link, aturan omission/null, dan bukti pengujian.
Tidak boleh menyebut fitur sudah live hanya berdasarkan build/test lokal.

Rencana **CMS** berikutnya harus mencakup form pengantar FAQ, list pertanyaan
dinamis dengan tambah/hapus/ubah urutan, editor jawaban ringkas, error per item,
preview aman, dirty state, serta round-trip create/edit/draft/publish/jadwal.
Menghapus section mengirim `faq: null`; menyimpan form yang mengenal FAQ harus
mengirim state FAQ secara eksplisit. Sesuaikan tipe, service, dan BFF yang
benar-benar perlu; pertahankan sesi, refresh, same-origin, dan batas JSON.

Rencana **web** berikutnya harus mencakup detail API FAQ/null, penggunaan pola
accordion existing dengan jawaban HTML tersanitasi, SSR, link yang dapat
diakses keyboard, section kosong yang tidak dirender, serta seluruh viewport
wajib dalam responsive guidelines. Pertahankan FAQ halaman layanan existing.
Penempatan section dan pengantar mengikuti rencana desain web berikutnya;
gambar desktop saja tidak membuktikan hasil mobile/desktop sudah tervalidasi.
Jika menambah `FAQPage` JSON-LD, isinya harus berasal dari FAQ yang benar-benar
tampil; jangan menjanjikan rich result Google atau mengubah schema artikel
existing tanpa evaluasi pada fase web.

Urutan penerimaan: **API + migration + tes → rencana/implementasi CMS →
rencana/implementasi web → verifikasi end-to-end staging → promosi PR oleh
pengguna**. Cek kompatibilitas klien lama selama peralihan. Migration additive
memungkinkan aplikasi lama mengabaikan kolom baru; rollback aplikasi tidak boleh
menjatuhkan kolom atau menghapus FAQ yang telah dibuat.

**API selesai** ketika FAQ per artikel tersimpan, tervalidasi, tersanitasi,
terbaca pada detail publik sesuai jadwal, ikut seluruh lifecycle draft/revisi,
dan seluruh verifikasi yang diwajibkan lulus. Ini belum menandakan form CMS,
section web, maupun penerimaan deployment sudah selesai.
