# Deployment ETH Cargo

**Source launcher:** installer aktif menggunakan
[`release/launcher.sh`](release/launcher.sh). File
[`release-launcher.sh`](release-launcher.sh) di root direktori ini adalah
referensi historis v1, bukan source untuk pemasangan atau update v2. Bagian
riwayat v1 pada runbook tetap menjelaskan kontrak pada waktunya.

**Penutupan scope — 19 Desember 2026:** production `5dbfcc7…` diterima pada
pemeriksaan dasar health, artifact, metadata recovery dan ledger migration.
Maintenance storage terjadwal serta backup lokal/remote dan Healthchecks
setelah rilis sukses. [Laporan akhir](../docs/audit/closure-2026-12-19.md)
memuat bukti, batas verifikasi dan backlog. Checkpoint lama berikut adalah
riwayat, bukan status bahwa penerimaan production terbaru masih menunggu.

## Mulai dari diagram

| Pertanyaan | Baca |
| --- | --- |
| Apa yang terjadi saat PR dan merge? | [Alur PR dan CI](../docs/deployment-map.md#ikuti-satu-perubahan-ke-staging) |
| Apa beda runner, launcher, helper dan Compose? | [Alur di VM](../docs/deployment-map.md#siapa-menjalankan-apa) |
| Apa yang dipulihkan ketika rilis gagal? | [Diagram recovery](../docs/deployment-map.md#alur-kegagalan-dan-recovery) |
| Apa yang berjalan terjadwal? | [Backup](../docs/deployment-map.md#alur-backup-database) dan [maintenance storage](../docs/deployment-map.md#alur-maintenance-storage) |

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

```mermaid
flowchart TD
    BROWSER["Browser"] --> EDGE["Cloudflare HTTPS"]
    EDGE --> TUNNEL["Named Tunnel ethcargo<br/>cloudflared di VM"]
    TUNNEL --> WEB["Web staging / production"]
    TUNNEL --> CMS["CMS staging / production"]
    TUNNEL --> CRM["CRM staging / production"]
    WEB --> API["API sesuai environment"]
    CMS --> API
    API --> DB[("PostgreSQL sesuai environment")]
    API --> SPACES["Spaces untuk media"]
```

Tunnel membuat koneksi keluar dari VM kantor ke Cloudflare; port web tidak
dibuka langsung ke internet. Service URL tunnel menuju web production `web:3000`,
web staging ke `web-staging:3000`, CMS ke `cms-production`/`cms-staging`, dan CRM
ke `crm-production`/`crm-staging`. Web terhubung ke network API environment
yang sesuai untuk artikel dan kurs RMB; PostgreSQL tetap berada pada network
internal CMS. Detail jaringan ada di [alur akses website](../docs/alur-akses-website.md).

**Checkpoint 29 Desember 2026:** Named Tunnel VM telah beralih ke QUIC sebagai
mitigasi reset koneksi HTTP/2 berulang. Empat koneksi utama dan enam health HTTPS
200 terverifikasi oleh operator; log semalam tetap mencatat reconnect terpisah.
Source transport juga memakai QUIC; template image/nama container tetap berbeda
dari runtime yang dipatok operator. Tidak ada rollout tunnel dari workflow
aplikasi. Lihat [transport dan rollback](../docs/deployment/tunnel-transport.md).
Riwayat pemilihan HTTP/2 pada 3 Desember dan diagnosis awal tetap tersedia di
[catatan CRM](../docs/deployment/crm.md#diagnosis-gangguan-sesekali--4-desember).

## Alur rilis

Baru belajar CI/CD? Mulai dari [peta deployment dari PR ke container](../docs/deployment-map.md).

Backup terjadwal production kini terenkripsi, setiap enam jam ke lokal dan
Spaces; Heartbeat Healthchecks sesudah local+remote sukses diterima pada
19 Desember 12 WIB. [Diagram backup dan restore](../docs/deployment-map.md#alur-backup-database)
memisahkan mekanisme tersebut dari dump pramigration saat deployment.

1. Pekerjaan rutin masuk ke `dev`. Push ke `dev` tidak merilis VM.
2. Setelah bootstrap v2 diterima, pengguna review dan merge PR `dev` → `staging`.
   Workflow v2 merilis CMS/API, web, dan CRM di satu entry stack.
3. Setelah staging diterima, pengguna review dan merge PR `staging` → `main`.
   Workflow production mempromosikan artifact CMS/API staging, merilis web dari
   source `main`, lalu mempromosikan image CRM staging. Marker CRM wajib; jika
   provisioning belum lengkap rilis gagal, bukan dilewati.
4. Kedua workflow menjalankan maintenance storage setelah langkah aplikasi.
   Keduanya berbagi antrean VM `eth-vm-release`.

Launcher VM mengambil helper dan Compose dari exact SHA pemicu. Bootstrap v2
sudah diterima; pemasangan launcher/sudoers berikutnya tetap merupakan tindakan
operator terpisah dari merge aplikasi. Promosi CMS/API dan CRM mensyaratkan
artifact staging yang sesuai dan sehat. Merge PR dapat
menghasilkan SHA source berbeda meski seluruh tree sama; SHA source, SHA
artifact, dan image ID runtime harus dibedakan. Keberhasilan workflow tidak
otomatis membuktikan penerimaan browser, konten, atau HTTPS. Prosedur dan
rollback ada di [alur rilis terpadu](../docs/deployment/release-flow.md),
[runbook CMS production](../docs/deployment/cms-production.md), dan [runbook CRM](../docs/deployment/crm.md).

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
| Konfigurasi web | `/etc/eth-web/` dan `/etc/eth-web/staging/`; URL site, signing secret dan konfigurasi CAPTCHA disimpan sesuai environment di VM, bukan di Git. Perubahan credential dipisahkan dari pemulihan otomatis. |
| Konfigurasi CMS/API | `/etc/eth-cms/staging/` dan `/etc/eth-cms/production/`; env dan database terpisah. |
| Konfigurasi CRM | `/etc/eth-crm/<environment>/`; marker `ready` adalah prasyarat wajib. Hilang/tidak aman membuat rilis gagal, bukan melewati CRM. |
| Backup dan manifest CMS production | `/var/backups/eth-cms/production/` dan `/var/lib/eth-cms-deploy/production/manifests/`. |

Lifecycle storage telah dipasang dengan `enabled=true`. Maintenance berjalan
setelah rilis dan melalui timer harian pukul **03.15 WIB**. Eksekusi timer
19 Desember dengan planner baru terkonfirmasi selesai sukses, termasuk empat
image expired tercatat DELETED. Kapasitas saat ini perlu dibaca ulang dari VM,
bukan diambil dari angka lama.
Tool melindungi image aktif, artifact promosi/rollback, dan volume database.
Runbook kebijakan, dry-run, serta pemeriksaan kapasitas ada di
[lifecycle storage](../docs/deployment/storage-lifecycle.md).

Cutover langsung sudah selesai; helper rilis dan storage tidak lagi memerlukan
gateway. Bukti verifikasi dan cleanup ada di
[catatan cutover](../docs/deployment/direct-tunnel-cutover-plan.md).

## Kurs RMB dan pekerjaan operasional terbuka

Bagian ini mencatat konteks provider dan backlog. Audit akses/aturan rilis dan
monitoring aplikasi ditunda sesuai [keputusan scope](../docs/audit/closure-2026-12-19.md#backlog-dan-batas-penutupan);
butir historis berikut tidak otomatis menjadi pekerjaan audit baru.

Runbook mencatat scheduler production diaktifkan operator pada **7 Desember**;
lihat [aktivasi kurs RMB](../docs/deployment/cms-production.md#aktivasi-kurs-estimasi-rmb).
Pemeriksaan publik 11 Desember sekitar 10.48 WIB menghasilkan kurs production
HTTP 200 dan staging HTTP 503 `RMB_RATE_EXPIRED`; ini tidak memverifikasi
konfigurasi scheduler atau ledger provider dalam VM. Pengguna mengonfirmasi
provider sengaja hanya untuk production karena kuota; jangan mengaktifkannya
di staging sebagai perbaikan. Bootstrap 5 Desember adalah riwayat, bukan kurs
atau status scheduler terkini.

- Periksa log VM terbaru untuk gangguan Cloudflare sesekali; diagnosis belum
  menentukan penyebab akhir.
- Lengkapi penerimaan browser/sesi dan upload → create → read CMS production
  bila menjadi scope fitur berikutnya. Backup berkala terenkripsi lokal/remote
  dan Heartbeat terjadwal sudah diterima; expiry backup nyata tujuh hari dan
  restore PG17/aplikasi penuh tetap belum dibuktikan.
- Rantai metadata CRM production sudah cocok pada pemeriksaan 12 Desember
  2026 11:28:47 WIB: source rilis `81e5926…`, artifact `c3f3e4a…`, image ID
  manifest sama dengan container aktif. Bukti dan batas verifikasi ada di
  [README audit](../docs/audit/README.md); ini bukan verifikasi real-time terus-menerus.
- Tinjau Cloudflare Access untuk staging; tujuh service URL aktif dicatat
  pada runbook tunnel langsung.

Untuk langkah VM yang rinci, gunakan runbook terkait. Setiap angka kesehatan,
kapasitas, atau image di dokumen ini adalah **bukti bertanggal**, bukan status
real-time.

<details>
<summary>Riwayat penerimaan dan keputusan sebelum penutupan 19 Desember</summary>

Checkpoint berikut adalah bukti pada waktunya; gunakan ringkasan terbaru di
atas dan laporan penutupan untuk keputusan scope yang sudah diterima.

**Penerimaan dasar rilis production — 17 Desember 11:22:59 WIB:** bukti
GitHub dan output read-only operator untuk source main `d800533…` cocok:
image/label runtime, artifact API/CMS/CRM sama dengan staging, manifest CMS/API,
metadata backup pramigration, image API/CMS lama, daftar migration selesai,
bundle 7/7 dan marker sukses 4/4. Tidak menjalankan uji rollback atau seluruh
fitur. [Bukti dan hal yang masih terbuka](../docs/audit/deployment-rollback-review-2026-12-17.md#penutupan-pemeriksaan-dasar-rilis--17-desember-112259-wib).
Checkpoint lebih lama di bawah dipertahankan sebagai riwayat.

**Pemeriksaan production, 17 Desember sekitar 10:12 WIB:** PR #94 merged
staging ke main sebagai `d8005331fbdec3e2642b83265c035418231c294e`.
[Workflow production](https://github.com/ETH-APPS/eth-web/actions/runs/49965088181)
completed/success, release stack dan maintenance success. Source helper/Compose/
workflow exact SHA cocok dengan yang direview; identitas artifact dan container
VM setelah rilis belum diperiksa langsung. [Review batas rollback](../docs/audit/deployment-rollback-review-2026-12-17.md)
menjelaskan pemulihan image per komponen, schema DB yang tetap, dan konfigurasi
yang tidak dipulihkan utuh. Checkpoint lama di bawah adalah riwayat, bukan
kesimpulan bahwa production atau backup masih berada pada fase 14 Desember.

**Staging v2, 14 Desember sekitar 14:24 WIB:** API GitHub mengonfirmasi
[PR #86](https://github.com/ETH-APPS/eth-web/pull/86) merged menjadi `c78baaea…`,
tree identik dengan kandidat reviewed `4ededa34…`.
[Workflow](https://github.com/ETH-APPS/eth-web/actions/runs/49233629280) rilis
stack dan maintenance sukses. Pengguna melaporkan staging dapat diakses;
output inspect berikutnya menunjukkan keempat image staging berlabel SHA merge
yang sama. Snapshot operator 14:27 WIB: aplikasi/database healthy, tag production
tetap, kedua mount PostgreSQL sesuai baseline. Snapshot 14:28 WIB menunjukkan
network/alias sesuai target dan seluruh container tanpa binding port host.
Metadata migration staging 14:30 WIB: 16 nama cocok dengan source, semuanya
selesai dan tidak di-rollback. Pada 14:31:50 WIB, tujuh checksum bundle cocok
dengan source reviewed, empat marker sukses menunjuk SHA rilis dan Compose
CMS v1 tetap sesuai baseline untuk transisi. **Pemeriksaan dasar mekanisme
staging selesai.** Uji seluruh fitur, promosi main dan backup bucket terpisah.

**Keputusan setelah pemeriksaan diff 14:38 WIB:** pengguna menahan promosi
main karena fitur tarif kargo/kalkulator/UI yang ikut berada di staging belum
disetujui production. Penyiapan backup terenkripsi 6 jam/7 hari dapat menjadi
paket operasional terpisah; belum ada perubahan jadwal/upload dari keputusan ini.

**Bootstrap launcher, 14 Desember 13:52:20 WIB:** operator memasang delapan
launcher dan sudoers stack dari `4ededa34…`. Checksum/owner/mode sesuai source;
installer menyimpan snapshot dan selesai tanpa deployment aplikasi. Seluruh
sudoers dan izin efektif lolos pada 14:02:45 WIB; service runner active/running,
enabled kembali pada 14:05:43 WIB. Koneksi GitHub belum diperiksa langsung.
[Bukti dan lokasi snapshot](../docs/audit/README.md#bootstrap-launcher-v2-oleh-operator--14-desember-135220-wib).
Penerimaan dasar helper/Compose/artifact staging selanjutnya dicatat di atas;
runtime production v2 belum diterima.

**Review ulang v2, 14 Desember 11:46 WIB:** dua temuan marker protocol dan tes
stack staging ditutup dalam lingkup kode/fixture lokal. Pendamping mengulang
40 skenario launcher dan 66 pemeriksaan helper/stack, seluruhnya lulus.
[Hasil review ulang](../docs/audit/deployment-v2-rereview-2026-12-14.md).
Paket kemudian menjadi commit `4ededa34…`; bootstrap launcher dicatat di atas,
penerimaan dasar staging selanjutnya dicatat di atas. Bukti [review pertama](../docs/audit/deployment-v2-review-2026-12-14.md)
tetap dipertahankan.

## Fokus berikutnya: struktur deployment

Pengguna memilih menyederhanakan struktur dahulu, lalu belajar dari hasil yang
diterima. [Rencana dan kontrak implementasi](../docs/deployment-restructure-plan.md)
memetakan file lama→target, helper stack, Compose, transisi launcher dan bukti
tes. **Bootstrap dan pemeriksaan dasar staging diterima; promosi main terpisah.**
Bukti VM di bawah tetap baseline; jangan membaca tree target sebagai file yang
sudah terpasang. Mulai dari [indeks teknis](../docs/deployment/README.md).
Pendamping mengerjakan Markdown/strategi/review; agent lain menangani kode.
Pemasangan VM dan promosi branch bukan bagian dari handoff implementasi lokal.

CI baru, perubahan network, algoritma retensi, ukuran image migration dan
off-VM backup tetap paket terpisah. File installer, launcher, helper, Compose,
operasional dan tes memang berbeda peran; penyederhanaan harus mengurangi
pengulangan sambil mempertahankan kontraknya, bukan sekadar menghapus file.

## Pembaruan operasional — 14 Desember 2026

Source reviewed `ca986495…`: enam launcher dan dua file maintenance diperbarui
operator. Paket backup lokal dipasang, backup manual pertama diverifikasi
checksum/izin, timer enabled dan active/waiting sejak 10:19:30 WIB. Jadwal
pertama 11:00 WIB kemudian dikonfirmasi: journal yang diperlihatkan 14:36:31 WIB
menunjukkan job otomatis sukses pukul 11/12/13/14 WIB, timer menunggu 15 WIB.
Dump lokal belum dienkripsi. Pengguna melaporkan pengelola mengizinkan bucket
yang sama; target 6 jam/7 hari/enkripsi/upload dan bukti privasi/restore masih
terpisah. Bukti rinci ada di [catatan audit](../docs/audit/README.md), bukan hanya
checklist rancangan. Peta pemeriksaan aplikasi ada di
[inventaris CI](../docs/audit/ci-checks-2026-12-14.md).

## Konteks audit — 11 Desember 2026

Audit dilanjutkan bertahap sambil belajar; urutan dan batas verifikasi ada di
[README audit](../docs/audit/README.md). Pengguna menjalankan pemeriksaan VM.
Bagian bertanggal di bawah adalah bukti historis, bukan inspeksi VM terbaru.
Pengguna menyatakan satu fitur masih di staging menunggu pembahasan Senin;
identitas fitur dan SHA belum dicocokkan. Akses staging diperiksa kemudian.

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
[catatan cutover dan target route](../docs/deployment/direct-tunnel-cutover-plan.md).

**Status dokumentasi: 6 Desember 2026 (WIB).** Ini adalah ringkasan kondisi
terakhir yang tercatat, bukan pemeriksaan langsung VM. Untuk kronologi insiden,
SHA lama, dan bukti rilis terdahulu, lihat [arsip deployment](../docs/deployment/history.md).

</details>
