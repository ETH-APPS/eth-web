# Plan CMS glosarium

**Revisi 8 Desember 2026: CMS nullable diimplementasikan dan diuji lokal,
menunggu review sebelum tahap web.** Lihat [handoff nullable](#handoff-cms-nullable-8-desember-2026)
dan [handoff API](01-api-plan.md#handoff-api-nullable-8-desember-2026).
[Handoff 7 Desember](#hasil-implementasi-dan-handoff-cms) tetap sebagai riwayat
CMS versi artikel wajib, bukan bukti dukungan null.
Baca [overview](00-overview.md), [AGENTS.md](../../AGENTS.md),
[README CMS](../../apps/cms/README.md), [fase CMS](../cms/00-phases.md),
[frontend CMS](../cms/01-frontend-plan.md),
[arsitektur frontend](../frontend-architecture.md), dan
[responsive guidelines](../responsive-guidelines.md). Periksa source terbaru,
`git status`, staged/unstaged diff, serta perubahan agent lain sebelum mengedit.
Pertahankan shell dan pola visual CMS existing; referensi gambar pengguna adalah
UI web glosarium, bukan rancangan form CMS.

## Alur editor

Sesuaikan menu **Glosarium** pada kelompok Konten dan halaman `/glossary`
existing. Pertahankan daftar, pencarian, pagination, dialog, dan aksi **Tambah**,
**Ubah**, serta **Hapus**; jangan membuat halaman/editor baru untuk placeholder.
Pada kolom tujuan, tampilkan judul/slug bila ada artikel, atau label
**Belum ada artikel** bila `article: null`. Keadaan ini valid, bukan error.

Form hanya berisi:

1. **Keyword/istilah**: input teks 1–180 karakter, contoh `CBM` atau `Sea Freight`.
   Ini label yang tampil di web; bukan judul artikel yang disalin otomatis.
2. **Artikel tujuan (opsional)**: pencarian/pemilihan paling banyak satu artikel
   **terbit**. Tampilkan judul dan slug bila dipilih. Bantuannya menjelaskan
   bahwa keyword boleh disimpan dahulu dan artikel ditambahkan kemudian.
   Simpan UUID atau null pada articleId, bukan title/slug/URL dari input bebas.

Artikel tidak dipilih secara otomatis pada create. Tombol **Simpan keyword**
tetap dapat digunakan bila keyword valid dan tidak ada artikel, termasuk ketika
daftar artikel kosong atau pemilih sedang gagal dimuat. Gagal memuat picker
tidak boleh menghapus pilihan existing atau dianggap perintah melepas tujuan.
Saat edit, tampilkan **Lepas artikel** bila tujuan ada. Aksi itu hanya mengubah
state lokal; setelah Simpan berhasil, articleId menjadi null dan keyword tetap
tersimpan. Batal tidak memutus relasi server. Editor boleh memilih tujuan baru
setelah melepasnya, tanpa membuat keyword duplikat.

Reuse BFF publik [GET `/api/articles`](../../apps/cms/server/api/articles/index.get.ts)
untuk pemilih artikel: `q`, `page`, dan `limit` sudah diteruskan ke public
`GET /articles`. Pencarian backend existing mencakup judul/tag; tampilkan
pagination agar artikel di luar halaman pertama tetap dapat dipilih. Artikel
draft/terjadwal tidak tersedia di endpoint ini, sesuai kontrak glosarium.
Jangan mengambil daftar milik satu penulis dari `GET /cms/articles` sebagai
pilihan global, karena entri glosarium berlaku untuk artikel terbit semua
penulis. Saat edit, gunakan `article` dari item daftar entri: pertahankan tujuan
bila object walau hasil pencarian berbeda, dan tampilkan keadaan tanpa tujuan
bila null. Tidak perlu endpoint detail baru. Jangan mengakses `.article.title`,
`.slug`, atau `.id` tanpa menangani null pada daftar, form, dan konfirmasi.

Satu artikel boleh dipilih oleh banyak keyword. Form menampilkan error duplikat
keyword, referensi tidak valid, dan artikel yang belum terbit tanpa menghapus
input atau pilihan. Pada hapus, konfirmasi berisi keyword; jika ada artikel,
tambahkan judul tujuan, dan jika null jelaskan keyword belum ditautkan.
Setelah sukses, daftar/refetch memakai data server terbaru;
tidak menampilkan sukses sebelum respons mutasi diterima. Hindari retry mutasi
otomatis atau submit ganda.

## Integrasi HTTP dan state

Gunakan kontrak nullable dari [plan API](01-api-plan.md#omission-dan-null-pada-input).
Untuk CMS, kirim `{ keyword, articleId: selected?.id ?? null }` saat create
dan replacement PUT. Jangan menghilangkan articleId pada PUT, mengubah null
menjadi string kosong, atau menghapus null melalui conditional spread/serializer.
POST BE juga menerima keyword saja, tetapi CMS boleh mengirim null eksplisit
agar niat editor jelas. Field keyword tetap wajib; artikel yang dipilih tetap
harus sudah terbit. Null bukan bypass validasi UUID untuk nilai non-null.

Browser hanya memanggil same-origin `/api` pada CMS. Pertahankan route BFF eksplisit
untuk `GET/POST /api/cms/glossary` dan `PUT/DELETE /api/cms/glossary/:id`;
jangan memperluas proxy dinamis kategori/tag menjadi open proxy. Gunakan
`cmsAccessToken()`, pemeriksaan same-origin pada mutasi, `Cache-Control: no-store`,
dan penerusan status, `request_id`, `error.code`, serta `fields` seperti BFF
CMS existing. Token tetap berada di secure session server. BFF tidak menyalin
aturan unik/terbit dari API; pemeriksaan UI hanya membantu editor.

Sesuaikan shared types menjadi `article: GlossaryArticle | null` pada respons
serta `articleId: string | null` pada payload form CMS. Gunakan fungsi Axios di
`app/services/api` dan query/mutation Vue Query glosarium existing.
Form lokal memakai state Vue biasa. Setelah create/update/delete, invalidasi
daftar CMS; bila artikel target berubah judul, refetch daftar menampilkan judul
terbaru dari relasi. Jangan menaruh salinan glosarium di Pinia atau konstanta
statis. `CMS_ACCESS` yang sama dengan pengelolaan konten existing berlaku;
tidak ada permission/role baru. Pengelolaan entri bersifat bersama, tidak
dibatasi author artikel.

Tetap tampilkan seluruh entri pada daftar CMS, termasuk tanpa artikel;
pencarian judul hanya cocok untuk entri bertujuan, sedangkan pencarian keyword
juga menemukan placeholder. Tidak perlu filter/status publish baru. Pesan
`ARTICLE_USED_BY_GLOSSARY` pada hapus artikel harus menawarkan **lepas artikel,
pindahkan tujuan, atau hapus keyword**; jangan mewajibkan penghapusan keyword
ketika editor ingin mempertahankannya sebagai placeholder.

## State dan UI yang harus ditangani

- Loading awal, daftar kosong, pencarian tanpa hasil, gagal memuat, dan retry
  harus jelas. Ketika belum ada artikel terbit, pemilih menjelaskan bahwa
  keyword boleh disimpan dahulu dan artikel dapat ditambahkan setelah terbit.
  Keadaan daftar glosarium kosong berbeda dari entri dengan article null.
- Saat menunggu save/delete, disable aksi terkait dan pertahankan input.
  Respons 409 duplikat menempel pada field keyword; 400 `articleId` pada
  pemilih; 401/403 mengikuti alur sesi/izin CMS existing.
- Saat entri yang diedit telah dihapus pada tab lain, tampilkan 404 dan muat
  ulang daftar tanpa membuat entri pengganti diam-diam. Error jaringan tetap
  mempertahankan form untuk dicoba ulang.
- Tautan pratinjau artikel boleh membuka `/artikel/{slug}` pada web environment
  yang sesuai; jangan anggap artikel di production hanya karena CMS lokal/staging
  berhasil menyimpan entri. Tanpa artikel, tidak ada tautan pratinjau palsu.
- Gunakan label yang eksplisit, focus terlihat, keyboard navigation, dan target
  sentuh yang layak. Desktop CMS existing menjadi baseline; tablet hanya
  menjembatani mobile dan desktop.

## Verifikasi dan handoff agent CMS

1. Uji BFF dengan API simulasi terisolasi: respons null/object, POST/PUT null,
   GET/POST/PUT/DELETE, sesi 401/403,
   origin asing, field error, 409 duplikat, 404 edit lama, dan upstream gagal.
   Tidak memakai data production. Tambah tes pada runner CMS existing bila
   skenarionya bermakna; tes proxy saja belum membuktikan wiring form.
2. Uji browser: simpan hanya keyword, reload dan edit tanpa artikel; pasang
   artikel kemudian; lepas kembali tanpa menghapus keyword; batalkan pelepasan
   dan pastikan tujuan server tetap ada. Cari artikel lintas halaman, buat dua
   keyword untuk artikel yang sama, edit keyword/tujuan, hapus, serta empty/error/disabled
   state. Periksa navigasi keyboard dan tidak ada request ganda.
3. Periksa viewport 320, 390, 768, 1023, 1024, 1280, 1440 px dan laptop
   pendek. Uji overflow dan ambil screenshot 390/1440. Jika frame Figma 390
   dan 1440 tersedia, bandingkan; bila hanya gambar referensi web yang tersedia,
   laporkan batas verifikasi visual.
4. Jalankan `pnpm --filter cms typecheck`, `pnpm --filter cms build`, tes CMS
   terkait (termasuk `pnpm --filter cms test:auth` jika proxy/sesi tersentuh),
   dan `git diff --check`. Periksa area artikel/kategori yang berbagi BFF/cache.
5. Perbarui README CMS setelah fitur nyata tersedia. **Kirim laporan handoff**
   kepada agent pemeriksa sesuai [format wajib](00-overview.md#format-laporan-wajib-dari-setiap-agent-pelaksana):
   file, route, skenario browser, bukti viewport, hasil command, serta gap
   integrasi dengan API/database nyata.

Agent pemeriksa mencocokkan perilaku form dengan kontrak API, memeriksa diff,
hasil tes/proxy, dan bukti browser sebelum menyerahkan pekerjaan ke agent web.

## Penerimaan revisi artikel opsional

- Buat keyword ketika belum ada artikel terbit, picker loading, atau picker
  gagal: tidak memblokir simpan tanpa tujuan. Tidak ada field articleId palsu.
- Data campuran dan seluruhnya null pada daftar/form/dialog hapus tidak crash;
  pencarian/pagination tetap mencakup entri null dan labelnya jelas.
- PUT selalu mengirim articleId. Null melepas tujuan; tidak dikirim berarti
  error 400 sesuai API. Uji field error, duplikat, missing 404, dan sesi habis
  dengan input/niat melepas yang tetap terjaga.
- Null → artikel → null bertahan setelah reload; kata kunci/ID tidak berganti,
  tidak membuat artikel/draft/media baru, serta tidak memengaruhi konten live.
- Setelah semua rujukan dilepas, delete artikel berhasil, sedangkan keyword
  tetap ada. Selama satu rujukan aktif, pesan 409 tetap menjelaskan tindak lanjut.
- Jalankan smoke CMS → NestJS/PostgreSQL lokal/test dengan migration nullable,
  selain fixture browser. Bukti versi artikel wajib tidak menggantikan tes ini.

Catat hasil revisi baru secara terpisah dari riwayat 7 Desember. Rilis harus
memakai API dan CMS yang memahami null sebelum editor membuat placeholder;
ikuti [urutan kompatibilitas](01-api-plan.md#kompatibilitas-rilis-dan-rollback).
Tidak ada deployment pada tahap ini.

## Handoff CMS nullable 8 Desember 2026

**Untuk review sebelum tahap web.** Branch `dev`, HEAD
`49c133c8671b14eeb7f78ad221ff88c5e7fdb0e7`. Perubahan CMS dan handoff ini
unstaged. Seluruh patch API, migration, dan dokumentasi yang sudah di index
dipertahankan identik. Tidak ada commit, push, deploy, atau perubahan web/API.

- `apps/cms/shared/types/glossary.ts`: respons `GlossaryArticle | null`, payload
  `articleId: string | null`.
- `apps/cms/app/components/CmsGlossaryForm.vue` dan `app/pages/glossary.vue`:
  label opsional, state tanpa tujuan, detach lokal, tampilan/konfirmasi null,
  serta reset dialog saat ditutup agar membuka ulang tidak membawa isian edit
  yang dibatalkan. Picker, submit pencarian, pagination, guard
  submit, dan refetch existing dipertahankan; tombol simpan tidak bergantung
  pada hasil picker. Perbaikan typo guard pagination juga lolos typecheck.
- `apps/cms/app/utils/api-error.ts`: pesan 409 menawarkan lepas artikel,
  pindahkan tujuan, atau hapus keyword.
- `apps/cms/test/glossary-{fixture,browser,integration}.mjs`,
  `test/glossary.test.mjs`, dan README CMS: fixture browser/HTTP nullable,
  smoke HTTP dengan upstream nyata, serta cara mengulang. Route dan helper
  BFF bersesi tidak diubah.

### Kontrak aktual

`POST /api/cms/glossary` mengirim `{"keyword":"CBM","articleId":null}`
dan mendapat 201. `PUT /api/cms/glossary/:id` mengirim kedua field yang sama
untuk detach atau UUID artikel terbit untuk attach, lalu mendapat 200.
Respons mutasi berbentuk `{request_id,data}`; contoh item `data`:

```json
{"id":"2f015b3e-e733-45c5-85b7-812509b80709","keyword":"CBM","letter":"C","article":null}
```

Saat attach, `article` berisi `{ id, slug, title }` dan ID keyword tetap sama.
GET mengembalikan `data.items` dan `data.pagination`; daftar kosong punya
`items: []`, `total: 0`, `totalPages: 0`. DELETE sukses 204 tanpa body.
BFF mempertahankan `no-store`, status upstream, dan envelope error (termasuk
`request_id`, `error.code`, `fields` di dalam `data` pada respons error BFF).
PUT tanpa `articleId` tetap 400 `fields.articleId: ["REQUIRED"]` dan tidak
digunakan form. Tidak ditemukan gap kontrak pada smoke nyata.

### Bukti verifikasi lokal

| Command dari root | Hasil |
| --- | --- |
| `pnpm --filter cms typecheck`, `pnpm --filter cms build` | Lulus. |
| `pnpm --filter cms test:glossary` | 4/4: null/object, POST/PUT null, omission PUT, sesi/origin/no-store, envelope dan error, picker publik terpisah. |
| `pnpm --filter cms test:auth`, `pnpm --filter cms test:rmb-rate` | 17/17 dan 6/6. |
| `CHROME_BIN=<path> node apps/cms/test/glossary-browser.mjs` | Lulus di Chrome headless. |
| `CHROME_BIN=<path> node apps/cms/test/article-revision-browser.mjs` | Lulus. |
| `pnpm --filter api db:migrate:deploy`, `pnpm --filter api exec prisma migrate status`, `pnpm --filter api build` dengan env tes | Lulus; 12 migration, termasuk `20261208120000_glossary_optional_article`. |
| `node --env-file=<env-tes> apps/cms/test/glossary-integration.mjs` | Lulus, HTTP CMS BFF → NestJS → PostgreSQL 18.4 lokal. |
| `git diff --check`, `git diff --cached --check` | Lulus. |

Browser fixture membuktikan create saat picker kosong/loading/gagal, daftar
campuran dan seluruhnya null, attach/detach serta persistensi ID setelah reload,
batal detach, pilihan tetap ada saat picker gagal, dan retry detach saat jaringan
gagal. Juga diuji 400, 409 duplikat, 404, 401/403, pencarian, pagination picker
lintas penulis (halaman ke-2 hanya satu request saat loading), dua keyword untuk
satu artikel, hapus, keyboard/fokus, serta submit ganda dan toast setelah sukses.

Matriks Chrome: `320×800`, `390×844`, `768×900`, `1023×900`, `1024×900`,
`1280×900`, `1440×900`, dan `1280×540`. Tidak ada horizontal overflow pada
daftar, picker/form, atau dialog hapus, termasuk teks panjang. Aksi simpan bisa
dijangkau pada laptop pendek; navbar berganti di 1024px. Screenshot lokal:

- `/tmp/cms-glossary-nullable/baseline/glossary{,-editor}-1440.png` sebelum perubahan.
- `/tmp/cms-glossary-nullable/after/glossary{,-editor}-{390,1440}.png` setelah revisi.
- `/tmp/cms-glossary-nullable/after-comparable/glossary{,-editor}-1440.png` dengan
  data yang sama dengan baseline. PNG daftar identik; form berubah hanya untuk
  label/bantuan opsional dan aksi lepas. Tidak ada frame Figma CMS untuk pembandingan.

Smoke HTTP nyata login melalui CMS, mengambil artikel milik penulis lain dari
halaman kedua picker publik, membuat dua keyword (null/object), lalu attach
keyword pertama ke target yang sama. Delete oleh pemilik artikel mendapat 409
ketika ada dua rujukan maupun satu. Setelah detach terakhir, delete mendapat 204;
kedua keyword masih ada dengan ID semula dan `article: null` pada daftar CMS
serta `GET /glossary` API. Keduanya lalu dihapus untuk mengecek 204/list kosong.
Database `eth_cms_glossary_nullable_test`, env privat, dan proses tes dibersihkan;
storage fake dan scheduler/provider nyata nonaktif. Ulangi dengan perintah
di [README CMS](../../apps/cms/README.md#glosarium), memakai database baru.

**Batas:** browser memakai fixture; smoke nyata memakai HTTP BFF, bukan Chrome
yang diarahkan ke API nyata. Belum ada bukti lintas browser, staging, atau
deployment. Jangan anggap API/CMS lama aman membaca row null atau melakukan
rollback yang menghapus keyword, membuat artikel rekaan, atau memulihkan NOT NULL.
Berhenti untuk review; web dan sitemap belum dikerjakan.

## Hasil implementasi dan handoff CMS

**Riwayat versi artikel wajib, 7 Desember 2026.** Hasil berikut bukan bukti
dukungan null. Rencana penyesuaian 8 Desember di atas menjadi kontrak target
baru; jangan mengikuti larangan artikel kosong pada fixture/UI versi lama.

**Untuk pemeriksa:** HEAD `dev` tetap `b851d338218c958de0f68f1fddbf9aa85a96432a`.
Perubahan CMS ini tidak di-stage atau di-commit. Perubahan backend dan dokumen
yang sudah di index tetap utuh; pembaruan plan ini hanya pada working tree.
Tidak ada perubahan backend, web publik, push, atau deployment.

### File dan kontrak

- `apps/cms/app/pages/glossary.vue`, `app/components/CmsGlossaryForm.vue`,
  `app/constants/navigation.ts`, `app/components/CmsNavigation.vue`: menu Konten,
  daftar dengan pencarian dan pagination, dialog tambah/ubah/pilih artikel dan
  konfirmasi hapus. Form edit memakai item daftar, tanpa GET detail tambahan.
- `apps/cms/shared/types/glossary.ts`, `app/services/api/glossary.ts`,
  `app/services/api/articles.ts`, `app/composables/useGlossary.ts`: kontrak,
  Axios, dan cache Vue Query. Mutasi mengirim hanya `{ keyword, articleId }`,
  tidak diulang otomatis, dan menginvalidasi daftar setelah sukses. Pemilih
  memakai `/api/articles?q=…&page=…&limit=6`, bukan daftar privat satu penulis.
- `apps/cms/server/api/cms/glossary.{get,post}.ts`,
  `server/api/cms/glossary/[id].{put,delete}.ts`, `server/utils/glossary.ts`:
  route eksplisit menuju `/cms/glossary` dan `/cms/glossary/:id`; token dari
  `cmsAccessToken()`, same-origin pada mutasi, dan `Cache-Control: no-store`.
  Respons sukses mempertahankan `{ request_id, data }`; daftar kosong berisi
  `items: []` dan `pagination.total: 0`, create 201, update 200, delete 204
  tanpa body. Status dan envelope error upstream tetap tersedia, termasuk
  field `articleId`, konflik keyword 409, dan edit kedaluwarsa 404. BFF menangani
  404 upstream secara lokal agar Nitro tidak mengganti `no-store` dengan
  `no-cache`.
- `apps/cms/app/utils/api-error.ts`, `app/pages/articles/index.vue`,
  `app/components/CmsArticleForm.vue`: pesan `ARTICLE_USED_BY_GLOSSARY` meminta
  editor memindahkan atau menghapus keyword dahulu. Tidak ada perubahan untuk
  kontrak hapus draft atau alur penerbitan.
- `apps/cms/test/glossary-fixture.mjs`, `test/glossary.test.mjs`,
  `test/glossary-browser.mjs`, `package.json`, `README.md`: fixture loopback,
  regresi HTTP/browser, perintah dan panduan operator.

### Bukti verifikasi

| Command dari root | Hasil |
| --- | --- |
| `pnpm --filter cms typecheck` | Lulus. |
| `pnpm --filter cms build` | Lulus. |
| `pnpm --filter cms test:glossary` | 4/4; CRUD BFF, sesi 401/403, origin asing, field error, 409, 404, upstream 503/502, dan isolasi route artikel/kategori. |
| `pnpm --filter cms test:auth` | 17/17. |
| `pnpm --filter cms test:rmb-rate` | 6/6. |
| `CHROME_BIN=<path> node apps/cms/test/glossary-browser.mjs` | Lulus dalam Chrome headless dengan fixture terisolasi. |
| `CHROME_BIN=<path> node apps/cms/test/article-revision-browser.mjs` | Lulus; tidak ada regresi snapshot/revisi/publish pada fixture artikel. |
| `git diff --check` dan `git diff --cached --check` | Lulus. |

Browser membuktikan pencarian picker hingga halaman kedua lintas penulis,
dua keyword ke satu artikel, perubahan keyword/tujuan, pencarian daftar,
hapus, perpindahan dari halaman terakhir yang kosong, dan persistensi setelah
reload terhadap fixture. Juga diuji loading/empty/no results/error+retry,
validasi lokal dan 400, konflik 409, 404 akibat entri dihapus, error jaringan,
izin dicabut saat submit, pilihan dan input tetap ada saat gagal, satu request
saat submit ganda, serta toast sukses tidak muncul saat request tertahan.
Keyboard diuji pada pencarian, pemilihan, Escape, dan pengembalian fokus.
Browser juga memeriksa pesan 409 di daftar artikel dan pemuatan Kategori & Tag.

Matriks lulus: `320×800`, `390×844`, `768×900`, `1023×900`, `1024×900`,
`1280×900`, `1440×900`, dan `1280×540`. Tidak ada overflow horizontal pada
daftar, form, atau konfirmasi hapus. Aksi simpan dapat dijangkau lewat scroll
dialog di layar pendek; navigasi berganti pada 1024px. Teks panjang diuji pada
keyword dan artikel. Temuan awal pada 320px: `min-width: 320px` bawaan body
melebihi client width ketika scrollbar vertikal tampil. Perbaikan dibatasi
ke halaman Glosarium. Screenshot lokal:
`/tmp/cms-glossary-artifacts/glossary-{390,1440}.png` dan
`/tmp/cms-glossary-artifacts/glossary-editor-{390,1440}.png`.
Tidak ada frame Figma CMS, jadi ini bukan pembandingan pixel-accurate.

### Batas verifikasi dan langkah pemeriksa

Controller, DTO, service glosarium, query artikel publik, dan proteksi hapus
artikel pada source lokal cocok dengan handoff API; tidak ditemukan gap
kontrak untuk integrasi CMS. Bukti browser/HTTP di atas hanya membuktikan CMS
dan BFF dengan upstream simulasi; persistensi setelah reload bukan bukti
durabilitas PostgreSQL. Belum diuji CMS → NestJS/PostgreSQL nyata, staging,
atau lintas browser. Tes backend nyata yang dilaporkan agent API tetap terpisah.

Untuk smoke terpadu, arahkan CMS ke API lokal dengan database disposable
`*_test` yang sudah dimigrasi sesuai handoff API. Gunakan akun `CMS_ACCESS` dan
artikel uji lintas penulis. Ulangi tambah dua keyword ke satu artikel, ubah
tujuan, reload, hapus, dan 409 ketika artikel masih dirujuk. Periksa hasil
`GET /glossary` langsung pada API test tanpa mengaktifkan web publik. Jangan
gunakan production atau meneruskan ke tahap web sebelum hasil CMS diperiksa.
