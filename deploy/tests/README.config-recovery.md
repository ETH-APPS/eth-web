# Verifikasi lokal configuration recovery

Lihat [kontrak pemulihan](../../docs/deployment/configuration-recovery-plan.md)
dan [alur rilis](../../docs/deployment/release-flow.md). Paket ini tidak memasang
atau mengaktifkan recovery di VM.

## Regresi nama container

Suite recovery menambah lima skenario per scope: rollback nama baru ke paket
lama dan retry, nama salah scope, nama duplikat, nama PostgreSQL invalid, dan
nama tetap pada migration. Jalur sukses/replay juga mencakup snapshot bernama.
Classifier storage membaca paket versi 1 lama dan bernama tanpa perubahan schema.

Jalankan `python3 deploy/tests/test_container_name_runtime.py` untuk mengecek
perilaku Compose/DNS sungguhan. Tes ini memakai image `node:24-slim` yang sudah
ada, jaringan internal khusus run, dan nama acak; tidak memakai nama deployment
atau Docker socket di dalam container. Probe PostgreSQL dan tunnel di suite itu
adalah stand-in untuk DNS, bukan koneksi ke database/tunnel operasional.
`bash deploy/tests/test-postgres-backup.sh` menguji rename PostgreSQL 17,
identitas mount tmpfs, discovery dengan label, dan dump/restore sentinel; nama
volume operasional diperiksa terpisah oleh `test_compose_parity.py`.

Dari root repository, dengan image lokal `node:24-slim` dan `python:3.12-slim`,
jalankan `bash deploy/tests/test-config-recovery.sh`. Skenario launcher dan
validasi paket berjalan di Linux dengan `--network none`, tanpa Docker socket
host. Docker/Git operasional diganti stub. Tes Compose terakhir menggunakan
daemon Unix lokal dengan project khusus run, image lokal, dan network `none`;
tes itu memeriksa nilai literal dari proses dan inspect sebelum cleanup. Ia
bukan simulasi database, traffic publik, atau penerimaan VM.

## Regresi prefix avatar API

Suite menjalankan 38 skenario launcher/recovery (19 per environment), 12 tes
paket, dan satu roundtrip Compose nyata. Skenario recovery memakai prefix
kandidat `avatars/staging` atau `avatars/production` sementara runtime lama
belum mempunyai `SPACES_AVATAR_PREFIX`. Ini mereproduksi perubahan `/etc`
sebelum container diganti. Dengan helper sebelum perbaikan, skenario pertama
berhenti pada `SPACES_AVATAR_PREFIX`/`baseline configuration is not reproducible`,
sesuai kegagalan staging; tidak ada mutasi fixture.

Cakupan regresi prefix pada kedua environment:

- Jalur sukses, paket accepted, retry setelah replay, bootstrap serta
  pemeriksaan image API/migration dengan env kandidat baru.
- Kegagalan API/CMS memulihkan exact image dan konfigurasi baseline tanpa key
  baru. Skenario penghapusan key memulihkan baseline yang masih punya prefix.
- Prefix environment lain, path tambahan/tidak valid, dan penambahan key pada
  CMS ditolak. Perubahan `SPACES_SECRET_ACCESS_KEY` dan key Spaces tak dikenal
  juga ditolak sebelum migration/swap; nilai fixture tidak bocor ke output.
- File operator, volume/database, tunnel dan marker kegagalan tetap terlindungi.

Verifikasi lokal perbaikan guard dengan `bash deploy/tests/test-config-recovery.sh`
selesai exit 0: 38 skenario recovery, 12 tes paket, dan satu roundtrip Compose
lulus; tidak ada gagal atau skip. Ke-38 pemeriksaan classifier storage atas
metadata helper juga lulus. Roundtrip memakai Docker Compose v5.5.0 pada daemon
lokal dan memverifikasi cleanup project disposable. Tes launcher/paket memakai
sandbox Linux tanpa jaringan maupun Docker socket host.

