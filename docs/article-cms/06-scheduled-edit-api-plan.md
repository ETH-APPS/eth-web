# Rencana API edit artikel terjadwal

**Disusun 3 Desember 2026. Status: diimplementasikan di worktree `dev`; belum dirilis.**
Rencana consumer CMS ada di [dokumen CMS](../cms/03-scheduled-edit-plan.md).
Kontrak yang sudah aktif tetap mengikuti [README API](../../apps/api/README.md#manajemen-artikel-dan-draft)
dan OpenAPI `/docs-json`.

## Tujuan dan baseline sebelum implementasi

Penulis dapat memperbaiki isi dan menggeser tanggal/jam tayang artikel miliknya
selama artikel masih berstatus `SCHEDULED`. Publik tetap tidak dapat membacanya
sebelum `publishedAt`.

- `PUT /cms/articles/:id` saat ini menerima payload artikel lengkap dan dapat
  memperbarui isi artikel terjadwal. Service tidak mengubah `publishedAt` pada
  operasi tersebut. Endpoint ini hanya menerima artikel milik penulis yang login;
  slug tidak dapat diubah.
- `GET /cms/articles` menampilkan kartu dan status `SCHEDULED`, tetapi tidak
  membawa `bodyHtml` serta field lengkap untuk editor.
- `GET /articles/:slug` hanya menampilkan artikel yang sudah tayang; sebelum
  `publishedAt`, hasilnya 404. Tidak ada `GET /cms/articles/:id` untuk membaca
  detail milik penulis sebelum tayang.
- `scheduledAt` hanya diterima saat membuat artikel atau menerbitkan draft baru.
  DTO `PUT /cms/articles/:id` menolak field ini. Draft revisi juga tidak dapat
  dijadwalkan ulang.

Jadi API **sebagian mendukung edit konten**, tetapi belum menyediakan alur lengkap
untuk edit artikel terjadwal dari CMS. Jangan membuka detail terjadwal melalui
endpoint publik atau mengubah aturan visibilitas publik.

## Kontrak yang diimplementasikan

### Baca detail privat

Tambahkan `GET /cms/articles/:id` dengan `@CmsAccess()` dan UUID `id`. Hanya
penulis artikel yang dapat membacanya; artikel tidak ada atau milik orang lain
menghasilkan 404. Respons memakai envelope API existing dan membawa seluruh
field editor yang setara dengan detail artikel publik, termasuk `bodyHtml`,
`faq`, media, taksonomi, `publishedAt`, serta `updatedAt`. Tambahkan `status`
bernilai `SCHEDULED` atau `PUBLISHED`, dihitung dari `publishedAt` pada saat baca.
Dokumentasikan DTO respons ini di OpenAPI. Endpoint boleh membaca artikel yang
sudah tayang agar CMS memiliki satu sumber detail privat menurut ID.

### Ubah isi dan jadwal

Perluas `PUT /cms/articles/:id` tanpa mengganti path atau bentuk payload artikel
lengkap. Tambahkan `scheduledAt?: string` dengan format timestamp ISO 8601,
detik dan offset eksplisit, sama seperti create. Contoh:

```json
{
  "title": "Judul yang diperbaiki",
  "slug": "slug-yang-sudah-ada",
  "metaDescription": "Deskripsi artikel",
  "coverMediaId": "<uuid-cover-milik-penulis>",
  "coverImageAlt": "Deskripsi gambar",
  "bodyHtml": "<p>Isi artikel yang diperbaiki.</p>",
  "keyPoints": ["Poin utama"],
  "categoryId": "<uuid-kategori>",
  "tagIds": [],
  "scheduledAt": "2027-01-04T09:00:00+07:00"
}
```

Field artikel lain tetap mengikuti `CreateArticleDto` existing; contoh di atas
hanya menunjukkan bentuk permintaan, bukan semua kombinasi field opsional.

| Keadaan saat request diproses | `scheduledAt` tidak dikirim | `scheduledAt` dikirim |
| --- | --- | --- |
| Masih `SCHEDULED` | Simpan perubahan isi; pertahankan `publishedAt`. | Validasi waktu baru di masa depan, lalu simpan isi dan `publishedAt` dalam satu transaksi. |
| Sudah `PUBLISHED` | Edit isi seperti sekarang; pertahankan `publishedAt`. | Tolak 409 `ARTICLE_ALREADY_PUBLISHED`; jangan membuat artikel publik tersembunyi lagi. |

Nilai `scheduledAt` yang lampau/tidak lagi di masa depan menghasilkan 400
`VALIDATION_ERROR`, field `scheduledAt: ["MUST_BE_FUTURE"]`. Format atau nilai
tanggal yang salah mengikuti kode validasi jadwal existing. `null` tidak berarti
"pertahankan"; field harus dihilangkan bila jadwal tidak diubah. Respons sukses
tetap mengembalikan artikel hasil update beserta `publishedAt` final. Tidak ada
aksi "terbitkan sekarang", pembatalan jadwal tanpa menghapus artikel, perubahan
slug, atau penjadwalan ulang artikel yang sudah tayang dalam cakupan ini.

## Aturan implementasi dan kegagalan

- Pakai controller/service artikel existing, DTO validasi NestJS, mapper, dan
  bentuk error API yang sudah ada. Pertahankan pemeriksaan `CMS_ACCESS` dan
  kepemilikan. Jangan menambah akses baca ke penulis lain.
- Saat mengubah jadwal, periksa bahwa artikel masih terjadwal pada saat update
  dijalankan. Pertahankan guard revision pada update atomik existing dan respons
  konflik untuk request yang berbenturan; jangan mengklaim PUT saat ini sudah
  mendeteksi semua form lama yang disimpan belakangan.
- Perubahan isi dan `publishedAt` harus atomik. `updatedAt` mengikuti perubahan
  konten: jadwal, kategori, tag, atau banner saja tidak menaikkannya. Nomor
  `revision` tetap naik untuk guard konflik. `publishedAt` tidak boleh berubah
  jika tidak diminta; lihat [kontrak tanggal konten](../../apps/api/README.md#manajemen-artikel-dan-draft).
- Status daftar CMS dan keterlihatan daftar/detail publik tetap dihitung dari
  `publishedAt`; tidak diperlukan worker atau migrasi schema. Perubahan jam
  berlaku pada pembacaan berikutnya, termasuk sitemap.
- Jika jam tayang terlewati ketika editor sedang terbuka, request yang mencoba
  mengubah jadwal harus gagal 409. CMS kemudian membaca ulang detail privat dan
  dapat melanjutkan edit isi sebagai artikel `PUBLISHED`.
- README API dan OpenAPI mendokumentasikan detail privat dan `scheduledAt` opsional
  pada PUT.

## Verifikasi penerimaan API

Tambahkan tes integration/API pada suite artikel existing untuk:

1. Baca detail terjadwal sebagai pemilik (200, seluruh field editor tersedia),
   penulis lain (404), serta tanpa izin CMS (403). Detail publik tetap 404 sebelum
   waktu tayang dan 200 saat waktunya tiba.
2. Edit isi tanpa `scheduledAt` dan pastikan `publishedAt` tidak berubah.
3. Edit isi serta jadwal dalam satu PUT, lalu pastikan respons, kartu CMS,
   statistik, dan visibilitas publik mengikuti waktu baru.
4. Tolak waktu lampau/format salah, perubahan jadwal setelah artikel tayang,
   slug berbeda, dan konflik revisi; pastikan penolakan tidak mengubah isi
   maupun waktu tayang.

Ikuti [backend guidelines](../backend-guidelines.md): jalankan tes API terkait,
lint, build, type-check, dan `git diff --check`. Jangan menguji terhadap database
atau Spaces production. Promosi `dev` ke `staging` lalu `main` melalui PR yang
direview dan digabungkan pengguna.
