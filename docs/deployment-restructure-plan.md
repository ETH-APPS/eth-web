# Rencana penyederhanaan deployment

**Rancangan awal 14 Desember 2026 — kontrak acuan implementasi.**
Pengguna memilih merapikan satu paket deployment dahulu, kemudian belajar dari
struktur yang sudah diterima. Agent pendamping menangani Markdown, strategi
dan review; agent pelaksana mengerjakan kode dari prompt terpisah. Tidak ada
pemindahan file source, perubahan workflow atau tindakan VM dari dokumen ini.

Prompt siap salin: [handoff agent pelaksana](deployment-restructure-handoff.md).

**Pembaruan setelah review ulang:** implementasi v2 dan perbaikan dua temuan
telah diterima pada lingkup source/fixture lokal; lihat
[bukti review ulang](audit/deployment-v2-rereview-2026-12-14.md). Pengguna meminta
pendamping melanjutkan commit lokal setelah agent pelaksana terkena limit.
Status “belum implementasi” pada checkpoint rancangan di bawah adalah riwayat;
v2 belum dipasang atau diterima di VM. Commit, push dan bootstrap tetap tahap
terpisah sebelum promosi workflow.

## Titik awal dan status yang bisa dibuktikan

- Source dasar `dev`: `ca986495bacf9709ac8afc24260f84301a9c8223`. Dua commit
  terbaru adalah rename workflow `eb56d05…` dan paket backup/antrean `ca986495…`.
  Periksa ulang HEAD/status sebelum bekerja; ini bukan izin membuang diff lain.
- Pada VM, pengguna memperbarui enam launcher pukul 09:54:09 WIB dan tool/unit
  maintenance sekitar 10:02:30 WIB. Checksum cocok dengan source reviewed.
- Paket backup lokal dipasang 10:05:38 WIB. Satu dump production manual
  248799 byte lolos pemeriksaan izin/checksum. Timer enabled/active-waiting
  sejak 10:19:30 WIB; pemicu otomatis pertama 11:00 WIB **belum dibuktikan**.
- Upload/enkripsi off-VM menunggu konfirmasi pengelola bucket. Restore backup
  production, notifikasi eksternal dan rotasi setelah 24 titik belum dibuktikan.
- Source helper/Compose yang menjalankan aplikasi mengikuti bundle SHA rilis
  staging/production, bukan otomatis source dev atau launcher yang baru dipasang.

Sumber: [catatan bukti VM](audit/README.md),
[inventaris awal](audit/inventory-2026-12-13.md),
[peta mekanisme existing](deployment-map.md),
[peta pemeriksaan CI](audit/ci-checks-2026-12-14.md).
Data VM berasal dari output pengguna; tidak ada akses SSH agent ke VM.

## Paket yang dikerjakan dahulu

| Masuk paket struktur deployment | Tetap paket terpisah |
| --- | --- |
| Kelompokkan release, installer, Compose, operasional, sudoers, tests dan panduan | CI aplikasi baru, required checks/ruleset GitHub |
| Satu helper utama seluruh stack dengan pemilihan environment yang tervalidasi | Perubahan nama/topologi network, pemindahan CMS ke network lain |
| Satu template Compose aplikasi untuk staging/production dengan parameter eksplisit | Target satu rollback image, perubahan algoritma retensi dan ukuran image migration |
| Satukan Compose tunnel dan override HTTP/2, pertahankan konfigurasi efektif | Optimasi build/dependency cache, pin versi image/vendor baru |
| Rilis CRM wajib, tanpa conditional skip workflow | Upload privat/enkripsi bucket, restore production, monitoring eksternal |
| Perbarui launcher, bundle, installer, tes, referensi dan runbook transisi | Audit auth/kode fitur, pemindahan data atau upgrade PostgreSQL |

Pemindahan source backup/storage ke subfolder boleh; perilaku job, policy,
jadwal serta path instalasinya di VM dipertahankan. Tidak memakai tugas ini
untuk mengaktifkan ulang timer atau menjalankan cleanup. Refactor tidak
menjamin lebih cepat, tanpa downtime atau lebih aman sebelum bukti penerimaan.

## Struktur source tujuan

