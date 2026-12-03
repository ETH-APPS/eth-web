# Deployment CRM

## Status persiapan — 2 Desember 2026

Source CI/CD sudah disiapkan di repository. **CRM belum diaktifkan di VM dan
belum diverifikasi lewat HTTPS publik.** Hostname yang disetujui pengguna:

| Environment | Hostname | Project / service Compose |
| --- | --- | --- |
| Staging | `crm-staging.ethcargoindo.com` | `eth-crm-staging` / `crm-staging` |
| Production | `crm.ethcargoindo.com` | `eth-crm-production` / `crm-production` |

CRM masih menampilkan **Segera hadir** pada `/` dan `/login`. Tidak memerlukan
secret, API, database, atau migration. Nantinya CRM memakai API/database CMS
pada environment yang sama; database staging dan production tetap terpisah.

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
identity image, dan respons Caddy yang benar-benar milik CRM. Jika swap gagal,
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
  → Caddy gateway:80, membaca hostname
  → crm-staging:3000 atau crm-production:3000
  → halaman Segera hadir
```

Domain sendiri tetap bisa memakai Named Tunnel. Jalur ini tidak memerlukan A
record ke IP publik VM atau pembukaan port inbound 80/443. CRM hanya terhubung ke
network Docker existing `eth-web_default`, tanpa published port host atau network
database/API. HTTPS publik ditangani Cloudflare, HTTP internal oleh Caddy.

## File dan lokasi penting

| Source | Fungsi / lokasi VM |
| --- | --- |
| `apps/crm/Dockerfile` | Build/typecheck dan runtime Node non-root |
| `.github/workflows/ci-crm.yml` | Check CRM pada PR/manual |
| `.github/workflows/deploy-web-staging.yml`, `deploy-web.yml` | Langkah CRM sesudah web, sebelum maintenance |
| `deploy/deploy-crm.sh` | Payload pinned, build staging, promosi production, probe, rollback |
| `deploy/release-launcher.sh` | Source launcher; dua entry baru `/usr/local/sbin/deploy-eth-crm-{staging,production}` |
| `deploy/crm-{staging,production}.compose.yaml` | `/etc/eth-crm/<environment>/crm.compose.yaml` |
| `deploy/github-runner-crm.sudoers` | Dua izin no-argument, bukan izin shell bebas |
| `deploy/install-crm-deploy.sh` | Bootstrap operator untuk dua launcher CRM, Compose, sudoers |

Runtime/source: `/var/lib/eth-crm-deploy/<environment>/releases/<sha>`.
Jurnal rilis: `/var/lib/eth-crm-deploy/<environment>/manifests/` menyimpan source
SHA, artifact SHA, image ID baru, dan image/revision sebelumnya. Lifecycle storage
melindungi runtime, kandidat, dan riwayat rollback; catatan kedaluwarsa diarsipkan.
Retensi tidak berarti semua image lama langsung dihapus saat image baru dibuat.
Build baru memakai batas cache 10 GB serta preflight minimal 20 GiB / 500.000 inode.

## Persiapan VM berikutnya: kerjakan satu langkah per giliran

**Belum dijalankan.** Urutan ini untuk sesi bersama operator besok. Command
pinned SHA dan checksum baru diberikan sesudah source direview, di-commit, dan
tersedia di remote. Jangan menjalankan installer langsung dari checkout mutable.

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
bash -n deploy/deploy-crm.sh deploy/install-crm-deploy.sh deploy/release-launcher.sh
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
juga lulus. Workflow GitHub Actions dan provisioning VM belum dijalankan untuk
perubahan CRM ini.
