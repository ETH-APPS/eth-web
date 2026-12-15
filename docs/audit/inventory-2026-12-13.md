# Inventaris repository, CI/CD dan VM — 13 Desember 2026

Inventaris read-only sebagai dasar pembahasan/audit berikutnya. Bukti dikumpulkan
11–13 Desember; snapshot runtime terakhir 13 Desember **14:22–14:27 WIB**.
Ini bukan pernyataan sistem aman atau audit keamanan selesai. Rincian kronologis
dan keluaran yang sudah disaring ada di [README audit](README.md).

**Teramati** berarti hasil perintah VM dari pengguna atau pemeriksaan agent.
**Source/dokumen** berarti mekanisme/konfigurasi yang dibaca, bukan otomatis bukti
pernah berhasil dijalankan. **Belum terverifikasi** berarti bukti belum cukup.
Seluruh waktu di bawah WIB; timestamp asli UTC tersimpan di catatan bukti.

## Kondisi utama

- Sebelas container berjalan: delapan aplikasi dan dua PostgreSQL healthy;
  cloudflared running tanpa Docker healthcheck. Seluruhnya unless-stopped dan
  tanpa port Docker yang dipublikasikan ke host. [E3]
- Delapan image aplikasi cocok dengan image ID/label source pada pemeriksaan
  sebelumnya. Metadata manifest production CMS/API dan CRM menghubungkan rilis
  main dengan artifact staging yang dipromosikan. Ini provenance berdasarkan
  metadata, bukan attestation independen atau pemeriksaan isi filesystem proses.
- PostgreSQL kedua environment 17.12; migration tercatat selesai 16 staging dan
  15 production, tanpa record unfinished/rolled_back pada agregat terbaru. [E4]
- Proteksi dev/staging/main menurut API publik GitHub tidak aktif; required
  status checks off. Active rules staging/main kosong. Workflow CI PR yang
  terlihat hanya memeriksa CRM. [E2]
- Dump terbaru pada folder production yang diperiksa bertanggal 10 Desember,
  sekitar 70 jam sebelum pemeriksaan backup. Database dan dump berada pada
  filesystem VM yang sama. Off-VM dan restore belum terverifikasi. [E4–E5]
- Disk 98G, used 38G, available 56G, use 41%; free inode 5531543. Penyebab turun
  dari snapshot lama used 69G tidak diketahui; tidak ada cleanup oleh agent.

## Environment dan artifact runtime

Domain dari dokumentasi deployment, didukung respons HTTP publik 13 Desember;
policy DNS/ingress Cloudflare belum dibaca langsung. Source/ID dari E2–E4.

| Environment | Aplikasi/domain | Source rilis / artifact | Database/migration | Health | Backup |
| --- | --- | --- | --- | --- | --- |
| Development lokal | Web :3000, API :3001, CMS :3002, CRM :3003 menurut docs | dev 5c908a6…; tidak terlihat listener 3000–3003 dari lsof user agent | Database/config lokal belum diperiksa | Tidak diverifikasi sebagai layanan berjalan | Belum diperiksa |
| Staging | staging.ethcargoindo.com; cms-staging.ethcargoindo.com; crm-staging.ethcargoindo.com; API internal :3001 | Rilis dan empat label image 812117b… | eth_apps_staging; PG 17.12; 16 finished, 0 unfinished, 0 rolled_back | Empat app + PG healthy | /var/backups/eth-cms/staging tidak tersedia; lokasi lain belum diketahui |
| Production | ethcargoindo.com; cms.ethcargoindo.com; crm.ethcargoindo.com; www redirect; API internal :3001 | Rilis 81e5926…; web artifact 81e5926…; API/CMS/CRM artifact c3f3e4a… | eth_apps_production; PG 17.12; 15 finished, 0 unfinished, 0 rolled_back | Empat app + PG healthy | 36 dump lokal, terbaru 10 Desember 16:22:25; restore/off-VM belum terbukti |
| Infrastruktur bersama | Cloudflare Named Tunnel; gateway Docker eth-web_default | cloudflare/cloudflared:latest, image ID/digest di bawah; source SHA vendor belum terverifikasi | Kedua DB memakai image PG yang sama tetapi container/volume/database terpisah | Tunnel running, tanpa Docker healthcheck | Backup host VMware belum diketahui |

