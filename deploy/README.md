# Deployment ETH Cargo

## Routing aktif — 6 Desember 2026

Named Tunnel `ethcargo` langsung menuju web, CMS, dan CRM pada network
`eth-web_default`. Ketujuh route aktif sudah dipindah operator; route
`revamp-preview.ethcargoindo.com` dihapus atas keputusan pengguna. Caddy sudah
dihentikan dan container `eth-web-gateway-1` dihapus. Seluruh 37 pemeriksaan
HTTPS setelah penghentian lulus, termasuk artikel, aset, sitemap/canonical,
noindex, 401 CMS tanpa sesi, dan redirect `www` dengan path/query utuh.

Rilis [staging PR #50](https://github.com/ETH-APPS/eth-web/pull/50) memakai source
`a3a06f7d89c673405259152a6d60dcfd1a822977`; [production PR #51](https://github.com/ETH-APPS/eth-web/pull/51)
memakai source `d063b1d0884d380e01fea8972ed1cfe2e555757b`. Kedua workflow sukses.
CMS/API dan CRM production memakai artifact staging; web production dibangun
dari source main. Kesamaan tree source tidak berarti SHA/tag runtime sama.

Noindex berasal dari aplikasi CMS/CRM dan build web staging
`NUXT_NOINDEX=true`; web production tetap tanpa noindex. Helper memeriksa
container langsung. Tool storage VM dipasang dari SHA production dan dry-run
sebelum/sesudah penghentian lulus tanpa kandidat cleanup. Root Compose VM sudah
mengikuti SHA production, file Caddy aktif dihapus, dan konfigurasi lama disimpan
di `/var/backups/eth-caddy-retired/20261206.O2fyhz`. Lihat
[catatan cutover dan target route](direct-tunnel-cutover-plan.md).

**Status dokumentasi: 6 Desember 2026 (WIB).** Ini adalah ringkasan kondisi
terakhir yang tercatat, bukan pemeriksaan langsung VM. Untuk kronologi insiden,
SHA lama, dan bukti rilis terdahulu, lihat [arsip deployment](history.md).

## Layanan dan akses

| Layanan | Production | Staging | Kondisi terakhir yang tercatat |
| --- | --- | --- | --- |
| Web publik | `ethcargoindo.com` (`www` menuju domain utama) | `staging.ethcargoindo.com` | Artikel dibaca dari API masing-masing environment; rilis terpadu pernah dikonfirmasi berhasil. |
| CMS | `cms.ethcargoindo.com` | `cms-staging.ethcargoindo.com` | Keduanya dapat diakses; akun penulis production telah diprovisi. Penerimaan browser dan konten production belum lengkap. |
| API dan PostgreSQL | Internal, di belakang CMS/web | Internal, terpisah dari production | Health API/database pernah lulus. `api.ethcargoindo.com` masih dipakai layanan lain. |
| CRM | `crm.ethcargoindo.com` | `crm-staging.ethcargoindo.com` | Kedua halaman dan health HTTPS merespons 200 pada pemeriksaan 4 Desember. Aplikasi masih menampilkan **Segera hadir**. |

Staging dan production memakai database, secret sesi, konfigurasi, serta prefix
objek Spaces terpisah. Source code yang sama tidak berarti data atau image
runtime-nya sama. Hostname staging memakai `noindex, nofollow`; Cloudflare Access
belum aktif, sehingga header tersebut tidak membatasi akses pengunjung.

## Jalur trafik di VM

```text
Browser → Cloudflare HTTPS → Named Tunnel ethcargo → cloudflared di VM → container web, CMS, atau CRM sesuai service URL route
Web → API environment yang sesuai → PostgreSQL environment tersebut
CMS → API environment yang sesuai → PostgreSQL / Spaces
```

Tunnel membuat koneksi keluar dari VM kantor ke Cloudflare; port web tidak
dibuka langsung ke internet. Service URL tunnel menuju web production `web:3000`,
web staging ke `web-staging:3000`, CMS ke `cms-production`/`cms-staging`, dan CRM
ke `crm-production`/`crm-staging`. Web terhubung ke network API environment
yang sesuai untuk artikel dan kurs RMB; PostgreSQL tetap berada pada network
internal CMS. Detail jaringan ada di [alur akses website](../docs/alur-akses-website.md).

Named Tunnel memakai override HTTP/2 sejak 3 Desember. Empat koneksi sempat
terverifikasi dan pemeriksaan HTTPS sesudah aktivasi berhasil. Pengguna masih
melaporkan error Cloudflare sesekali pada 4 Desember; sampel pemeriksaan dari
luar belum menangkap gangguan itu. Penyebabnya belum dipastikan. Lihat
[diagnosis dan status CRM](crm.md#diagnosis-gangguan-sesekali--4-desember).

## Alur rilis

Paket perbaikan pertama setelah inventaris: [backup lokal per jam](database-backup.md)
disiapkan di repository pada 14 Desember, belum dipasang/diaktifkan di VM.
Bucket menunggu konfirmasi pengelola; upload tidak termasuk paket ini.
[Rancangan enkripsi/off-VM](database-backup-plan.md) tetap tahap berikutnya.

1. Pekerjaan rutin masuk ke `dev`. Push ke `dev` tidak merilis VM.
2. Pengguna review dan merge PR `dev` → `staging`. Workflow staging merilis
   CMS/API, lalu web, kemudian CRM bila marker environment aktif.
3. Setelah staging diterima, pengguna review dan merge PR `staging` → `main`.
   Workflow production mempromosikan artifact CMS/API staging, merilis web dari
   source `main`, lalu mempromosikan image CRM staging bila marker aktif.
4. Kedua workflow menjalankan maintenance storage setelah langkah aplikasi.
   Keduanya berbagi antrean VM `eth-vm-release`.

Launcher VM mengambil helper dan Compose dari exact SHA pemicu; bootstrap
launcher sudah selesai dan tidak diulang untuk PR rutin. Promosi CMS/API dan
CRM mensyaratkan artifact staging yang sesuai dan sehat. Merge PR dapat
menghasilkan SHA source berbeda meski seluruh tree sama; SHA source, SHA
artifact, dan image ID runtime harus dibedakan. Keberhasilan workflow tidak
otomatis membuktikan penerimaan browser, konten, atau HTTPS. Prosedur dan
rollback ada di [alur rilis terpadu](release-flow.md),
[runbook CMS production](cms-production.md), dan [runbook CRM](crm.md).

| Workflow | Pemicu |
| --- | --- |
| [Release staging](../.github/workflows/deploy-staging.yml) | Push `staging` atau dispatch manual |
| [Release production](../.github/workflows/deploy.yml) | Push `main` atau dispatch manual |

Agent tidak push langsung atau merge ke `staging` maupun `main`. Merge kedua PR
dan penerimaan rilis dilakukan pengguna di GitHub.

## Operasional VM

| Bagian | Lokasi / aturan |
| --- | --- |
| Checkout VM | `/opt/eth-web`; pertahankan perubahan lokal. Pengarsipan konfigurasi Caddy tercatat pada cutover. |
| Launcher | `/usr/local/sbin/deploy-eth-*`; payload dan Compose disinkronkan dari SHA rilis. Env, tunnel, sudoers, dan launcher sendiri memerlukan pemeliharaan terpisah. |
| Konfigurasi web | `/etc/eth-web/` dan `/etc/eth-web/staging/`; secret Ducking staging, production lama, dan kandidat gateway disimpan terpisah di VM, bukan di Git. Siapkan kandidat sebelum promosi ke `main`. |
| Konfigurasi CMS/API | `/etc/eth-cms/staging/` dan `/etc/eth-cms/production/`; env dan database terpisah. |
| Konfigurasi CRM | `/etc/eth-crm/<environment>/`; marker `ready` mengaktifkan langkah rilis CRM. |
| Backup dan manifest CMS production | `/var/backups/eth-cms/production/` dan `/var/lib/eth-cms-deploy/production/manifests/`. |

Lifecycle storage telah dipasang dengan `enabled=true`. Maintenance berjalan
setelah rilis dan melalui timer harian pukul **03.15 WIB**. Eksekusi timer
3 Desember serta cleanup setelah rilis staging pernah terverifikasi berhasil;
kapasitas saat ini perlu dibaca ulang dari VM, bukan diambil dari angka lama.
Tool melindungi image aktif, artifact promosi/rollback, dan volume database.
Runbook kebijakan, dry-run, serta pemeriksaan kapasitas ada di
[lifecycle storage](storage-lifecycle.md).

Cutover langsung sudah selesai; helper rilis dan storage tidak lagi memerlukan
gateway. Bukti verifikasi dan cleanup ada di
[catatan cutover](direct-tunnel-cutover-plan.md).

## Kurs RMB dan pekerjaan operasional terbuka

Pada 5 Desember, API staging dan production memakai scheduler RMB **nonaktif**.
Production sudah menyimpan satu snapshot kurs dari request bootstrap; staging
memakai fixture dari nilai yang sama. Public BFF kedua web merespons 200 dengan
kurs estimasi `2926.18`, margin `90`, dan batas kesegaran sumber
**8 Desember 2026 pukul 07.00.58 WIB**. Ini bukti ketersediaan data awal, bukan
pembaruan otomatis. Periode reset dan pemakaian kuota provider masih harus
direkonsiliasi sebelum scheduler production diaktifkan. Detail ada di
[aktivasi kurs RMB](cms-production.md#aktivasi-kurs-estimasi-rmb).

- Periksa log VM terbaru untuk gangguan Cloudflare sesekali; diagnosis belum
  menentukan penyebab akhir.
- Lengkapi penerimaan browser/sesi dan upload → create → read CMS production.
  Backup berkala, salinan di luar VM, dan retensinya juga belum disiapkan.
- Verifikasi image ID CRM production terhadap artifact staging dari output VM;
  akses HTTPS saja belum membuktikan identitas image.
- Tinjau Cloudflare Access untuk staging; tujuh service URL aktif dicatat
  pada runbook tunnel langsung.

Untuk langkah VM yang rinci, gunakan runbook terkait. Setiap angka kesehatan,
kapasitas, atau image di dokumen ini adalah **bukti bertanggal**, bukan status
real-time.
