# Rencana checkbox nofollow untuk tautan body artikel

**Disusun 4 Desember 2026. Status: rencana implementasi untuk agent pelaksana; belum diimplementasikan atau diuji.**

Pengguna meminta dokumen handoff ini terlebih dahulu. Pembuatan dokumen tidak
mengubah aplikasi, database, atau deployment. Agent pelaksana berikutnya
mengerjakan fitur berdasarkan cakupan dan kriteria penerimaan di bawah.

## Tujuan dan keputusan perilaku

Tim SEO ingin memilih apakah suatu tautan dalam **body artikel** diberi
`rel="nofollow"`. Tambahkan checkbox pada dialog **Sisipkan tautan** dan
**Ubah tautan** di editor CMS. Pilihan harus bertahan setelah simpan, buka ulang,
publish, dan render artikel di web publik.

Referensi pengguna adalah screenshot dialog existing dengan catatan:
“Tambahkan tombol checklist jika ingin menambahkan opsi rel="nofollow" pada link”.
Gunakan dialog existing sebagai baseline; tambahan UI adalah checkbox di bawah
input URL/pesan validasi, sebelum baris tombol Batal/Simpan.

| Kondisi | Perilaku yang dituju |
| --- | --- |
| Membuat tautan baru | Checkbox **Nofollow** default tidak dicentang. |
| Checkbox dicentang | Hanya tautan yang diedit mendapat token `nofollow`. |
| Checkbox tidak dicentang | Tautan tidak memiliki token `nofollow`; proteksi `noopener noreferrer` tetap ada. |
| Membuka tautan existing | Checkbox mengikuti token `nofollow` yang tersimpan pada tautan itu. |
| Mengubah URL/teks tanpa mengubah checkbox | Pilihan nofollow tautan tetap sama. |
| Menghapus centang lalu menyimpan | Hapus token `nofollow` dari tautan tersebut. |
| Batal atau Escape | Jangan mengubah URL, teks, atau atribut tautan dalam dokumen editor. |
| Hapus tautan | Hilangkan mark tautan beserta atributnya; teks tetap ada. |

Pilihan berlaku per tautan, termasuk path internal bila dipilih editor. Jangan
otomatis memberi nofollow pada semua link eksternal, domain tertentu, atau
semua tautan dalam artikel. Membuka dialog untuk tautan baru tidak mewarisi
checkbox dari tautan sebelumnya.

`nofollow` adalah petunjuk bagi mesin pencari tentang hubungan dengan halaman
tujuan. Jangan menjanjikan bahwa opsi ini pasti menghentikan seluruh transfer
nilai SEO, crawling, atau indexing. `noopener` dan `noreferrer` memiliki fungsi
berbeda dan tidak menggantikan `nofollow`. Label bantuan UI cukup menjelaskan
bahwa pilihan menambahkan `rel="nofollow"` pada tautan ini.

## Cakupan dan kebutuhan API/database

**API perlu diubah.** Pada baseline saat dokumen dibuat,
[ArticleBodyService](../../apps/api/src/articles/article-body.service.ts)
melakukan dua tahap sanitasi: tahap pertama hanya mempertahankan `href` pada
anchor, lalu tahap kedua menetapkan `rel="noopener noreferrer"` secara tetap.
Karena itu, perubahan checkbox di CMS saja akan kehilangan `nofollow` ketika
artikel dipublish/disimpan melalui API.

Pilihan disimpan sebagai atribut anchor di `bodyHtml`. Tidak diperlukan field
JSON baru, endpoint baru, tabel baru, atau migration: `Article.bodyHtml` sudah
berupa teks HTML dan `ArticleDraft.payload.bodyHtml` sudah menyimpan HTML draft.
Agent tetap memeriksa baseline source terbaru sebelum mengedit.

Web saat ini merender `bodyHtml` tersanitasi melalui `v-html`, setelah
`prepareArticleContent()` menambahkan ID heading untuk TOC. Utamakan verifikasi
bahwa atribut anchor bertahan sampai HTML SSR dan DOM browser. Ubah source web
hanya bila ditemukan transformasi yang menghilangkan/mengganti atribut tersebut;
tes web tetap bagian pekerjaan walaupun renderer tidak perlu diubah.

Batas pekerjaan: tautan **body artikel**. FAQ artikel memakai sanitizer dan
editor tersendiri; jangan mengubah kebijakan link FAQ, navigasi, banner CTA,
share link, profil penulis, atau halaman layanan. Tidak menambahkan opsi
`sponsored`, `ugc`, pengaturan target tab, redirect, tracking, autosave,
atau perombakan SEO lainnya.

