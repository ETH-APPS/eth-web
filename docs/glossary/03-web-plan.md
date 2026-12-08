# Plan web publik glosarium

**8 Desember 2026: web diimplementasikan lokal, default-off; belum siap rilis.**
Mulai setelah kontrak nullable API dan penyesuaian CMS diserahkan untuk diperiksa
menurut [overview](00-overview.md). Versi API/CMS yang direview 7 Desember masih
mewajibkan artikel; hasil tes versi itu belum membuktikan kontrak nullable.
Lihat handoff di akhir dokumen untuk status implementasi dan verifikasi.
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
`id`, `keyword`, `letter`, serta `article: { id, slug, title } | null`;
tidak ada fetch detail per keyword. Field article selalu hadir. Bedakan
keyword nyata yang belum mempunyai artikel dengan data lorem ipsum yang
dibuat FE. Jangan membuat katalog glosarium hardcode atau fallback lorem
ipsum ketika API gagal. Cache browser boleh mengikuti stale time artikel
existing, tetapi SSR request baru membaca API agar perubahan CMS tampil tanpa
build ulang.

Pada [halaman utama dan huruf](<../../apps/web/app/pages/(marketing)/glossary/[[letter]].vue>):

- Pertahankan layout referensi A–Z, tiga kolom desktop, pencarian, dan pola
  “View more”, tetapi hitungan dan isi berasal dari respons nyata. Kelompok
  kosong tidak menampilkan istilah rekaan. Huruf tanpa entri tidak boleh
  membawa pengguna ke daftar kosong yang terindeks.
- Pencarian lokal memfilter keyword yang ada pada respons; tampilkan jumlah
  yang benar dan empty state. Teks placeholder/pengantar yang masih lorem
  ipsum diganti dengan copy editorial final sebelum aktivasi publik.
- Keyword dengan article non-null berupa `NuxtLink` ke `/artikel/${encodeURIComponent(article.slug)}`.
  Judul artikel target boleh dipakai sebagai konteks aksesibilitas, tetapi label
  yang terlihat tetap keyword dari CMS. Jangan arahkan ke route detail istilah.
- Keyword dengan `article: null` tetap tampil sebagai teks biasa pada posisi
  yang sama dalam daftar. Jangan membuat NuxtLink, `href="#"`, URL kosong,
  button palsu, tab stop, click handler, ikon panah tujuan, atau hover navigasi
  untuk entri itu. Tidak ada halaman definisi/detail sementara atau artikel
  generik yang dibuat FE. Label keyword tetap teks dari CMS, tanpa lorem ipsum.

Pada halaman per huruf,
gunakan daftar API yang sama dan tampilkan semua keyword untuk huruf tersebut.
Huruf yang tidak dikenal atau tidak punya entri menghasilkan HTTP 404 saat SSR.
Entri tanpa artikel tetap dihitung sebagai isi huruf: misalnya satu keyword B
dengan article null membuat `/glossary/b` valid 200, bukan 404.
Ubah validasi yang sekarang bergantung pada data statis agar tidak memberi 200
untuk halaman kosong. Pencarian halaman huruf tetap menyaring data huruf itu.

Route detail placeholder tidak lagi dipakai untuk tautan baru. Hapus route atau pertahankan 404 yang
jelas; jangan menerbitkan definisi generik dari judul keyword. Tinjau semua
tautan internal yang masih menunjuk route detail sebelum mengaktifkan menu.
Aktifkan kembali link glosarium pada menu desktop/mobile setelah root dan
halaman huruf bekerja dengan data nyata. Jika API kosong, root menampilkan
empty state; jika API gagal, tampilkan error/retry, bukan daftar kosong palsu.

## Pengelompokan, pencarian, dan pilihan huruf

Perilaku ini mengikuti tiga referensi pengguna dan klarifikasi 7 Desember 2026.
Bagian ini menetapkan kebutuhan implementasi, bukan bukti UI sudah dibuat.

1. `GET /glossary` menyediakan array datar lengkap. Browser tidak mengirim
   `q`, `letter`, `page`, atau `limit` ke BE. Simpan satu sumber server state
   dengan Vue Query, lalu turunkan hasil tampilan menggunakan `computed`.
