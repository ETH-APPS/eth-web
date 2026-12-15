# Riwayat deployment ETH Cargo

Catatan bertanggal ini disimpan untuk penelusuran insiden dan rilis lama.
Untuk kondisi dan prosedur saat ini, buka [ringkasan deployment](../../deploy/README.md).

## Riwayat rilis launcher — 1 Desember 2026

**Launcher sudah aktif di VM.** Output operator pada 30 November mengonfirmasi
keempat entry point memiliki checksum launcher yang sesuai dan mode `root:root 755`.
Pada 1 Desember, operator mengonfirmasi promosi `dev` → `staging` → `main`
semalam berhasil tanpa masalah pada kedua environment.

Snapshot source rilis yang tercatat di Git lokal:

| Source | Exact SHA | Keterangan |
| --- | --- | --- |
| Kandidat `dev` | `02bcd51244e422510e8a844bc02a41314367f84e` | Implementasi launcher dan workflow terpadu. |
| `staging` | `088027046569c852be358d8a64f89ce14cea0f61` | Merge PR #9 dari `dev`. |
| `main` | `3b9485899fdb0ebcf4ef7a553a7c8b94fa69176f` | Merge PR #10 dari `staging`. |

Ketiga source memiliki Git tree identik:
`777c67b5e05cda99cc21cc97a9949c0637804898`. SHA di tabel adalah identitas source,
bukan snapshot baru image/container VM. Status keberhasilan rilis bersumber dari
konfirmasi operator; image ID, tag runtime, dan log Actions rilis terakhir belum
diinspeksi ulang dalam pembaruan dokumentasi ini.

Rilis setelah migrasi mengikuti [alur rilis terpadu](release-flow.md): launcher
mengambil helper dan Compose dari exact SHA pemicu secara otomatis, lalu
menjalankan CMS/API sebelum web. Bootstrap tidak perlu diulang pada PR rutin.
Pemasangan helper manual pada periode sebelumnya adalah riwayat alur legacy.

## Insiden disk penuh dan pemulihan — 1 Desember 2026

**Snapshot awal 2 Desember, sebelum pemasangan:** root filesystem 79%
terpakai dengan sekitar 21 GB tersedia; Docker menyimpan 136 image. Web
production memakai `bed99619a079`, web staging serta CMS/API kedua environment
memakai `b4bd932646d9`, seluruh layanan ber-healthcheck sehat. Image migration
aktif juga tersedia. Snapshot ini bukan kondisi pasca-cleanup.

Rilis staging `3ecbab49352e892e8e0dfc3b2badb2b384e1ac78` gagal saat export image
migration. Runner juga gagal menulis `_diag/Worker_20261201-030337-utc.log`
dengan `No space left on device`. Root filesystem 98 GB mencapai 100% dengan
ruang tersedia 0; inode baru terpakai 44%. PostgreSQL staging restart berulang
dan API staging unhealthy, sementara container production tetap healthy.

Operator memegang lock deployment lalu membersihkan hanya unused build cache
dengan `docker builder prune --all --force`. Docker melaporkan cache 51,76 GB
dibersihkan; sesudahnya root filesystem terpakai 54 GB (58%) dengan ruang
tersedia 40 GB. Cache menjadi 0, sedangkan 119 image rilis dan dua volume tetap
ada. Semua container ber-healthcheck kembali healthy, termasuk PostgreSQL/API
staging; Named Tunnel tetap running. Tidak dilakukan reset database atau
penghapusan volume.

Snapshot setelah pemulihan masih memakai web production `3b9485899fdb`, web
staging `088027046569`, dan CMS/API kedua environment `088027046569`. Rilis baru
`3ecbab4` belum dianggap berhasil hanya karena ruang disk sudah pulih; jalankan
workflow staging pada head terbaru dan periksa hasil CMS/API serta web.

