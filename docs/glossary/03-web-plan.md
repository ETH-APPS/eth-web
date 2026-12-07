# Plan web publik glosarium

**Status: rencana, belum diimplementasikan.** Mulai setelah kontrak API dan
form CMS diserahkan untuk diperiksa menurut [overview](00-overview.md).
Baca [AGENTS.md](../../AGENTS.md), [arsitektur frontend](../frontend-architecture.md),
[responsive guidelines](../responsive-guidelines.md), [README web](../../apps/web/README.md),
[frontend artikel](../article-cms/02-frontend-plan.md),
[progres SEO](../seo/progress.md), dan [rencana SEO](../seo/next-plan.md).
Periksa source, staged/unstaged diff, serta kedua frame Figma 390/1440 jika
tersedia sebelum mengedit. Gambar pengguna menunjukkan arah halaman desktop;
itu belum menyediakan dua endpoint Figma. Pertahankan pola visual existing dan
laporkan keterbatasan perbandingan bila frame tidak tersedia.

## Sumber data dan navigasi

Ganti [useGlossaryData.ts](../../apps/web/app/composables/useGlossaryData.ts)
yang membuat istilah lorem ipsum dengan `GET /glossary` dari API. Pakai pola
artikel existing: service Axios, composable Vue Query, BFF same-origin untuk
browser, dan request server ke API privat saat SSR. Satu respons menyediakan
`id`, `keyword`, `letter`, serta `article.slug/title`; tidak ada fetch detail
per keyword. Jangan membuat katalog glosarium hardcode atau fallback lorem
ipsum ketika API gagal. Cache browser boleh mengikuti stale time artikel
existing, tetapi SSR request baru membaca API agar perubahan CMS tampil tanpa
build ulang.

Pada [halaman utama](<../../apps/web/app/pages/(marketing)/glossary/index.vue>):

- Pertahankan layout referensi A–Z, tiga kolom desktop, pencarian, dan pola
  “View more”, tetapi hitungan dan isi berasal dari respons nyata. Kelompok
  kosong tidak menampilkan istilah rekaan. Huruf tanpa entri tidak boleh
  membawa pengguna ke daftar kosong yang terindeks.
- Pencarian lokal memfilter keyword yang ada pada respons; tampilkan jumlah
  yang benar dan empty state. Teks placeholder/pengantar yang masih lorem
  ipsum diganti dengan copy editorial final sebelum aktivasi publik.
- Setiap keyword berupa `NuxtLink` ke `/artikel/${encodeURIComponent(article.slug)}`.
  Judul artikel target boleh dipakai sebagai konteks aksesibilitas, tetapi label
  yang terlihat tetap keyword dari CMS. Jangan arahkan ke route detail istilah.

Pada [halaman per huruf](<../../apps/web/app/pages/(marketing)/glossary/[letter]/index.vue>),
gunakan daftar API yang sama dan tampilkan semua keyword untuk huruf tersebut.
Huruf yang tidak dikenal atau tidak punya entri menghasilkan HTTP 404 saat SSR.
Ubah validasi yang sekarang bergantung pada data statis agar tidak memberi 200
untuk halaman kosong. Pencarian halaman huruf tetap menyaring data huruf itu.

[Route detail placeholder](<../../apps/web/app/pages/(marketing)/glossary/[letter]/[slug].vue>)
tidak lagi dipakai untuk tautan baru. Hapus route atau pertahankan 404 yang
jelas; jangan menerbitkan definisi generik dari judul keyword. Tinjau semua
tautan internal yang masih menunjuk route detail sebelum mengaktifkan menu.
Aktifkan kembali link glosarium pada menu desktop/mobile setelah root dan
halaman huruf bekerja dengan data nyata. Jika API kosong, root menampilkan
empty state; jika API gagal, tampilkan error/retry, bukan daftar kosong palsu.

## SSR, SEO, dan rilis konten

- Hilangkan `glossary-unavailable` dari root dan halaman huruf hanya setelah
  API tujuan siap dan konten nyata sudah disetujui. Rilis CMS/API lebih dahulu;
  isi keyword pada environment yang sesuai; lalu rilis web. Staging dan
  production memakai database terpisah, jadi entri staging tidak otomatis
  tersedia di production.
