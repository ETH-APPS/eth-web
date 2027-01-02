# Deployment CRM

**Routing terbaru, 6 Desember 2026:** kedua hostname CRM langsung ke container
masing-masing; Caddy sudah dihapus. Halaman, login, health, CSS, dan noindex
lulus lewat HTTPS setelah penghentian. Riwayat bootstrap Caddy di bawah tetap
disimpan sebagai bukti lama; kondisi aktif ada pada
[catatan cutover](direct-tunnel-cutover-plan.md).

**Transport terbaru, 29 Desember 2026:** operator telah menerima mitigasi QUIC
setelah reset HTTP/2 berulang. Empat koneksi utama dan enam health HTTPS lulus;
reconnect terpisah masih terlihat semalam. Baca [runbook transport](tunnel-transport.md)
untuk kondisi VM, perbedaan source, dan batas penggunaan skrip rollback lama.
Catatan HTTP/2 di bawah merupakan checkpoint historis, bukan protokol aktif
terbaru. File VM bernama `named-tunnel.http2.compose.yaml` kini berisi override QUIC.
Transport source juga sudah QUIC; nama container dan image template tetap
berbeda dari runtime VM, sesuai batas keselarasan dalam runbook tersebut.

## Login CRM — perubahan source, belum diterapkan

| Environment | `crm.env` (root:root `0600`) | `NUXT_CRM_ORIGIN` | Jaringan API |
| --- | --- | --- | --- |
| Staging | `/etc/eth-crm/staging/crm.env` | `https://crm-staging.ethcargoindo.com` | `eth-cms-staging_egress` |
| Production | `/etc/eth-crm/production/crm.env` | `https://crm.ethcargoindo.com` | `eth-cms-production_egress` |

Kedua file wajib berisi tepat tiga key: `NUXT_API_BASE_URL=http://api:3001`,
`NUXT_CRM_ORIGIN` sesuai tabel, dan `NUXT_APP_SECRET` acak minimal 32 karakter.
Pakai secret berbeda untuk CRM staging, CRM production, dan CMS. Tidak ada
fallback localhost pada release: file dan konfigurasi efektif diperiksa sebelum
swap. CRM juga tetap di `eth-web_default` dengan alias existing, tanpa port host,
mount database, atau jaringan internal PostgreSQL. Installer hanya memvalidasi
struktur Compose tanpa membaca/membuat env atau mengganti container.

### Review independen lokal

Source Compose, preflight, probe, isolasi network, approval secret pertama,
snapshot privat dan replay legacy/login diperiksa tanpa temuan revisi.
Reviewer mengulang tes: 23 skenario CRM legacy, 10 installer, suite recovery
(84 skenario deployment/recovery, 12 tes paket dan round-trip Compose nyata
v5.8.1), regresi CMS/stack termasuk dump/restore PostgreSQL 17 disposable,
Compose parity, runtime nama container, serta 71 tes storage lifecycle.
Seluruhnya lulus. CRM typecheck, build, dan 13 tes HTTP auth juga lulus;
tes browser tidak diulang pada review deployment ini. Sintaks Bash/Node,
diff staged/unstaged dan tautan dokumentasi diperiksa.

Semua pengujian memakai resource lokal disposable dan fixture sintetis, tanpa
akses VM, env/secret operasional atau deployment. Kondisi baseline, snapshot,
approval dan network VM tetap harus diverifikasi operator. Review ini tidak
memprovision env atau menyetujui promosi staging/production secara otomatis.

### Operator sebelum staging

1. Jeda pemicu rilis, tunggu pekerjaan aktif selesai, dan siapkan window review.
   Gunakan launcher v2 dan recovery yang sudah diterima; jangan mematikan guard.
   Periksa marker `ready`, opsi `docker compose config --no-env-resolution`,
   `/usr/bin/python3`, baseline healthy, dan tidak ada `in-flight.json`. Jangan
   menghapus journal atau menimpa Compose lama. Pastikan paket recovery `current`
   cocok dengan runtime lama. Jika pointer belum ada, pertahankan Compose lokal
   atau bundle lama yang tepercaya; helper harus bisa mencocokkannya dengan
   runtime. Pertahankan juga exact image ID lama. Metadata/paket bersifat privat:
   jangan menempelkan resolved Compose atau `.Config.Env` ke log review.
