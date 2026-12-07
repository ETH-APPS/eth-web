# Handoff CMS: edit artikel terbit melalui draft revisi

**Disusun 3 Desember 2026. Status: diimplementasikan di worktree dan diverifikasi lokal; belum di-commit atau dirilis.**
Kontrak backend sudah tersedia; lihat [handoff API](../article-cms/07-published-revision-api-plan.md).

## Tujuan dan baseline

Saat editor memilih **Ubah** pada artikel `PUBLISHED`, perubahan disimpan dalam
draft revisi yang terhubung ke artikel tersebut. Artikel publik tetap tayang
dengan isi lama sampai editor memilih **Terbitkan revisi**. Membuka editor tidak
membuat revisi di server. Jika belum ada, draft dibuat pada aksi simpan atau
terbitkan, bukan sebagai riwayat versi permanen.

Sebelum implementasi ini, CMS sudah mempunyai handler proxy draft revisi, fungsi
`createArticleRevisionDraft()`, route `?draft=1`, form `mode="draft"`, serta
aksi simpan/publish draft. Namun aksi **Ubah** pada artikel `PUBLISHED` masih
membuka form `mode="edit"` yang melakukan PUT langsung ke artikel live. Aksi
**Ubah** pada `SCHEDULED` memakai alur edit jadwal tersendiri; jangan mengubahnya
sebagai bagian fitur ini. Periksa seluruh perubahan lokal sebelum mengedit,
termasuk pekerjaan scheduled edit yang belum di-commit.

## Alur CMS yang harus dikerjakan

### Mulai atau lanjutkan revisi

- **Ubah** pada kartu dan tabel `PUBLISHED` membuka
  `/articles/{article.id}/edit?revision=1`. Route ini membaca detail CMS dan
  daftar draft milik editor; jika ada draft terkait, buka payload tersimpannya.
  Jika tidak, isi form dari artikel live tanpa POST. Kartu draft tetap membuka
  `/articles/{draft.id}/edit?draft=1` dan mempertahankan label **Revisi**.
- Jika pembacaan gagal, jangan membuka form edit live sebagai fallback. Form
  yang belum berubah dapat ditinggalkan tanpa konfirmasi. Konfirmasi untuk
  isian yang berubah hanya membuang perubahan lokal, tanpa menghapus draft.
- URL lama `/articles/{slug}/edit` untuk artikel yang sudah `PUBLISHED` tetap
  dapat dibuka, tetapi jangan merender form `mode="edit"`. Tampilkan ringkasan
  artikel dan tautan **Mulai/lanjutkan revisi** ke route `?revision=1` yang sama.
  Route `?cms=1` untuk artikel `SCHEDULED` dan route `?draft=1` tidak dialihkan.

### Simpan dan terbitkan

- Form revisi memakai lifecycle draft existing: buka payload, edit, **Simpan
  sebagai draft**, buka ulang, lalu **Terbitkan revisi**. Gunakan `version`
  terbaru untuk setiap PUT/publish. Untuk revisi lokal, POST snapshot baru
  dilakukan saat aksi tulis; respons POST jangan dipakai untuk menimpa draft
  yang sudah disimpan oleh editor lain. Saat simpan berhasil, daftar CMS menampilkan
  kartu draft revisi, sedangkan kartu dan detail publik tetap memakai isi live.
- Publish revisi memakai `POST /cms/article-drafts/:id/publish` tanpa
  `scheduledAt`. Setelah sukses, draft hilang dari daftar dan artikel live
  menampilkan isi baru. **Ubah** berikutnya memulai dari isi live terbaru tanpa
  langsung membuat draft.
- Pada 409 `ARTICLE_DRAFT_VERSION_CONFLICT`, pertahankan form dan tawarkan muat
  ulang draft server dengan peringatan perubahan lokal yang belum disimpan.
  Pada 409 `ARTICLE_REVISION_CONFLICT`, pertahankan draft lama, jelaskan bahwa
  artikel live berubah, dan arahkan editor untuk meninjau versi terbaru serta
  menyalin pekerjaannya sebelum menghapus draft lama. Jangan auto-retry,
  auto-delete, atau menimpa artikel live.
