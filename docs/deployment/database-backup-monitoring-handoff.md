# Handoff monitoring backup production ke Healthchecks

Status 16 Desember 2026: rancangan dan instruksi untuk agent pelaksana;
pengirim heartbeat belum diimplementasikan/dipasang. Ini bukan instruksi
mengaktifkan monitoring atau menjalankan perintah di VM.

## Bukti persiapan operator

- Check `ETH Cargo — Backup Database Production` sudah dibuat.
- Cron `0 0,6,12,18 * * *`, timezone `Asia/Jakarta`, grace 45 menit menurut
  laporan operator. Grace awal salah satuan lalu diperbaiki ke minutes.
- Email ON; notifikasi dari tombol Test! diterima. Ini belum uji alert
  backup gagal, jadwal terlewat atau VM mati.
- Pada **16 Desember 10:50:23 WIB (03:50:23 UTC)**, output operator
  HEALTHCHECKS_CONFIG_SAVED menunjukkan format UUID dan file
  `/etc/eth-release/backup-healthchecks.json`, root:root 0600. Schema file:
  satu field string `ping_url`; nilainya rahasia dan tidak ada di repository.
- Percobaan penyimpanan sebelumnya berhenti sebelum pembuatan file karena
  URL masih mengandung placeholder pada bagian key. URL asli kemudian
  disalin operator dari Check, disimpan di Passwords dan file VM di atas.
- Paket VM terakhir yang diterima adalah backup terenkripsi `3234961…`;
  jangan menganggap checksum runtime tetap sama tanpa pemeriksaan operator
  sebelum pemasangan paket berikutnya.

Lihat [runbook backup](database-backup-offsite.md) dan
[bukti audit](../audit/README.md). Source lokal saat handoff disiapkan memiliki
banyak pekerjaan lain yang belum di-commit; khususnya CAPTCHA/web, dokumentasi
audit/backup dan launcher legacy untracked. Pertahankan seluruhnya.

## Kontrak implementasi

1. Integrasi memantau **backup production lokal dan offsite**. Success hanya
   setelah run saat ini selesai sukses: dump/validasi/enkripsi, publikasi dan
   retensi lokal, upload/readback/ownership, retry offsite bila ada, inventory
   serta retensi remote. Gunakan outcome dan backup ID dari eksekusi aktual.
   Jangan mengirim success hanya karena proses exit 0, file dump ada atau
   `last_success` lama masih terisi. Remote nonaktif/local-only bukan success
   untuk Check ini. Probe dummy dan delete-probe tidak mengirim heartbeat.
2. Kirim failure untuk run backup yang gagal jika monitoring diaktifkan dan
   konfigurasi valid. Pertahankan exit/status kegagalan backup aslinya;
   kegagalan notifikasi tidak boleh menyulap backup gagal menjadi sukses.
   Pisahkan hasil notifikasi dari hasil backup: jika backup berhasil tetapi
   notifikasi gagal, status backup lokal/remote tetap mencatat keberhasilannya,
   sedangkan journal/status monitoring mencatat kegagalan pengiriman. Jangan
   menelan error dengan `|| true`. Missing ping pada pemantau eksternal tetap
   menjadi perlindungan saat VM mati, proses dibunuh atau jaringan terputus.
3. Default **off** walaupun config URL sudah ada. Aktivasi terpisah memakai
   `/etc/eth-release/backup-healthchecks-enabled`, root:root 0600, file reguler
   satu link dengan tepat `enabled` dan LF. Tanpa flag, tidak ada HTTP dan
   perilaku backup tetap seperti paket sebelumnya. Config invalid saat flag
   aktif tidak boleh menghasilkan success atau membuka URL alternatif.
4. Gunakan config existing satu-field `ping_url`. Validasi root ownership,
   mode 0600, regular file, nlink, ukuran terbatas dan parent yang aman.
   Host hanya `hc-ping.com`, HTTPS dengan TLS verification, tanpa userinfo,
   query/fragment, custom port atau endpoint override. Terima success base URL
   UUID (yang kini dipakai operator); bila mendukung format resmi Ping Key/slug,
   validasi kedua komponennya dan bedakan dari suffix event. Tolak placeholder,
   URL dashboard, URL berakhiran start/fail/log/exit-code sebagai base dan
   auto-provisioning. Jangan tampilkan URL, UUID rahasia atau project Ping Key.
5. HTTP POST tanpa body/log backup. Success ke base URL; failure ke endpoint
   failure resmi. Jangan mengikuti redirect atau membawa credential Spaces,
   identitas age, data pelanggan, environment maupun log aplikasi. Pakai
   dependensi yang sudah ada (stdlib/curl); tidak menambah pip atau SDK hanya
   untuk HTTP. Jika curl dipakai, URL diberikan lewat stdin config privat,
   bukan argv/env yang terlihat lewat process list. Scrub exception serta
   stdout/stderr; log hanya event, hasil dan reason code publik yang tetap.
6. Pengiriman wajib bounded: maksimal satu retry untuk error sementara,
   maksimal dua attempt dan anggaran total paling banyak 20 detik per
   notifikasi termasuk delay/cleanup child. Config/4xx permanen tidak diulang.
   Tidak ada infinite retry, worker tambahan atau timer backup baru. Evaluasi
   timeout oneshot 35 menit: bila perlu, tambahkan anggaran kecil khusus
   notifikasi; grace 45 menit tetap memadai. Tidak mengubah jadwal 6 jam,
   retensi 7 hari, enkripsi, probe privacy gate, urutan lock atau target DB.