SHA penuh:

- dev: `5c908a6542f0240623bc7b9fd81a3343cb63f3b0`.
- staging: `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9`.
- production release/web: `81e59266688a8d787506d2a8ab05b634932d3b28`.
- production API/CMS/CRM artifact: `c3f3e4af1adcac4168841ed12f267b8f40a60bf7`.

| Runtime image/tag | Image ID SHA-256, prefix sha256: dihilangkan |
| --- | --- |
| eth-cms-api:812117bdeb5f | 5631ba54c2c3807d2cfba1905bee80f0a2ce550747fedb0c17f9f0672305d8e1 |
| eth-cms-web:812117bdeb5f | 9e3ae076c99fe31ab1275dd44758df75efc1bf9b611d431e3ca9b8470687b138 |
| eth-web-staging:812117bdeb5f | 902ce73868d9b73869531013d52cdfbb337bbc0db564342af097c92ac65946a0 |
| eth-crm:812117bdeb5f | e3c69c5c4c951ceb879c1cd61bb082ad34ade4d681f9c4401f79f5c209aeb247 |
| eth-cms-api:c3f3e4af1adc | 386cf5487610e08c572a3e9172bb1746a68082aade860a11d57fe760d847da4c |
| eth-cms-web:c3f3e4af1adc | 62addf63e7ac2e5250804e9ccd8c8b0a83beb15a37879f8cecc55800a781144a |
| eth-web-web:81e59266688a | 7817a3856aef66727e9ffafeeb80fdcc9d7e346515d73ee5ebc6218e69c53545 |
| eth-crm:c3f3e4af1adc | 77cc1119261445b591024cc2fd3da5d70cf16f81dc055efe4d9131549b3105a6 |
| postgres:17-bookworm, kedua container | 1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7 |
| cloudflare/cloudflared:latest | faa8e0a1475f137c910be6025f43c8e4092fdd35461b31e19fd1390657a1ff39 |

Docker melaporkan RepoDigests repository@sha256 dengan nilai yang sama seperti
image ID pada snapshot ini. Jangan menggeneralisasi kesamaan itu untuk semua
image/manifest, atau menganggapnya bukti app image dipush ke registry eksternal.
Source Git build vendor PostgreSQL/cloudflared **belum terverifikasi**; identitas
image/digest dan versi server PG sudah teramati. Query awal gagal pada Labels
PG yang tidak ada; query koreksi Id/RepoDigests berhasil 14:27:19 WIB. [E3–E4]

## Repository dan pekerjaan lokal

Pemeriksaan 13 Desember 14:13:49: branch dev, HEAD 5c908a6…, cached origin/dev
ahead/behind 0/0. HEAD publik dev dari API juga sama; tidak melakukan fetch.
Origin lokal HTTPS github.com/ETH-APPS/eth-web.git. Tidak ada staged change.

Unstaged: dua workflow nama lama dihapus, lima dokumen tracked dimodifikasi
(deploy/README.md, deploy/cms-production.md, deploy/crm.md, docs/README.md,
docs/cms/02-deployment-plan.md). Untracked: dua workflow nama baru, README.md,
docs/audit/ dan docs/deployment-map.md. Laporan ini juga ditambahkan ke docs/audit.
Ini snapshot perubahan, bukan atribusi penulis setiap perubahan.

Enam worktree terdaftar: checkout dev utama, empat detached worktree Kilo yang
statusnya clean, serta /private/tmp/eth-web-main-cutover pada codex/main-cutover
642a600… yang path-nya sudah tidak ada dan ditandai prunable oleh Git. Empat
detached HEAD: 3b94858…, 81e5926…, 49103c3…, bed9961…. Rincian path ada di README
audit. Tidak stage/reset/stash/commit/push/prune atau mengubah worktree lain.

Struktur source: apps/web, apps/cms, apps/crm memakai Nuxt; apps/api NestJS +
Prisma; packages/ui bersama. Workspace pnpm 12.14.0 dan Turborepo; Dockerfile
mendeklarasikan Node 24. Versi patch Node proses aktual belum diukur. Source/
dokumen mengintegrasikan PostgreSQL, Spaces, provider RMB, Google OAuth dan
Ducking; aktivasi/config runtime seluruh integrasi belum dibuktikan. Pengguna
menyatakan RMB sengaja production saja, dan data saat ini konten/tarif/kurs
estimasi, belum transaksi impor/transfer nyata.