```text
.github/workflows/
  deploy-staging.yml              # rilis staging
  deploy.yml                      # rilis production
  ci-crm.yml                      # tetap pada paket ini
deploy/
  README.md                       # titik masuk singkat
  release/
    launcher.sh                   # pintu masuk root dengan target tetap
    deploy-stack.sh               # satu helper utama: API/migration/CMS/web/CRM
    lib/                          # hanya jika ada modul yang benar-benar perlu
  compose/
    apps.compose.yaml             # satu template aplikasi, dua environment
    tunnel.compose.yaml           # tunnel terpisah, HTTP/2 efektif dipertahankan
  install/
    release.sh                    # pemasangan/update launcher, sudoers/bundle protocol
    crm.sh                        # provisioning CRM bila masih diperlukan
    backup.sh                     # pemasangan job backup, tanpa aktivasi otomatis
    storage.sh                    # pemasangan tool storage
    provision-cms-production-user.mjs
  ops/
    backup/
      backup.py
      policy.json
    storage/
      lifecycle.py
      run.sh
      policy.json
  systemd/                        # nama unit tetap seperti sekarang
  sudoers/                        # template izin tetap bernama/deskriptif
  tests/                          # tes perilaku/transisi, bukan hanya rename
docs/deployment/
  README.md                       # indeks panduan teknis
  release-flow.md
  database-backup.md
  database-backup-plan.md
  storage-lifecycle.md
  cms-production.md
  crm.md
  direct-tunnel-cutover-plan.md
  history.md
```

Tree ini target source, **bukan** daftar path yang sudah ada. Jangan memberi
tautan Markdown ke target baru sebelum file dibuat. Nama unit `eth-*.service`
dan `.timer` dipertahankan. Panduan awal `docs/deployment-map.md` dan catatan
`docs/audit/` tetap menjadi materi belajar/bukti; perbarui referensinya.
Semua Markdown operasional lama di root deploy dipindah ke docs/deployment,
selain deploy/README sebagai pintu masuk. Jangan mengubah bukti historis SHA/
checksum/perintah menjadi seolah-olah menggunakan path baru sejak awal.

### Pemetaan perubahan utama

| Source existing | Target / perlakuan |
| --- | --- |
| `deploy/release-launcher.sh` | `deploy/release/launcher.sh` |
| Lima `deploy/deploy-*.sh` CMS/web/CRM | Konsolidasi ke `release/deploy-stack.sh`; logic environment tetap eksplisit |
| `cms.compose.yaml`, dua web Compose, dua CRM Compose | `compose/apps.compose.yaml` dengan pilihan service/project terkendali |
| Dua `named-tunnel*.compose.yaml` | `compose/tunnel.compose.yaml`, command efektif HTTP/2 sama |
| Empat `install-*.sh` | Nama pendek di `install/`; seluruh git show/path source disesuaikan |
| `database-backup.py`, `database-backup-policy.json` | `ops/backup/backup.py`, `ops/backup/policy.json` |
| `storage-lifecycle.py`, `maintain-eth-storage.sh`, `storage-policy.json` | `ops/storage/lifecycle.py`, `run.sh`, `policy.json` |
| Empat unit service/timer | `systemd/`, nama file unit tetap |
| Seluruh `github-runner*.sudoers` | `sudoers/`, prinsip izin minimum tetap |
| `provision-cms-production-user.mjs` | `install/`, jangan dijalankan |
| Tes existing | Pertahankan skenario, perbarui source path dan tambah regresi yang diperlukan |

Jangan menyisakan salinan implementasi lama/new yang keduanya aktif tanpa
alasan transisi. Git sudah menyimpan source lama. Modul bersama boleh dipakai
untuk mengurangi pengulangan dan menjaga keterbacaan; bukan tuntutan satu file
raksasa. Setiap modul yang dieksekusi root wajib masuk bundle exact SHA dan
allowlist launcher, bukan di-source dari checkout mutable atau lokasi runtime
yang tidak ikut diverifikasi.

## Alur rilis tujuan dan batas kewenangan

```text
PR dan merge oleh pengguna
  → workflow staging/production
  → launcher target environment tetap
  → bundle exact SHA: helper utama + Compose + modul allowlist bila ada
  → API/migration/CMS → web → CRM
  → maintenance setelah seluruh aplikasi sukses
```

