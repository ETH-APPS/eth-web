# Handoff backend: draft revisi artikel terbit

**Disusun 3 Desember 2026. Status: kontrak backend sudah tersedia di source `dev`, tanpa perubahan NestJS atau migrasi untuk pekerjaan ini. Alur CMS sudah diimplementasikan dan diverifikasi lokal dengan API simulasi; lihat [hasil verifikasi CMS](../cms/04-published-revision-plan.md#hasil-implementasi-dan-verifikasi-lokal). Belum dirilis.**

## Tujuan dan model data

Editor mulai revisi ketika diperlukan, menyimpan perubahan sebagai draft, lalu
menerbitkan revisi setelah siap. Selama draft disimpan, artikel yang dibaca
publik tetap memakai isi terakhir yang terbit. Ini **draft kerja**, bukan arsip
permanen dari setiap versi artikel.

[Schema Prisma](../../apps/api/prisma/schema.prisma) sudah memiliki `Article`
untuk versi yang tayang dan `ArticleDraft` untuk versi kerja. `ArticleDraft.articleId`
nullable dan unik: draft baru belum terkait artikel, sedangkan draft revisi
terhubung ke satu artikel; paling banyak satu draft revisi aktif per artikel.
`baseArticleRevision` mencatat revisi artikel ketika draft dibuat, dan `version`
melindungi penyimpanan draft berikutnya. Tidak diperlukan tabel, migrasi, atau
endpoint baru untuk kebutuhan ini.

## Kontrak API yang sudah aktif

Semua endpoint CMS berikut memakai `CMS_ACCESS` dan membatasi artikel/draft
menurut penulis yang login. Respons mengikuti envelope dan error API existing.

| Operasi | Perilaku |
| --- | --- |
| `POST /cms/articles/:id/draft` | Membuat draft revisi dari snapshot artikel milik penulis. Jika draft revisi sudah ada, mengembalikan draft yang sama; artikel live tidak berubah. |
| `GET /cms/article-drafts/:id` | Membuka payload draft lengkap untuk form, termasuk isi dan referensi media. |
| `PUT /cms/article-drafts/:id` | Mengganti payload draft dengan `version` terakhir; versi basi ditolak 409 `ARTICLE_DRAFT_VERSION_CONFLICT`. Artikel live tidak berubah. |
| `POST /cms/article-drafts/:id/publish` | Memvalidasi payload tersimpan, memeriksa `version` serta `baseArticleRevision`, memperbarui artikel dan menghapus draft dalam satu transaksi. |
| `DELETE /cms/article-drafts/:id` | Menghapus draft revisi tanpa menghapus artikel live. |

`POST /cms/articles/:id/draft` memakai ID artikel, bukan slug. Ia memerlukan
artikel milik penulis; ID yang tidak ada atau milik penulis lain menghasilkan
404. Implementasi saat ini tidak membatasi endpoint ini hanya untuk artikel
`PUBLISHED`; CMS dalam tahap ini hanya memanggilnya dari aksi artikel terbit.
Jangan mendokumentasikan pembatasan status sebagai validasi backend yang sudah
ada. Daftar CMS menampilkan kartu artikel live dan kartu `DRAFT` revisinya
secara terpisah; kartu draft memiliki `articleId`.

Draft revisi menyalin judul, slug, metadata SEO, cover, body, FAQ, key points,
kategori, tag, dan banner dari artikel saat dibuat. Perubahan draft tidak
memengaruhi `publishedAt`. Slug artikel terbit tetap tidak dapat diubah;
publish dengan slug berbeda ditolak 409 `ARTICLE_SLUG_IMMUTABLE`. Revisi
diterbitkan langsung, tanpa `scheduledAt`; field itu pada publish draft revisi
ditolak 400 `VALIDATION_ERROR` (`NEW_ARTICLE_ONLY`).

Jika artikel live berubah setelah draft dibuat, publish revisi ditolak 409
`ARTICLE_REVISION_CONFLICT` dan draft tetap tersimpan. Editor harus meninjau
artikel terbaru dan menyalin pekerjaan dari draft lama sebelum menghapusnya
serta membuat draft revisi baru. Jangan menghapus atau menimpa draft secara
otomatis pada konflik. `PUT /cms/articles/:id` tetap merupakan kontrak API aktif
untuk klien existing dan edit artikel terjadwal; perubahan workflow CMS tidak
menghapus atau membatasi endpoint tersebut.

## Pemeriksaan untuk agent backend

Sebelum mengubah backend, baca [AGENTS.md](../../AGENTS.md),
[backend guidelines](../backend-guidelines.md), [README API](../../apps/api/README.md),
implementasi `ArticleDraftService`, dan staged/unstaged diff. Pastikan kontrak
di atas masih berlaku pada source saat pelaksanaan. Tambahkan atau sesuaikan tes
integration/API **hanya bila ada celah nyata**; jangan membuat ulang endpoint
atau migrasi yang sudah tersedia.

Skenario penerimaan yang perlu tercakup:

1. Memulai revisi dua kali mengembalikan ID draft yang sama; satu artikel tidak
   memiliki dua draft revisi aktif. Penulis lain/tanpa `CMS_ACCESS` tidak dapat
   membuka atau mengubahnya.
2. Menyimpan draft berulang menaikkan `version`; versi basi ditolak. Baca detail
   publik sebelum publish revisi dan pastikan isi, FAQ, serta `publishedAt`
   artikel live tetap sama.
3. Publish revisi dengan versi benar memperbarui artikel dan menghapus draft
   atomik; buka ulang detail publik untuk memastikan isi baru tampil. Memulai
   revisi berikutnya membuat draft baru dari versi live terbaru.
4. Konflik revisi artikel, slug berbeda, dan payload tidak valid tidak boleh
   mengubah artikel live atau menghapus draft. Hapus draft secara eksplisit
   tidak menghapus artikel live.

Jika ada perubahan backend, ikuti verifikasi pada backend guidelines: tes API
terkait, lint, build, type-check, dan `git diff --check`. Tes memakai database
`*_test` serta storage fake, bukan staging/production. Rilis tetap melalui PR
`dev` → `staging` → `main` dengan review dan merge oleh pengguna.