2. Setelah source SHA staging diketahui dan disetujui, provision env dan approval
   di bawah sebagai operator root, bukan sebagai runner. Gunakan lock rilis yang
   sama; input `release_sha` harus persis SHA HEAD staging yang akan dipakai
   launcher (bukan SHA `dev`). Contoh berikut **hanya untuk file pertama dan
   baseline placeholder yang sudah diperiksa**, tidak menimpa file existing:

   ```bash
   sudo flock -n /run/lock/eth-release-deploy.lock /bin/bash
   set -euo pipefail
   umask 077
   scope=staging
   origin=https://crm-staging.ethcargoindo.com
   dir="/etc/eth-crm/$scope"
   read -r -p 'Reviewed release branch SHA: ' release_sha
   [[ "$release_sha" =~ ^[0-9a-f]{40}$ ]]
   baseline=$(docker ps --filter "label=com.docker.compose.project=eth-crm-$scope" \
     --filter "label=com.docker.compose.service=crm-$scope" --format '{{.ID}}')
   [[ "$baseline" =~ ^[0-9a-f]+$ ]]
   docker inspect --format '{{.State.Health.Status}} {{json .NetworkSettings.Networks}}' "$baseline"
   [[ "$(docker inspect --format '{{.State.Health.Status}}' "$baseline")" == healthy ]]
   [[ "$(docker inspect --format '{{len .NetworkSettings.Networks}}' "$baseline")" == 1 ]]
   old_image=$(docker inspect --format '{{.Image}}' "$baseline")
   [[ "$old_image" =~ ^sha256:[0-9a-f]{64}$ ]]
   docker image inspect --format '{{.Id}}' "$old_image"
   docker network inspect --format '{{.Name}}' "eth-cms-${scope}_egress"
   stat -c '%U:%G %a %n' "$dir" "$dir/ready"
   set -o noclobber
   secret=$(openssl rand -base64 48)
   printf 'NUXT_API_BASE_URL=http://api:3001\nNUXT_CRM_ORIGIN=%s\nNUXT_APP_SECRET=%s\n' \
     "$origin" "$secret" > "$dir/crm.env"
   unset secret
   printf '%s %s\n' "$release_sha" "$old_image" > "$dir/login-transition.approved"
   stat -c '%U:%G %a %n' "$dir/crm.env" "$dir/login-transition.approved"
   exit
   ```

   Keluar dari shell tersebut untuk melepas lock sebelum menjalankan workflow.
   Jangan menyalakan tracing shell. Jika file sudah ada, hentikan dan minta review;
   jangan mengganti secret untuk memenuhi command. Pada instalasi kosong yang
   benar-benar tidak memiliki predecessor, hanya `crm.env` yang diperlukan.
3. Setelah merge, tetap tahan job rilis otomatis sampai approval untuk SHA merge
   aktual terpasang. Lanjutkan workflow staging normal setelah preflight seluruh
   komponen siap. Jangan menjalankan installer pada instalasi existing untuk
   transisi. Helper v2 menyimpan snapshot baseline **sebelum** mengganti service;
   bila model, image, approval, atau env tidak dapat dibuktikan, rilis berhenti.

### Setelah staging

Jalankan pemeriksaan berikut tanpa menyertakan cookie atau akun operasional:

```bash
base=https://crm-staging.ethcargoindo.com
curl -fsS "$base/api/health"
for path in / /login /api/auth/me; do
  curl -sS -o /dev/null -w '%{http_code}\n' "$base$path"
done
```

Harapkan `200`, `200`, `401` untuk tiga rute terakhir. Browser anonim pada `/`
harus diarahkan ke `/login`; HTML `200` bukan bukti autentikasi (SSR off).
Periksa metadata `accepted`, image ID, tidak ada journal tertinggal, dan API
probe scope yang benar. Setelah penerimaan, operator mengarsipkan atau menghapus
file approval di bawah lock; jangan menghapus paket recovery. Jika rilis gagal,
ikuti [runbook recovery](configuration-recovery-plan.md); jangan retry bila
journal belum selesai. Rollback placeholder yang sukses tetap menghasilkan
status rilis gagal.