Workflow cukup memanggil satu entry rilis stack per environment, kemudian
maintenance. Nama target yang diusulkan: `/usr/local/sbin/deploy-eth-staging`
dan `/usr/local/sbin/deploy-eth-production`. Keduanya no-argument, satu SHA
di stdin; environment ditentukan dari path tetap, bukan branch/path/command
bebas dari runner. Penambahan dua sudo entry ini harus termasuk installer
operator yang direview dan validasi visudo; jangan mengasumsikan sudah ada.

Enam entry point existing tetap didukung selama transisi workflow lama. Jangan
memperluas sudo menjadi wildcard argumen atau shell bebas. Dukungan lama hanya
menjalankan target component yang sama, bukan diam-diam merilis seluruh stack
setiap kali workflow lama memanggil CMS, web dan CRM. Masa penghapusan entry
lama ditentukan sesudah kedua branch rilis dan rollback source diterima;
tidak dilakukan di VM pada tugas implementasi repository ini.

Launcher stable dan installer tetap berbeda fungsi. Helper utama mengatur
semua tahap sekali, bukan sekadar memanggil lima script lama yang tetap
duplikatif. Pembagian internal menjadi fungsi/modul mengikuti tanggung jawab;
hindari penggabungan buta dan asumsi staging/production identik.

### Perilaku yang wajib dipertahankan

- Verifikasi SHA/head setelah mendapat lock; source tree/image label/image ID
  dan riwayat artifact harus cocok. Tolak input tambahan dan source tersalip.
- Staging membangun/reuse artifact yang sesuai. Production mempromosikan
  API/migration/CMS dan CRM yang diterima dari staging dengan pemeriksaan tree;
  web production tetap build/reuse berdasarkan SHA production sendiri.
- Backup pradeploy production harus sukses sebelum migration. Migration
  selesai sebelum API versi baru diganti; lanjut health API/CMS, web, CRM.
- CRM wajib: provisioning tidak lengkap adalah error jelas sebelum swap
  sejauh pemeriksaannya dapat dilakukan saat preflight. Hilangkan conditional
  skip workflow; marker boleh dipertahankan sebagai validasi readiness yang
  gagal tertutup, jangan otomatis menghapus file/guard provisioning.
- Per-component health/probe dan identity guard existing dipertahankan;
  failure menghentikan tahap berikutnya dan meneruskan exit code sebenarnya.
- Rollback image component tetap best effort. Tidak menambah DB restore atau
  mengklaim rollback seluruh stack atomik; jika web gagal sesudah CMS sukses,
  laporkan versi/komponen yang sudah berubah sesuai keadaan sebenarnya.
- Marker last-successful dan manifest per-component tetap dapat dibaca tool
  storage dan promosi existing. Jangan menulis sukses semua component sebelum
  masing-masing benar-benar lolos; status stack sukses hanya sesudah seluruhnya.
- Lock global dan koordinasi helper/backup/storage: pertahankan penantian
  launcher/maintenance 600 detik, backup dua retry 300 detik dan satu mutex.
  Helper yang sudah mewarisi global lock tidak mengambilnya lagi dengan
  descriptor lain. Jangan memanggil maintenance di dalam lock yang dimilikinya
  sendiri; lepaskan saat tahap stack selesai, lalu langkah maintenance terpisah.
- Budget workflow/service harus cukup dan dijelaskan ulang. Tidak ada retry
  deployment penuh setelah migration/swap dimulai. Tidak membuka paralelisme
  atau janji FIFO hanya karena satu helper baru.

## Satu template Compose tidak berarti satu project Docker

Tujuannya satu sumber deklarasi yang mudah dibaca, dengan environment dan
pilihan service eksplisit. **Jangan memaksa semua service menjadi satu Compose
project baru pada paket ini.** Pertahankan identitas project/service existing
untuk setiap kelompok dan gunakan template yang sama dengan pemilihan kelompok
tervalidasi. Compose apps tidak memasukkan tunnel ke rilis aplikasi.

Khususnya pertahankan:

- Project CMS `eth-cms-staging`/`eth-cms-production`, web staging
  `eth-web-staging`, web production `eth-web`, CRM `eth-crm-staging`/
  `eth-crm-production`; service keys existing bila memengaruhi identitas.