Menurut dokumentasi deployment, konfigurasi/prefix Spaces dibedakan antar
environment. Nilai bucket/endpoint, policy akses dan konfigurasi integrasi
aktual belum seluruhnya diinspeksi; jangan menganggap semua integrasi source
aktif hanya karena ada dependency SDK atau file env.

## Hubungan layanan dan deployment

```mermaid
flowchart LR
  U[Pengunjung] --> CF[Cloudflare / domain publik]
  CF --> T[Named Tunnel di VM]
  T --> W[Web per environment]
  T --> C[CMS per environment]
  T --> R[CRM placeholder]
  W -->|network egress environment| A[API per environment]
  C -->|network internal environment| A
  A -->|internal| DB[(PostgreSQL per environment)]
  A --> X[Spaces / provider eksternal]
```

Ini peta source/dokumen yang didukung membership network VM dan HTTP publik,
bukan pembacaan langsung dashboard DNS/tunnel. Network internal kedua env
Internal=true; egress dan eth-web_default Internal=false pada inspect terdahulu.
API tidak berada di gateway; PostgreSQL hanya internal. Gateway bersama
menghubungkan tunnel serta web/CMS/CRM kedua environment. CMS masih memakai
internal; rencana pemindahan ke app network belum diterapkan.

```text
dev → PR/review → staging → push memicu runner VM → CMS/API → web → CRM
                    └→ PR/review → main → push memicu runner VM production
                                         ├→ promosi API/migration/CMS + CRM
                                         └→ build/pakai ulang web dari SHA main
```

PR/review di atas alur kerja yang disepakati, belum dipaksakan proteksi branch
pada snapshot API. Tidak ada merge/deploy baru dilakukan selama inventaris.
CRM pada source yang diperiksa masih Segera hadir, belum terhubung ke API/DB.

| Mekanisme | Tersedia dari source / bukti yang benar-benar teramati |
| --- | --- |
| CI PR | Check CRM: PR ke dev/staging/main dengan path filter; ubuntu-latest; contents:read; checkout tidak menyimpan credentials; typecheck/build/smoke. Bukan gate tes API/CMS/web. |
| CD | Push staging/main atau dispatch manual pada branch sesuai; permissions:{}; self-hosted Linux X64 eth-web-production; antrean bersama eth-vm-release; timeout staging 120 menit, production 90 menit. Tidak memakai job environment approval. |
| Launcher/payload | Enam entry point root; empat CMS/web cocok versi historis 02bcd512…, dua CRM versi f5d9dc72…. Dua belas file bundle helper/Compose cocok source SHA, enam Compose aktif cocok pada pemeriksaan 12 Desember. |
| Build/promosi | Staging membangun/pakai ulang image sesuai label SHA. Production API/migration/CMS dan CRM mempromosikan image staging yang cocok source tree/history/health; web memakai SHA main. Manifest API/CMS/CRM dan image ID aktif sudah dicocokkan. |
| Migration/health | Backup production sebelum migration; migration sebelum swap API lalu CMS. API health SELECT 1; CMS/CRM health sederhana; web memeriksa dua rute artikel; CRM memeriksa placeholder. Snapshot healthy bukan tes semua fitur. |
| Rollback | Handler mencoba image lama per helper. Tidak otomatis rollback DB/seluruh stack dan bukan jaminan tanpa downtime. Keberhasilan latihan rollback/restore di VM belum terbukti. |
| Storage | Tool/installer/timer terpisah; empat file terpasang cocok source pembanding. Run maintenance lama success tetapi nol kandidat image karena proteksi. Timer terbaru teramati; hasil service terbaru belum diberikan. |

Workflow aktif di GitHub masih ci-crm.yml, deploy-web-staging.yml dan
deploy-web.yml. Rename lokal menjadi deploy-staging.yml/deploy.yml byte-identik
dengan source rilis pembanding, tetapi belum dipublikasikan. [E1–E2]

