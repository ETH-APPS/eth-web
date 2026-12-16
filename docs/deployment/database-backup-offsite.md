# Runbook kandidat: backup PostgreSQL terenkripsi

**Review monitoring lokal 16 Desember 11:07:46 WIB:** source/fixture diterima;
pendamping mengulang 51 tes backup, semuanya lulus tanpa skip. Belum ada SHA
kandidat commit monitoring atau pemasangan/aktivasi VM. Lihat
[laporan review](../audit/backup-monitoring-review-2026-12-16.md) sebelum
menyiapkan paket dan prosedur operator berikutnya.

**Persiapan monitoring 16 Desember 10:50:23 WIB:** operator melaporkan Check
Healthchecks terjadwal 00/06/12/18 WIB, grace 45 menit, Email ON dan tes email
diterima. Config UUID `backup-healthchecks.json` root:root 0600 tersimpan di
`/etc/eth-release/`; URL rahasia tidak ditampilkan. Pengirim tersedia di source
lokal untuk review sesuai [handoff](database-backup-monitoring-handoff.md),
belum dipasang atau diaktifkan. Konfigurasi saja bukan monitoring aktif.

**Review ulang lokal diterima pada scope revisi, 14 Desember sekitar 16:30 WIB.**
P1 ditutup, 78 tes diulang pendamping dan lulus; lihat
[bukti dan batas verifikasi](../audit/backup-offsite-rereview-2026-12-14.md).
Paket disiapkan sebagai commit kandidat. Gunakan SHA commit yang memuat
seluruh source paket, bukan HEAD baseline 4ededa34. Instalasi dan operasi
VM/bucket belum dilakukan; penyiapan commit tidak mengaktifkan remote.

**Implementasi lokal untuk review; belum dipasang.** Bukti VM tetap berada pada
[runbook paket per jam](database-backup.md) dan [audit](../audit/README.md).
Paket ini terpisah dari deploy aplikasi. Promosi `main` tetap ditahan.

## Kontrak job dan pemulihan

- Timer kalender **00:00, 06:00, 12:00, 18:00 WIB**, `Persistent=true`.
  Saat VM kembali, catch-up bukan replay setiap jadwal yang terlewat.
- Hanya PostgreSQL production 17 yang tunggal dan healthy. Dump custom melalui
  socket dan transaksi read-only, cek header dan `pg_restore --list`, lalu age.
  Archive list bukan uji restore. Backup pradeploy dan konfigurasi aplikasi
  tetap di luar scope. Dump tidak mencakup gambar bucket atau seluruh VM.
- Lokal: `/var/backups/eth-cms/production/scheduled/encrypted-v1/`. Setiap titik
  `age-v1-*` adalah direktori 0700 berisi `database.dump.age` dan `backup.json`
  (0600), diterbitkan atomik. Hash dalam metadata adalah SHA-256 ciphertext,
  bukan plaintext. Hanya `.partial-age-v1-*` dengan nama/isi/izin yang dikenali
  boleh dilanjutkan pembersihannya setelah interupsi; plaintext sementara
  dihapus sebelum publikasi. Unlink bukan secure erase. Data plaintext per jam,
  `status.json` schema 1, dump pradeploy, dan policy existing tidak dimigrasikan.
- Schema 2 memisahkan `local-status.json` dan `remote-status.json` dengan
  `last_success` independen. Sukses lokal dapat bertahan saat remote gagal.
  Jika titik baru sudah diverifikasi tetapi rotasi gagal, status job tetap gagal
  dan `last_success` menunjuk titik baru. Pantau exit systemd, usia backup,
  kapasitas, dan perbedaan kedua status; pengirim alert eksternal nonaktif secara default.
- `keep_last` tetap diterima untuk kompatibilitas kode dan policy per jam,
  bukan ukuran retensi job baru. Lokal dan remote memakai umur **7 × 24 jam**
  (sekitar 28 titik, bukan limit 28). Titik lama boleh tetap ada ketika pengganti
  gagal, clock skew terdeteksi, atau inventory/retensi gagal. Pasang NTP dan
  hentikan job sebelum mengoreksi waktu secara besar; jam maju yang salah bisa
  memengaruhi penilaian umur lokal. Remote juga mengecek timestamp provider
  terhadap clock dan menuntut titik pengganti muncul di listing.
- Tidak ada spool terpisah: hanya satu pointer retry ciphertext lokal. Tiap
  run mengutamakan titik sekarang, lalu paling banyak mencoba satu titik
  lama dengan recipient yang sama, masih ada dan belum expired. Jika run
  sekarang gagal, pointer baru menggantikan yang lama; tidak ada janji unggah
  ulang seluruh backlog. GET yang sudah identik tidak perlu PUT kedua kali.
