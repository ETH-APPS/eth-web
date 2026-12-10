# Rencana CMS untuk halaman cara import barang dari China

**Status 10 Desember 2026: diimplementasikan dan diverifikasi lokal di `dev`,
belum dirilis.** Lihat hasil verifikasi dan batasannya pada bagian handoff.

## Keputusan produk dan alasan

Kelola `/cara-import-barang-dari-china` sebagai **satu halaman panduan editorial**
di CMS, terpisah dari entitas dan daftar artikel biasa. Pakai ulang kemampuan
editor artikel yang relevan: rich text, tabel, poin utama, FAQ, tag, metadata SEO,
sanitasi HTML dan simpan langsung ke versi publik. Tampilkan menu CMS bernama **Halaman panduan**
dengan satu entri **Cara import barang dari China**; jangan tawarkan pembuatan
halaman panduan lain pada fase ini.

Alasannya bukan sekadar ketiadaan cover. Model `Article` sekarang mewajibkan
`coverMediaId`, `coverImageAlt`, kategori, dan penulis; API serta web menganggap
artikelnya tampil di `/artikel/{slug}`, kartu, daftar, pencarian, dan sitemap
artikel. Memasukkan panduan ini sebagai artikel biasa akan memaksa cover palsu
atau mengubah banyak consumer artikel. Halaman panduan sudah memiliki URL utama,
layout, dan navigasi tersendiri. **Tetap gunakan semantik `Article` untuk
structured data** bila sesuai konten; tipe konten CMS tidak menentukan tipe
schema.org.

URL publik, alias redirect lama, navigasi header/footer, dan canonical harus
tetap menuju `https://ethcargoindo.com/cara-import-barang-dari-china`. Jangan
membuat salinan di `/artikel/cara-import-barang-dari-china`, memasukkannya ke
daftar/sitemap artikel, atau membuat dua URL yang dapat diindeks untuk isi sama.
Route ini tetap berada di sitemap halaman publik yang sekarang.

## Kondisi yang diperiksa

Halaman produksi pada 10 Desember 2026 berisi H1, pengantar, key points, daftar
isi H2/H3, paragraf/daftar, tabel perbandingan kargo, CTA, profil penulis, tag,
share, dan FAQ. Metadata saat ini memiliki title, description, canonical,
`og:type=article`, dan JSON-LD `Article`. Konten ditulis langsung dalam
[`CompleteGuideContent.vue`](../../apps/web/app/components/marketing/sections/CompleteGuideContent.vue),
[`CompleteGuideArticleBody.vue`](../../apps/web/app/components/marketing/sections/CompleteGuideArticleBody.vue),
[`faq.ts`](../../apps/web/app/constants/faq.ts), serta
[`cara-import-barang-dari-china.vue`](<../../apps/web/app/pages/(marketing)/cara-import-barang-dari-china.vue>).

Halaman memang tidak memiliki **cover artikel yang dapat diunggah**, tetapi
mobile menampilkan gambar hero statis; CTA juga memakai ilustrasi, dan JSON-LD
sekarang mencantumkan image statis. Jadi jangan menghapus gambar/CTA existing
hanya karena form baru tidak meminta cover. Catat secara terpisah apakah tim SEO
ingin mengganti gambar representatif pada metadata; default fase ini adalah
mempertahankan aset dan tampilan yang ada.

Ada perbedaan angka estimasi kargo laut antara tabel isi (35–55 hari kerja) dan
FAQ (28–35 hari), serta klaim cakupan layanan/pajak di FAQ yang perlu diverifikasi
tim konten sebelum dipublikasikan ulang. Migrasi teknis tidak boleh diam-diam
memilih salah satu klaim atau mengubah redaksinya. Simpan teks awal persis seperti
halaman live, lalu lakukan koreksi editorial melalui CMS setelah disetujui SEO
dan operasional.

## Cakupan edit di CMS

| Dapat diubah oleh editor | Tetap menjadi konfigurasi/komponen web pada fase ini |
| --- | --- |
| H1, label di atas H1, ringkasan/pengantar | Path `/cara-import-barang-dari-china`, alias 301, shell/layout |
| Poin utama, isi rich text termasuk H2/H3, daftar, tautan, tabel | Navigasi, perilaku daftar isi/share, posisi CTA, styling |
| FAQ: judul/subjudul, deskripsi, urutan pertanyaan dan jawaban | Gambar hero mobile dan ilustrasi CTA yang sekarang |
| Tag yang ditampilkan, memakai taksonomi tag artikel yang ada | Profil penulis dan tujuan CTA yang sekarang |
| SEO title, SEO description, keywords | Nama publisher dan URL canonical tetap |

