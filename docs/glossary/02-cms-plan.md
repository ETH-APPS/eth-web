# Plan CMS glosarium

**Status: rencana, belum diimplementasikan.** Mulai setelah agent API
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