- Perubahan edit artikel `SCHEDULED` yang mulai tayang ketika form sudah
  terbuka mengikuti penanganan yang ada saat ini; tahap ini tidak memigrasikan
  isian form terjadwal yang belum disimpan ke draft revisi secara otomatis.

## Verifikasi penerimaan dan batas pekerjaan

1. Dari daftar mobile dan desktop: pilih **Ubah** artikel terbit, simpan draft,
   buka ulang, dan pastikan artikel publik belum berubah. Pilih **Ubah** lagi
   sebelum publish dan pastikan kembali ke draft yang sama.
2. Buka URL edit artikel terbit lama secara langsung; pastikan tidak ada aksi
   simpan langsung ke artikel live dan tombol revisi menuju draft. Route edit
   terjadwal dan draft tetap berfungsi seperti sebelumnya.
3. Terbitkan revisi dan pastikan detail publik berubah, draft tidak lagi ada,
   serta revisi berikutnya memakai draft baru. Uji gagal POST, sesi/izin habis,
   konflik versi draft, dan konflik revisi artikel tanpa kehilangan draft.
4. Periksa fokus keyboard, label aksi, pesan loading/error, dan overflow pada
   lebar 320, 390, 768, 1023, 1024, 1280, serta 1440 px. Jalankan type-check,
   build, tes CMS terkait, dan `git diff --check`.

Agent pelaksana membaca [AGENTS.md](../../AGENTS.md), [README CMS](../../apps/cms/README.md),
implementasi form/daftar/route, serta diff staged dan unstaged sebelum mengedit.
Gunakan proxy, tipe, dan pola error existing; tidak menambah endpoint API,
schema, migrasi, autosave, atau arsip versi. Pertahankan perubahan lain di
worktree. Promosi rilis melalui PR `dev` → `staging` → `main`; pengguna melakukan
review, approval, dan merge. Dokumen ini tidak membuktikan fitur telah dirilis.

## Hasil implementasi dan verifikasi lokal

- Daftar mobile/desktop dan URL edit lama berbagi aksi mulai/lanjutkan revisi.
  Proxy CMS dipindah ke `server/api/cms/articles/[id]/draft.post.ts` agar Nitro
  mengenali `/api/cms/articles/:id/draft`, bukan `/:id.draft`. Membuka URL lama
  saja tidak membuat draft; route `?cms=1` juga tidak membuka form edit langsung
  bila artikel sudah terbit saat dimuat.
- Form draft mengunci slug revisi, menyimpan dengan versi terbaru, dan mengirim
  publish tanpa `scheduledAt`. Konflik versi menawarkan muat ulang dengan
  konfirmasi; konflik artikel live menahan publish tetapi draft masih dapat
  disimpan dan ditinjau tanpa penghapusan otomatis. Alur `SCHEDULED` yang sudah
  terbuka tetap mengikuti penanganan lama saat artikel mulai tayang.
- `pnpm --filter cms typecheck`, `pnpm --filter cms build`,
  `pnpm --filter cms test:auth` (17 lulus), dan `git diff --check` lulus. Tes HTTP
  memakai build CMS dengan API simulasi, termasuk isi/FAQ/tanggal publik yang
  tetap sama sebelum publish, draft yang sama saat dibuka ulang, dan draft baru
  setelah publish.
- Chrome lokal dengan API simulasi: alur daftar → simpan → buka ulang → publish,
  aktivasi keyboard, loading, URL lama, serta pemeriksaan overflow halaman pada
  320, 390, 768, 1023, 1024, 1280 (tinggi 540), dan 1440 px. Skenario tambahan:
  POST gagal (401/403/404/500), dua jenis konflik, dan route form terjadwal.
  Screenshot 390 dan 1440 px tersedia di `/tmp/cms-published-revision-artifacts/`.
- Belum diuji end-to-end dengan NestJS, database, atau deployment staging nyata;
  belum ada validasi lintas-browser atau perbandingan Figma. Tidak ada perubahan
  NestJS, schema, atau migrasi. Smoke test staging tetap diperlukan sebelum rilis.
