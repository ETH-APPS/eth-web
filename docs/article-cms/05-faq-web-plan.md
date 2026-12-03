# Rencana web publik FAQ per artikel

**Disusun 3 Desember 2026. Status: web diimplementasikan dan diuji lokal di `dev`; belum dirilis.**
Dokumen ini melanjutkan [rencana API](03-faq-api-plan.md) dan
[rencana CMS](04-faq-cms-plan.md). Rancangan dan baseline historis di bawah
diikuti oleh [hasil implementasi lokal](#hasil-implementasi-lokal).

## Bacaan wajib dan batas pelaksanaan

Agent pelaksana harus membaca seluruh dokumen pada bagian **Instruksi wajib
untuk agent pelaksana** di [rencana API](03-faq-api-plan.md) sampai selesai,
lalu rencana CMS dan dokumen ini. Secara khusus, baca
[AGENTS.md](../../AGENTS.md), [arsitektur frontend](../frontend-architecture.md),
[responsive guidelines](../responsive-guidelines.md),
[README web](../../apps/web/README.md),
[kontrak API FAQ](../../apps/api/README.md#faq-per-artikel), dan dokumentasi SEO
yang tercantum pada daftar bacaan tersebut.

Periksa instruksi turunan, branch `dev`, `git status`, `git diff`, dan
`git diff --cached`. Pertahankan pekerjaan API/CMS yang belum di-commit.
Scope implementasi: pembacaan/render FAQ artikel publik, tes, dan dokumentasi;
bukan perubahan kontrak backend, form CMS, FAQ statis layanan, atau deployment.
Gunakan dependency existing dan laporkan gap kontrak yang benar-benar ditemukan.
Promosi tetap lewat PR `dev` → `staging` → `main` yang direview/merge pengguna.

## Baseline dan sumber data

| Lokasi | Peran |
| --- | --- |
| [Detail artikel](../../apps/web/app/pages/(marketing)/artikel/[slug].vue) | Fetch detail dengan suspense untuk SSR, metadata/schema artikel, dan menyusun komponen. |
| [ArticleContent.vue](../../apps/web/app/components/marketing/blog/ArticleContent.vue) | Body/TOC, CTA, profil, tag/share, dan related article. |
| [Faq.vue](../../apps/web/app/components/marketing/sections/Faq.vue) | Pola tampilan FAQ yang sesuai screenshot pengguna; saat ini jawaban teks biasa. |
| [Konstanta FAQ](../../apps/web/app/constants/faq.ts) | Data FAQ halaman layanan existing, tetap statis pada cakupan ini. |
| [Shared types](../../apps/web/shared/types/article.ts) | Kontrak publik frontend; belum mendeklarasikan FAQ. |
| [Service artikel](../../apps/web/app/services/api/articles.ts) dan [composable detail](../../apps/web/app/composables/usePublishedArticle.ts) | Satu request detail artikel, tidak ada request FAQ terpisah. |
| [BFF detail](../../apps/web/server/api/articles/[slug].get.ts) | Meneruskan detail publik; no-store, error upstream existing. |
| [Plugin Vue Query](../../apps/web/app/plugins/vue-query.ts) | QueryClient per SSR request, dehydration/hydration, staleTime browser satu menit. |
| [Tes artikel](../../apps/web/tests/articles.test.ts) | Pola tes existing; belum membuktikan FAQ SSR/accordion. |

FAQ dibaca dari `GET /articles/:slug` bersama artikel. Data hanya ada pada
detail/mutasi lengkap, tidak pada kartu katalog/homepage/CMS. Tidak memakai
katalog lokal, konstanta layanan, CMS draft, atau database langsung sebagai
fallback untuk FAQ artikel.

## Kontrak detail dan state

Tambahkan tipe `ArticleFaq` dan `faq: ArticleFaq | null` pada `PublishedArticle`
di aplikasi web, mengikuti kontrak API. Jangan mengimpor tipe/source internal
backend atau memindahkan seluruh kontrak ke package baru hanya untuk fitur ini.

```ts
type ArticleFaq = {
  subtitle: string
  description: string
  items: { question: string; answerHtml: string }[]
}
```

- `null` berarti tidak menampilkan section, ruang kosong, atau judul FAQ.
  Array kosong/objek malformed tidak boleh menghasilkan accordion kosong.
- Normalisasi field absen dari API versi lama sebagai tidak tersedia saat
  peralihan rilis; jangan membuat FAQ rekaan atau menjatuhkan artikel yang valid
  hanya karena backend lama belum mengirim field tambahan.
- Jangan menerapkan batas input 10.000 karakter pada `answerHtml` response.
  Output yang sah dapat lebih panjang setelah normalisasi link server.
- Pertanyaan, subtitle, dan description adalah teks biasa. Hanya `answerHtml`
  dari detail publik tersanitasi yang boleh masuk jalur rich HTML.
- Pertahankan error halaman existing: artikel hilang/belum tayang 404; upstream
  bermasalah mengikuti penanganan 502. Jangan menyamarkan kegagalan detail
  menjadi artikel sukses dengan FAQ kosong.

Bila menambahkan adapter/guard, cek shape object/string/array tanpa double
assertion atau `any`; tidak perlu menyalin seluruh validator bisnis API.
Bedakan toleransi optional field lama dengan kegagalan request artikel.

## Penempatan dan desain yang direkomendasikan

Tempatkan FAQ **sesudah banner CTA dan sebelum profil penulis**, lewat slot
`faq` di kolom utama `MarketingBlogArticleContent`. Sidebar TOC, banner,
profil penulis, tag/share, dan related article mempertahankan susunan dan
visibilitas existing.

- Gunakan layout satu kolom dan ukuran font 90% dari FAQ semula pada tiap
  breakpoint: judul 50,4/108 px, subjudul 12,6/21,6 px, serta deskripsi,
  pertanyaan, dan jawaban 14,4 px. Ukuran ikon juga 90%; target sentuh
  accordion tidak ikut dikecilkan. FAQ layanan tetap memakai layout default.
- Tampilan link jawaban memakai warna primary dan underline yang konsisten
  dengan link body artikel. Paragraph/list mempunyai spacing lokal yang terbaca.
- Judul section H2, pertanyaan H3, dengan H1 artikel existing tetap satu.
  Tidak menambah CTA/banner kedua dari field FAQ; API tidak mengirim field CTA.
- FAQ adalah section tersendiri; TOC body tetap dihasilkan dari H2/H3 bodyHtml.
  Menambahkan navigasi FAQ ke TOC bukan syarat tahap ini.

Screenshot pengguna hanya referensi desktop. Bila frame Figma tersedia, periksa
mobile 390px dan desktop 1440px sebelum menetapkan nilai visual. Jika tidak,
pertahankan pola existing serta dokumentasikan keterbatasan. Jangan mengklaim
hasil sama persis dengan Figma hanya berdasarkan screenshot desktop.

## Reuse accordion tanpa regresi halaman layanan

Rekomendasi perubahan minimum pada `MarketingSectionsFaq`:

1. Persempit kebutuhan prop content ke subtitle, description, dan items dengan
   question serta optional plain-text answer. Objek `MarketingFaqContent`
   existing tetap kompatibel; quote fields tidak wajib untuk artikel.
2. Tambah named scoped slot `answer` yang memberi indeks item. Fallback slot
   mempertahankan `<p>`/class serta interpolasi `faq.answer` existing persis.
   Jangan mengganti jawaban semua halaman menjadi `v-html`.
3. Slot harus berada di luar pembungkus `<p>` fallback agar paragraf/list HTML
   tidak menghasilkan nested paragraph invalid atau hydration mismatch.
4. Wrapper khusus artikel, misalnya `MarketingBlogArticleFaq.vue`, menerima
   `ArticleFaq`, memakai tampilan section existing, dan mengisi slot jawaban
   dengan `faq.items[index].answerHtml` dari API publik.

Pertahankan default slot existing (yang dipakai CTA oleh sebagian halaman),
default props, DOM/class fallback, urutan accordion, serta interaction halaman
layanan. Tidak menyalin HTML ke field `answer` teks biasa atau mengubah konstanta
FAQ statis menjadi HTML untuk memudahkan adapter. Jika reuse slot tidak dapat
mempertahankan hasil existing, gunakan wrapper/presentasi artikel terisolasi
dan catat alasan tanpa refactor oportunistik seluruh FAQ.

Pasang wrapper dengan key berdasarkan slug supaya perpindahan artikel mereset
state accordion. Gunakan ID section deterministik, misalnya `article-faq`,
yang unik dalam halaman dan sama saat SSR/hydration. Untuk artikel dengan satu
item, pilih indeks terbuka yang valid; dua atau lebih dapat mengikuti default
item kedua existing. Jangan mengubah default halaman layanan untuk kebutuhan ini.

## Render jawaban dan aksesibilitas

HTML rich answer hanya berasal dari kontrak publik yang disanitasi API.
Tidak ada input user/query, raw draft, atau localStorage yang dipasang ke
`v-html`. Frontend tidak mengimpor sanitizer backend atau memasang sanitizer
dependency baru sebagai bagian wiring renderer.

- Render paragraph, strong/em, br, anchor, ul/ol/li tanpa memotong HTML.
  Pertahankan href serta `target="_blank" rel="noopener noreferrer"` dari API;
  tidak mengubah semua link menjadi router click handler.
- Gunakan CSS lokal untuk link/list/paragraph, `min-w-0`, dan wrapping teks/URL
  panjang. Hindari CSS global yang mengubah FAQ layanan atau typography body.
- Button pertanyaan memiliki nama yang jelas, `aria-expanded`, serta
  `aria-controls` yang menunjuk panel. Tombol minimal 44×44px, focus terlihat,
  Enter/Space berfungsi, dan link dapat difokuskan saat panel terbuka.
- Panel tertutup tidak menahan link dalam tab order: pertahankan `inert` dan
  `aria-hidden` yang sesuai state. Jangan menjadikan seluruh jawaban satu button.
- Isi jawaban tetap ada pada DOM SSR meskipun accordion tertutup. Gunakan
  hide/collapse existing, bukan fetch/mount jawaban pertama kali setelah klik.
- Hormati reduced motion pada section artikel; jangan menambah animasi yang
  mengubah perilaku atau kecepatan halaman layanan tanpa kebutuhan.

## SSR, cache, dan SEO

FAQ ikut fetch suspense detail yang sudah ada, didehydrate bersama query
artikel, dan hydrate tanpa request tambahan khusus FAQ. Periksa HTML awal
memuat pengantar, pertanyaan, jawaban, serta anchor sebelum JavaScript browser.

- Query key tetap per slug; navigasi A → B → artikel tanpa FAQ tidak boleh
  meninggalkan jawaban, state accordion, atau metadata artikel A.
- Simpan CMS tidak menginvalidasi QueryClient tab web yang terpisah. Perubahan
  terlihat pada fetch/reload berikutnya sesuai cache existing (staleTime browser
  60 detik), bukan live push. Tidak menambah polling/invalidation lintas aplikasi.
- Pertahankan canonical, title/description, SEO keywords, Open Graph cover,
  dan `BlogPosting` existing. Sitemap sudah memakai updatedAt API; tidak perlu
  slug FAQ, entry sitemap, atau route detail FAQ baru.
- Penambahan `FAQPage` JSON-LD bukan syarat fitur ini. Default tahap ini menjaga
  schema existing. Jika diminta pada pekerjaan SEO berikutnya, gunakan FAQ yang
  benar-benar tampil sebagai sumber yang sama, escape JSON-LD dengan benar,
  dan uji cleanup saat navigasi; jangan menjanjikan rich result Google.

Jangan membangun ulang katalog statis untuk FAQ atau mengklaim seluruh konten
lama sudah dimigrasikan sebagai efek samping perubahan ini.

## Baseline visual dan matriks wajib

Sebelum edit, simpan baseline 390px/1440px untuk artikel dengan/tanpa FAQ dan
halaman yang memakai FAQ existing, setidaknya satu layanan serta home. Inventaris
seluruh consumer Faq.vue; setelah perubahan slot, periksa setiap consumer
terpengaruh, bukan hanya satu halaman sampel.

Jalankan **320, 390, 768, 1023, 1024, 1280, 1440px** dan laptop pendek.
Periksa horizontal overflow, paragraf/link panjang, lists, 1 dan 20 pertanyaan,
accordion terbuka/tertutup, keyboard/focus, dan navbar 1023/1024px. Screenshot
wajib 390px/1440px serta perbandingan baseline; catat metode dan hasil.

Penambahan FAQ memang menggeser footer pada artikel yang mempunyai FAQ.
Area artikel existing dan halaman tanpa FAQ harus tetap sama; FAQ layanan pada
1440px tidak boleh berubah akibat slot/tipe prop baru. Jika menyentuh shared
`packages/ui`, verifikasi consumer CMS dan web terkait. Jangan menyelesaikan
overflow dengan menyembunyikan konten yang semestinya diperbaiki layoutnya.

## Checklist implementasi dan pengujian

- [x] Baca konteks wajib, periksa diff dan handoff CMS, ambil baseline.
- [x] Tambah tipe detail FAQ/null dan adapter bentuk respons.
- [x] Tambah slot answer dengan fallback identik, lalu wrapper FAQ artikel.
- [x] Pasang section antara banner CTA dan profil penulis, hanya untuk FAQ valid.
- [x] Pastikan link/list styling lokal, state per slug, dan akses keyboard.
- [x] Verifikasi SSR/hydration, status HTTP, cache existing, serta metadata.
- [x] Jalankan tes/viewport/regresi seluruh consumer FAQ.
- [x] Perbarui README web dan bukti handoff tanpa mengklaim deployment selesai.

| Skenario | Bukti penerimaan |
| --- | --- |
| Artikel aktif/null | Dua artikel menampilkan FAQ masing-masing; artikel null/field absen tidak mempunyai section/ruang kosong, body tetap benar. |
| Rich answer | Paragraf, lists, bold/italic, link internal/eksternal, Unicode, URL panjang, dan output HTML >10.000 tampil utuh. |
| SSR | HTML awal memuat semua Q/A dan anchor, canonical/BlogPosting benar, satu H1, hydration tanpa warning/mismatch. |
| Navigasi/cache | A → B → tanpa FAQ dan back/forward tidak menyisakan FAQ sebelumnya; perubahan API muncul setelah fetch yang sesuai tanpa rebuild. |
| Accordion | 1/20 item, default terbuka valid, buka/tutup, focus/tab/link, reduced motion, ID dan aria konsisten. |
| Error/jadwal | Artikel hilang/belum tayang 404; API error tetap ditangani sebagai error halaman, tidak fallback ke FAQ layanan. |
| Regresi | FAQ home/layanan, default slot CTA, body/TOC, profil, tag/share, related article, dan metadata tetap berfungsi. |
| End-to-end | Setelah implementasi CMS tersedia: create/edit/reorder/hapus section serta publish/jadwal menghasilkan FAQ web yang benar saat public read berlaku. |

Gunakan API/storage simulasi atau backend/database test terisolasi. Tambahkan
coverage yang menguji SSR/render/interaksi nyata, bukan hanya transformasi
helper. Tooling browser otomatis belum otomatis tersedia karena ada test Node;
gunakan tooling existing dan dokumentasikan manual/browser checks jika perlu.
Jangan menambah framework/dependency tanpa membahas kebutuhannya.

Command existing dari root:

```sh
pnpm --filter web test:articles
pnpm --filter web typecheck
pnpm --filter web build
git diff --check
```

Tambahkan command tes FAQ/SSR hanya bila runner-nya benar-benar tersedia dan
didokumentasikan. Build tidak menggantikan pembacaan raw HTML/status runtime
atau matriks viewport. Perubahan CMS/shared memerlukan pemeriksaan consumer
yang relevan; tidak perlu mengulang full API suite untuk wiring web saja.

## Kriteria selesai dan rilis

**Web selesai** ketika FAQ dari API tampil sesuai artikel pada SSR dan browser,
link/accordion dapat digunakan, section null tidak muncul, seluruh viewport
dan regresi consumer lulus, serta tidak ada perubahan tampilan FAQ layanan.
Laporkan hasil pengujian sebenarnya, screenshot, dan keterbatasan referensi.

Penerimaan lokal tidak berarti fitur live. Sebelum promosi, periksa API tujuan
sudah mempunyai migration/kontrak FAQ serta CMS tujuan sudah mendukung authoring.
Staging menguji create → draft/edit/publish → public read → web; production
melalui PR yang disetujui pengguna. Pekerjaan dokumentasi ini tidak melakukan
deployment atau perubahan database environment rilis.

## Hasil implementasi lokal

- Detail menggunakan fetch yang sama. Field FAQ absen, null, kosong, atau
  malformed dinormalisasi menjadi `null`. Tidak ada request, cache key,
  schema JSON-LD, atau route baru. `ArticleFaq` memakai slot rich answer lokal;
  fallback `<p>` teks biasa dan default slot CTA tetap dipakai konsumen existing.
- `pnpm --filter web test:articles` (2 tes), `typecheck`, `build`, dan
  `git diff --check` lulus. `pnpm --filter web test:articles:ssr` memakai hasil
  build Nitro dan API loopback terisolasi. Raw HTML HTTP 200 memuat jawaban
  tertutup dan anchor lengkap (>10.000 karakter), satu H1, canonical, metadata,
  dan `BlogPosting`. HTTP 404 (hilang/belum tayang) dan 502 (upstream gagal)
  lulus; BFF tetap `no-store`.
- Chrome headless lulus pada 320×780, 390×844, 768×900, 1023×900, 1024×900,
  1280×900, 1440×1000, dan 1280×540: overflow, URL panjang, keyboard
  Enter/Space/Tab, focus link, panel tertutup `inert`, reduced motion, dan
  breakpoint navbar. Navigasi SPA antarartikel, back/forward, serta reload
  setelah perubahan fixture mempertahankan behavior fetch/cache existing;
  tidak ada hydration mismatch atau fetch ulang detail awal dari browser.
- Baseline sebelum edit dan screenshot sesudah di `/tmp/web-faq-artifacts/`:
  `article-faq-open-{390,1440}.png`, `article-faq-collapsed-{390,1440}.png`, dan
  `before-*`/`after-*` untuk artikel aktif/null, home dan layanan. Screenshot
  tersebut mencatat penempatan awal sebelum revisi layout ringkas. Pada perbandingan 17
  route consumer × 2 viewport, DOM FAQ, state setelah toggle, dan markup
  setelah FAQ cocok setelah normalisasi Vue slot markers dan origin fixture.
  Sebanyak 33/34 pasangan PNG FAQ existing identik; PNG home desktop tidak
  byte-identik. Screenshot bagian atas artikel tanpa FAQ identik pada kedua
  ukuran; footer artikel aktif bergeser karena penambahan section.
- Revisi ringkas: tes SSR memeriksa urutan body → CTA → FAQ → penulis → related.
  Chrome lulus pada matriks viewport yang sama; 34/34 snapshot DOM, state
  accordion, dan CTA home/layanan cocok setelah normalisasi urutan class.
  Screenshot revisi: `article-faq-compact-{open,collapsed}-{390,1440}.png`.
- Frame Figma 390/1440 dan file screenshot desain tidak tersedia di workspace.
  Ini bukan validasi pixel-accurate terhadap Figma, uji lintas browser, atau
  penerimaan end-to-end CMS → database → public read di staging. Tidak ada
  deployment, merge branch rilis, atau modifikasi API/CMS untuk tahap web ini.
