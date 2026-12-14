# Review ulang revisi deployment v2

**14 Desember 2026, selesai sekitar 11:46 WIB.** Review terhadap worktree
`dev`, HEAD `ca986495bacf9709ac8afc24260f84301a9c8223`. Status: **dua temuan
review pertama ditutup pada lingkup source dan fixture lokal**. Tidak ada
penghambat baru ditemukan pada pemeriksaan revisi ini. Ini bukan penerimaan
runtime VM atau instruksi bootstrap; belum ada commit yang memuat refactor v2.

## P1 marker protocol — ditutup

Pembacaan byte source `deploy/release/protocol` menghasilkan tepat
`b'eth-release-v2\n'`, sesuai kontrak launcher. Source launcher tetap memeriksa
byte exact; validasi tidak dilonggarkan dengan trim. Tes normal di
[sandbox launcher](../../deploy/tests/release-launcher-sandbox.mjs) membaca
marker source asli. Tes negatif tanpa LF, LF ganda, NUL, CRLF dan versi tidak
dikenal seluruhnya ditolak sebelum payload dijalankan atau bundle diterbitkan.

Pendamping menjalankan ulang `bash deploy/tests/test-release-launcher.sh`:
**40 skenario lulus, exit 0**. Reproduksi gagal sebelum revisi tercatat pada
[review pertama](deployment-v2-review-2026-12-14.md); pada review ulang tidak
mengubah source ke bentuk rusak untuk menjalankannya lagi.

## P2 stack staging v2 — ditutup dalam batas fixture

[Suite CMS/stack](../../deploy/tests/test-cms-production.sh) dan
[harness](../../deploy/tests/cms-production-sandbox.mjs) sekarang menjalankan
launcher, marker, helper, empat modul serta Compose dari source v2 asli.
Boundary Git menolak path di luar allowlist/SHA sintetis yang diminta, dan
byte file bundle dicocokkan dengan source. Tidak ada patch PATH pada payload
v2; executable Git/Docker/kapasitas diganti di filesystem sandbox saja.

Empat belas skenario stack staging mencakup build/reuse lima artifact,
migration sebelum API/CMS/web/CRM, readiness, build exit 23, migration exit 24,
gagal health API/web, API URL/network/alias salah, lintas environment dan
gagal probe CRM/web. Assertion memeriksa:

- Tidak ada backup pradeploy production dalam rilis staging.
- Identitas project/service, alias/network, container production/tunnel dan
  model volume tetap sesuai; paritas Compose nyata dengan fixture telah lulus
  pada review pertama, bukan bukti volume/data VM setelah rilis.
- Rollback image component gagal, tahap berikutnya tidak dijalankan, exit code
  diteruskan, laporan partial stack sesuai component yang telah selesai.
- Marker component gagal dan marker stack tetap SHA lama; hanya marker
  component yang lolos bergerak maju.

Pendamping menjalankan ulang `bash deploy/tests/test-cms-production.sh`:
**66 pemeriksaan lulus, exit 0**. Terdiri dari 33 kasus CMS legacy,
31 via launcher/payload v2 asli (14 stack staging, 4 stack production,
12 CMS production, 1 CMS staging transisi), 1 kasus helper wrong-scope langsung,
serta 1 integrasi dump/restore PostgreSQL 17 dummy.

Kasus transisi CMS staging mempertahankan byte Compose staging v1. Ia belum
merupakan simulasi dua deployment lintas branch yang berurutan. Suite web/CRM
legacy tetap sumber bukti kompatibilitas terpisah, bukan coverage modul v2.

## Pemeriksaan tambahan dan scope

- `bash -n` launcher/helper/modul/installer serta dua entry tes terkait lulus.
- `node --check` kedua harness yang direvisi lulus.
- `git diff --check` dan `git diff --cached --check` lulus.
- Sembilan file job/policy/wrapper/unit backup/storage hasil pindah masih
  identik byte demi byte dengan baseline HEAD, tanpa perubahan perilaku.
- Diff staged tetap SHA-256
  `f109b509ecef199c93a0ab4eb57358c3fc7db7bc90619228211ce9f190493e23`.
  Root README tetap staged/worktree berbeda; tidak disentuh oleh pendamping.
- Suite Python 58 tes sudah lulus saat review pertama; tidak dijalankan ulang
  pada review revisi ini karena source terkait tidak berubah. Agent melaporkan
  run ulang 58 tes lulus juga; bedakan laporan tersebut dari eksekusi pendamping.

Sandbox Docker lokal tanpa network, source deploy read-only, tanpa socket host
di dalam sandbox. PostgreSQL integrasi hanya fixture dummy. Tidak membangun
aplikasi nyata, mengakses VM, provider/bucket, menyalin data pelanggan,
menjalankan GitHub Actions atau mengubah timer. Pendamping hanya memperbarui
Markdown review; tidak memperbaiki kode, stage, commit atau push.

## Status berikutnya

Siap melanjutkan penyiapan commit refactor yang cakupannya direview, bukan
pemasangan langsung. Commit kandidat harus benar-benar memuat seluruh source,
protocol, modul, Compose, installer, sudoers, tes dan referensi dokumentasi;
baseline `ca986495…` bukan kandidat bootstrap v2.

Sesudah commit diterima dan tersedia pada Git VM, baru bahas pemasangan launcher/
sudoers kompatibel sebagai tahap operasional terpisah, sebelum promosi workflow
staging lalu main oleh pengguna. Runtime identity, volume, sudo/systemd efektif,
health/routing dan durasi rilis nyata tetap perlu penerimaan bertahap di VM.
Rollback masih per component, bukan database atau stack atomik. Bukti backup
otomatis pertama dan bucket privat tetap pekerjaan terpisah yang belum ditutup
oleh review ini; tidak menyatakan audit keamanan selesai.
