# Progres SEO ETH Cargo

Terakhir diperbarui: 4 Desember 2026 (Asia/Jakarta).

Dokumen ini adalah ringkasan untuk membaca progres dan melaporkannya ke tim SEO.
Angka, daftar URL, hasil validator, dan riwayat pemeriksaan ada di
[arsip audit](audit-history.md). Tugas berikutnya ada di [rencana lanjutan](next-plan.md).

## Ringkasan cepat

**Sitemap halaman dan artikel sudah dipisah, diuji secara lokal, dan di-push ke
`dev` pada commit `372c5ef` tanggal 3 Desember 2026.** `/sitemap.xml` sekarang
merupakan indeks yang menunjuk `/sitemap-page.xml` dan sitemap artikel per
100 artikel terbit. Deployment publik untuk perubahan ini belum diverifikasi.

**Catatan deployment 10 November 2026:** schema dan canonical homepage sudah
terlihat pada HTML publik Quick Tunnel. Saat itu konfigurasi
`NUXT_PUBLIC_SITE_URL` dipasang di VM dan container web diganti tanpa mengganti
image, gateway, atau tunnel. Alamat tersebut bersifat sementara; audit itu belum
memverifikasi domain final dan Google Search Console. Riwayat perbaikan ada di
[audit domain](audit-history.md#8-domain-deployment-dan-search-console).

| Area | Status sekarang | Bukti singkat | Langkah berikutnya |
| --- | --- | --- | --- |
| Struktur HTML dan bahasa | Selesai untuk sampel lokal | 25 URL: HTTP 200, satu H1, `lang="id"`; konten ada di HTML awal | Ulangi pada domain final dan data API |
| Schema markup | Terpasang; homepage terlihat di Quick Tunnel | Hasil validator sebelumnya: 0 error dan 0 warning pada sampel; JSON-LD `WebSite` ada di HTML awal publik | Uji ulang validator pada URL publik dan data final |
| SSR dan hydration | SSR aktif; sampel interaksi browser lolos | 25 URL lolos audit SSR; 8 route dan 2 interaksi diuji di Chrome headless tanpa hydration mismatch | Uji browser/perangkat lain dan deployment |
| Title dan meta description | Sesuai sheet di localhost | 23/23 route memiliki satu title dan description yang cocok dengan sheet `Structure` pada HTML awal | Tinjau klaim/placeholder dan verifikasi publik setelah deploy |
| Meta keywords | Terpasang lokal sesuai permintaan | 22 route dengan nilai kolom `Keyword` di sheet `Structure`; Blog (`-`) tanpa tag, Aplikasi belum punya route; 23 route yang ada cocok dengan sheet pada HTML awal localhost | Verifikasi ulang setelah deploy; tag ini tidak memengaruhi indeks/peringkat Google |
| Open Graph | Judul/deskripsi/tipe terpasang; gambar belum | 23/23 route sheet memiliki `og:title`, `og:description`, dan `og:type` di HTML awal localhost; belum ada `og:image`/`og:url` | Siapkan gambar dan uji preview link |
| Canonical | Homepage terlihat di Quick Tunnel; kebijakan pagination blog diperbarui lokal | Canonical semua halaman pagination `/blog?page=n` menunjuk ke `/blog`; search/tag dikecualikan | Deploy kebijakan baru, periksa HTML publik, dan periksa slug artikel tidak valid |
| Sitemap | Implementasi dan pengujian selesai; sudah di-push ke `dev` | Indeks sitemap, 19 halaman umum, artikel terbit dari API per 100 URL; XML lolos schema resmi | Promosikan melalui PR, verifikasi endpoint publik dan origin, lalu kirim indeks ke Search Console |
| Robots dan noindex | Kebijakan perlu diselaraskan dengan tim SEO | Search/tag saat ini memakai `noindex, follow`; belum ada route setelah login di web | Tinjau search/tag, placeholder, dan halaman privat sebelum domain final |
| Konten dan internal link | Ada, belum final | Link tersebar di navigasi dan konten; sebagian tujuan/konten masih placeholder | Audit broken link dan konten final |
| Gambar dan performa | Baru diaudit | Semua 76 `<img>` punya `alt`; aset gambar sekitar 80,7 MiB | Optimasi gambar dan ukur Core Web Vitals |
| Search Console | Menunggu domain final | Sitemap, robots, dan canonical sudah disiapkan di kode | Verifikasi kepemilikan DNS dan kirim sitemap |

Angka fondasi berasal dari audit 9–10 November 2026; baris metadata
(title, description, keywords, dan Open Graph) diperbarui dengan pemeriksaan
localhost 18 November 2026. Baris sitemap memakai hasil pengujian 3 Desember
2026; pembaruan ini tidak mengaudit ulang area SEO lainnya. Hasil validator schema
dibagikan pengguna. Lihat
[metode dan daftar sampel](audit-history.md) sebelum memakai angka untuk klaim
yang lebih luas.

**Catatan Quick Tunnel:** respons publik mengirim `X-Robots-Tag: none` dua kali,
sedangkan respons langsung dari Caddy tidak. Artinya alamat sementara ini
meminta crawler untuk tidak mengindeks dan tidak mengikuti tautan. Asal header
belum dipastikan; periksa lagi pada domain final.

## Penjelasan singkat

**Struktur HTML** memakai elemen sesuai fungsinya, misalnya heading untuk judul
dan link untuk navigasi. Satu H1 per halaman menjadi aturan struktur di proyek
ini. **Schema** adalah keterangan tambahan dalam kode agar mesin pencari lebih
mudah memahami organisasi, layanan, artikel, dan FAQ. Keduanya membantu memahami
isi halaman; keduanya tidak menjamin peringkat pencarian.

**SSR** berarti server sudah mengirim isi halaman dalam HTML awal. **Hydration**
mengaktifkan interaksi Vue setelah halaman tampil. Audit lokal menunjukkan
konten tersedia sebelum JavaScript dan metadata tetap benar pada sampel
navigasi browser yang diuji.

**Title dan meta description** membantu menjelaskan halaman pada hasil
pencarian. **Open Graph** mengatur preview ketika tautan dibagikan, termasuk
gambar preview. Judul keduanya boleh sama; gambar OG masih perlu disiapkan.

**Canonical** memberi sinyal URL utama ketika satu isi dapat dibuka melalui
beberapa variasi alamat. Misalnya `/china-cargo` dan
`/china-cargo?utm_source=instagram` menunjuk ke URL utama `/china-cargo`.
Canonical tidak memindahkan pengunjung. Domain final nantinya harus sama dengan
origin schema dan sitemap.

**Pembaruan lokal 16 November:** daftar `/blog` kini memakai URL `?page=n` untuk
halaman berikutnya. Setiap halaman valid mempunyai self-canonical dan tautan
pagination yang dapat diikuti crawler. Parameter pelacakan tidak masuk canonical;
`?page=1` menunjuk ke `/blog`. Nomor halaman yang tidak valid atau melewati
halaman terakhir menampilkan halaman 404 tanpa canonical di browser. Ini telah
diperiksa di browser lokal, termasuk navigasi maju/mundur dan viewport 320–1440px
tanpa overflow horizontal. Build production berhasil. Status HTTP dan HTML respons
mentah belum dapat diperiksa dalam lingkungan kerja ini, sehingga verifikasi SSR
langsung dan domain final masih perlu dilakukan. Pada snapshot 16 November,
blog masih di luar sitemap karena kontennya berupa placeholder; kebijakan
sitemap itu sudah digantikan oleh integrasi API artikel di bawah.

**Keputusan 18 November:** atas arahan pemilik proyek, canonical halaman
pagination `/blog?page=n` kini menunjuk ke `/blog`. URL dan tautan pagination
tetap ada, begitu pula schema daftar artikel per halaman. Kebijakan ini
berbeda dari rekomendasi Google untuk memberi tiap halaman pagination canonical
sendiri; dampaknya pada pemilihan canonical oleh Google perlu diperiksa setelah
konten dan domain final siap. Perubahan ini baru dilakukan di workspace lokal.

**Sitemap (implementasi 3 Desember 2026)** membantu mesin pencari menemukan URL
canonical yang ingin diindeks. Strukturnya sekarang:

- `/sitemap.xml`: `sitemapindex` berisi lokasi sitemap halaman dan seluruh
  halaman sitemap artikel. `robots.txt` tetap menunjuk indeks ini.
- `/sitemap-page.xml`: 19 halaman umum dari allowlist bersama, termasuk
  `/artikel` sebagai halaman daftar. Tidak bergantung pada API artikel.
- `/sitemap-artikel.xml?page=n`: maksimal 100 detail `/artikel/[slug]` per
  sitemap. Jumlah halaman mengikuti API publik; draft dan artikel terjadwal
  belum dimasukkan. Tanpa artikel terbit, indeks hanya memuat sitemap halaman.

Artikel memakai `lastmod` dari `updatedAt` CMS; halaman umum belum memakai
`lastmod` karena tanggal perubahan kontennya belum tersedia. `priority` dan
`changefreq` disertakan sebagai petunjuk standar, tetapi
[Google mengabaikan kedua nilai tersebut](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).
Angka `0.9` pada namespace adalah versi standar Sitemap XML, bukan skor halaman.
`priority` menunjukkan kepentingan relatif, sedangkan `changefreq` memperkirakan
frekuensi perubahan; jarang berubah tidak otomatis berarti prioritas rendah.
Tidak masuk sitemap juga tidak otomatis mencegah suatu halaman terindeks.

Pengujian lokal mencakup build, typecheck, schema XML resmi, 19 URL halaman
HTTP 200, artikel terbit yang ada, serta fixture pagination 105/201/0 artikel,
parameter tidak valid, halaman di luar rentang, dan kegagalan API. Bukti dan
batasan ada di [audit sitemap terbaru](audit-history.md#pembaruan-sitemap-3-desember-2026).

**Robots.txt** mengatur pintu yang boleh dimasuki crawler. **Noindex** meminta
agar halaman yang sudah dibaca tidak ditampilkan dalam indeks. Search/tag
tetap boleh dirayapi supaya crawler dapat membaca instruksi `noindex` di
dalamnya. Catatan blog placeholder berasal dari audit November; detail artikel
yang kini masuk sitemap bersumber dari API publik. Kebijakan indexing halaman
lain tetap perlu diperiksa pada domain final. Glosarium tetap default-off: route
404 dan menu/sitemap tidak mengiklankannya. Saat toggle runtime diaktifkan,
halaman 200 tanpa `q` memakai canonical origin environment; URL dengan `q`
menggunakan `noindex, follow` tanpa canonical. Sitemap glosarium terpisah hanya
memuat root dan huruf berisi entri (termasuk null-only), tanpa `lastmod` buatan;
sitemap statis tetap independen. Belum ada verifikasi domain staging/production
atau persetujuan editorial. Lihat [handoff](../glossary/03-web-plan.md#handoff-implementasi-lokal).

**Masukan tim SEO (10 November):** `noindex` diprioritaskan untuk halaman yang
muncul setelah login dan membutuhkan autentikasi. Web saat ini belum memiliki
route seperti itu. Pemakaian `noindex` pada pencarian dan tag blog adalah
kebijakan existing yang perlu dikonfirmasi lagi dengan tim SEO; belum diubah.
`noindex` tidak membatasi akses pengguna, sehingga halaman privat tetap harus
dilindungi autentikasi. Aturan `X-Robots-Tag: none` yang terlihat pada seluruh
respons Quick Tunnel juga perlu diperiksa sebelum memakai domain final.

**Internal link** menghubungkan halaman di dalam situs, misalnya dari menu
layanan ke halaman kargo. **Gambar** sudah memiliki alt text, tetapi ukuran
file dan kecepatan muatnya belum dioptimalkan. Kualitas konten, tautan, gambar,
dan performa masih perlu diperiksa bersama data final dan pengukuran browser.

## Yang perlu disiapkan sebelum laporan “sudah live”

1. Pastikan `NUXT_PUBLIC_SITE_URL` memakai domain HTTPS tujuan, bukan localhost
   atau alamat Quick Tunnel audit lama. Periksa nilai runtime setelah deployment.
2. Setelah perubahan sitemap dipromosikan melalui PR `dev` → `staging` → `main`,
   periksa indeks, semua sitemap turunannya, `robots.txt`, canonical, dan schema
   pada domain tujuan. Pastikan origin sama dan respons XML/HTTP sesuai.
   Push ke `dev` belum membuktikan versi ini aktif pada deployment publik.
3. Tinjau kelayakan editorial 19 halaman dan artikel terbit dari CMS. Aktifkan
   kembali glossary hanya setelah konten final siap. Uji slug yang tidak ada
   agar merespons 404 tanpa schema artikel pada domain tujuan.
4. Verifikasi Domain property di Google Search Console melalui DNS Cloudflare,
   kemudian kirim `/sitemap.xml`; sitemap turunan akan ditemukan dari indeks.
   Langkah ini tidak memerlukan kode Nuxt khusus.
5. Uji preview berbagi, performa gambar, Core Web Vitals, dan browser/perangkat
   yang belum tercakup audit lokal.

Rincian langkah dan syarat verifikasinya ada di [rencana lanjutan](next-plan.md).
Styling, layout, dan wording halaman yang mengikuti Figma tetap dipertahankan;
placeholder tidak diganti tanpa keputusan pemilik konten.