2. Tampilan awal `/glossary` mengelompokkan keyword menurut `letter` dari BE:
   A–Z, lalu `#`. Jangan menentukan grup dari judul artikel tujuan atau
   menghitung ulang huruf dengan aturan berbeda di FE. Kelompok kosong dihilangkan.
   Entri null ikut pengelompokan, bukan dibuang dengan filter `entry.article`.
3. Pencarian mencocokkan substring keyword tanpa membedakan kapital. Cari pada
   seluruh entri, termasuk keyword yang belum tampak karena “View more”.
   Tampilkan hanya kelompok dengan hasil, rapatkan grid, dan hitung total
   hasil sebelum pembatasan jumlah yang terlihat. Contoh pencarian `sea freight`
   dapat menghasilkan B (`Biaya Sea Freight`), C (`Cara Menghitung Sea Freight`),
   dan S (`Sea Freight`) bila ketiga keyword itu memang tersedia.
   Keyword tanpa artikel tetap cocok dengan pencarian dan ikut jumlah hasil.
4. Navigasi alfabet tetap terlihat. Huruf tanpa entri/hasil pencarian menjadi
   redup dan tidak interaktif, tanpa tautan ke halaman kosong. Klik huruf yang
   tersedia membuka `/glossary/<huruf-kecil>`; `#` memakai `/glossary/other`.
   Huruf halaman aktif ditandai, termasuk atribut aksesibilitas yang sesuai.
5. Halaman huruf hanya menampilkan keyword huruf itu, semuanya dalam grid tiga
   kolom desktop seperti referensi ketiga. Filter huruf dan pencarian digabung
   dengan AND. Pencarian yang tidak cocok menghasilkan empty state 200, bukan
   404; 404 ditentukan dari ada/tidaknya entri huruf sebelum pencarian.
6. Gunakan query `q` pada route web untuk menyimpan pencarian saat pindah huruf,
   kembali ke semua istilah, atau memakai back/forward. Query UI ini tidak
   diteruskan ke API. Tentukan indexing/canonical state pencarian mengikuti
   kebijakan hasil pencarian existing; URL `?q=...` tidak masuk sitemap.
7. “View more” hanya membuka sisa keyword dalam kelompok halaman utama;
   bukan pengambilan halaman API berikutnya atau pembukaan halaman detail istilah.
   Tombol hanya hadir jika kelompok punya tambahan, jumlah tambahannya akurat,
   dan state ekspansi direset ketika pencarian berubah. Jangan memotong array
   sebelum pencarian atau menyimpan katalog hasil filter sebagai state kedua.
   Hitungan dan tambahan keyword mencakup entri dengan maupun tanpa artikel.
8. SSR menjalankan pembacaan dan derivasi data yang sama, sehingga keyword,
   grup yang sesuai, teks tanpa tautan untuk null, dan link untuk artikel terbit
   tersedia pada HTML awal. Navigasi browser boleh memakai cache existing;
   direct request SSR baru membaca API.

Uji kombinasi tanpa pencarian, pencarian lintas huruf, pencarian pada satu
huruf, huruf tanpa entri, pencarian tanpa hasil, `#`, “View more”, serta
back/forward dan reload. Keyword bertujuan tetap menuju artikel, bukan detail
glosarium. Keyword null tetap teks biasa.

## SSR, SEO, dan rilis konten

- Aktifkan `NUXT_PUBLIC_GLOSSARY_ENABLED=true` hanya setelah API tujuan siap
  dan konten nyata sudah disetujui. Rilis CMS/API lebih dahulu;
  isi keyword pada environment yang sesuai; lalu rilis web. Staging dan
  production memakai database terpisah, jadi entri staging tidak otomatis
  tersedia di production.
  Konten yang disetujui boleh mencakup keyword tanpa artikel; jangan mensyaratkan
  semua keyword memiliki artikel sebelum aktivasi. Ini tetap membutuhkan review
  editorial, bukan alasan mengaktifkan data lorem ipsum atau fallback rekaan.