## Bacaan wajib sebelum implementasi

Baca dokumen relevan berikut sampai selesai sebelum menulis kode, kemudian
periksa implementasi terbaru. Checklist historis yang menyebut draft/edit belum
tersedia tidak menggantikan kontrak aktif atau source sekarang.

| Bacaan | Tujuan |
| --- | --- |
| [AGENTS.md](../../AGENTS.md), serta instruksi turunan bila ada | Aturan branch, perubahan lokal, frontend/backend, dan rilis. |
| [Indeks docs](../README.md), [development](../development.md) | Peta konteks, command workspace, dan aplikasi lokal. |
| [Backend guidelines](../backend-guidelines.md) | Konvensi NestJS, validasi/error, pengujian integration/API, serta verifikasi wajib. Baca [logging](../logging.md) jika menyentuh logging. |
| [Arsitektur frontend](../frontend-architecture.md), [responsive guidelines](../responsive-guidelines.md) | Pola Nuxt, state/data, mobile-first, baseline desktop, dan matriks viewport. |
| [README API](../../apps/api/README.md), [plan API artikel](01-api-plan.md) | Kontrak HTML, mutasi artikel/draft, sanitasi, permission, dan batas request. |
| [README CMS](../../apps/cms/README.md), [frontend CMS](../cms/01-frontend-plan.md), [fase CMS](../cms/00-phases.md) | Editor, form, upload, sesi, proxy, dan cache. |
| [Edit terjadwal API](06-scheduled-edit-api-plan.md), [edit terjadwal CMS](../cms/03-scheduled-edit-plan.md) | Baca privat, simpan langsung sebelum tayang, dan perubahan jadwal. |
| [Revisi API](07-published-revision-api-plan.md), [revisi CMS](../cms/04-published-revision-plan.md) | Snapshot draft, version/base revision, publish atomik, dan artikel live tetap aman. |
| [README web](../../apps/web/README.md), [frontend artikel](02-frontend-plan.md) | Pembaca API, SSR/hydration, cache, body, dan error publik. |
| [Kontrak FAQ API](03-faq-api-plan.md), [FAQ CMS](04-faq-cms-plan.md), [FAQ web](05-faq-web-plan.md) | Batas sanitizer/editor FAQ yang harus tetap terpisah dari body. |
| [Status deployment](../../deploy/README.md), [alur rilis](../deployment/release-flow.md) | Bedakan source lokal, bukti tes, dan runtime; urutan rilis teruji. |

Periksa `git status --short`, `git diff`, dan `git diff --cached`. Kerjakan rutin
di `dev` dan pertahankan seluruh perubahan lain beserta staging choices-nya.
Jangan menjalankan migration, mengedit data production, atau melakukan deployment
sebagai bagian tes lokal. Promosi tetap lewat PR `dev` → `staging` → `main`;
pengguna melakukan review, approval, dan merge. Jangan push langsung atau merge
sendiri ke branch rilis.

## Peta source untuk ditelusuri

| Lokasi | Yang harus diperiksa |
| --- | --- |
| [CmsArticleEditor.vue](../../apps/cms/app/components/CmsArticleEditor.vue) | Konfigurasi Link Tiptap, parse/render atribut, selection, open/save/remove dialog, paste, dan undo/redo. |
| [CmsArticleForm.vue](../../apps/cms/app/components/CmsArticleForm.vue) | Initial HTML, snapshot draft, simpan/publish, preview, serta dirty state. |
| [useCreateArticle.ts](../../apps/cms/app/composables/useCreateArticle.ts), [service CMS](../../apps/cms/app/services/api/articles.ts) | `bodyWithMediaIds()`, payload HTML, update/publish, dan verifikasi hasil simpan. |
| [Proxy CMS](../../apps/cms/server/api/cms), [helper proxy](../../apps/cms/server/utils/cms.ts) | HTML diteruskan utuh melalui sesi existing, no-store, dan limit JSON. |
| [ArticleBodyService](../../apps/api/src/articles/article-body.service.ts) | Allowlist kedua tahap sanitizer dan normalisasi anchor. |
| [ArticleService](../../apps/api/src/articles/article.service.ts), [ArticleDraftService](../../apps/api/src/articles/article-draft.service.ts) | Jalur sanitasi bersama, snapshot, publish draft, updatedAt/revision, dan transaksi. |
| [DTO artikel](../../apps/api/src/articles/dto/create-article.dto.ts), [schema Prisma](../../apps/api/prisma/schema.prisma) | Kontrak `bodyHtml` existing; tidak perlu property nofollow di luar HTML. |
| [Detail web](../../apps/web/app/pages/(marketing)/artikel/[slug].vue), [ArticleContent.vue](../../apps/web/app/components/marketing/blog/ArticleContent.vue) | Fetch SSR, render body dan anchor, serta tidak adanya perubahan tampilan link. |
| [articlePresentation.ts](../../apps/web/app/utils/articlePresentation.ts), [service web](../../apps/web/app/services/api/articles.ts), [BFF detail](../../apps/web/server/api/articles/[slug].get.ts) | Transformasi heading tidak mengubah `rel`; transport detail tidak membuang HTML. |
| [Sanitizer FAQ](../../apps/api/src/articles/article-faq.ts), [util FAQ CMS](../../apps/cms/app/utils/article-faq.ts) | Consumer yang tidak ikut diubah. |