### Persiapan production setelah staging diterima

Ulangi review baseline, provisioning pertama, dan approval dengan
`scope=production`, `origin=https://crm.ethcargoindo.com`, secret baru yang
berbeda, dan SHA HEAD `main` yang telah disetujui. Production harus memakai
**image ID staging yang sudah diterima** untuk source tree yang sama, tanpa
rebuild. Ulangi probe HTTPS pada hostname production. Review/provisioning prefix
remittance dan Google mengikuti [runbook API](cms-production.md#konfigurasi-api-remittance-dan-google-sebelum-rilis).
Site origin CMS (jika ada pada paket CMS yang
dipromosikan) adalah pekerjaan konfigurasi terpisah. Jangan memasukkannya ke env
CRM atau melewati guard API/CMS untuk meloloskan stack.

## Riwayat akses placeholder — 4 Desember 2026

Source CI/CD sudah tersedia di repository. **CRM staging dan production sudah
dapat diakses melalui HTTPS. Gangguan Cloudflare sesekali sedang didiagnosis.**
Hostname yang disetujui pengguna:

| Environment | Hostname | Project / service Compose |
| --- | --- | --- |
| Staging | `crm-staging.ethcargoindo.com` | `eth-crm-staging` / `crm-staging` |
| Production | `crm.ethcargoindo.com` | `eth-crm-production` / `crm-production` |

Pada checkpoint tersebut CRM menampilkan **Segera hadir** pada `/` dan `/login`
tanpa env atau jaringan API. Ini konfigurasi historis yang didukung sebagai
target rollback, bukan konfigurasi kandidat login.

### Progres VM yang sudah terverifikasi

Source sudah dipromosikan pengguna melalui staging ke main. SHA main yang
tercatat di VM: `839c53368483589ac66d324628d648d24feeaa32`; artifact CMS/API
staging dan production sama-sama `04beab8c90ec`. Docker ps saat pemeriksaan
menunjukkan layanan web/CMS/API/database/gateway healthy dan Named Tunnel running.
Log penuh Actions belum diperiksa langsung; status container ini bukan bukti
bahwa CRM sudah dirilis.

| Bagian | Status dari output operator |
| --- | --- |
| Tool storage | Sudah diupdate dari SHA main di atas; SHA-256 `89860dcd0354439f7aa95524e795fb8f02109f75dbc61f85217831fdf49c9d37` cocok dan isi policy tidak berubah. |
| Dry-run sesudah update | Lulus tanpa warning/error; `images=0 worktrees=0 manifests=0`, ruang 40,53 GiB, 4.950.772 inode bebas. Image aktif, migration, dan rollback tetap KEEP. |
| Launcher CRM | Staging/production terpasang `root:root 755`; Compose `644`; sudoers `440` dan parsed OK. |
| Backup bootstrap | `/var/lib/eth-release/crm-bootstrap-backups/20261203T030145Z-2406702` |
| Caddy aktif | `/opt/eth-web/deploy/Caddyfile` di-mount ke `/etc/caddy/Caddyfile`; admin off. Kandidat CRM sudah ditulis dengan inode tetap, divalidasi dari dalam gateway, dan log mengonfirmasi `successfully reloaded config from file` melalui SIGUSR1. Tidak ada recreate gateway. |
| Route setelah reload | Web production `/`, CMS production `/login`, CMS staging `/login`, dan web staging `/` seluruhnya HTTP 200 melalui gateway. Kedua route CRM sudah masuk konfigurasi dan akses publik staging/production kemudian terverifikasi. Backup sebelum perubahan tetap `/etc/eth-crm/Caddyfile.before-crm`. |
| Override HTTP/2 | Aktif sejak recreate awal 12.03 WIB, lalu operator mengulang recreate pada 12.05.48 WIB. Empat koneksi HTTP/2 dan seluruh pre-check PASS; log pemantauan konektor yang sama tidak memperlihatkan timeout/reconnect baru pada output yang diberikan. |
| Hostname staging | Published application route sudah ditambahkan pada tunnel existing. Sesudah bootstrap, operator mengonfirmasi halaman dapat diakses; pemeriksaan eksternal `/` dan `/api/health` HTTP 200, body health `{"status":"ok"}`, TLS valid, dan title halaman CRM sesuai. HTTP 502 sebelum bootstrap sudah teratasi. |
| Aktivasi CRM | Pengguna mengonfirmasi production berhasil. Pada 4 Desember, pemeriksaan eksternal halaman production HTTP 200 dengan title CRM yang benar, TLS valid, dan `/api/health` HTTP 200 dengan `{"status":"ok"}`. Log penuh deploy/image ID VM belum diberikan; kesamaan image ID staging/production belum diverifikasi langsung dari output operator. |

### Diagnosis gangguan sesekali — 4 Desember

Pengguna melaporkan halaman error Cloudflare yang pulih setelah refresh, dan
memperkirakan kodenya 1033. Kode, waktu kejadian, dan domain terdampak belum
dipastikan. Pemeriksaan dari luar mencakup 15 request halaman web, CMS, dan CRM
production: semuanya HTTP 200, TLS valid, sekitar 0,1–0,6 detik, `DYNAMIC`, dan
Ray ID berakhiran `SIN`. Health CRM production juga HTTP 200/status ok. Sampel
terbatas ini belum menangkap gangguan dan tidak membuktikan koneksi selalu stabil.

Jika benar 1033, fokus awal adalah sambungan connector VM ke Cloudflare. Log dan
status runtime VM terbaru masih diperlukan untuk memeriksa apakah HTTP/2 tetap
aktif, container restart/OOM, atau terjadi disconnect lalu reconnect. Penyebab
akhir belum ditetapkan. Belum ada perubahan konfigurasi atau restart untuk
diagnosis ini. Lihat [arti error tunnel](https://developers.cloudflare.com/tunnel/troubleshooting/).

### Batas perubahan saat tim sedang menulis artikel

Pengguna semula menunda perpindahan transport tunnel ke **3 Desember pukul
12.00 WIB** karena tim internal memakai CMS. Setelah kandidat Caddy dan override
HTTP/2 selesai disiapkan, pengguna meminta aktivasi dimulai sekarang. Penundaan
tersebut sudah dicabut; langkah pertama adalah recreate konektor HTTP/2 dan
pemeriksaan akses production. Hasil aktivasi HTTP/2 sudah diterima. Workflow terpadu
juga merilis CMS/API dan web sebelum CRM; jalankan langkah VM satu per giliran
dan pastikan pekerjaan editor sudah tersimpan sebelum perubahan layanan.

Gangguan 1033 menunjukkan koneksi QUIC terputus berulang walaupun container Up.
Restart konektor pada 10.23 WIB memulihkan empat koneksi dan HTTPS website utama
sempat terverifikasi HTTP 200 dengan sertifikat valid. Namun log 10.24 WIB
menunjukkan timeout QUIC kembali pada tiga koneksi lalu reconnect, sehingga
kestabilan belum dapat dinyatakan pulih hanya dari restart QUIC. Perpindahan ke
HTTP/2 pada 12.03 WIB sudah terverifikasi dari empat koneksi dan pre-check PASS.
Pemeriksaan eksternal sesudahnya mendapat HTTP 200 pada `https://ethcargoindo.com/`
dengan verifikasi TLS sukses. Log lanjutan sesudah startup masih diperlukan untuk
menilai apakah timeout kembali terjadi; pengukuran awal bukan jaminan kestabilan
jangka panjang.

Pada checkpoint 3 Desember, Compose tunnel memakai `/etc/eth-web/named-tunnel.compose.yaml` dan
`/etc/eth-web/named-tunnel.http2.compose.yaml`. Operasi Compose saat itu
menyertakan kedua file. Recreate memakai image
existing `sha256:faa8e0a1475f137c910be6025f43c8e4092fdd35461b31e19fd1390657a1ff39`,
tanpa pull image baru. Referensi transport: [parameter Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/reference/run-parameters/).

Pada cutover tersebut, template override berada di `deploy/named-tunnel.http2.compose.yaml`. File ini
hanya mengganti command konektor dengan `--protocol http2`; image, token-file,
network, restart policy, dan logging diwarisi dari Compose dasar. Menyimpan file
dan menjalankan `docker compose config --quiet` tidak mengaktifkan transport.
Checksum template/override yang diverifikasi:
`a393571368f6093de918fb2c3433245dc28852a4367afbca7246048a6fb1fbdb`.
Validasi lokal juga memastikan seluruh konfigurasi selain command tetap sama.
Persiapan file serta aktivasi VM sudah dikonfirmasi dari output operator.
Source v2 menyatukan konfigurasi efektif dalam `deploy/compose/tunnel.compose.yaml`;
perubahan source tidak menimpa file VM maupun me-recreate tunnel.

Saat slot pemeliharaan dimulai, pastikan pekerjaan editor sudah disimpan, pulihkan
dan periksa kestabilan HTTPS production dahulu, kemudian lanjutkan aktivasi CRM
staging dan production. Command VM tetap dijalankan operator satu per giliran
agar output setiap langkah dapat diperiksa sebelum melanjutkan.

## Alur yang mudah dibaca

```text
Developer mengubah code di dev
  → PR ke staging: Check CRM memeriksa typecheck, build, dan runtime
  → pengguna review dan merge
  → VM merilis CMS/API → web → CRM staging → maintenance storage
  → pengguna memeriksa CRM staging
  → PR staging ke main, pengguna review dan merge
  → VM mempromosikan CMS/API → merilis web → mempromosikan CRM → maintenance
```

`Check CRM` memakai runner GitHub-hosted; tidak menjalankan code PR di VM kantor.
Check ini dipicu PR yang menyentuh CRM, shared UI, dependency/config build, atau
file deployment CRM, dan tersedia secara manual. Pengaturan agar check wajib
lulus sebelum merge dilakukan terpisah di branch protection GitHub; belum
dikonfigurasi oleh perubahan source ini.

Staging membangun image runtime `eth-crm:<sha-pendek>` dengan label revision SHA
lengkap. Typecheck menjadi bagian build image. Rerun memakai ulang image jika
tag/revision sesuai. Production **memakai image ID staging yang sama**, tanpa
build ulang, setelah memeriksa health, history Git, dan kesamaan seluruh source
tree. SHA merge main boleh berbeda dari SHA artifact. Jika staging sudah maju
ke kandidat berbeda, promotion ditolak sampai kandidat staging sesuai.

Setiap deployment memakai worktree terpisah, global lock rilis yang sama, serta
lock CRM. Tidak ada `docker compose down` atau restart API/database. Helper hanya
mengganti service CRM environment tujuan, memeriksa health, alias network,
identity image, dan respons langsung container yang benar-benar milik CRM. Jika swap gagal,
helper mencoba mengembalikan image CRM sebelumnya. Bootstrap gagal hanya
menghapus container CRM baru tersebut; workflow tetap gagal.

Rilis seluruh aplikasi belum menjadi transaksi tunggal: jika CRM gagal setelah
CMS/API dan web sukses, kedua langkah sebelumnya tetap pada hasil rilisnya.
Perubahan ini juga **belum menerapkan build selektif berdasarkan folder** pada
seluruh monorepo; workflow CMS/API dan web tetap mengikuti perilaku existing.

## Alur akses browser

```text
Browser membuka crm-staging.ethcargoindo.com atau crm.ethcargoindo.com
  → Cloudflare HTTPS / hostname DNS
  → Named Tunnel existing dari VM kantor
  → cloudflared pada eth-web_default
  → http://crm-staging:3000 atau http://crm-production:3000
  → shell Nuxt; browser anonim diarahkan ke /login
```

Domain sendiri tetap bisa memakai Named Tunnel. Jalur ini tidak memerlukan A
record ke IP publik VM atau pembukaan port inbound 80/443. CRM terhubung ke
`eth-web_default` dan jaringan API sesuai environment, tanpa published port host
atau jaringan database. HTTPS publik ditangani Cloudflare; HTTP origin langsung ke CRM.
Sejak 6 Desember 2026 kedua route sudah dipindah dan diuji tanpa Caddy.
Noindex untuk halaman, health, dan aset berasal dari aplikasi; lihat
[catatan cutover](direct-tunnel-cutover-plan.md).

## File dan lokasi penting

| Source | Fungsi / lokasi VM |
| --- | --- |
| `apps/crm/Dockerfile` | Build/typecheck dan runtime Node non-root |
| `.github/workflows/ci-crm.yml` | Check CRM pada PR/manual |
| `.github/workflows/deploy-staging.yml`, `deploy.yml` | CRM wajib sesudah web di entry stack, sebelum maintenance terpisah |
| `deploy/release/lib/crm.sh` | Modul bundle; build staging, promosi production, probe, rollback |
| `deploy/release/launcher.sh` | Entri stack dan kompatibilitas `/usr/local/sbin/deploy-eth-crm-{staging,production}` |
| `deploy/compose/apps.compose.yaml` | `/etc/eth-crm/<environment>/crm.compose.yaml`, profil `crm-<environment>` |
| `deploy/sudoers/github-runner-crm.sudoers` | Dua izin legacy no-argument, bukan izin shell bebas |
| `deploy/install/crm.sh` | Provisioning operator bila CRM belum disiapkan; bukan update rutin launcher |

Runtime/source: `/var/lib/eth-crm-deploy/<environment>/releases/<sha>`.
Jurnal rilis: `/var/lib/eth-crm-deploy/<environment>/manifests/` menyimpan source
SHA, artifact SHA, image ID baru, dan image/revision sebelumnya. Lifecycle storage
melindungi runtime, kandidat, dan riwayat rollback; catatan kedaluwarsa diarsipkan.
Retensi tidak berarti semua image lama langsung dihapus saat image baru dibuat.
Build baru memakai batas cache 10 GB serta preflight minimal 20 GiB / 500.000 inode.

## Riwayat aktivasi VM sebelum cutover 6 Desember

Langkah Caddy pada bagian ini adalah riwayat bootstrap 3 Desember, bukan
instruksi routing saat ini. Provisioning baru memakai service URL langsung
di atas; jangan memasang route `gateway:80` atau menambahkan kembali Caddy.

Langkah update storage, bootstrap launcher, aktivasi HTTP/2, dan penerapan route
Caddy sudah selesai seperti pada tabel progres. Lanjutkan dari hostname Cloudflare
dan deployment CRM; jangan mengulang bootstrap atau penerapan kandidat yang sudah
diterima. Urutan lengkap disimpan di bawah untuk referensi provisioning.
Installer tetap memakai exact SHA yang ditinjau dan checksum, bukan checkout mutable.

1. Periksa kondisi terbaru: disk/inode, Docker, container sehat, timer storage,
   lokasi Caddy aktif, route Named Tunnel, dan tidak ada Actions/deploy aktif.
2. Fetch exact source yang disetujui menggunakan deploy key existing. Jangan
   `pull`, `reset`, atau menimpa `/opt/eth-web/deploy/Caddyfile`: file aktif VM
   berisi route tambahan yang belum semuanya ada di repository.
3. Update tool storage dari SHA yang sama lewat `install-storage-lifecycle.sh`
   setelah verifikasi checksum dan sintaks. Installer mempertahankan policy
   existing, termasuk `enabled=true`; tidak melakukan cleanup aplikasi saat
   instalasi. Periksa policy dan dry-run sebelum melanjutkan. Update ini wajib
   mendahului CRM supaya retensi image/worktree/jurnal CRM sudah dikenali.
4. Ambil dan periksa `install-crm-deploy.sh` dari SHA tersebut, lalu jalankan
   sebagai operator root dengan satu argumen exact SHA. Installer memeriksa tool
   storage identik, Compose, sudoers, serta lock. Ia memasang **dua launcher CRM
   baru saja**; empat launcher CMS/web existing tidak diganti. Periksa hasil,
   owner/mode dan backup di `/var/lib/eth-release/crm-bootstrap-backups/`.
5. Tambahkan dua blok CRM di bawah ke **salinan konfigurasi Caddy aktif** sambil
   mempertahankan semua route existing. Validasi kandidat. Setelah disetujui,
   backup lalu salin isi ke file aktif dengan inode tetap, validasi dari dalam
   container, dan reload `SIGUSR1` sesuai runbook existing (admin API off).
   Jangan recreate gateway atau mengganti Caddyfile dengan baseline repository.
6. Pada Named Tunnel existing, tambahkan published application route untuk kedua
   hostname menuju `http://gateway:80`, mengikuti konfigurasi CMS. Pastikan DNS
   masing-masing hostname mengarah ke tunnel yang sama; hindari record duplikat.
   Tidak perlu mengganti domain website publik atau membuat tunnel kedua.
7. Aktifkan staging dahulu dengan marker kosong
   `/etc/eth-crm/staging/ready` milik `root:root`, mode `0644`, direktori `0755`.
   Marker berarti provisioning sudah siap, bukan bukti aplikasi sudah live.
   Merge PR `dev` → `staging` yang disetujui, atau dispatch head staging yang
   sudah memuat payload ini. Periksa log dan HTTPS staging, health, judul/logo,
   container CMS/web/database tetap sehat, lalu dry-run storage.
8. Setelah staging diterima dan route production siap, buat marker production
   dengan aturan sama pada `/etc/eth-crm/production/ready`. Promosikan lewat PR
   `staging` → `main`. Bandingkan image ID staging/production dan periksa HTTPS
   production. Jangan membuat marker production sebelum staging CRM sehat.

Untuk bootstrap awal pada source yang sudah disetujui dan masuk branch rilis,
operator dapat menjalankan launcher CRM saja setelah marker environment siap:
`deploy-eth-crm-staging` menerima exact head staging melalui stdin, lalu
`deploy-eth-crm-production` menerima exact head main sesudah staging diterima.
Ini memakai launcher, lock, validasi source, health, dan promosi artifact yang
sama dengan Actions. Tujuannya mengaktifkan CRM tanpa merilis ulang CMS/API/web
pada bootstrap ini. SHA harus diperiksa lagi saat operasi dilakukan; jangan
memakai source checkout yang memiliki perubahan lokal. Maintenance storage
diperiksa terpisah setelah bootstrap. Workflow rilis rutin tetap terpadu.

Blok tambahan Caddy (bukan pengganti seluruh file):

```caddyfile
http://crm-staging.ethcargoindo.com {
    header X-Robots-Tag "noindex, nofollow"
    encode zstd gzip
    reverse_proxy crm-staging:3000
}

http://crm.ethcargoindo.com {
    header X-Robots-Tag "noindex, nofollow"
    encode zstd gzip
    reverse_proxy crm-production:3000
}
```

Sebelum marker dibuat, workflow mencetak CRM belum aktif dan melanjutkan rilis
existing. Sesudah marker tersedia, launcher hilang/tidak valid atau deploy gagal
akan menggagalkan workflow. Menghapus marker menghentikan langkah CRM pada run
berikutnya; tidak menghapus container atau membatalkan deployment yang berjalan.

## Verifikasi lokal

```bash
find deploy/release deploy/install -name '*.sh' -exec bash -n {} \;
bash deploy/tests/test-crm.sh
bash deploy/tests/test-crm-install.sh
bash deploy/tests/test-release-launcher.sh
bash deploy/tests/test-build-storage.sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests -p 'test_storage_lifecycle.py' -v
docker build --target runtime --file apps/crm/Dockerfile --tag eth-crm-review:local .
git diff --check
```

Sandbox menjalankan Bash sebenarnya di Linux terisolasi, dengan batas Git/Docker
disimulasikan, tanpa network atau socket Docker host. Build runtime Docker nyata
dan pemeriksaan `/`, `/login`, `/logo.png`, `/api/health` dilakukan terpisah.
Hasil lokal tidak membuktikan DNS, route tunnel, timer harian, atau health VM.

Verifikasi lokal 2 Desember: build Docker runtime (termasuk typecheck/build Nuxt)
lulus; empat endpoint smoke test di atas HTTP 200 dan HTML `/` serta `/login`
memiliki judul CRM yang benar. Seluruh 148 skenario sandbox deployment/installer/
kapasitas/regresi lulus, ditambah uji dump/restore PostgreSQL 17 di database uji
terpisah dan 32 tes lifecycle storage. Bash, YAML, sudoers, dan `git diff --check`
juga lulus. Ini hasil pengujian lokal 2 Desember; progres provisioning VM pada
3 Desember dicatat terpisah pada bagian status di atas.