- Mutex backup mencakup satu job/probe. Global lock dan lock CMS production
  hanya mencakup discovery/dump/validasi; enkripsi dan jaringan di luar lock
  deployment. Retry lock dua kali 300 detik. Timeout dump 300 detik + margin
  client 30 detik, list 30 detik, enkripsi 60 detik; curl connect 10 detik,
  metadata 20 detik atau transfer 180 detik per request, budget remote 900
  detik. Kandidat unit memberi 35 menit 20 detik total, termasuk hingga 20
  detik tambahan untuk monitoring. Dump dan ciphertext dapat hidup bersamaan
  di partial; preflight mempertahankan cadangan disk policy untuk kedua fase.

## Monitoring Healthchecks

- Konfigurasi `/etc/eth-release/backup-healthchecks.json` hanya berisi field
  string `ping_url`, URL dasar HTTPS `hc-ping.com` format UUID. Slug, suffix
  event, query, redirect, dan endpoint alternatif tidak didukung. Config dan
  flag harus file reguler root:root 0600 dengan satu link dan parent aman.
  Flag `/etc/eth-release/backup-healthchecks-enabled` harus berisi tepat
  `enabled` diikuti satu LF. Tanpa flag, URL tidak dibaca dan tidak ada ping.
- Hanya job backup tanpa argumen yang memiliki hook. Setelah commit status
  lokal dan remote untuk ID yang sama (termasuk retry offsite yang berlaku,
  inventory dan retensi), job dapat mengirim POST kosong ke URL dasar.
  Kegagalan job dapat mengirim `/fail`; local-only sukses tidak mengirim apa
  pun. Probe dan cleanup dummy tidak memiliki hook. HTTP berjalan di luar
  lock dan tidak mengambil keputusan dari status historis.
- Pengirim memakai curl distro yang sama, dengan verifikasi TLS, tanpa proxy,
  redirect, kredensial Spaces, atau log backup. URL hanya lewat stdin curl.
  Respons `200` dengan body `OK` adalah ACK HTTP, bukan bukti alarm diterima.
  Maksimal dua attempt, masing-masing hingga 8 detik, jeda 1 detik hanya untuk
  kegagalan sementara. Deadline internal 18 detik menyisakan margin cleanup
  dalam anggaran 20 detik. Tidak mengulang config invalid, redirect, error
  TLS/certificate, atau 4xx permanen.
- Tidak menambah file status. Journal unit mencatat
  `[eth-backup-monitor] event=<success|failure|local-only> outcome=<sent|failed|skipped> reason=<kode>`
  tanpa URL, UUID Check, ID backup, atau respons mentah. Masalah pengiriman
  tidak mengubah exit atau status backup. Missing ping tetap penting saat
  proses terhenti atau jaringan gagal.
- Sesudah review dan persetujuan pemasangan, operator memverifikasi paket dan
  unit, lalu menerima kembali backup lokal+remote lewat prosedur terpisah.
  Sebelum persetujuan aktivasi monitoring, cocokkan jadwal `0 0,6,12,18 * * *`,
  zona `Asia/Jakarta`, grace 45 menit, email, dan bahwa Check menerima POST
  kosong tanpa filter body yang mengubah hasil. Setelah flag disetujui, amati
  heartbeat pertama dari backup nyata yang sukses. Jangan membuat ping success
  sintetis untuk Check production; latihan failure/missing ping terpisah.
  Untuk menonaktifkan pengirim tanpa mengubah backup, operator dapat menghapus
  flag monitoring saat tidak ada job aktif.

## Dependensi dan pemasangan terkontrol

Python sistem (stdlib saja, tanpa pip), Docker dan systemd tetap dari paket
existing. **age 1.4.0** di `/usr/local/bin/age` harus root:root, bukan symlink,
tidak writable group/other; versi diperiksa saat runtime. Cocokkan arsip
upstream dan checksum sesuai [catatan persiapan](database-backup-plan.md), lalu
verifikasi recipient root:root 0600 di `/etc/eth-release/backup-recipient.txt`
tanpa menampilkan isi. Jangan pasang identity/password di VM.