7. Pilih titik integrasi yang mengikat notifikasi pada run yang benar, termasuk
   kegagalan sebelum dump, sesudah upload atau pada retensi. Hindari membaca
   status di luar mutex lalu menganggapnya milik proses yang baru selesai.
   Jangan menahan global lock deployment selama jaringan Healthchecks.
   Nama ID/field dump_started_at yang dibuat sebelum penantian lock bukan
   bukti waktu snapshot yang persis; jangan menjadikannya satu-satunya gate.
8. Bila menambah modul, gunakan file sumber di `deploy/ops/backup/` dan target
   root-owned tetap di `/usr/local/lib/eth-release/backup-v2/`. Installer harus
   memasang seluruh file dari exact SHA, memverifikasi source, menyertakannya
   dalam snapshot/rollback dan melakukan pemeriksaan sintaks. Snapshot lama
   dari paket dua file program harus tetap dapat dipulihkan secara ketat;
   jangan memperluas allowlist ke sembarang file. Preserve config URL, policy,
   recipient, credential, flag aktivasi dan seluruh data backup. Installer
   tidak membuat flag monitoring, tidak mengirim ping, tidak menjalankan dump
   dan tidak mengaktifkan timer. Jangan menghapus flag remote yang ada agar
   installer bisa dipaksa berjalan.
9. Status monitoring bila ditambahkan memakai lokasi privat yang diizinkan
   unit, dengan schema yang terdokumentasi dan tanpa URL/identifier rahasia.
   Selaraskan dengan inventory/retensi existing dan snapshot installer;
   jangan membuat file di path read-only unit atau mengubah makna status backup.

## Konteks source wajib

- `AGENTS.md`, `docs/README.md`, runbook backup/offsite, handoff ini.
- `deploy/ops/backup/backup.py`, `offsite.py`, `policy.json`.
- `deploy/install/backup.sh` beserta snapshot/restore dan validasi unit.
- `deploy/systemd/eth-postgres-backup.service` dan `.timer`.
- `deploy/tests/test_database_backup.py` dan `test_database_backup_offsite.py`.
- Dokumentasi resmi: [konfigurasi checks](https://healthchecks.io/docs/configuring_checks/),
  [Pinging API](https://healthchecks.io/docs/http_api/) dan
  [format UUID/slug](https://healthchecks.io/docs/slug_urls/).

## Verifikasi lokal yang diminta

Gunakan fixture saja, tanpa VM, bucket, Healthchecks nyata atau data project.
Tambahkan regresi yang membuktikan:

- Success hanya untuk run baru yang selesai lokal+remote; status lama,
  local-only, remote nonaktif dan probe/cleanup tidak mengirim success.
- Kegagalan dump, lock habis retry, upload/readback serta retensi tidak menjadi
  success; hasil backup dan hasil notifikasi dibedakan dengan benar.
- Flag absent tidak HTTP, flag/config invalid ditolak, URL domain lain,
  redirect, placeholder, suffix event dan query auto-provision ditolak.
- Jalur sukses/gagal HTTP, TLS/timeout/429/5xx dan bounded retry/deadline;
  secret fixture tidak muncul di argv, journal output, status atau exception.
- Installer tidak mengirim ping/mengaktifkan apa pun; preserve config/flag,
  file modul tersnapshot dan rollback sukses, termasuk snapshot lama serta
  kegagalan tengah pemasangan. Unit sandbox/read-write path tetap cocok.

Jalankan suite Python backup beserta integrasi sintetis existing jika tersedia,
pemeriksaan shell/unit yang relevan dan `git diff --check`. Jangan memanggil
provider nyata atau menjalankan tes aplikasi yang tidak berkaitan. Jelaskan
ketergantungan/skip yang nyata; hasil stub systemd bukan bukti systemd VM.

## Batas pengerjaan dan laporan

Kerjakan di `dev`, mulai dengan branch/HEAD/status staged/unstaged/untracked
dan worktree. Jangan stage, commit, push atau memasang ke VM pada tahap ini.
Jangan menyentuh aplikasi, workflow rilis, CAPTCHA, launcher atau perubahan
dokumentasi yang tidak diperlukan untuk monitoring. Jangan membaca config
runtime/secret/key/backup pelanggan. Jika memperbarui indeks/runbook yang
sudah berubah lokal, edit hunk terkait saja.

Laporan agent harus menyebut semua file yang dibuat/diubah beserta alasannya,
titik hook dan kebijakan error, skema/config/flag, budget notifikasi/timeout,
hasil tes dan batas buktinya. Sertakan dampak installer dan pemulihan snapshot
lama serta daftar tindakan operator nanti. Bedakan kode tersedia, fixture
lulus, file konfigurasi VM yang dilaporkan operator, dan monitoring aktif.
Review pendamping dan penerimaan operator diperlukan sebelum instalasi/
aktivasi terpisah. Jangan membuat test success untuk Check production tanpa
backup nyata yang berhasil; latihan alert penuh dirancang terpisah.