Cover tidak wajib dan tidak ada input cover di form panduan. Jangan memaksa
editor mengunggah gambar kosong. Gambar dalam isi tetap opsional jika editor
artikel yang dipakai ulang mendukungnya; jika dipakai, validasi media dan alt
tetap berlaku. Tag boleh kosong bila editor menghapus semua tag.

## Kontrak data dan API yang disarankan

Sediakan entitas singleton, misalnya `EditorialPage`, dengan key internal tetap
`IMPORT_CHINA_GUIDE` (bukan slug yang bisa diubah editor). Simpan snapshot
**published** terpisah dari draft historis. Draft lama tidak dibaca sebagai data
editor publik dan tidak diubah oleh penyimpanan. Simpan `revision`/`version` untuk optimistic
locking supaya dua editor tidak saling menimpa. Kolom atau bentuk penyimpanan
boleh mengikuti konvensi Prisma repository, tetapi kontrak data harus eksplisit:

```ts
type ImportChinaGuide = {
  key: 'IMPORT_CHINA_GUIDE'
  eyebrow: string
  title: string                 // satu-satunya H1
  intro: string
  keyPoints: string[]
  bodyHtml: string              // H2/H3, paragraf, daftar, tabel, tautan
  tagIds: string[]              // relasi ke tag artikel
  authorId: string | null       // User dengan AuthorProfile; null = tanpa penulis
  faq: { subtitle: string; description?: string; items: {
    question: string; answerHtml: string
  }[] } | null
  seoTitle: string
  seoDescription: string
  seoKeywords: string[]
  publishedAt: string | null
  updatedAt: string
  revision: number
}
```

`publishedAt` adalah waktu publikasi pertama dan tidak direset oleh revisi;
`updatedAt` berubah saat penyimpanan. API publik hanya memberi snapshot published,
tanpa draft. Gunakan envelope respons API existing. Rekomendasi endpoint:

| Endpoint | Akses dan perilaku |
| --- | --- |
| `GET /pages/import-china-guide` | Publik; 200 berisi versi terbit, 404 bila belum ada versi terbit. |
| `GET /cms/pages/import-china-guide` | Sesi dan izin CMS; berisi published, draft, serta version masing-masing. |
| `GET /cms/pages/import-china-guide/authors` | Sesi dan izin CMS; pilihan dari User yang memiliki AuthorProfile. |
| `PUT /cms/pages/import-china-guide` | Sesi dan izin CMS; validasi `{ version, content }` lalu perbarui versi publik secara atomik. Konflik versi 409; konten tidak valid 400. |

Sediakan DTO/OpenAPI, validasi panjang dan isi, serta sanitasi HTML di backend.
Pakai ulang aturan aman untuk tautan dan media dari `ArticleBodyService`, tetapi
periksa dukungan tabel yang diperlukan halaman ini: `<thead>`, `<tbody>`, `<th
scope>`, dan `<td>`. Jangan mengubah sanitizer artikel umum tanpa tes regresi.
Heading H2/H3 harus menghasilkan daftar isi dan anchor stabil. Pada migrasi,
pertahankan ID anchor sekarang (misalnya `#persiapan-impor` dan
`#barang-boleh-diimpor`); perubahan judul heading tidak boleh otomatis memutus
deep link lama. Validasi ID unik dan format aman; UI editor dapat menampilkan
anchor yang bisa disunting dengan peringatan saat diubah.

Endpoint CMS memakai mekanisme autentikasi/izin dan BFF bersesi yang sudah ada;
web publik tetap membaca API lewat server route web, bukan token CMS dari browser.
Hindari log yang memuat body HTML atau isi FAQ.

## Urutan implementasi untuk pelaksana

1. **Baseline dan inventaris.** Baca [`AGENTS.md`](../../AGENTS.md),
   [`backend-guidelines.md`](../backend-guidelines.md) sebelum mengubah API,
   [`frontend-architecture.md`](../frontend-architecture.md) dan
   [`responsive-guidelines.md`](../responsive-guidelines.md) sebelum mengubah web.
   Periksa staged/unstaged changes dan referensi Figma 390/1440 bila tersedia.
   Ambil baseline desktop 1440px sebelum perubahan UI. Salin konten live dan
   metadata ke fixture migrasi yang dapat dibandingkan; catat semua anchor lama.