**Remote dan monitoring** memakai `/usr/bin/curl` dari paket distro bertanda tangan,
versi **≥8.4.0** (termasuk batas readback berukuran tak diketahui), TLS/CA aktif,
dan SigV4 bawaan. Operator memilih serta mencatat versi paket distro yang
direview dan dipasang via repositori Ubuntu terverifikasi, bukan mengunduh
binary saat job/installer atau mengubah Python sistem. Verifikasi owner/mode,
`curl --version`, dan dukungan HTTPS. Patch security distro tetap boleh;
kode memeriksa batas kompatibilitas, tidak mematok satu patch curl. Rujukan:
[opsi curl](https://curl.se/docs/manpage.html),
[Signatur SigV4 curl](https://curl.se/libcurl/c/CURLOPT_AWS_SIGV4.html) dan
[batas Spaces](https://docs.digitalocean.com/products/spaces/details/limits/).

Langkah berikut hanya untuk sesi operator yang disetujui **setelah review**:

1. Siapkan installer dari exact reviewed SHA (ekstrak blob
   `deploy/install/backup.sh` ke lokasi root privat dan bandingkan checksum).
   Daftar blob yang dipatok installer: `backup.py`, `offsite.py`, `healthchecks.py`, `policy.json`
   dari `deploy/ops/backup/`, serta unit service/timer dari `deploy/systemd/`.
   Ambil SHA itu ke repo VM sebagai `ethapps` tanpa checkout/reset. Tidak perlu
   merge ke `main` atau memicu workflow aplikasi.
2. Pastikan remote switch tidak ada; jika memperbarui paket remote yang aktif,
   hapus switch dalam perubahan operator tersendiri. Disable/stop **timer**
   dan tunggu oneshot selesai. Jangan paksa/menulis file lock. Jalankan
   `bash "$installer" "$reviewed_sha"` sebagai root. Installer menolak unit
   aktif, timer enabled atau switch remote yang masih ada. Installer memakai
   Git tree/blob exact SHA, snapshot checksum di `/var/lib/eth-backup-install/`,
   dan `systemd-analyze verify`/`daemon-reload`, tanpa mengaktifkan apa pun.
   Policy existing dipertahankan, credential/recipient serta config dan flag
   monitoring tidak dibaca atau diubah. Installer tidak mengirim ping.
3. Catat ID snapshot, cocokkan SHA-256 blob dengan tiga file program di
   `/usr/local/lib/eth-release/backup-v2/` dan dua unit di `/etc/systemd/system/`,
   cek root:root dan mode 0644, evaluasi policy/ruang. Dalam persetujuan lokal
   terpisah, jalankan satu job manual dengan remote tetap off. Periksa status,
   hash ciphertext, mode dan tidak adanya plaintext di bundle baru. Setelah
   diterima, aktifkan timer dan cek waktu berikut, kemungkinan catch-up, serta
   satu eksekusi jadwal nyata. Jangan menghapus backup lama untuk mencoba job.
4. Bila update gagal, installer mencoba mengembalikan program/unit. Solusi
   operator: remote tetap off, timer tetap disabled dan service selesai;
   jalankan installer reviewed `--restore SNAPSHOT_ID`. Ini mengembalikan
   program/unit sebelumnya (atau menghapus target program/unit baru yang
   belum ada), bukan policy, data, recipient, credential atau config/flag
   monitoring. Snapshot lama dengan dua file program tetap diterima; restore
   snapshot tersebut juga menghapus modul monitoring dari paket. Default policy
   dari pemasangan awal juga dibiarkan saat restore manual. Periksa ulang
   file dan jadwal sebelum mengaktifkan kembali unit yang dipilih. Jangan
   menghapus titik terenkripsi atau menjalankan DB restore sebagai rollback.

## Probe dummy, penerimaan dan aktivasi remote

Origin dan region tetap `cargoindo.sgp1.digitaloceanspaces.com` / `sgp1`,
tanpa custom endpoint, proxy, redirect, role, presigned URL, atau akses
credential aplikasi. Prefix tetap `backups/postgres/production/`, sama untuk
probe dan backup. Prefix **bukan** batas akses provider. Minta key khusus
job dengan izin minimum yang bisa diberikan: list prefix, put objek private,
get/head dan delete objek milik job. Inventaris policy, ACL, CDN/custom domain,
versi objek dan writer lain melalui pengelola; jangan mengubah konfigurasi
media. Jika akses atau pemisahan tidak memadai, biarkan remote off.

`/etc/eth-release/backup-spaces.json` disiapkan operator dengan editor privat,
root:root 0600, di luar Git/log/argv. Field tepat `access_key`, `secret_key`,
dan `owner_id` (64 hex acak lokal, terpisah dari key Spaces). `owner_id` adalah
kunci HMAC penjaga metadata retensi, bukan identifier publik. Jaga nilainya
saat merotasi key akses; menggantinya membuat titik terdahulu asing bagi
retensi otomatis. Jangan memakai `set -x` atau menempelkan konfigurasi ke chat.

1. Dengan izin menulis satu objek **dummy** dan remote switch tidak ada,
   panggil `sudo /usr/bin/python3 -I /usr/local/lib/eth-release/backup-v2/offsite.py --probe`.
   Probe tidak membuka DB: ia mengenkripsi teks tetap, private PUT ke
   `backups/postgres/production/age-v1-<timestamp>-<id>.age` lewat builder
   dan pola nama backup yang sama, authenticated readback SHA-256/ukuran,
   lalu anonymous GET range untuk **key yang sama** di origin dan CDN bawaan.
   Origin harus 403 dan CDN 403/404; 2xx,
   redirect, TLS/transport error dan timeout bukan bukti penolakan. Periksa
   jalur website/custom CDN lain bersama pengelola. Satu dummy representatif
   tidak membuktikan seluruh aturan/objek atau akses masa depan. Jangan
   mengaktifkan remote bila akses privat belum terbukti; AccessDenied saat
   membaca kebijakan bucket bukan bukti privat.
2. Catat ID dan hasil; periksa scope dan izin yang sungguh berlaku. Secara
   terpisah dan bila diotorisasi, hapus **hanya ID probe itu** dengan entry
   `--delete-probe age-v1-<timestamp>-<id>` (salin ID persis dari log; remote
   harus off). Sebelum PUT, job mencatat ID/key/hash dummy ke file privat
   `backup-spaces-probe-<ID>.json` di `/etc/eth-release/`. Cleanup memerlukan
   catatan itu serta HEAD dengan ID, hash, HMAC dan `kind=probe` yang cocok;
   tidak menerima path/key arbitrer dan menolak backup (`kind=backup`).
   Setelah DELETE sukses, catatan cleanup dihapus, receipt privasi tetap ada
   sebagai bukti pemeriksaan sebelumnya. Kegagalan tidak menghapus catatan;
   tidak ada cleanup otomatis, termasuk saat probe gagal atau PUT ambigu.
   Jika provider versioning aktif, DELETE dapat hanya membuat delete marker;
   jangan mengklaim byte lama hilang atau mengubah lifecycle bucket.
3. Probe sukses menulis `backup-spaces-probe.json` (0600, schema 2), terikat
   ke key uji, pola key, origin, CDN, region, prefix, recipient dan byte config
   credential. Receipt schema 1 dari desain subfolder ditolak tanpa migrasi;
   jalankan probe baru setelah disetujui. Receipt bukan aktivasi.
   Setelah review/persetujuan **terpisah**, operator membuat file root:root
   0600 `/etc/eth-release/backup-remote-enabled` dengan tepat `enabled` dan LF.
   Perubahan credential/recipient/target membatalkan receipt. Jika policy,
   ACL, akses anonim, custom CDN atau writer berubah, hapus switch dan ulangi
   review/probe: program tidak dapat mendeteksi perubahan eksternal itu.
4. Remote memakai single PUT, tanpa sesi multipart, dengan ID unik, kondisi
   no-overwrite dan readback streaming. Konfirmasi dukungan kondisi PUT/DELETE
   provider; jangan mengandalkannya sebagai satu-satunya proteksi. Pengelola
   harus menjamin **satu writer untuk prefix backup**; HEAD ulang tidak dapat
   menghapus race dengan writer lain. Retensi list berhalaman, HEAD + HMAC
   metadata dengan `kind=backup` pada nama yang persis sesuai, baru DELETE.
   `kind` ikut ditandatangani bersama key dan hash; probe dan objek tanpa kind
   tervalidasi tidak dihapus atau diadopsi otomatis. Kegagalan terlihat dan
   penghapusan bukan transaksi. Limit dump policy maksimal 4 GiB; kapasitas
   transfer aktual harus muat budget atau remote akan gagal. Jangan naikkan
   cap/timeout tanpa review. Cek readback dan status remote aktual pada run
   production pertama setelah persetujuan, tanpa mencetak isi backup.
5. Untuk berhenti, operator menghapus switch saat tidak ada service aktif;
   backup lokal tetap dapat berjalan. Pemulihan data adalah latihan terpisah:
   authenticated readback → verifikasi hash ciphertext terhadap metadata yang
   dipercaya → dekripsi di lingkungan pemegang identity → restore ke target
   uji terisolasi yang disetujui, bukan VM/volume production. Catat waktu dan
   hasil tanpa melihat/menampilkan data pelanggan. Tidak dijalankan di sini.

## Tes lokal

```bash
PYTHONDONTWRITEBYTECODE=1 RUN_BACKUP_INSTALL_INTEGRATION=1 \
  RUN_POSTGRES_BACKUP_INTEGRATION=1 python3 -m unittest discover -s deploy/tests -p 'test_database_backup*.py' -v
bash -n deploy/install/backup.sh
git diff --check
```

Fixture Spaces dan Healthchecks tidak menyambung ke provider; uji age hanya memakai key disposable.
Integrasi PostgreSQL existing hanya dump/restore database dummy; installer
berjalan di container tanpa network dan stub systemd. `systemd-analyze calendar`
dan `verify` pada lingkungan lokal hanya memeriksa kalender/unit, bukan timer
atau eksekusi service nyata. Privasi, izin key, pemulihan production, kapasitas
dan durasi produksi tetap memerlukan penerimaan operator.