- HTML awal root dan halaman huruf harus memuat semua keyword; hanya entri
  bertujuan mempunyai tautan artikel. Guard tipe/adapter/renderer harus aman
  untuk article null; jangan menyamakan null yang sah dengan kegagalan upstream.
  Pastikan hanya satu H1, canonical memakai origin environment, title/description
  akurat terhadap konten, dan 404 tidak membawa canonical/schema konten
  glosarium. Jangan menambah schema glossary/detail yang belum dibutuhkan;
  [rencana SEO](../seo/next-plan.md) memang menundanya.
- Sitemap existing mengecualikan glosarium placeholder. Setelah konten final
  tersedia, tambahkan root dan **hanya huruf yang punya entri** ke sitemap
  dinamis dari API (misalnya sitemap glosarium tersendiri pada sitemap index).
  Huruf yang hanya berisi keyword tanpa artikel tetap mempunyai konten nyata;
  sertakan berdasarkan keberadaan entri dan persetujuan editorial, bukan jumlah link.
  Jangan masukkan route detail istilah, huruf kosong, atau URL artikel sebagai
  duplikat baru. Jangan isi `lastmod` tanpa tanggal perubahan halaman yang dapat
  dipercaya. Pertahankan sitemap halaman statis agar tidak bergantung pada
  API glosarium. Verifikasi origin staging/production, robots, noindex staging,
  dan target HTTP 200 pada environment yang dirilis.
- Web tidak menyimpan URL tujuan; slug artikel berasal dari respons API.
  Artikel yang masih direferensikan dilindungi saat delete oleh API. Perubahan
  keyword, pasang tujuan, atau pelepasan tujuan menjadi null terlihat pada
  request/fetch berikutnya sesuai cache; link berubah menjadi teks atau sebaliknya,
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
campuran object/null, seluruh entri null, keyword yang menuju artikel sama,
pencarian tidak cocok, 404 huruf/route detail, serta kegagalan upstream.
Raw HTML SSR harus memuat teks untuk entri null dan tautan untuk entri bertujuan;
klik link harus membuka artikel yang benar tanpa hydration mismatch. Entri null
tidak menerima fokus/click navigasi, tetapi tetap ditemukan pada pencarian.
Periksa regresi halaman `/artikel`, menu, sitemap artikel, dan FAQ artikel
yang tidak terkait.

## Verifikasi dan handoff agent web

1. Tambah tes yang memeriksa SSR HTTP/HTML dan interaksi nyata dengan API fake
   terisolasi. Tes helper yang hanya mengelompokkan array belum cukup. Gunakan
   runner web existing; jangan menambah framework/dependency tanpa kebutuhan
   yang dibahas. Uji BFF forwarding null/object dan 404/502.
2. Jalankan `pnpm --filter web test:articles` bila komponen artikel/menu/shared
   tersentuh, tes glosarium baru yang didokumentasikan, `pnpm --filter web typecheck`,
   `pnpm --filter web build`, tes sitemap terkait, dan `git diff --check`.
   Tes SSR/BFF yang memerlukan hasil build dijalankan sesudah build.
3. Jalankan matriks viewport dan simpan bukti screenshot/overflow. Uji browser
   terhadap link artikel, pencarian, keyboard, serta navigasi root ↔ huruf.
   Uji juga urutan data null → artikel → null pada fetch/reload berikutnya:
   keyword/kelompok/hitungan tetap benar, anchor dan indikator navigasi hanya
   ada ketika artikel tersedia, serta tidak ada href `undefined`/detail rekaan.