- HTML awal root dan halaman huruf harus memuat keyword serta tautan artikel.
  Pastikan hanya satu H1, canonical memakai origin environment, title/description
  akurat terhadap konten, dan 404 tidak membawa canonical/schema konten
  glosarium. Jangan menambah schema glossary/detail yang belum dibutuhkan;
  [rencana SEO](../seo/next-plan.md) memang menundanya.
- Sitemap existing mengecualikan glosarium placeholder. Setelah konten final
  tersedia, tambahkan root dan **hanya huruf yang punya entri** ke sitemap
  dinamis dari API (misalnya sitemap glosarium tersendiri pada sitemap index).
  Jangan masukkan route detail istilah, huruf kosong, atau URL artikel sebagai
  duplikat baru. Jangan isi `lastmod` tanpa tanggal perubahan halaman yang dapat
  dipercaya. Pertahankan sitemap halaman statis agar tidak bergantung pada
  API glosarium. Verifikasi origin staging/production, robots, noindex staging,
  dan target HTTP 200 pada environment yang dirilis.
- Web tidak menyimpan URL tujuan; slug artikel berasal dari respons API.
  Artikel yang masih direferensikan dilindungi saat delete oleh API. Perubahan
  keyword atau tujuan terlihat pada request/fetch berikutnya sesuai cache,
  tanpa push real-time dari CMS.

## Responsive dan pemeriksaan regresi

Gunakan source UI existing sebagai baseline sebelum mengubahnya. Untuk perubahan
yang hanya menyentuh mobile/tablet, ambil screenshot desktop 1440 sebelum edit
dan pastikan hasilnya identik sesudahnya seperti [pedoman responsive](../responsive-guidelines.md).
Jangan mendesain tablet baru. Uji 320, 390, 768, 1023, 1024, 1280, 1440 px
serta laptop pendek; periksa overflow, keyword/URL panjang, pencarian, “View
more”, fokus keyboard, tap target, dan perpindahan navbar tepat 1023/1024.
Ambil screenshot 390/1440 serta bandingkan dengan referensi yang tersedia.

Uji root kosong, satu huruf, banyak huruf, `#`, puluhan keyword satu huruf,
keyword yang menuju artikel sama, pencarian tidak cocok, 404 huruf/route detail,
serta kegagalan upstream. Raw HTML SSR harus berisi tautan artikel; klik pada
browser harus membuka detail artikel yang benar tanpa hydration mismatch.
Periksa regresi halaman `/artikel`, menu, sitemap artikel, dan FAQ artikel
yang tidak terkait.

## Verifikasi dan handoff agent web

1. Tambah tes yang memeriksa SSR HTTP/HTML dan interaksi nyata dengan API fake
   terisolasi. Tes helper yang hanya mengelompokkan array belum cukup. Gunakan
   runner web existing; jangan menambah framework/dependency tanpa kebutuhan
   yang dibahas. Uji BFF forwarding dan 404/502.
2. Jalankan `pnpm --filter web test:articles` bila komponen artikel/menu/shared
   tersentuh, tes glosarium baru yang didokumentasikan, `pnpm --filter web typecheck`,
   `pnpm --filter web build`, tes sitemap terkait, dan `git diff --check`.
   Tes SSR/BFF yang memerlukan hasil build dijalankan sesudah build.
3. Jalankan matriks viewport dan simpan bukti screenshot/overflow. Uji browser
   terhadap link artikel, pencarian, keyboard, serta navigasi root ↔ huruf.
4. Perbarui README web dan catatan SEO setelah behavior nyata tersedia.
   **Kirim laporan handoff** sesuai [format wajib](00-overview.md#format-laporan-wajib-dari-setiap-agent-pelaksana),
   termasuk data/URL fixture, status SSR/sitemap, hasil viewport, dan batas
   verifikasi staging/production.

Agent pemeriksa membandingkan diff dan HTML/browser dengan kontrak API serta
gambar referensi, lalu menilai kesiapan smoke staging. Tes lokal web tidak
berarti konten production sudah final atau feature sudah live.