Run terbaru yang ditemukan pada 30 run publik: [staging 48746712723](https://github.com/ETH-APPS/eth-web/actions/runs/48746712723)
success, SHA 812117b…, attempt 3, created 11 Desember 15:38:57 dan updated
16:02:29; [production 48513814220](https://github.com/ETH-APPS/eth-web/actions/runs/48513814220)
success, SHA 81e5926…, attempt 1, 10 Desember 16:22:10–16:25:12.
Rentang staging mencakup metadata rerun, bukan durasi satu attempt. Log detail
run gagal tidak tersedia; sebab setiap kegagalan disk belum dapat dipastikan.

## VM, akses dan penyimpanan

OS Ubuntu 24.04.2 LTS, kernel 6.8.0-147-generic, 4 CPU, RAM sekitar 15 GiB,
swap 4 GiB pada snapshot 12 Desember 09:40:52. Tooling yang dilaporkan hari itu:
Docker client/engine 29.9.2, Compose 5.6.1, Buildx 0.38.1. Host perusahaan memakai
VMware menurut pengguna; kapasitas/backup host fisik tidak dapat diakses.

- Docker dan runner enabled serta active/running. Docker Restart=always,
  runner Restart=no. Dua script runner cocok source resmi pinned; supervisor
  internal dapat relaunch listener pada kondisi tertentu. Bukan bukti seluruh
  kegagalan/boot pernah diuji. [E6]
- Akun ethapps memiliki sudo penuh dalam guest; github-runner UID110 hanya
  mendapat NOPASSWD tujuh entry point tanpa argumen, bukan sudo Docker/shell
  bebas dalam listing yang diperiksa. Proses runner teramati UID/GID110.
- Enam target bundle root 750, enam direktori SHA root 700, helper root 755,
  Compose root 644. Root env CMS/API/PG 600 dan direktori environment 700;
  secret/token sesuai metadata rinci. File .credentials/.env/.runner/.path
  runner 664, rsaparams 600; sensitivitas isi tidak dibaca. [E6]
- Socket host/UFW/sshd pada snapshot sebelumnya: SSH 22 IPv4/IPv6, DNS loopback;
  UFW aktif deny incoming kecuali 22 dari Anywhere; password SSH diizinkan,
  root key login tidak dilarang. Akses internet/router/firewall VMware belum
  diverifikasi. Docker bindings kosong tidak membuktikan semua jalur routing aman.
- Semua container unless-stopped; delapan app memiliki Config.User=node,
  privileged=false dan tanpa mount pada snapshot yang diperiksa. Config.User
  bukan verifikasi UID proses penuh. Tidak ada limit RAM/kuota CPU/PIDs eksplisit
  pada field Docker yang dibaca 12 Desember; pengaturan induk/ACL belum diaudit.
- PostgreSQL staging tetap memiliki RestartCount 14, terakhir mulai 1 Desember
  10:15:42; healthy pada snapshot 13 Desember. Sepuluh container lain counter 0.
  Penyebab restart lama belum diketahui; ini bukan bukti crash loop saat ini.
- PostgreSQL memakai dua named volume berbeda pada /var/lib/docker/volumes,
  mount ke /var/lib/postgresql/data. Backup production dan data production sama
  filesystem ext4 root: 98G total, 38G used, 56G available, 41%; inode use 16%.
  Free space saat ini bukan bukti penyebab tekanan disk lama sudah diperbaiki.
- Log Docker json-file max-size 10m/max-file 3 pada 11 container (12 Desember).
  Journald 83.5M, /var/log/journal 84M, runner _diag 22M (13 Desember 14:05).
  ForwardToSyslog=yes; rsyslog active/enabled. Rule syslog weekly rotate 4,
  compress/delaycompress, timer logrotate harian; bukan rotasi harian semua file.
  Retensi runner dan batas/default efektif journald belum seluruhnya diverifikasi.

## Backup dan migration

Metadata 13 Desember 14:08:16: folder production berisi 36 dump total 4260367
byte, tanpa .partial. Tiga dump terbaru UID/GID0:0, mode600. Terbaru
20261210T092224Z-2314818-c3f3e4af1adc.dump, mtime 10 Desember 16:22:25,
221849 byte; dump tertua menurut mtime 29 November 20:03:45. Umur dump terbaru
sekitar 69 jam 46 menit saat diperiksa. Folder staging konvensional tidak ada.

Backup source dibuat sebelum migration production; daftar arsip diperiksa
helper, tetapi bukan uji restore. Jadwal per jam adalah target pengguna setelah
audit, belum terbukti aktif. Tidak tampak timer PostgreSQL khusus pada daftar
18 timer; pemeriksaan cron sebelumnya tidak menunjukkan indikasi backup,
tetapi tidak menyingkirkan semua scheduler/lokasi/salinan eksternal.

Query read-only 13 Desember 14:23:14 menunjukkan database eth_apps_staging
dengan sesi inspeksi role eth_apps_staging, dan eth_apps_production dengan role
eth_cms_production. Ini bukan verifikasi ulang role koneksi API. Nama migration
cocok source pada 12 Desember, agregat terbaru 16/15 selesai. Selisih staging
adalah 20261210140300_cargo_shipping_rates, sesuai perbedaan source rilis.
Checksum SQL, schema drift, integritas dump dan bukti restore belum diverifikasi.

Spaces media memakai public-read dalam source uploader. Bucket/key media yang
diberikan perusahaan belum terbukti cocok untuk backup privat; jangan memakai
alur upload gambar untuk dump. Policy/ACL/otorisasi/enkripsi/retensi tujuan
off-VM serta backup VMware memerlukan bukti terpisah. Tidak mengunggah objek.

## Perbedaan dokumentasi, rencana dan kondisi

1. Nama workflow baru hanya lokal; GitHub aktif masih nama lama.
2. Enam launcher tidak identik versi: empat CMS/web historis, dua CRM lebih baru.
   Versi baru menambah dukungan CRM; ini bukan otomatis cacat pada empat lainnya.
3. PR/review di AGENTS.md adalah aturan kerja, sedangkan metadata branch GitHub
   menunjukkan proteksi/required checks belum aktif. Batas akses Settings lama
   diperbarui dengan bukti endpoint publik, bukan tetap dianggap tidak diketahui.
4. Target backup satu jam, satu helper stack, penyatuan Compose/network dan
   retensi satu versi rollback belum diterapkan. Policy VM yang diperlihatkan
   keep_previous=2 adalah proteksi minimum, bukan batas total image.
5. Checkpoint fitur lama bukan bukti status rilis; beberapa migration yang masih
   dibahas dalam rencana sudah tercatat selesai di DB. Itu belum membuktikan UI/
   seluruh perilaku fitur selesai. Perbedaan main81/artifactc3 adalah promosi
   yang didukung manifest, bukan sendiri tanda rilis salah.

## Temuan prioritas dan batas berikutnya

| Prioritas | Bukti / dampak | Audit/perbaikan berikutnya, belum dijalankan |
| --- | --- | --- |
| Tinggi: gate rilis | Branch protected=false, required checks off; job memanggil payload root. Perubahan oleh aktor berhak write dapat mencapai jalur rilis tanpa gate branch yang diwajibkan. | Inventaris aktor write/admin, rancangan required PR/approval/check, lalu penerapan oleh pengelola berwenang. |
| Tinggi: pemulihan | Dump terbaru sekitar 70 jam, sama filesystem DB, off-VM/restore belum terbukti. Kehilangan filesystem dapat mengenai kedua salinan. | Backup per jam, tujuan privat di luar VM, rotasi/alert serta uji restore terisolasi. Detail retensi dump belum ditetapkan. |
| Tinggi: cakupan tes | CI PR khusus CRM; API/CMS/web belum dipanggil lint/test dalam workflow yang diperiksa. Health bukan uji seluruh fitur. | Audit kualitas tes lalu gate per aplikasi dan probe yang sesuai fitur, dengan data uji terisolasi. |
| Menengah: recovery rilis | Migration mendahului swap saat API lama dapat masih hidup; rollback image tidak membatalkan DB/seluruh stack. | Kompatibilitas migration mundur, penanganan gagal dan bukti latihan rollback; jangan menjanjikan zero downtime. |
| Menengah: VM/storage | Tidak ada limit resource eksplisit pada snapshot; SSH password/22 luas; file runner/log readable menurut mode; sumber retensi image protektif; sebab penurunan disk belum diketahui. | Audit hak efektif/ACL, boundary jaringan, retensi, resource saat beban puncak dan policy patch/vendor image. Metadata tidak membuktikan eksploit/kebocoran. |
| Penyederhanaan setelah audit | Target satu helper disetujui, opsi satu Compose dievaluasi. | Pertahankan volume/project identity, gate SHA, promosi, backup/migration/health/rollback; komentar singkat Inggris. |

**Belum terverifikasi:** policy DNS/tunnel/Cloudflare Access; bucket privat dan
backup VMware; actor GitHub/deploy-key permissions; seluruh test/perilaku kode;
bukti restore/rollback/reboot; alerting eksternal; ACL dan UID proses app; runtime Node patch;
data Docker/cache terbaru dan hasil service maintenance/logrotate terbaru.
Dua output terakhir itu tidak terdapat pada lampiran penutup, sehingga nilai
lama tidak disajikan sebagai angka terbaru. Source Git vendor build juga belum
terverifikasi meskipun image ID/digest vendor tercatat.

Tidak melakukan deploy/restart/migration/restore/cleanup, mengubah setting atau
menulis data bisnis. Perubahan lokal adalah dokumentasi dan rename workflow
yang belum commit/push; tidak mengubah kode aplikasi pada tahap ini. Berikutnya
sesuai arahan pengguna: bahas peta CI/CD/VM satu topik per giliran; audit kode
aplikasi ditunda, penerapan perbaikan tetap pekerjaan setelah audit.

## Sumber dan waktu pemeriksaan

| Bukti | Sumber/perintah dan waktu |
| --- | --- |
| E1 Repo | git --no-optional-locks status/rev-list/worktree list dan status worktree; URL origin disanitasi; lsof metadata, 13 Desember 14:13:49. |
| E2 GitHub/HTTP | GET API publik branches/{dev,staging,main}, rules/branches/{staging,main}, actions/workflows, actions/runs?per_page=30 pada 13 Desember 14:10:41. HEAD health CMS/CRM 200; GET health web 200 pada 14:11:44. HEAD health web 404, jadi jangan menyimpulkan outage dari HEAD itu. |
| E3 VM runtime | Lampiran pengguna 3537332a…, docker ps/inspect/image inspect pada 13 Desember 14:22:53. Koreksi image PG dari pengguna 13 Desember 14:27:19. |
| E4 DB/disk | Lampiran 3537332a…, PGOPTIONS read-only psql hanya nama/version/agregat _prisma_migrations; df -hT/-i pada 13 Desember 14:23:14. Nama migration lengkap dibanding source 12 Desember 11:18:09/11:18:44. |
| E5 Backup/logrotate | Lampiran 833a008d…, stat/find/awk/systemctl timer/service 13 Desember 14:08:12, metadata dump Python 14:08:16. Tidak membaca isi dump/log. |
| E6 Service/permission/log | Output pengguna 13 Desember 13:54:37 systemctl show; 13:56:26 checksum runner; 13:59:14 dan 14:02:32 stat/readlink; 14:05:10 journal disk usage, du, directive config dan metadata _diag. Counter/setting bukan uji crash. |
| E7 Bukti terdahulu | OS/kapasitas 12 Desember 09:40:52; tooling/log cap/resource/SSH/UFW/sudo/volume dan filtered maintenance dicatat di README audit bersama waktu tersedia. Docker system df/buildx du lama bukan data terbaru. |

Source utama yang dibaca: [AGENTS](../../AGENTS.md), [indeks docs](../README.md),
[deployment](../../deploy/README.md), [release flow](../deployment/release-flow.md),
[CMS production](../deployment/cms-production.md), [CRM](../deployment/crm.md),
[storage](../deployment/storage-lifecycle.md), [tunnel](../deployment/direct-tunnel-cutover-plan.md),
[web staging](../web-staging-plan.md), empat README aplikasi dan Dockerfile.
Workflow rilis dipatok ke SHA 812117b…/81e5926…, bukan sekadar nama branch saat ini.
Untuk pemahaman singkat, gunakan [peta deployment](../deployment-map.md).
