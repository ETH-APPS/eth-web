# Plan CMS glosarium

**Status 7 Desember 2026: CMS diimplementasikan di `dev` dan diverifikasi lokal
dengan fixture; menunggu pemeriksaan sebelum tahap web.** Lihat [handoff CMS](#hasil-implementasi-dan-handoff-cms)
dan [handoff API](01-api-plan.md#hasil-implementasi-dan-handoff-api). Instruksi
pelaksanaan berikut dipertahankan sebagai konteks. Mulai setelah agent API
menyerahkan kontrak yang telah diuji menurut [plan API](01-api-plan.md).
Baca [overview](00-overview.md), [AGENTS.md](../../AGENTS.md),
[README CMS](../../apps/cms/README.md), [fase CMS](../cms/00-phases.md),
[frontend CMS](../cms/01-frontend-plan.md),
[arsitektur frontend](../frontend-architecture.md), dan
[responsive guidelines](../responsive-guidelines.md). Periksa source terbaru,
`git status`, staged/unstaged diff, serta perubahan agent lain sebelum mengedit.
Pertahankan shell dan pola visual CMS existing; referensi gambar pengguna adalah
UI web glosarium, bukan rancangan form CMS.

## Alur editor

Tambahkan item **Glosarium** pada kelompok Konten di navigasi CMS dan halaman
`/glossary`. Halaman berisi daftar keyword, artikel tujuan (judul dan slug),
pencarian, pagination, serta aksi **Tambah**, **Ubah**, dan **Hapus**. Pilih pola
form halaman atau dialog yang paling konsisten dengan kategori/tag CMS saat
implementasi; tidak perlu dashboard atau editor rich text baru.

Form hanya berisi:

1. **Keyword/istilah**: input teks 1–180 karakter, contoh `CBM` atau `Sea Freight`.
   Ini label yang tampil di web; bukan judul artikel yang disalin otomatis.
2. **Artikel tujuan**: pencarian/pemilihan satu artikel **terbit**. Tampilkan
   judul dan slug agar pilihan dapat diperiksa. Simpan `articleId`, bukan
   title/slug/URL dari input bebas.

Reuse BFF publik [GET `/api/articles`](../../apps/cms/server/api/articles/index.get.ts)
untuk pemilih artikel: `q`, `page`, dan `limit` sudah diteruskan ke public
`GET /articles`. Pencarian backend existing mencakup judul/tag; tampilkan
pagination agar artikel di luar halaman pertama tetap dapat dipilih. Artikel
draft/terjadwal tidak tersedia di endpoint ini, sesuai kontrak glosarium.
Jangan mengambil daftar milik satu penulis dari `GET /cms/articles` sebagai
pilihan global, karena entri glosarium berlaku untuk artikel terbit semua
penulis. Saat edit, tampilkan artikel terpilih dari detail entri walau hasil
pencarian saat itu berbeda.

Satu artikel boleh dipilih oleh banyak keyword. Form menampilkan error duplikat
keyword, referensi tidak valid, dan artikel yang belum terbit tanpa menghapus
input atau pilihan. Pada hapus, tampilkan konfirmasi berisi keyword dan judul
artikel tujuan. Setelah sukses, daftar/refetch memakai data server terbaru;
tidak menampilkan sukses sebelum respons mutasi diterima. Hindari retry mutasi
otomatis atau submit ganda.

## Integrasi HTTP dan state

Browser hanya memanggil same-origin `/api` pada CMS. Tambah route BFF eksplisit
untuk `GET/POST /api/cms/glossary` dan `PUT/DELETE /api/cms/glossary/:id`;
jangan memperluas proxy dinamis kategori/tag menjadi open proxy. Gunakan
`cmsAccessToken()`, pemeriksaan same-origin pada mutasi, `Cache-Control: no-store`,
dan penerusan status, `request_id`, `error.code`, serta `fields` seperti BFF
CMS existing. Token tetap berada di secure session server. BFF tidak menyalin
aturan unik/terbit dari API; pemeriksaan UI hanya membantu editor.

Tambahkan tipe kontrak kecil pada shared types CMS, fungsi Axios di
`app/services/api`, dan query/mutation Vue Query pada composable glosarium.
Form lokal memakai state Vue biasa. Setelah create/update/delete, invalidasi
daftar CMS; bila artikel target berubah judul, refetch daftar menampilkan judul
terbaru dari relasi. Jangan menaruh salinan glosarium di Pinia atau konstanta
statis. `CMS_ACCESS` yang sama dengan pengelolaan konten existing berlaku;
tidak ada permission/role baru. Pengelolaan entri bersifat bersama, tidak
dibatasi author artikel.

## State dan UI yang harus ditangani

- Loading awal, daftar kosong, pencarian tanpa hasil, gagal memuat, dan retry
  harus jelas. Ketika belum ada artikel terbit, pemilih menjelaskan bahwa
  editor perlu menerbitkan artikel dahulu.
- Saat menunggu save/delete, disable aksi terkait dan pertahankan input.
  Respons 409 duplikat menempel pada field keyword; 400 `articleId` pada
  pemilih; 401/403 mengikuti alur sesi/izin CMS existing.
- Saat entri yang diedit telah dihapus pada tab lain, tampilkan 404 dan muat
  ulang daftar tanpa membuat entri pengganti diam-diam. Error jaringan tetap
  mempertahankan form untuk dicoba ulang.
- Tautan pratinjau artikel boleh membuka `/artikel/{slug}` pada web environment
  yang sesuai; jangan anggap artikel di production hanya karena CMS lokal/staging
  berhasil menyimpan entri.
- Gunakan label yang eksplisit, focus terlihat, keyboard navigation, dan target
  sentuh yang layak. Desktop CMS existing menjadi baseline; tablet hanya
  menjembatani mobile dan desktop.

## Verifikasi dan handoff agent CMS

1. Uji BFF dengan API simulasi terisolasi: GET/POST/PUT/DELETE, sesi 401/403,
   origin asing, field error, 409 duplikat, 404 edit lama, dan upstream gagal.
   Tidak memakai data production. Tambah tes pada runner CMS existing bila
   skenarionya bermakna; tes proxy saja belum membuktikan wiring form.
2. Uji browser: cari artikel lintas halaman, buat dua keyword untuk artikel
   yang sama, edit keyword/tujuan, hapus, reload, serta empty/error/disabled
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

## Hasil implementasi dan handoff CMS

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