Gunakan dependency yang sudah terpasang. Jangan menambah package sanitizer,
generated client, generic editor framework, atau dependency produksi baru untuk
opsi satu atribut ini.

## Kontrak HTML dan sanitasi backend

Contoh output tersimpan/publik, dengan urutan token yang konsisten:

```html
<!-- Tidak dicentang: perilaku lama dipertahankan -->
<a href="https://contoh.com" target="_blank" rel="noopener noreferrer">Referensi</a>

<!-- Dicentang: tambahkan nofollow tanpa menghapus proteksi existing -->
<a href="https://contoh.com" target="_blank" rel="noopener noreferrer nofollow">Referensi</a>
```

Aturan implementasi sanitizer:

1. Baca `rel` dari anchor yang sudah diparse oleh sanitizer, bukan pencarian
   substring pada seluruh HTML. Pertahankan informasi nofollow melewati tahap
   pertama agar tersedia pada transformasi anchor tahap kedua.
2. Tokenisasi `rel` dengan whitespace HTML, cocokkan token utuh tanpa membedakan
   kapital, lalu hasilkan output lowercase tanpa duplikat. `NOFOLLOW` diterima;
   `nofollowed` atau `x-nofollow` tidak dihitung sebagai `nofollow`.
3. Selalu hasilkan `target="_blank"` dan token `noopener noreferrer` seperti
   existing. Tambahkan `nofollow` hanya bila token itu ada pada input. Token
   lain dari input tidak diteruskan; misalnya `opener`, `follow`, `sponsored`,
   dan `ugc` tidak memperluas kontrak fitur ini.
4. Jangan meneruskan `rel` mentah atau menjadikan semua atribut anchor bebas.
   Validasi URL, penolakan event handler/script/style berbahaya, allowlist tag,
   pemeriksaan media, serta batas HTML/JSON existing tetap berlaku.
5. Gunakan jalur sanitasi bersama untuk create, PUT artikel, publish draft baru,
   dan publish revisi. Normalisasi harus idempoten: input hasil simpan yang
   disimpan lagi tidak kehilangan/menggandakan nofollow.
6. Draft tetap boleh menyimpan HTML mentah sesuai kontrak existing; validasi
   publish tetap menjadi boundary akhir. Tidak menambah sanitasi berbeda pada
   save draft yang diam-diam memotong konten pengguna.

Update dokumentasi kontrak HTML pada README API/plan API dan deskripsi OpenAPI
yang relevan. Tidak perlu endpoint/DTO respons baru. `bodyHtml` hasil perubahan
nofollow termasuk perubahan konten: ikuti mekanisme `updatedAt` dan `revision`
existing, tanpa memperbarui waktu pada pembacaan atau membuka dialog saja.

## Implementasi CMS

Tambahkan state checkbox lokal pada dialog link body. Gunakan checkbox native
dengan label **Nofollow**, label yang bisa diklik, focus terlihat, dan area sentuh
minimal 44×44px. Bantuannya dapat berbunyi “Tambahkan rel="nofollow" pada tautan ini.”
Pertahankan input URL, pesan error, tombol, dan gaya dialog existing.

- Periksa dukungan atribut `rel` pada versi Link Tiptap yang terpasang. Pastikan
  parse HTML → mark editor → `getHTML()` menjaga pilihan per anchor. Gunakan
  konfigurasi/ekstensi lokal kecil hanya bila diperlukan.
- Jangan menetapkan `nofollow` pada `HTMLAttributes` global Link. Periksa cara
  Tiptap menggabungkan default `rel` dengan atribut mark agar toggle off benar-benar
  menghapus nofollow dan toggle on tidak memengaruhi tautan lain.
- Saat membuka link existing, baca atribut link aktif; saat membuka link baru,
  reset checkbox. Pertahankan selection ketika fokus berpindah ke dialog.
