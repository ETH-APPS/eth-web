# Peta deployment ETH Cargo: dari PR ke container

**Peta source v2 lokal; belum dipasang.** Kontrak ada di
[rencana penyederhanaan](deployment-restructure-plan.md). Pada 14 Desember
pengguna memperbarui enam launcher v1 dan tool/unit maintenance, memasang
backup serta mengaktifkan timer; lihat [bukti historis](audit/README.md).
Untuk transisi, ikuti [bootstrap v2](deployment/release-flow.md#bootstrap-v2-dan-pemulihan).

Panduan baca, bukan prosedur menjalankan rilis. Mulai dari staging; contoh VM
di bawah berasal dari output pengguna yang dicatat di [README audit](audit/README.md),
bukan pemeriksaan VM oleh penulis panduan atau status real-time.

## Ikuti satu perubahan ke staging

```text
Perubahan kode di dev → PR dev → staging (review dan CI bila terpicu)
  → pengguna merge → push ke staging → workflow release
  → runner di VM → launcher → helper → Docker/Compose → container staging
```

1. **PR/CI — fakta source.** CI (*continuous integration*) di sini berarti
   pemeriksaan otomatis atas perubahan. Push ke `dev` tidak merilis VM. Pada
   source rilis yang diperiksa, satu-satunya workflow CI PR adalah **Check CRM**: untuk
   perubahan yang cocok dengan filter path, runner GitHub-hosted menjalankan
   typecheck, build dan smoke test CRM. Itu bukan tes semua aplikasi dan bukan
   bukti check wajib lulus sebelum merge.
2. **CD — fakta source.** CD di sini adalah otomatisasi rilis ke environment.
   Workflow adalah daftar tugas dan pemicunya; runner adalah proses yang
   mengerjakan tugas. Push ke `staging` (termasuk hasil merge)
   atau dispatch manual pada branch yang sesuai memicu job rilis di runner VM.
   Workflow v2 mengirim `GITHUB_SHA` sekali ke launcher stack. Ia menjalankan
   CMS/API → web → CRM; CRM tidak boleh dilewati. Maintenance menyusul setelah
   stack berhasil dan lock lepas. Kedua environment berbagi antrean `eth-vm-release`.
3. **Handoff di VM — fakta source.** Launcher adalah pintu masuk tetap yang
   dipanggil lewat `sudo`: ia mencocokkan SHA dengan head branch tujuan,
   menyiapkan dan memvalidasi **bundle rilis** (salinan helper dan Compose dari
   exact SHA, bukan image atau seluruh repo), menyinkronkan Compose ke `/etc`,
   lalu menjalankan helper bundle. Helper adalah script yang mengatur build
   atau penggunaan ulang image, migration bila perlu, pergantian container,
   pemeriksaan kesehatan dan upaya rollback. **Dockerfile** adalah resep membuat
   image; **Compose** mendeskripsikan cara menjalankan image sebagai layanan,
   termasuk network, volume dan health check.

## Peta file: source repository dan lokasi di VM

Kolom VM memakai lokasi dari catatan audit atau, untuk pola worktree build,
dari source helper. `S` = `staging`, `P` = `production`.

| Fungsi | Source repository | Lokasi di VM |
| --- | --- | --- |
| CI PR: Check CRM | [`.github/workflows/ci-crm.yml`](../.github/workflows/ci-crm.yml) | Tidak dijalankan di runner VM; memakai runner GitHub-hosted. |
| Workflow rilis dan runner | `.github/workflows/`: [staging lokal](../.github/workflows/deploy-staging.yml), [production lokal](../.github/workflows/deploy.yml) | YAML dibaca GitHub Actions; direktori kerja runner VM `/opt/actions-runner` (akun `github-runner`). |
| Launcher: pintu masuk ke tiap target | [Launcher v2](../deploy/release/launcher.sh) | `/usr/local/sbin/deploy-eth-{staging,production}`; keenam entry lama tetap tersedia sebagai jalur per komponen. |
| Helper CMS/API, web dan CRM | [Deploy stack](../deploy/release/deploy-stack.sh) dan modul terverifikasi | `/var/lib/eth-release/stack-<environment>/v2-<source-sha>/`; bundle v1 lama tidak ditimpa. |
| Compose aplikasi: satu template, enam project | [Template aplikasi](../deploy/compose/apps.compose.yaml) | `compose.yaml` di bundle; CMS staging v2 memakainya langsung agar file staging v1 di `/etc` tetap bisa dibaca production v1. Komponen lain menyalin ke path `/etc` existing. |
| Dockerfile: resep build per aplikasi | `apps/`: [API](../apps/api/Dockerfile), [CMS](../apps/cms/Dockerfile), [web](../apps/web/Dockerfile), [CRM](../apps/crm/Dockerfile) | Bukan isi bundle. Dibaca dari worktree rilis; contohnya `/var/lib/eth-cms-deploy/staging/releases/<sha>/apps/api/Dockerfile`. Repositori sumber di `/opt/eth-web`. |

**Nama workflow — fakta source.** Pada source rilis staging `812117b…` dan
production `81e5926…`, nama file masing-masing masih `deploy-web-staging.yml`
dan `deploy-web.yml`. Rename lokal menjadi `deploy-staging.yml` dan `deploy.yml`
tidak mengubah isinya dibanding file pasangan pada SHA tersebut. Nama baru bukan
bukti workflow sudah terdaftar dengan nama itu di GitHub.

## Saat kandidat masuk production: bedakan tiga identitas

**Fakta source.** Staging menyiapkan image API, migration, CMS, web, dan CRM
(jika diaktifkan); image yang sudah cocok dapat dipakai ulang. Pada push ke
`main`, helper production memakai ulang artifact API/migration/CMS dan CRM
dari kandidat staging yang sesuai, bukan build ulang. Helper memeriksa health
kandidat, riwayat Git dan kesamaan seluruh source tree. Web production dibangun
dari SHA `main` atau memakai ulang image yang cocok dengan SHA itu, bukan
memakai image web staging.

| Identitas | Artinya | Contoh dari bukti audit |
| --- | --- | --- |
| **Source SHA rilis** | Commit Git yang memicu workflow dan menentukan isi bundle. | Staging `812117b…`; production `81e5926…`. |
| **Artifact SHA** | Commit asal build image, tercatat pada label revisi. Bisa berbeda dari SHA pemicu meski isi tree sama. | API/CMS/CRM production `c3f3e4a…`; web production `81e5926…`. |
| **Image ID** | Identitas image Docker yang benar-benar dipakai container, bukan tag atau commit Git. | Empat aplikasi staging punya image ID berbeda walaupun semua label revisinya `812117b…`. |

## Lanjut baca dari source, lalu cocokkan dengan bukti

- **Build → migration → ganti container.** Baca Dockerfile dan helper CMS
  staging (`build_image`). Setelah menyiapkan image dan menunggu PostgreSQL
  siap, helper menjalankan service migration satu kali untuk menerapkan
  [perubahan database dari Git](../apps/api/prisma/migrations) dengan Prisma,
  lalu mengganti API dan CMS berurutan. Helper CMS production menambahkan
  backup sebelum migration. Web dan CRM mengganti service masing-masing.
- **Health check → rollback.** Baca `healthcheck` di Compose, lalu
  `wait_healthy` dan `article_routes_ok` di helper web staging. Probe container
  bukan uji HTTPS publik atau tes perilaku fitur. Helper mencoba mengembalikan
  image sebelumnya jika gagal setelah pergantian; workflow tetap gagal. Tidak
  ada rollback otomatis lintas aplikasi atau pembatalan migration database.
  Lihat [alur rilis](deployment/release-flow.md), [CMS production](deployment/cms-production.md),
  dan [CRM](deployment/crm.md) untuk detail.

**Bukti VM bertanggal.** Pada **12 Desember 2026**, output pengguna pukul
**11:21:10 WIB** menunjukkan empat launcher CMS/web cocok dengan source
historis `02bcd512…`; dua launcher CRM cocok dengan versi lebih baru
`f5d9dc72…`. Pukul **11:27:05 WIB**, 12/12 file bundle (enam helper dan enam
Compose) cocok dengan source pada SHA marker masing-masing. Manifest production
CMS/API dan CRM juga cocok dengan image ID yang diperiksa. Kecocokan checksum,
manifest dan label bukan bukti semua langkah pernah berjalan atau jaminan
kondisi sekarang. Rincian dan batas tiap snapshot ada di [README audit](audit/README.md).

**Aturan merge — pembaruan bukti 13 Desember 2026, 14:10 WIB.** Pengguna
melaporkan Rules kosong dan akses Settings terbatas. Pembacaan API publik
kemudian menunjukkan dev/staging/main `protected=false`, required status
checks `off`, serta active rules staging/main kosong. Alur PR di
[AGENTS.md](../AGENTS.md) adalah aturan kerja yang belum dipaksakan proteksi
branch pada snapshot ini. Daftar pemegang hak write/admin dan kontrol lain
di luar endpoint tersebut belum diperiksa; bukti dan sumber API ada di
[README audit](audit/README.md).

**Status refactor.** Source lokal menunggu review; bukti VM di atas berasal dari
alur lama. Perubahan network dan retensi tetap paket terpisah. Backup
lokal sudah dipasang pengguna pada 14 Desember, sedangkan off-VM masih menunggu
pengelola. Baca
[storage lifecycle](deployment/storage-lifecycle.md) untuk retensi dan
[catatan cutover](deployment/direct-tunnel-cutover-plan.md) untuk jalur trafik
setelah container berjalan. Checklist lama bukan bukti runtime saat ini.
