# Plan web publik glosarium

**Revisi 8 Desember 2026: web masih rencana, dengan artikel tujuan opsional.**
Mulai setelah kontrak nullable API dan penyesuaian CMS diserahkan untuk diperiksa
menurut [overview](00-overview.md). Versi API/CMS yang direview 7 Desember masih
mewajibkan artikel; hasil tes versi itu belum membuktikan kontrak nullable.
Revisi dokumen ini tidak mengimplementasikan atau mengaktifkan web.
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

Pada [halaman utama](<../../apps/web/app/pages/(marketing)/glossary/index.vue>):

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

Pada [halaman per huruf](<../../apps/web/app/pages/(marketing)/glossary/[letter]/index.vue>),
gunakan daftar API yang sama dan tampilkan semua keyword untuk huruf tersebut.
Huruf yang tidak dikenal atau tidak punya entri menghasilkan HTTP 404 saat SSR.
Entri tanpa artikel tetap dihitung sebagai isi huruf: misalnya satu keyword B
dengan article null membuat `/glossary/b` valid 200, bukan 404.
Ubah validasi yang sekarang bergantung pada data statis agar tidak memberi 200
untuk halaman kosong. Pencarian halaman huruf tetap menyaring data huruf itu.

[Route detail placeholder](<../../apps/web/app/pages/(marketing)/glossary/[letter]/[slug].vue>)
tidak lagi dipakai untuk tautan baru. Hapus route atau pertahankan 404 yang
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
glosarium. Keyword null tetap teks biasa. Penyesuaian CMS nullable, implementasi
web, dan pengujian revisi ini masih tahap berikutnya.

## SSR, SEO, dan rilis konten

- Hilangkan `glossary-unavailable` dari root dan halaman huruf hanya setelah
  API tujuan siap dan konten nyata sudah disetujui. Rilis CMS/API lebih dahulu;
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