- Hubungkan checkbox pada seluruh cabang simpan: teks terpilih, edit link pada
  posisi kursor, serta sisip link baru tanpa selection. Edit dari kursor harus
  bekerja untuk rentang link yang dimaksud, tanpa mengganti teks di sekitarnya.
- Bila selection mencakup beberapa link, terapkan pilihan hanya pada rentang
  yang diedit sesuai perilaku editor; link di luar rentang harus tetap sama.
- Batal/Escape tidak menjalankan transaksi editor. Hapus link, undo/redo, serta
  perubahan URL saja harus menjaga perilaku yang dijelaskan pada tabel awal.
- Pastikan serialisasi form, draft snapshot, penggantian gambar lokal, preview,
  dan pembukaan draft/detail tidak membuang `rel`. Tempelan link biasa tetap
  tanpa nofollow; bila HTML tempelan mempertahankan token nofollow melalui
  parser existing, token tersebut harus terbaca saat dialog dibuka.
- Simpan state nofollow dalam HTML, bukan store paralel atau array berdasarkan
  URL. Dua link dengan URL sama tetap boleh mempunyai pilihan berbeda.

Round-trip wajib mencakup create → draft → buka ulang → publish, revisi artikel
terbit, serta edit artikel terjadwal. Memulai revisi menyalin HTML live;
menyimpan draft belum mengubah live. Konflik version/revision tidak boleh
menghilangkan pekerjaan editor atau mengubah artikel publik.

## Web publik dan kompatibilitas

Web harus menampilkan anchor dengan `href`, teks, `target`, dan `rel` sesuai
HTML tersanitasi dari API, termasuk pada **HTML awal SSR**, sebelum JavaScript
berjalan. Jangan memasang nofollow hanya melalui `onMounted`, handler click,
atau transformasi seluruh link di halaman. Link tetap dapat diklik dan diakses
dengan keyboard; nofollow tidak mengubah styling atau navigasinya.

Pertahankan TOC, inline formatting, metadata, canonical, `BlogPosting`, serta
sitemap. Jangan menambahkan robots `nofollow` tingkat halaman atau mengubah
kebijakan indeks situs untuk memenuhi pilihan satu link. Tidak perlu JSON-LD
baru atau cache/polling baru; hasil revisi terlihat pada fetch berikutnya sesuai
cache detail existing.

Artikel/draft lama tanpa nofollow tetap dapat dibuka dan disimpan dengan
checkbox tidak dicentang. Tidak ada backfill atau rewrite massal HTML lama.
API baru tetap menerima link dari CMS lama tanpa `rel`; link itu mendapat output
existing. CMS lama atau API lama dapat membuang nofollow saat mengedit/publish,
sehingga kesiapan lintas versi harus diperiksa sebelum fitur dinyatakan aktif.

## Pengujian dan bukti penerimaan

Extend tes integration/API existing di
[cms-articles.e2e-spec.ts](../../apps/api/test/cms-articles.e2e-spec.ts),
[article-management.e2e-spec.ts](../../apps/api/test/article-management.e2e-spec.ts),
dan/atau [public-articles.e2e-spec.ts](../../apps/api/test/public-articles.e2e-spec.ts).
Gunakan database `*_test` terpisah dan fake object storage. Tes harus memeriksa
HTTP serta HTML tersimpan/terbaca, bukan hanya helper atau pemanggilan mock.

| Area | Skenario wajib |
| --- | --- |
| Sanitasi | Input tanpa rel, rel kosong, nofollow, token kapital/duplikat/whitespace, token yang hanya mengandung substring, serta campuran token tak didukung. Output hanya token yang disepakati dengan proteksi existing. |
| Per link | Satu body berisi dua link ke URL yang sama, hanya satu nofollow. Pilihan tidak menyebar ke link lain. |
| Mutasi | Create dan PUT mempertahankan/menghapus nofollow; no-op save idempoten. Toggle nofollow mengubah body/updatedAt sesuai aturan konten. |
| Draft/revisi | Save → reopen → publish draft baru; snapshot revisi → edit → save → reopen → publish. Live tetap sama sebelum publish; konflik versi/revisi tetap melindungi live dan draft. |
| Jadwal | Create/publish draft terjadwal dan edit artikel terjadwal mempertahankan rel; publik tetap 404 sebelum waktu tayang. |
| Keamanan/regresi | URL berbahaya, event handler, script, dan style tak didukung tetap ditolak. Link biasa, gambar/media, tabel, alignment, serta FAQ existing tetap bekerja. |
| Dialog CMS | Default off, load existing on/off, ubah URL tanpa toggle, on → off, Batal/Escape, hapus, undo/redo, selected text dan posisi kursor. Tidak ada state checkbox tertinggal saat berpindah link. |
| Web | HTML mentah SSR dan DOM browser memuat rel yang benar; TOC tidak menghapusnya. Link tetap dapat difokuskan/dibuka; tidak ada hydration mismatch. |