Hasil lokal tidak mengotorisasi deploy atau membuktikan penerimaan staging.
Alur SHA baru melalui PR dan verifikasi operator ada di
[runbook avatar](../../docs/deployment/cms-production.md#kegagalan-guard-avatar-dan-percobaan-berikutnya).

## Pengujian paket dan prasyarat operator

Tes paket juga menjalankan `env -i … bash -s` dan memeriksa command
substitution untuk `allocate`, `origin`, dan predecessor CMS/CRM, serta
input JSON via pipe dan exit status penolakan. Pada Bash 5.2.37 aarch64
dan Python 3.12.16 (Debian 13), source lama `c4d52cfd` menghasilkan exit 139
untuk `result="$(recovery_engine allocate)"`, tetapi pemanggilan langsung
lulus. Bahkan `f() { /bin/true 3<&0; }` lalu `result="$(f)"` mereproduksi
exit 139 tanpa Python. Implementasi baru menaruh source di FD 3 dan
membiarkan stdin untuk JSON, tanpa `3<&0`.

Untuk mengulang kontrol source lama saja (exit nonzero diharapkan pada
runtime yang terdampak), dari root repository:

```bash
(
  set -eu
  umask 077
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  git show c4d52cfd896d1df426094957a4a2859ef9e9919f:deploy/release/lib/common.sh > "$tmp/common.sh"
  docker --host unix:///var/run/docker.sock run --rm --pull never --network none --ulimit core=0 \
    --mount "type=bind,src=$tmp/common.sh,dst=/old-common.sh,readonly" \
    --mount "type=bind,src=$PWD/deploy,dst=/work/deploy,readonly" \
    -e RECOVERY_TEST_COMMON=/old-common.sh \
    python:3.12-slim python3 /work/deploy/tests/config-recovery-sandbox.py
)
```

Kasus sukses staging dan production memeriksa marker, paket accepted, serta
retry setelah replay exact image ID. Bootstrap API/CMS dan CRM tidak mengisi
predecessor palsu; CMS hanya menulis manifest rilis di production. Jika image
API/CMS lama tidak lagi punya release tag, `previousImageTag` memakai SHA penuh
dari snapshot. Jalankan fixture retensi dengan
`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests -p test_storage_lifecycle.py -v`.
Kontrol tanpa metadata menunjukkan image lama masuk daftar kandidat hapus,
sedangkan metadata predecessor melindunginya tanpa manifest historis.

Recovery tetap default off. Sebelum aktivasi terpisah, operator perlu memeriksa
Python 3.9+ di `/usr/bin/python3`, perilaku resolved JSON pada versi Compose
terpasang, kecocokan model lama dengan runtime setiap komponen, ketersediaan
image lama, status rotasi credential, kapasitas dan penanganan berkas rahasia.
Tool storage VM juga harus diperbarui dan diverifikasi mendukung SHA penuh
di `previousImageTag` sebelum recovery diaktifkan. Pembaca lama hanya mencari
tag persis dan dapat kehilangan perlindungan predecessor tanpa tag. Merge
helper tidak otomatis memperbarui tool storage yang dipasang terpisah;
siapkan pembaruan tool serta dry-run retensi sebagai tahap operator tersendiri.
Paket disimpan privat di `/var/lib/eth-release/config-recovery/`; jangan
mengekspor paket atau log debug yang memuat resolved Compose. Journal swap yang
tertinggal memerlukan pemeriksaan operator, bukan retry atau replay otomatis.
Jangan mengubah credential eksternal atau mengembalikan database lewat recovery.

## Retensi folder attempt di maintenance storage

Revisi lokal maintenance menambah switch `snapshot_cleanup_enabled=false`.
Default dan policy lama tidak menghapus snapshot, termasuk jika global enabled
true atau operator menjalankan --apply. --dry-run tetap tidak memutasi.
Aturan dan prosedur review VM ada di
[runbook storage](../../docs/deployment/storage-lifecycle.md#retensi-snapshot-recovery--revisi-lokal-belum-dipasang).
Fitur ini tidak dipasang atau diaktifkan oleh tes.

Jalankan suite owning fixture dari root repository:

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover \
  -s deploy/tests -p test_storage_lifecycle.py -v
```

Fixture membentuk candidate/db-baseline/images/templates/result dan manifest
snapshot/accepted dengan data sintetis sesuai format helper. Cakupan meliputi:

- current accepted beserta snapshot baseline dan current snapshot setelah replay;
- terminal historis accept/restored/cleaned, termasuk bootstrap, kedua environment
  dan ketiga komponen; klasifikasi capture-only/incomplete tetap KEEP;
- cutoff tujuh hari memakai perubahan file/direktori terbaru, termasuk ctime;
- compatibility policy lama, switch off, --apply, dry-run dan current pointer
  yang hilang (histori tetap KEEP untuk review operator);
- perubahan pointer, journal, isi/file/path antara plan dan apply serta sesudah
  precheck; penggantian symlink tidak menyentuh sentinel luar;
- hardlink, mode/scope/checksum/JSON tidak valid dan file asing;
- signature, laporan tanpa sentinel secret, penghapusan idempotent dan kegagalan
  filesystem nonzero; sentinel backup/volume/credential/bundle tetap utuh.

Pengujian apply hanya pada path disposable yang diinjeksi; CLI operasional tetap
root-only dan memakai path VM tetap. Jalankan pula regresi recovery di atas,
`bash deploy/tests/test-storage-install.sh` untuk preservasi policy dan
`bash deploy/tests/test-build-storage.sh` untuk kapasitas/build cache.
Sandbox systemd memakai stub; kelulusan lokal bukan hasil eksekusi unit di VM.

Script `test-config-recovery.sh` juga menjalankan classifier storage atas
metadata hasil helper asli sesudah masing-masing dari 38 skenario. Ini menutup
risiko fixture buatan yang berbeda dari format candidate/snapshot/accepted/result
helper. Checker ini hanya berjalan sebagai root di sandbox Linux tanpa socket
Docker host; tidak menghapus metadata atau mengakses VM.