4. Perbarui README web dan catatan SEO setelah behavior nyata tersedia.
   **Kirim laporan handoff** sesuai [format wajib](00-overview.md#format-laporan-wajib-dari-setiap-agent-pelaksana),
   termasuk data/URL fixture, status SSR/sitemap, hasil viewport, dan batas
   verifikasi staging/production.

Agent pemeriksa membandingkan diff dan HTML/browser dengan kontrak API serta
gambar referensi, lalu menilai kesiapan smoke staging. Tes lokal web tidak
berarti konten production sudah final atau feature sudah live.

## Handoff implementasi lokal

- **Scope:** route bersama `apps/web/app/pages/(marketing)/glossary/[[letter]].vue`,
  `GlossaryTerm.vue`, composable/query dan service Axios mengganti katalog mock;
  route detail lama dihapus dan audit internal tidak menemukan link ke sana.
  Tipe dan validasi payload dipakai bersama dengan BFF dan sitemap dinamis.
  Toggle runtime dipakai guard route, menu Insights, BFF dan sitemap; canonical
  glosarium ditangani oleh halaman yang memberi konten valid. README, contoh
  environment, test scripts/fixtures dan catatan SEO diperbarui. Tidak ada
  perubahan API, CMS, DB, migration atau dependency selama tahap web.
- **Kontrak:** browser `GET /api/glossary`, SSR `GET /glossary` ke API privat;
  keduanya membaca seluruh array tanpa parameter upstream. Fixture kosong
  `{ request_id, data: [] }` memberi root 200 dan halaman huruf 404. Contoh
  `{ id: 'same', keyword: 'CBM', letter: 'C', article: null }` memberi `/glossary/c`
  200 dengan teks biasa; ketika target `panduan-sea-freight` dipasang, keyword
  yang sama menaut ke `/artikel/panduan-sea-freight`. Pencarian dengan hasil nol
  pada huruf valid tetap 200. SSR gagal membaca katalog memberi 502 dengan
  retry; BFF mempertahankan status HTTP upstream (mis. 404/503), atau 502 saat
  transport/payload gagal. Fitur off mengembalikan 404 tanpa fetch upstream.
- **Tes:** `pnpm --filter web typecheck` dan `build` lulus. Setelah build,
  `test:glossary` (5), `test:glossary:browser` (1), `test:sitemaps` (3),
  `test:articles` (2), `test:articles:ssr` (1), `test:articles:browser` (1),
  `test:footer:ssr` (1), dan `test:rmb-rate` (9) lulus dengan `pnpm --filter web`.
  Tes browser menggunakan `CHROME_BIN` lokal; API fixture loopback mencakup
  mixed/all-null, null → linked → null, 32 entri, dan pencarian `SEA FREIGHT`
  yang menemukan entri melewati preview. Fixture menguji retry setelah gagal
  di SSR maupun saat client navigation, dan tautan tidak mismatch saat hydration.
  Smoke read-only pada API lokal `127.0.0.1:3001` memberi API/BFF/SSR 200 dengan
  0 entri; mixed/null-only dan perubahan target diverifikasi dengan fixture,
  bukan dengan mengisi database lokal.
- **Viewport:** 320×800, 390×844, 768×900, 1023×900, 1024×900, 1280×900,
  1440×900, dan 1280×540 lulus pemeriksaan root/huruf, overflow teks panjang,
  kontrol dan breakpoint navbar. Pemeriksaan awal menemukan target huruf terlalu
  sempit pada 390; perubahan ke tujuh kolom memenuhi target 44 px. Screenshot
  `/tmp/web-glossary-review/baseline-{390,1440}.png` berasal dari `git archive`
  dengan guard dilewati **hanya** di salinan itu. Pembanding fixture disimpan
  di `/tmp/web-glossary-review/after/glossary-{390,1440}.png` dan
  `after/glossary-letter-{390,1440}.png` pada direktori yang sama. Tiga kolom
  desktop tetap ada; tampilan mobile baseline yang terpotong tidak terulang.
  Tidak ada frame Figma yang dapat diakses; ini bukan perbandingan pixel-identik.
- **Aktivasi/review:** uji dengan fixture, atau jalankan build lokal dengan
  `NUXT_PUBLIC_GLOSSARY_ENABLED=true`, `NUXT_API_BASE_URL` privat lokal, dan
  `NUXT_PUBLIC_SITE_URL` origin web lokal. Default tetap `false`; jangan aktifkan
  publik sebelum review editorial, validasi katalog+target artikel dan smoke
  staging (termasuk origin, HTTP, robots/noindex dan sitemap). Tidak ada
  verifikasi staging/production atau persetujuan editorial pada tahap ini.
- **Git:** `dev` mulai dari `8bb52fe7e690f17c0a1a0af8073c0d3299325d55`, bukan
  `49c133c` dari catatan lama. Worktree dan index awal bersih; diff kosong cocok
  dengan kedua snapshot sebelum edit. `git diff --check` dan
  `git diff --cached --check` lulus; index tidak diubah selama implementasi.
  Tidak ada deploy atau aktivasi publik pada tahap ini.