Pencegahan berikutnya sudah disiapkan pada payload build di repository dan
**belum diverifikasi aktif di VM**: cache cleanup dengan target unused cache
10 GB sebelum/sesudah build, serta syarat 20 GiB dan 500.000 inode tersedia
sebelum setiap build image. Detail batas dan aktivasi melalui PR ada di
[kebijakan kapasitas build](release-flow.md#kapasitas-build-dan-cache).

### PR lanjutan: retensi artifact dan monitoring storage

Patch cache/preflight di atas mengendalikan unused build cache dan menolak build
saat kapasitas kurang. Patch tersebut tidak membatasi seluruh pemakaian disk:
image rilis, worktree, log, backup, dan data database tetap bisa bertambah.
Pemeriksaan sebelum build juga bukan reservasi ruang sepanjang build berjalan.

**Pembaruan 3 Desember:** tahap pertama sudah dipasang, diperiksa setelah cleanup
manual, dan diaktifkan di VM. Maintenance setelah deploy staging serta timer
harian pertama sudah terverifikasi sukses. Notifikasi eksternal dan retensi backup/log/bundle tidak termasuk tahap
pertama.
Tujuannya menjaga pertumbuhan storage tanpa menghilangkan kandidat promosi,
kemampuan rollback, atau data aplikasi.

- [x] Tetapkan kebijakan retensi: minimal dua versi sebelumnya, kandidat berumur
  minimal 24 jam, dan ambang 20 GiB serta 500.000 inode bebas.
- [x] Buat inventaris artifact yang dilindungi: image container running maupun
  stopped, kandidat rilis yang sedang diproses, artifact CMS/API/migration untuk
  promosi staging, serta image/source yang diperlukan manifest rollback yang
  masih disimpan. Status Docker `reclaimable` saja bukan dasar penghapusan.
- [x] Sediakan dry-run yang menampilkan daftar dan alasan kandidat cleanup.
  Penghapusan dibatasi pada image/project ETH yang dikelola deployment; volume
  database, backup, gateway/tunnel, dan resource lain tidak ikut dibersihkan.
- [x] Bersihkan worktree managed yang sudah melewati retensi melalui Git,
  setelah memastikan tidak aktif, tidak memiliki perubahan lokal, dan tidak
  dibutuhkan rollback. Pertahankan checkout `/opt/eth-web`, konfigurasi Caddy
  aktif, serta worktree pengguna yang tidak terkait.
- [x] Serialisasi maintenance dengan lock deployment dan hindari cleanup saat
  build/deploy aktif. Kegagalan cleanup harus tercatat dan tidak dianggap sukses.
- [x] Periksa ruang kosong dan inode pada filesystem runner, Docker, dan release;
  jadwalkan pemeriksaan harian dan catat hasil di log.
- [x] Periksa hasil maintenance otomatis setelah deploy dan timer harian pertama.
- [ ] Tentukan tujuan notifikasi eksternal agar penurunan kapasitas terlihat
  sebelum build berikutnya.

Kriteria penerimaan PR: dry-run dan cleanup terbukti melindungi artifact aktif,
promosi, dan rollback; pemeriksaan health CMS/API/web tetap lulus; pengulangan
cleanup aman; serta pengujian disk/inode rendah dan kegagalan cleanup lulus pada
lingkungan terisolasi. Catat perubahan kapasitas dari hasil VM saat penerimaan,
tanpa menganggap disk tidak mungkin penuh kembali setelah fitur ini tersedia.

## Riwayat integrasi artikel — 30 November 2026

Output operator mengonfirmasi web production `4c78e83903cc`, web staging
`6dac0ca92e51`, serta API/CMS kedua environment `6dac0ca92e51` healthy.
Helper promosi CMS production yang baru telah dipasang dengan checksum cocok
dan berhasil mempromosikan artifact staging. Tabel baseline di bawah mendahului
rilis integrasi artikel ini.

Health gateway ke keempat hostname merespons 200, tetapi `/artikel` dan
`/api/article-homepage` pada kedua container web merespons 502 dengan
`Article API unavailable`. Web tidak memiliki `NUXT_API_BASE_URL` dan hanya
terhubung ke gateway. Default `localhost:3001` menunjuk container web sendiri.

Compose web di repository kini menetapkan `NUXT_API_BASE_URL=http://api:3001`
dan menyambungkan web ke network API environment yang sesuai:
`eth-cms-production_egress` atau `eth-cms-staging_egress`. Network tersebut sudah
dimiliki project CMS dan hanya berisi API sebelum web ditambahkan. Web tetap
berada di network gateway; database tetap di network internal CMS. Tidak ada
port baru yang dipublikasikan atau API yang ditambahkan ke network gateway.

Operator telah memasang Compose staging dari `b035bca` dan melakukan recreate
dengan image existing. Pada 08:13 UTC, `/api/article-homepage` dan `/artikel`
melalui gateway staging merespons **200**. Backup:
`/etc/eth-web/staging/web.compose.yaml.before-articles-20261130T081320Z-4133700`.
Pada checkpoint ini output command pemulihan manual production belum diberikan.
Status berikutnya sudah diperbarui melalui konfirmasi keberhasilan rilis terpadu
ke staging dan production pada [ringkasan deployment](../../deploy/README.md).
Pertahankan secret Ducking dan origin production. Jangan memakai `compose down`.
Pemulihan ini memakai alur legacy dengan pemasangan Compose manual. Alur terpadu
baru pada [alur rilis terpadu](release-flow.md) menggantikannya: setiap kandidat
staging memiliki artifact CMS, dan Compose disinkronkan oleh launcher sebelum
helper melakukan self-check.

## Baseline layanan sebelum integrasi artikel

| Layanan | Branch rilis | Image aktif | Kondisi |
| --- | --- | --- | --- |
| Web production: `ethcargoindo.com`, `www` | `main` | `eth-web-web:642a60067b1f` | Healthy; canonical memakai `https://ethcargoindo.com`. `www` redirect ke apex. |
| Web staging: `staging.ethcargoindo.com` | `staging` | `eth-web-staging:cf98975b8b30` | Healthy; canonical memakai domain staging; header `noindex, nofollow`. |
| CMS/API production: `cms.ethcargoindo.com` | `main` | API/CMS `642a60067b1f` | CMS, API, dan PostgreSQL healthy; readiness API/database lulus. |
| CMS/API staging: `cms-staging.ethcargoindo.com` | `staging` | API/CMS `642a60067b1f` | CMS, API, dan PostgreSQL healthy; readiness API/database lulus. |

Snapshot SHA runtime sebelum integrasi artikel, bukan rilis terakhir:
web production dan CMS/API kedua environment:
`642a60067b1f02569a1f9f784e81b202acea4f07`. SHA runtime web staging:
`cf98975b8b3082be2caf6a175d624b6dedf7794d`.

SHA branch tidak selalu sama dengan SHA image aktif. Commit dokumentasi atau
sinkronisasi repository tidak berarti aplikasi di VM sudah dirilis ulang.
Env, domain, database, session secret, dan prefix Spaces staging/production
memang terpisah meskipun source code aplikasinya sama.

## Riwayat hasil verifikasi sebelum migrasi launcher

Pemulihan web staging dirilis pada `cf98975…` melalui
[workflow 46351350470](https://github.com/ETH-APPS/eth-web/actions/runs/46351350470),
berstatus `completed/success`. Helper dan Compose terpasang cocok dengan source,
owner/mode benar, serta validasi Bash dan Compose lulus. Dua belas skenario
helper sandbox dan uji Compose lokal terisolasi juga lulus.

| Pemeriksaan 30 November 2026 | Hasil |
| --- | --- |
| Health web staging dan production | HTTPS 200, JSON `status=ok`; `www` redirect ke apex. |
| Home dan artikel `airwaybill-adalah` | HTTPS 200 di kedua environment; judul artikel ada di HTML server. |
| Canonical Home dan artikel | Origin production `https://ethcargoindo.com`; origin staging `https://staging.ethcargoindo.com`. |
| Sitemap | 26 URL per environment, seluruhnya memakai origin masing-masing, termasuk artikel yang diuji. |
| Header staging | Health, Home, artikel, sitemap membawa `X-Robots-Tag: noindex, nofollow`; web production tidak membawa `noindex`. |
| Health CMS kedua environment | HTTPS 200 dengan `status=ok` dan `noindex, nofollow`. |
| Readiness API kedua environment | `/health` pada port internal 3001 merespons 200/`data.status=ok`, termasuk `SELECT 1` ke database. |
| Resource lain saat pemulihan staging | ID web production, gateway, tunnel, CMS/API/PostgreSQL kedua environment tetap sama. Semuanya healthy; tunnel running tanpa healthcheck. |