Tambahkan fixture nofollow/non-nofollow pada tes SSR web yang relevan, misalnya
[article-faq-ssr.test.mjs](../../apps/web/tests/article-faq-ssr.test.mjs), tanpa
mengubah kontrak FAQ. Tambah regresi transformasi heading pada
[articles.test.ts](../../apps/web/tests/articles.test.ts) bila diperlukan.
Tes proxy CMS memakai [runner existing](../../apps/cms/test/auth-session.test.mjs)
bila payload forwarding terpengaruh; tes proxy saja tidak membuktikan checkbox
dan serialisasi Tiptap. Jalankan pengujian browser untuk alur editor nyata
dengan API lokal/test atau simulasi. Jangan memasang framework tes baru tanpa
membahas kebutuhan sesuai guidelines.

Untuk UI, ambil baseline dialog/body 390px dan 1440px sebelum mengedit. Jika
frame Figma tersedia, baca kedua endpoint; screenshot permintaan ini bukan
spesifikasi responsive lengkap. Bila tidak ada Figma, ikuti pola CMS existing
dan laporkan keterbatasan verifikasi. Uji **320, 390, 768, 1023, 1024, 1280,
1440px** serta laptop pendek. Periksa overflow, wrapping label, focus/Tab/Space,
dialog di editor fullscreen, serta tombol yang tetap terjangkau. Simpan
screenshot 390/1440px sesudah perubahan; web existing tidak berubah visual.

Command dari root repository, sesuaikan cakupan dengan backend guidelines:

```sh
pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/cms-articles.e2e-spec.ts test/article-management.e2e-spec.ts test/public-articles.e2e-spec.ts --no-file-parallelism
pnpm --filter api lint
pnpm --filter api build
pnpm --filter api exec tsc --noEmit -p tsconfig.json
pnpm --filter cms typecheck
pnpm --filter cms build
pnpm --filter cms test:auth
pnpm --filter web test:articles
pnpm --filter web typecheck
pnpm --filter web build
pnpm --filter web test:articles:ssr
git diff --check
```

Runner CMS dan SSR web memakai hasil build. Jalankan full suite API jika
menyentuh shared runtime/validasi, sesuai backend guidelines. Laporkan command,
hasil sebenarnya, screenshot, dan batas verifikasi; jangan memakai laporan tes
historis sebagai hasil pekerjaan ini. Untuk perubahan dokumen rencana saja,
cukup pemeriksaan tautan/command dan `git diff --check`; tidak perlu build,
migration, atau tes aplikasi.

## Urutan kerja dan handoff rilis

- [ ] Baca konteks, periksa baseline source/diff, dan ambil baseline UI.
- [ ] Perbarui sanitizer body API serta tes kontrak HTML nofollow.
- [ ] Tambah checkbox dan round-trip atribut Link Tiptap pada CMS.
- [ ] Verifikasi draft/revisi/jadwal, API publik, HTML SSR, dan browser web.
- [ ] Jalankan pemeriksaan fungsional/responsive serta command yang relevan.
- [ ] Perbarui README API/CMS/web atau kontrak yang terdampak dan catat bukti.
- [ ] Siapkan handoff rilis dengan hasil tes dan dampak kompatibilitas.

Saat rilis diminta, API yang mempertahankan nofollow harus tersedia sebelum
editor CMS yang menawarkan checkbox; ikuti workflow CMS/API lalu web existing.
Jangan menganggap source lokal atau merge saja membuktikan image runtime telah
berganti. Uji staging dengan artikel nonproduction: centang → simpan draft →
buka ulang → publish → periksa rel di API dan HTML awal web → revisi untuk
menghapus centang → pastikan token hilang setelah publish berikutnya.

Rollback aplikasi tidak memerlukan rollback schema. Namun, API/CMS versi lama
dapat menghapus nofollow pada penulisan berikutnya; sertakan batas ini dalam
handoff rilis. Tidak ada perubahan database/VM atau publikasi artikel yang
diotorisasi hanya dengan membuat dokumen rencana ini.

**Selesai** ketika pilihan per link bertahan di seluruh alur CMS → API →
penyimpanan → public read → SSR/browser web, dapat dihapus kembali, dan tidak
mengurangi proteksi link atau mengubah area di luar body artikel.