- Volume database `eth-cms-staging_postgres_data` dan
  `eth-cms-production_postgres_data` beserta mount tujuan. Hasil resolved
  Compose harus menunjuk volume yang sama; tidak ada volume baru/kosong.
- Network `eth-web_default`, network internal/egress masing-masing env,
  alias, port internal, healthcheck, restart policy dan rotasi log existing.
- Path env/secret dan host Compose di `/etc` tetap kompatibel, kecuali path
  bundle baru yang memang disiapkan installer dan didokumentasikan. Bila
  beberapa target `/etc/.../compose.yaml` memakai template yang sama, checksum
  sama bukan alasan mengganti project/env saat menjalankannya.
- Satu template harus dapat di-resolve untuk semua kelompok menggunakan
  placeholder fixture. Interpolasi tidak boleh mengambil `.env` caller,
  mengharuskan secret environment lain, atau menghidupkan kelompok yang salah.
  Gunakan service selection/profiles/extension YAML sesuai kebutuhan; semua
  pengulangan kecil yang diperlukan format boleh dijelaskan, bukan disembunyikan.
- Perintah rilis wajib memilih service secara eksplisit; jangan menambahkan
  `down`, `down -v`, `up` seluruh template atau `--remove-orphans` global.
  Jangan merecreate PostgreSQL/tunnel sebagai akibat perubahan source file.

Jika satu template tidak dapat mempertahankan kontrak tersebut dengan jelas,
agent melaporkan benturan dan alternatif konkret sebelum mengganti identitas
runtime. Tidak mengubah volume/network/project demi memenuhi tree kosmetik.

## Transisi dari source/VM existing

Perubahan path ini memengaruhi `git show`, helper self-check, Compose, launcher
allowlist, installer, test harness dan dokumentasi. **Memindahkan file saja
mematahkan rilis berikutnya bila bootstrap/transisinya diabaikan.**

1. Inventaris diff/worktree, buat baseline path dan konfigurasi resolved
   dengan fixture, lalu petakan seluruh referensi sebelum mengedit.
2. Susun bundle protocol berversi dan manifest source dengan fixed allowlist.
   Launcher baru harus tetap mengenali protocol v1 pada SHA rilis lama dengan
   path lama yang tetap fixed; bundle lama tidak ditulis ulang menjadi helper
   baru. Format baru mengambil helper/Compose/modul dari SHA format baru yang
   sama. Unknown protocol/path/isi bundle berubah harus ditolak.
3. Siapkan installer update operator dari reviewed SHA dengan snapshot dan
   pemulihan parsial, no deploy/no timer activation. Definisikan urutan
   memperbarui launcher/sudoers sebelum workflow baru boleh dipromosikan.
   Loader yang menerima format lama dan baru dipasang dahulu pada sesi VM
   terpisah; perubahan routine source tidak menimpa launcher sendiri.
4. Baru sesudah bootstrap diterima, pengguna promosi PR dev → staging;
   verifikasi identity/runtime/persistensi dan menerima staging sebelum PR
   staging → main. Jangan trigger run/merge/install sebagai bagian coding.
5. Path instalasi backup/storage yang sudah terpasang tetap dapat digunakan;
   source baru di Git tidak otomatis mengubah job VM. Installer yang diperbarui
   harus mempertahankan policy/status/retensi aktif dan tidak start/enable job
   hanya karena source dipindahkan. Catat installer storage existing memang
   enable timer storage; jangan memakainya tanpa pemisahan fase aktivasi/update.
6. Simpan prosedur kembali ke launcher/workflow sebelumnya. Transisi tidak
   mengubah dump/volume/env, dan tidak menggunakan restore DB sebagai rollback
   refactor. Jangan menghapus six legacy paths atau bundle riwayat saat coding.

Kompatibilitas dinilai dari kontrak SHA/protocol; tidak boleh mengambil helper
baru dari HEAD untuk menjalankan permintaan SHA lama. Source tree yang sama
juga tidak membuktikan image runtime sama.

## Urutan implementasi agent dan bukti penerimaan

Kerjakan dalam fase lokal agar dapat direview, tetapi jangan minta pengguna
belajar ulang di setiap perpindahan internal. Tidak stage/commit/push sampai
diminta terpisah.

