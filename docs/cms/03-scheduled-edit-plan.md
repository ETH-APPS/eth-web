# Rencana CMS edit artikel terjadwal

**Disusun 3 Desember 2026. Status: diimplementasikan di worktree `dev`; belum dirilis.**
Implementasi CMS mengikuti [kontrak API](../article-cms/06-scheduled-edit-api-plan.md).

## Tujuan dan baseline sebelum implementasi

Editor dapat mengubah **isi dan tanggal/jam tayang** artikel miliknya selama
statusnya `SCHEDULED`, lalu melihat hasilnya tetap berstatus terjadwal. Setelah
jam tayang lewat, editor memakai alur edit artikel terbit yang sudah ada.

- Daftar CMS sudah menampilkan status `Terjadwal` dan waktu tayang WIB, tetapi
  menyembunyikan aksi **Ubah** untuk status itu pada kartu mobile dan tabel desktop.
- Halaman edit artikel biasa mengambil `GET /articles/:slug`. Endpoint publik
  mengembalikan 404 sebelum artikel tayang, sehingga tombol saja tidak cukup.
- Form `CmsArticleForm` mempunyai mode edit konten dan pemilih waktu untuk create
  artikel baru. Mode edit belum memuat/menyimpan perubahan jadwal.
- `useCreateArticle` mengirim PUT artikel existing, lalu memverifikasi melalui
  detail publik. Verifikasi ini tidak cocok untuk artikel yang masih terjadwal.
- Perubahan lokal lain yang belum di-commit harus diperiksa dan dipertahankan.
  Fitur pilihan waktu eksplisit pada form CMS yang sedang dikerjakan sebelumnya
  menjadi baseline, bukan alasan untuk menimpanya.

## Alur yang diimplementasikan

### Daftar dan pembukaan editor

- Tampilkan aksi **Ubah** untuk status `SCHEDULED` pada kartu mobile dan tabel
  desktop, dengan label aksesibilitas yang menyebut judul artikel. Gunakan ID
  artikel (`/articles/:id/edit?cms=1`) untuk detail privat agar tidak bergantung
  pada slug publik.
- Tambahkan proxy Nuxt CMS dan fungsi Axios untuk `GET /cms/articles/:id`.
  Proxy memakai sesi dan pemeriksaan akses existing, `no-store`, serta pola
  penerusan error yang sama dengan endpoint CMS lain.
- Halaman edit membaca detail privat untuk artikel terjadwal. Artikel terbit
  boleh tetap memakai jalur existing atau disatukan ke detail privat menurut ID;
  hasil akhirnya harus mempertahankan URL edit yang sudah dipakai dan tidak
  membuat detail terjadwal tersedia bagi pengunjung publik.
- Jika API mengembalikan 404/403 atau artikel sudah dihapus, tampilkan error
  pembukaan form dan tautan kembali ke daftar. Jangan mengisi form dari kartu
  daftar karena kartu tidak membawa `bodyHtml` dan field lengkap.

### Form dan penyimpanan

- Pada edit artikel `SCHEDULED`, isi form dari detail privat dan tampilkan
  pemilih **Tanggal dan jam tayang (WIB)** berisi jadwal saat ini. Tampilkan
  status `Terjadwal` dan waktu tayang agar editor tahu artikel belum publik.
- Perubahan konten dan jadwal dikirim sebagai satu `PUT /cms/articles/:id`
  menggunakan payload lengkap existing. Hilangkan `scheduledAt` bila waktu
  tidak diubah; kirim timestamp ISO ber-offset jika digeser. Waktu baru harus
  masih di masa depan saat konfirmasi dan tetap divalidasi ulang oleh API.
- Sebelum mengirim, tampilkan ringkasan judul, slug, dan waktu tayang final dalam
  WIB. Tombol konfirmasi menyatakan bahwa artikel **tetap terjadwal**, bukan
  langsung tayang. Pertahankan penanganan upload, FAQ, validasi, dan pencegahan
  submit ganda yang sudah ada.
- Setelah respons sukses, perbarui cache detail/daftar CMS dan baca ulang detail
  privat untuk memastikan konten serta `publishedAt`. Jangan menganggap 404
  dari detail publik sebagai kegagalan penyimpanan artikel terjadwal.
- Jika API mengembalikan 400 untuk jadwal, tampilkan error pada pemilih waktu
  tanpa menghapus perubahan form. Jika API mengembalikan 409 karena artikel
  sudah tayang, jelaskan bahwa jadwal tidak dapat digeser lagi, muat ulang
  status/detail, dan arahkan ke alur edit artikel terbit. Jangan retry PUT
  otomatis dengan jadwal yang sama.

Alur ini mengubah artikel terjadwal secara langsung ketika editor menekan
**Simpan perubahan**; tidak menambah draft revisi/autosave baru. Perubahan slug,
pembatalan jadwal, dan tombol "Terbitkan sekarang" pada artikel terjadwal tidak
termasuk tahap ini.

## Integrasi dan verifikasi CMS

- Perbarui tipe shared untuk detail privat dan `scheduledAt` opsional pada input
  update; pertahankan tipe create/draft yang sudah ada. Konsumsi kontrak API
  setelah endpoint siap, tanpa membuka API publik lebih awal.
- Uji daftar → edit → simpan → buka ulang untuk edit isi saja dan edit isi
  sekaligus jadwal. Pastikan jam WIB yang tampil setara dengan nilai ISO dari
  API dan daftar CMS berubah sesuai hasil simpan.
- Uji penolakan jadwal lampau, sesi/izin tidak berlaku, konflik update, dan
  kondisi jadwal terlewati ketika form terbuka. Perubahan yang belum terkirim
  harus tetap ada ketika validasi gagal.
- Periksa keyboard/fokus dialog, label pembaca layar, loading/error/disabled,
  dan tampilan pada 320, 390, 768, 1023, 1024, 1280, serta 1440 px. Pastikan
  tidak ada overflow horizontal atau perubahan tak terkait pada form lain.
- Jalankan type-check, build, tes CMS yang relevan, dan `git diff --check`.
  Lakukan uji browser dengan API lokal atau simulasi; jangan memakai artikel
  production sebagai data uji.

Kerjakan rutin di `dev` dan pertahankan perubahan lokal lain. Rilis ke
`staging`/`main` melalui PR dengan review, approval, dan merge oleh pengguna;
dokumen ini sendiri tidak mengubah perilaku aplikasi yang sedang berjalan.