2. **API/database.** Tambah migration singleton + draft, seed/upsert idempotent
   dari konten live, endpoint dan tes HTTP untuk simpan langsung/public read,
   sanitasi, konflik versi, izin, dan keadaan belum terbit. Seed jangan menimpa
   edit CMS yang sudah ada ketika dijalankan ulang. Pastikan konten live sudah
   tersedia dari API sebelum web dialihkan.
3. **CMS.** Tambah menu dan editor satu halaman menggunakan komponen artikel
   yang cocok, dengan label/validasi khusus panduan tanpa cover. Tampilkan status
   dan aksi **Simpan perubahan** langsung ke versi publik. Setelah 409, editor
   bisa meninjau versi publik terbaru tanpa kehilangan isian. Pastikan tabel, anchor, FAQ, tag,
   dan metadata terlihat serta dapat disimpan.
4. **Web.** Ganti teks hard-coded halaman ini dengan data API saat SSR. Tetap
   gunakan route dan komposisi visual existing; bangun daftar isi dari heading
   data CMS dan pertahankan anchor lama. Render tabel dengan scroll horizontal
   aman pada layar kecil. Jangan mengubah detail atau daftar `/artikel`.
   Metadata head dan FAQ berasal dari snapshot published yang sama; canonical
   tetap. Panduan tidak merender JSON-LD. Tautan tag menuju filter artikel existing.
5. **Integrasi dan rilis.** Buktikan alur CMS Simpan perubahan → API publik → SSR
   web tanpa rebuild. Deploy API/migration/seed dulu, CMS berikutnya, web
   terakhir. Perhatikan bahwa SHA source dan image runtime bisa berbeda;
   ikuti runbook deployment saat promosi lewat PR `dev` → `staging` → `main`,
   dengan review dan merge oleh pengguna.

Jika API belum tersedia atau gagal saat SSR setelah cutover, web harus memberi
status kegagalan yang jelas; jangan menampilkan konten hard-coded lama secara
diam-diam karena itu dapat menyamarkan publikasi yang gagal. Selama rollout,
pertahankan versi web lama sampai API production dan seed siap. Rollback web ke
versi lama tetap menampilkan halaman statis; migration data jangan dihapus
sebagai bagian dari rollback aplikasi.

## Kriteria penerimaan

- [ ] Editor berizin dapat menyimpan langsung ke halaman publik; editor tanpa
  izin ditolak. Draft lama tidak berubah dan dapat diunduh oleh editor.
- [ ] Publish menampilkan konten/FAQ/SEO baru pada SSR dan view-source di URL
  lama, tanpa build web ulang. Konflik versi ditolak tanpa kehilangan versi live.
- [ ] URL utama dan canonical tetap sama; alias redirect, sitemap halaman,
  navigasi, serta deep link anchor lama masih bekerja. Tidak muncul duplikasi
  `/artikel/...` atau kartu artikel.
- [ ] Tidak ada kewajiban cover; hero mobile, CTA, profil penulis, tag, share,
  daftar isi, tabel, FAQ, dan tampilan desktop 1440px sesuai baseline kecuali
  perubahan editorial yang memang diterbitkan.
- [ ] HTML berbahaya/tautan tidak aman ditolak; tabel dan link valid tetap
  berfungsi. Pertanyaan FAQ kosong, heading/anchor ganda, dan isian tak lengkap
  mendapat pesan validasi yang jelas.
- [ ] Bandingkan konten hasil seed dengan live sebelumnya, termasuk tabel,
  key points, FAQ, dan metadata. Catat perbedaan redaksional
  yang membutuhkan persetujuan SEO/operasional.
- [ ] Tes API integrasi sesuai backend guidelines, tes CMS untuk simpan langsung,
  tes SSR web/metadata/404/502, type-check/build yang relevan, dan
  `git diff --check` lulus. Uji UI pada 320, 390, 768, 1023, 1024, 1280,
  1440px serta laptop pendek; cek overflow dan bandingkan screenshot desktop
  1440px sebelum/sesudah sesuai responsive guidelines.

## Laporan handoff pelaksana

Setiap pelaksana API, CMS, dan web melaporkan file/migration yang berubah,
kontrak final, langkah migrasi, tes yang benar-benar dijalankan beserta hasil,
bukti SSR/viewport, keterbatasan yang tersisa, serta SHA commit/deployment bila
ada. Dokumen ini sendiri bukan bukti fitur telah diimplementasikan atau dirilis.