| Fase | Hasil yang harus ada |
| --- | --- |
| 1. Struktur dan referensi | Pemetaan semua file lama→baru, path runtime tetap, dokumentasi/installer/test harness dirujuk benar |
| 2. Helper utama dan template | Satu alur stack per environment, reuse/promosi dan seluruh guard dipertahankan, CRM wajib, tunnel HTTP/2 gabung |
| 3. Transisi launcher/installer | Source v1 tetap diterima pada entry legacy, format baru pinned lengkap, dua entry stack dan sudoers sempit, pemulihan parsial |
| 4. Verifikasi lokal dan handoff | Tes relevan, perbandingan resolved config, runbook source→VM serta laporan keterbatasan; tanpa eksekusi VM |

Tes wajib berbasis fixture, tanpa data/credential/layanan project:

- Paritas baseline resolved Compose untuk staging/production dan tiap project:
  image/env/alias/network/volume/port/restart/logging/health. Gabungan tunnel
  sama dengan base+override existing, tanpa mengubah runtime vendor/protokol.
- App release v1 dan stack format baru, mixed branch rollout, invalid/stale
  SHA, extra stdin, protocol tak dikenal, module hilang/berubah, symlink,
  bundle mutable, environment salah dan pemetaan enam legacy/two stack paths.
- Artifact reuse/promosi, salah tree/label/digest, migration/prebackup gagal,
  urutan API→CMS→web→CRM, health/probe gagal, exit code, rollback component dan
  partial stack tanpa false success. CRM readiness hilang harus gagal jelas.
- Lock tersedia, menunggu, timeout, tidak deadlock/reentrant; backup yang
  mulai di sela rilis/maintenance, dua retry backup serta status last_success.
- Installer awal/update/restore parsial, policy existing dipertahankan,
  job/runner/timer tidak diaktifkan, source semua dependency ada pada bundle
  exact SHA. Scripts backup/storage tetap lulus regresi setelah pindah path.
- Tes source/installer sandbox Linux tanpa network/socket host; integrasi
  PostgreSQL 17 hanya dummy. Jangan memakai `.env` atau database VM.

Jangan menambahkan tes untuk sekadar membuktikan filename berubah. Jalankan
suite existing yang relevan dan perluas pada kontrak yang berubah. Tes stub
systemd tidak menjadi bukti systemd nyata. Tidak build aplikasi berulang tanpa
alasan; tidak menjanjikan zero downtime atau performa meningkat.

## Status dan pekerjaan yang tidak boleh terlupakan

| Pekerjaan | Keputusan/rancangan | Kode lokal | Terpasang VM | Bukti runtime |
| --- | --- | --- | --- | --- |
| Rename workflow | Diterima | Commit eb56d05… | YAML dibaca GitHub, bukan dipasang ke VM | Daftar GitHub 10:29 WIB masih path lama; promosi belum dibuktikan |
| Backup lokal + antrean existing | Diterima | Commit ca986495… | Dipasang operator 14 Desember | Manual dump/izin/checksum lolos; pemicu otomatis pertama belum dibuktikan |
| Struktur/helper/Compose/tunnel baru | Dokumen ini, siap handoff implementasi | Belum | Belum | Belum |
| CI web/API/CMS | Dicatat; DB dummy di runner, provider simulasi | Belum | Tidak perlu DB production | Belum; aturan merge menunggu pengelola |
| Database test yang mungkin ada di VM | Cek metadata nanti | Tidak berlaku | Keberadaan belum diverifikasi | Jangan dipakai menjalankan tes dahulu |
| Retensi image/ukuran migration/network | Dicatat, paket terpisah | Belum | Belum | Tidak ada perubahan dari refactor struktur |
| Backup privat off-VM | Menunggu pengelola bucket | Belum | Belum | ACL/policy GET 403; bukan bukti privat |

Sesudah laporan agent diterima: pendamping review diff dan bukti tes, pengguna
memahami tree final, lalu commit/push/promosi dan tindakan VM dibahas terpisah.
Belajar kembali dari hasil yang diterima satu topik per giliran. Status kode,
VM dan verifikasi selalu dicatat terpisah; instruksi/code test lulus bukan
pernyataan audit keamanan selesai.