### Implementasi lokal (10 Desember 2026)

- Migration `20261210140000_editorial_page` membuat singleton dan
  `20261210140100_seed_import_china_guide` mengisinya dari snapshot live.
  Seed tidak membuat `Article` dan tidak menimpa draft atau publikasi yang sudah
  ada. Migration deploy menjalankan kedua langkah; tidak ada seed CLI terpisah.
- API CMS mengembalikan `{ key, version, draft, published }`. Satu PUT menerima
  `{ version, content }`, menaikkan `version` dan `revision`, mempertahankan
  `publishedAt`, dan memperbarui `updatedAt`. Rute tulis draft/publish sebelumnya
  dihapus. Draft lama tetap tersimpan dan tidak menjadi sumber form; bila ada,
  CMS menyediakan unduhan salinan. Tidak perlu migration baru untuk transisi.
  Tag memakai ID taksonomi artikel; tag yang dihapus tidak dirender, dan ID yang
  sudah tidak ada harus dilepas sebelum menyimpan atau menerbitkan lagi.
- Buka **Halaman panduan** di CMS. Untuk anchor, tempatkan kursor di H2/H3 lalu
  pilih **Anchor H2/H3**. Pertahankan ID untuk deep link; label daftar isi dapat
  disunting terpisah. Tidak ada cover atau unggahan gambar isi pada editor ini;
  hero dan CTA tetap aset web. `NUXT_PUBLIC_GUIDE_PUBLIC_URL`
  dapat diarahkan ke web environment yang sesuai untuk tautan publik di CMS.
- Build, lint API, type-check API/CMS/web, dan `git diff --check` lulus.
  Suite integrasi API: 218 tes. Tes BFF panduan dan regresi sesi/Glosarium/kurs
  CMS lulus; tes SSR panduan, SSR FAQ artikel dan sitemap web lulus. Jalankan
  `pnpm --filter cms exec node --test test/import-guide.test.mjs` serta
  `pnpm --filter web exec node --test tests/import-guide-ssr.test.mjs` setelah build.
- Pada database preview terisolasi, uji satu kali penyimpanan edit judul, isi,
  FAQ, penulis, dan SEO: revisi baru tampil di raw HTML pada URL lama tanpa rebuild.
  Seed yang dijalankan ulang tidak menimpa revisi tersebut.
  Konten seed cocok dengan snapshot live, termasuk 20 anchor, tabel, 5 poin,
  5 FAQ, tag, dan metadata. Field JSON-LD lama diabaikan saat dibaca dan tidak
  diterima pada simpan baru; snapshot lama tidak perlu dibersihkan melalui migration.
- Setelah `409`, tinjau versi server. **Pertahankan isian saya** tidak langsung
  menulis ke server; klik **Simpan perubahan** lagi untuk mengganti versi publik
  yang ditinjau. Bila ada perubahan server lagi, pemeriksaan versi tetap berlaku.
- Migration penulis menambahkan `authorId` Baariq hanya pada snapshot lama yang
  belum memiliki field tersebut, jika profil `baariq-ayumi` tersedia. Panduan
  tetap terbuka tanpa kartu penulis jika profil tidak ada. Rute profil yang ada
  mendukung penulis panduan yang belum memiliki artikel terbit.
- Chromium: 320, 390, 768, 1023, 1024, 1280, 1440 serta 1280×600 tanpa scroll
  horizontal halaman; tabel dapat digulir pada mobile. Navbar dan TOC berpindah
  pada 1024px. Screenshot baseline/pembanding lokal ada di `/tmp/eth-guide-check`.
  Pembanding 1440px tidak identik piksel (tinggi 8773 → 8758px; sekitar 0,21%
  piksel berbeda di area gambar/tabel dan bagian bawah pada perbandingan ini).
  Tidak ada frame Figma yang ditemukan untuk memvalidasi selisih tersebut.
- Rilis: koordinasikan pembaruan API dan CMS agar CMS lama tidak memakai rute
  draft/publish yang sudah dihapus. Pastikan `GET
  /pages/import-china-guide` 200 dan cocok dengan konten awal, lalu deploy CMS,
  kemudian web. Uji SSR dan smoke test publish per environment sebelum promosi.
  Jangan rollback migration data saat rollback aplikasi. Data uji lokal bukan
  konten rilis. Perbedaan 35–55 hari kerja (tabel) vs 28–35 hari (FAQ) dan klaim
  layanan/pajak tetap perlu persetujuan editorial/operasional.
