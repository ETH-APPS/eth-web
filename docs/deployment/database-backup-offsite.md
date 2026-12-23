# Backup PostgreSQL terenkripsi: lokal dan Spaces

**Checkpoint 19 Desember 12:00:22 WIB:** backup terjadwal setelah rilis
production sukses lokal/remote untuk ID
`age-v1-20261219T050020158505Z-8bddc6e2b55e`, 305725 byte. Healthchecks
menerima `event=success outcome=sent reason=ACKNOWLEDGED`; systemd selesai
sukses. Journal pukul 00/06 WIB hari yang sama juga menunjukkan tiga fase
sukses. Ini bukti heartbeat terjadwal; belum pengujian fail/missing-ping atau
restore objek terbaru. Expiry tujuh hari nyata dan pemulihan PG17/aplikasi
penuh tetap terbuka. [Laporan akhir dan backlog](../audit/closure-2026-12-19.md)
menutup scope yang disepakati; checkpoint pemasangan berikut adalah riwayat.

**Monitoring aktif 16 Desember 11:26:17 WIB:** timer sudah dikembalikan
enabled/active-waiting dengan next 12 WIB. Flag monitoring root:root 600
dibuat 11:25:08 WIB setelah config valid, tanpa ping sintetis. Job nyata
11:26:15–17 sukses lokal+remote untuk ID
`age-v1-20261216T042615699510Z-d870c285599b`, 271736 byte; journal mencatat
`event=success outcome=sent reason=ACKNOWLEDGED` setelah remote success.
Unit success/exit 0, inactive/dead pada 11:26:27 WIB. Ini bukti ACK HTTP,
belum penerimaan event di dashboard, heartbeat terjadwal atau alarm
failure/missing-ping. Checkpoint pemasangan di bawah adalah riwayat.

**Pemasangan 16 Desember 11:20:45 WIB:** paket monitoring `7fbe665…` sudah
terpasang, snapshot rollback `21eaa5394dbb4779a00ce96c58bc9282`. Lima hash
program/unit dan permission cocok pada 11:21:26 WIB, timeout 35min 20s.
Job nyata dengan monitoring off sukses lokal+remote 11:22:57–58 WIB, ID
`age-v1-20261216T042256904788Z-92da5b371299`, 271736 byte; unit success/exit 0
pada 11:23:46 WIB. Switch remote sudah dikembalikan, flag monitoring belum
dibuat. **Timer masih disabled pada checkpoint ini**; pengembalian timer dan
aktivasi monitoring menunggu langkah operator berikutnya.
[Bukti pemasangan](../audit/README.md#pemasangan-monitoring--bukti-operator-16-desember-2026).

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

**Pembaruan 15 Desember 2026, 12:10:25 WIB:** journal yang diperlihatkan
operator membuktikan job jadwal 12 WIB berhasil lokal dan remote, backup ID
`age-v1-20261215T050024364728Z-e5d3aa66ea14`, 261896 byte. Job mulai 12:00:24,
menemui DEPLOY_LOCK_BUSY pada 12:00:24 dan 12:05:24, lalu sukses lokal
12:10:24 dan remote 12:10:25; systemd selesai sukses. Ini bukti retry lock
di VM berfungsi pada run tersebut, bukan identifikasi proses pemegang lock
atau bukti tidak ada overlap pada seluruh fase job. Timestamp nama ID adalah
awal job, bukan waktu dump sesudah menunggu lock. Restore dasar backup
sebelumnya dan cleanup latihan sudah selesai; expiry nyata 7 hari, monitoring
eksternal serta pemulihan PG17/aplikasi masih terbuka. Journal belum menjadi
pemeriksaan independen hash/privasi untuk objek jadwal ini.

**Status 15 Desember 2026, 09:47:04 WIB:** paket `3234961…` terpasang,
timer 00/06/12/18 WIB aktif, remote enabled. Satu backup production nyata
261795 byte berhasil lokal dan remote. Pemeriksaan tambahan authenticated
readback cocok ukuran/hash/ownership; anonymous origin/CDN atas objek yang
sama ditolak (403/403). SHA-256 ciphertext:
`11f2468b084e3b39817405057917713ed6d4d0a8d00874bc17873c1ced9966ff`.
Salinan lokal tetap tersedia. Retensi dikonfigurasi 7 hari, tetapi expiry
nyata 7 hari, remote terjadwal berikutnya (12 WIB), restore DB dan monitoring
eksternal belum terbukti pada checkpoint remote tersebut. Pada 15 Desember
10:26:45 WIB, command restore ke database latihan Mac berhasil. Output metadata
sesudahnya (tanpa timestamp) menunjukkan target `eth_restore_test`, PostgreSQL
18.4, 21 tabel public, 16 catatan migration, 0 migration belum selesai tanpa
rollback, dan migration terakhir `20261210140300_cargo_shipping_rates`.
Uji restore dasar 17 → 18 lolos; kesetaraan seluruh data terhadap snapshot
sumber, aplikasi dan pemulihan pada PG17 belum diuji. Ini bukan pernyataan
audit keamanan selesai.
Database latihan kemudian dihapus dan query EXISTS menghasilkan false.
Empat file latihan Mac dan folder `restore.coG0Cbvp` sudah dihapus. Salinan
unduhan latihan VM dan folder `eth-restore-download.rx38oqwk` juga sudah
dihapus; hasil operator VM_RESTORE_DOWNLOAD_REMOVED mencakup cek path tidak ada.

## Riwayat pemasangan dan penerimaan

Checkpoint di bawah mencatat kondisi pada waktunya; pembaruan terbaru ada di atas.
Prosedur operasional adalah runbook, bukan instruksi mengulang instalasi/probe/
aktivasi yang sudah berhasil. Bukti berasal dari output operator.

**Backup DB remote pertama 15 Desember 09:45:40 WIB:** journal melaporkan
local success dan remote success untuk
`age-v1-20261215T024539625134Z-2aa0275e465f`, 261795 byte. Pemeriksaan 09:45:54
WIB: unit success/exit 0, inactive/dead. Ini real DB ciphertext, bukan dummy;
status/hash/readback/akses anonim exact objek akan diperiksa read-only
selanjutnya. Belum uji restore atau bukti expiry 7 hari nyata.

**Aktivasi remote 15 Desember 09:45:00 WIB:** operator memperoleh
PROBE_BINDING_OK dan REMOTE_ENABLED setelah cek hash program/mutex/receipt.
Switch root:root 600 sudah dibuat. Job berikutnya dapat upload ciphertext DB;
belum ada bukti backup database remote pertama atau restore pada checkpoint
ini. Credential/identity tidak ditampilkan atau dipindahkan.

**Probe operator 15 Desember 09:16:22 WIB:** ID
`age-v1-20261215T021622158039Z-ff4cefa4928d` menghasilkan probe passed.
Program memverifikasi dummy terenkripsi terhadap Spaces nyata, bukan DB.
Receipt persis/permission masih perlu diperiksa, dummy belum dihapus dan
remote database belum diaktifkan. Hasil hanya untuk objek/jalur/waktu uji.

**Receipt diperiksa 09:17:32 WIB:** schema/kind/ID/key sesuai, root 600,
readback_verified=true, origin=403, CDN=403, remote switch tidak ada.
Penghapusan dummy berikutnya memakai exact ID di atas, bukan prefix cleanup;
receipt dipertahankan. Aktivasi remote dan backup DB pertama masih terpisah.

Operator selanjutnya melaporkan probe deleted untuk ID tersebut (tanpa
timestamp). Probe/cleanup selesai pada lingkup yang diperiksa; belum membuat
switch remote. Pengguna kemudian menyetujui aktivasi dan satu uji backup DB
nyata. Validasi receipt/config kembali saat aktivasi dan pertahankan mutex
backup selama menulis switch; hasil aktivasi dan remote job belum tersedia.

**Pembaruan 15 Desember 09:12:19 WIB:** operator selesai menyiapkan config
bucket root 600, CREDENTIAL_CONFIG_OK. Key existing media disalin sekali ke
config job, tanpa mencetak credential; remote tetap off dan belum ada probe/
upload. Verifikasi job terjadwal sejak 14 Desember 18 WIB masih menunggu bukti.

**Job otomatis terverifikasi lewat journal, 15 Desember 09:13:35 WIB:**
local success pada 14 Desember 18:00:20, 15 Desember 00:00:24 dan 06:00:05 WIB,
masing-masing ciphertext 251286 byte. Timer active/waiting, pemicu berikutnya
12 WIB; service terakhir success/exit 0. Belum uji restore atau pemeriksaan
hash tiap artifact otomatis. Probe bucket dan remote belum diaktifkan.

**Persiapan operator terbaru:** kandidat
`3234961b3b32d36a1acc2cd9194532010fc4e621` sudah tersedia di GitHub dan VM.
Pada 14 Desember 16:38:01 WIB, identitas commit/checksum installer cocok.
File `/root/eth-backup-v2.rVcHMxRz/backup.sh` sudah disiapkan root 600,
folder 700, checksum/sintaks lolos. Preflight 16:39 WIB: service tidak aktif,
ruang 50G dan remote switch tidak ada. Timer dinonaktifkan 16:39:54 WIB,
installer selesai sukses **16:40:28 WIB**, snapshot
`96d83a84f32342d8999b1a5cc9113ba0` di `/var/lib/eth-backup-install/`.
Verifikasi pasang **16:41:18 WIB** lolos: empat checksum, root:root 644,
timeout 35min, NeedDaemonReload=no; timer disabled/inactive. Manual job dengan
REMOTE_OFF dimulai 16:41:54 WIB; journal melaporkan local success pada
16:41:55 WIB, `age-v1-20261214T094155121954Z-4e2e292ef297`, 251286 byte.
Pemeriksaan 16:42:15 WIB: unit inactive/dead, Result=success, exit 0.
Pemeriksaan artifact **16:43:04 WIB** lolos: permission, header, ukuran dan
SHA-256 `b55edef7457746f54c498e4c33e7d3b564723a1612ab9a81f960083d1dca8691`
cocok metadata, bundle ciphertext+metadata saja, remote disabled dan switch
tidak ada. Timer enabled/active-waiting pada **16:43:36 WIB**, kalender
00/06/12/18 WIB terkonfirmasi, pemicu berikutnya **18:00 WIB**. LastTrigger
16:00:20 WIB adalah riwayat sebelum update; job otomatis format baru belum
dibuktikan. Archive-list-only bukan restore; remote belum diaktifkan.
[Bukti bertahap](../audit/README.md).

**Review ulang lokal diterima pada scope revisi, 14 Desember sekitar 16:30 WIB.**
P1 ditutup, 78 tes diulang pendamping dan lulus; lihat
[bukti dan batas verifikasi](../audit/backup-offsite-rereview-2026-12-14.md).
Paket disiapkan sebagai commit kandidat. Gunakan SHA commit yang memuat
seluruh source paket, bukan HEAD baseline 4ededa34. Instalasi VM selanjutnya
dicatat di atas; belum ada probe/upload bucket atau aktivasi remote.

**Paket sudah dipasang, penerimaan runtime berikutnya masih terbuka.** Bukti
paket lama ada di [runbook per jam](database-backup.md), bukti update dan
batas verifikasi di [audit](../audit/README.md).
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
probe dan backup. Prefix **bukan** batas akses provider. Pengguna memilih
key existing uploader media; config backup menjadi salinan privat tersendiri,
bukan isolasi hak provider dari uploader. Key khusus dengan izin minimum
tetap opsi perbaikan berikutnya, bukan prasyarat baru yang diasumsikan diberikan.
Kemampuan yang dibutuhkan untuk backup: list prefix, put objek private,
get/head dan delete objek milik job. Inventaris policy, ACL, CDN/custom domain,
versi objek dan writer lain melalui pengelola; jangan mengubah konfigurasi
media. Jika akses atau pemisahan tidak memadai, biarkan remote off.

Persiapan operator sekarang menyalin hanya field bucket/region/endpoint/access
key/secret key dari environment API production satu kali dengan output capture
di memori lokal, memvalidasi tujuan tetap, lalu menyimpan access_key/secret_key
dan owner_id baru ke file root 600. Jangan dump seluruh Config.Env, mencetak
hasil capture atau memindahkan identity dekripsi ke VM. Config backup tidak
otomatis mengikuti rotasi credential API; pembaruan config membatalkan receipt.
Hasil salinan config CREDENTIAL_CONFIG_OK diperlihatkan operator pada
15 Desember 09:12:19 WIB; autentikasi/privasi belum diuji. Curl VM terverifikasi
8.5.0, HTTPS, root:root 755 pada 14 Desember 16:44:27 WIB.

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

## Uji restore di Mac — prosedur dan bukti operator

Backup adalah salinan cadangan; restore adalah memasukkan salinan itu kembali
ke PostgreSQL. File ciphertext yang cocok hash-nya belum membuktikan database
bisa dipulihkan. Latihan pertama direncanakan di Mac pemegang identity, terpisah
dari VM production. Pengguna menyatakan Docker dan PostgreSQL lokal sudah
berjalan; context, container dan image lokal belum diperiksa oleh pendamping.

**Pilihan operator: database baru di container PostgreSQL lokal existing.**
Output operator pada 15 Desember (tanpa jam pemeriksaan) mengonfirmasi context
`orbstack`, container `postgres-local`, server dan `pg_restore` 18.4 serta nama
database `eth_restore_test`. Pemeriksaan metadata berikutnya pada database itu
menghasilkan 0 objek `pg_class` dan 0 fungsi/prosedur pada schema non-sistem
yang diperiksa. Ini bukan pemeriksaan seluruh jenis objek atau bukti restore.
Port Docker terikat pada `0.0.0.0:5432` dan IPv6; pembatasan akses efektif
belum diperiksa. Menurut [panduan jaringan OrbStack](https://docs.orbstack.dev/docker/network#port-forwarding),
forwarded port secara default dapat diakses perangkat jaringan lain; periksa
pengaturan `docker.expose_ports_to_lan` sebelum memasukkan data production.
Operator kemudian melaporkan pengaturan tersebut sudah dinonaktifkan dan
koneksi PostgreSQL dari Mac tetap berfungsi. Ini laporan operator, bukan uji
koneksi dari perangkat LAN lain.

**Checkpoint unduhan untuk latihan, 15 Desember (jam tidak tercantum):**
output operator BUCKET_DOWNLOAD_OK menunjukkan authenticated GET untuk
`age-v1-20261215T024539625134Z-2aa0275e465f` lolos metadata ownership,
ukuran 261795 byte dan SHA-256
`11f2468b084e3b39817405057917713ed6d4d0a8d00874bc17873c1ced9966ff`.
Ciphertext disimpan di
`/home/ethapps/eth-restore-download.rx38oqwk/database.dump.age` oleh script
yang membuat folder privat dan file 0600 milik ethapps. Transfer ke Mac,
dekripsi dan restore belum dijalankan pada checkpoint ini.

**Checkpoint transfer ke Mac, 15 Desember (jam tidak tercantum):** output
operator MAC_CIPHERTEXT_OK dan shasum OK mengonfirmasi ciphertext berada di
`~/.eth-cargo-backup/restore.coG0Cbvp/database.dump.age` dan cocok dengan
SHA-256 unduhan bucket di atas. Transfer memakai SCP melalui SSH port 58811;
credential bucket dan identity privat tidak dipindahkan ke VM. Uji buka arsip
serta restore database masih menunggu hasil pada checkpoint transfer tersebut.

**Checkpoint arsip, 15 Desember 10:24:35 WIB (03:24:35 UTC):** output operator
DECRYPT_ARCHIVE_OK menunjukkan pipeline age decrypt → `pg_restore --list`
selesai sukses. Isi daftar arsip tidak ditampilkan dan tidak ada dump plaintext
yang disimpan oleh command di Mac. Database belum diubah; ini belum bukti
restore schema/data berhasil pada checkpoint arsip tersebut.

**Checkpoint command restore, 15 Desember 10:26:40–10:26:45 WIB:** output
operator RESTORE_COMMAND_OK menunjukkan pipeline age → pg_restore selesai
sukses ke `orbstack` / `postgres-local` / `eth_restore_test`, dengan socket
lokal, no-owner/no-privileges, single-transaction dan exit-on-error. Hash
ciphertext diperiksa ulang oleh command sebelum restore. Target PostgreSQL
18.4 menerima dump sumber 17. Verifikasi tabel/migration/data hasilnya masih
menunggu; ini belum bukti aplikasi siap melayani atau pemulihan pada PG17.
Lima detik adalah selang waktu command yang dilaporkan (termasuk kemungkinan
input passphrase), bukan RTO keseluruhan. Log disimpan privat di folder Mac.

**Checkpoint metadata hasil restore, 15 Desember (jam tidak tercantum):**
output operator query read-only pada target socket lokal mengonfirmasi:

| Pemeriksaan | Hasil |
| --- | --- |
| Database / server | `eth_restore_test` / PostgreSQL 18.4 |
| Tabel dasar pada schema public | 21 |
| Baris `_prisma_migrations` | 16 |
| `finished_at IS NULL AND rolled_back_at IS NULL` | 0 |
| Nama migration terbesar secara leksikal | `20261210140300_cargo_shipping_rates` |

Rantai uji dasar diterima: objek bucket → hash ciphertext → Mac → age →
restore → pemeriksaan metadata. Ini bukan perbandingan jumlah/isi seluruh
record aplikasi terhadap snapshot sumber, bukan uji aplikasi atau pemulihan
server PostgreSQL 17. Tidak ada isi record pelanggan yang ditampilkan. Pada
checkpoint metadata ini, data production masih ada di database latihan;
cleanup database berikutnya dicatat di bawah.

**Checkpoint cleanup database, 15 Desember (jam tidak tercantum):** pengguna
meminta hanya database latihan dibersihkan. Query awal menemukan
`eth_restore_test`, OID `80881`, satu koneksi idle dari pgAdmin (PID 533).
Pengguna melakukan Disconnect Database khusus target di pgAdmin; query ulang
menunjukkan nama/OID sama dan 0 koneksi. Command penghapusan memakai context
`orbstack`, container `postgres-local` dan socket lokal dengan koneksi maintenance
ke `postgres`; guard mencocokkan tepat `80881:eth_restore_test:0` sebelum
`DROP DATABASE eth_restore_test`, tanpa FORCE. Output operator DROP DATABASE.
Query read-only berikutnya `SELECT EXISTS (SELECT 1 FROM pg_database WHERE
datname = 'eth_restore_test')` menghasilkan `f`, membuktikan target tidak ada
pada pemeriksaan itu. Command tidak menghapus container, volume atau database
lain; kesehatan database lain tidak diperiksa ulang. Ciphertext unduhan serta
log privat di Mac dan staging unduhan terenkripsi VM tetap ada; tidak ada
cleanup file, backup rutin, bucket, recipient atau identity yang dijalankan
pada checkpoint penghapusan database tersebut.

**Checkpoint cleanup file Mac, 15 Desember (jam tidak tercantum):** operator
memperlihatkan tepat empat file reguler 0600 dalam `restore.coG0Cbvp`:
`database.dump.age` (261795 byte), `archive-check.1d1tqTyW` (0 byte),
`restore-log.67b9IWgH` (64 byte), `restore-log.wW37aKcm` (0 byte). Command
memeriksa seluruh set nama, tipe/owner/mode/nlink/ukuran serta hash ciphertext
sebelum unlink empat nama persis, lalu rmdir folder kosong. Output operator
MAC_RESTORE_FILES_REMOVED mencakup pemeriksaan bahwa path folder tidak ada.
Tidak membaca isi log; tidak menjalankan penghapusan pada identity, recipient,
backup rutin atau bucket. Ini unlink biasa, bukan bukti secure erase di media
penyimpanan. Salinan unduhan latihan VM masih menunggu pemeriksaan/cleanup
pada checkpoint Mac tersebut.

**Checkpoint cleanup file VM, 15 Desember (jam tidak tercantum):** pengguna
menjalankan inventaris sebagai ethapps pada VM: folder
`/home/ethapps/eth-restore-download.rx38oqwk` hanya berisi `database.dump.age`,
file reguler 0600 berukuran 261795 byte. Command cleanup memverifikasi Linux,
tipe/owner folder, exact set satu nama, tipe/owner/nlink/mode/ukuran file dan
SHA-256 ciphertext yang sama dengan bukti unduhan bucket, baru unlink file
dan rmdir folder kosong. Output operator VM_RESTORE_DOWNLOAD_REMOVED berarti
cek path tidak ada juga lolos. Command tidak memakai sudo, tidak rekursif dan
tidak menargetkan `/var/backups/`, `/etc/eth-release/`, bucket atau identity.
Cleanup latihan database, file Mac dan unduhan VM selesai pada scope tersebut;
keutuhan/status terkini backup rutin dan key tidak diperiksa ulang oleh
command cleanup ini. Penghapusan biasa tidak membuktikan secure erase.

Target restore hanya database latihan, bukan database development. Database berbeda pada
server yang sama tetap berbagi resource, role, network dan penyimpanan; ini
bukan isolasi setara container terpisah. Data uji tetap data production;
aplikasi existing tidak disambungkan ke database latihan.

Container PostgreSQL 17 terpisah tetap alternatif jika versi, akses atau
kapasitas existing tidak sesuai. Alternatif itu memakai nama/penyimpanan
khusus, tanpa port host, dengan network `none` dan akses socket melalui
`docker exec`. Jangan mengubah image, port atau volume existing demi latihan.

Urutan pelaksanaan dibahas bersama operator satu langkah per giliran. Prosedur
di bawah dibaca bersama checkpoint hasil di atas; bukan instruksi mengulang
restore yang sudah berhasil atau menjalankan seluruh tahap sekaligus.

1. **Pastikan target Docker di Mac.** Periksa context/endpoint Docker, nama
   container, versi image PostgreSQL existing dan ruang yang tersedia. Pastikan
   daemon yang dipilih bukan VM production. Catat versi server, versi
   `pg_restore` dan digest/image ID. Dump sumber dibuat oleh PostgreSQL 17;
   target existing yang ditemukan adalah 18.4. Output dump diharapkan dapat
   dimuat pada major version lebih baru menurut
   [dokumentasi PostgreSQL 17](https://www.postgresql.org/docs/17/app-pgdump.html#APP-PGDUMP-NOTES).
   Latihan ini menjadi uji restore 17 → 18, bukan bukti pemulihan pada versi 17
   yang sama dengan production; penerimaan versi 17 tetap terpisah. Periksa exposure port lokal
   sebelum memasukkan data production. Jangan mengganti image atau
   menghentikan PostgreSQL existing.
2. **Pilih satu backup nyata dan catat bukti.** Catat backup ID, waktu dump,
   ukuran dan SHA-256 ciphertext dari metadata lokal VM yang sudah diverifikasi.
   Ambil objek exact `backups/postgres/production/<backup_id>.age` lewat
   authenticated GET, lalu transfer ciphertext ke folder privat Mac. Jangan
   memakai salinan ciphertext lokal VM sebagai satu-satunya input: latihan ini
   juga harus membuktikan salinan bucket dapat diambil. Jangan membuat objek
   publik atau menyalin credential bucket ke chat/repository.
3. **Cocokkan file unduhan sebelum membukanya.** Folder Mac mode 0700, file
   mode 0600. Bandingkan ukuran dan SHA-256 dengan bukti langkah 2. Metadata
   yang sekadar ikut diunduh dari lokasi yang sama bukan bukti independen.
   Bila berbeda, hentikan pengujian. Identity tetap file terenkripsi
   `~/.eth-cargo-backup/recovery-key.age`; passphrase dimasukkan lewat prompt
   age, tidak ditaruh di command, environment, log, VM atau bucket.
4. **Verifikasi database latihan kosong.** Cocokkan nama container, role dan
   nama database persis, lalu periksa metadata bahwa tidak ada objek aplikasi
   di target. Jangan menghapus objek existing untuk mengosongkannya. Pastikan
   tidak ada aplikasi yang memakai target ini dan kapasitas cukup berdasarkan
   ukuran database, bukan hanya dump terkompresi. Jika memakai container
   terpisah, gunakan penyimpanan khusus; tmpfs adalah opsi untuk latihan kecil
   yang datanya boleh hilang saat container dihentikan. Pada container
   existing, data restore bertahan di volume lokal sampai database latihan
   dihapus secara eksplisit.
5. **Dekripsi dan restore.** Gunakan age pada Mac untuk membuka ciphertext
   dengan identity tersebut. Alirkan dump custom langsung ke `pg_restore` di
   container lokal yang sudah diverifikasi, tanpa menyimpan dump plaintext di folder kerja. Gunakan
   target database kosong eksplisit, `--no-owner`, `--no-privileges` dan
   `--exit-on-error` serta `--single-transaction`; periksa status seluruh
   pipeline dengan `pipefail`. Single transaction membatalkan perubahan SQL
   restore jika ada error restore; lihat [pg_restore](https://www.postgresql.org/docs/18/app-pgrestore.html).
   Command operator memilih Docker context `orbstack`, container
   `postgres-local`, socket `/var/run/postgresql` dan database `eth_restore_test`
   secara eksplisit. Verifikasi ulang hash ciphertext sebelum menjalankannya.
   Jangan menjalankan migration, seed, `--clean` terhadap database existing,
   atau mengganti konfigurasi aplikasi. Simpan error secara privat: error
   restore dapat memuat potongan data dan tidak boleh ditempel utuh ke chat.
6. **Periksa hasil tanpa membuka isi pelanggan.** Catat exit restore, versi
   PostgreSQL, keberadaan schema/tabel dan metadata `_prisma_migrations`.
   Cocokkan migration dengan metadata sumber yang tersedia untuk waktu dump
   tersebut, bukan otomatis HEAD terbaru. Pemeriksaan tambahan hanya metadata
   atau agregat yang disepakati; jangan `SELECT *` atau menampilkan konten.
   Catat waktu mulai/selesai dan durasi restore. Ini membuktikan pemulihan DB
   pada target uji, belum membuktikan aplikasi siap melayani atau gambar bucket
   ikut pulih. Role/grant perlu ditangani tersendiri saat pemulihan nyata.
7. **Tutup latihan dan simpan catatan.** Setelah hasil ditinjau, cleanup
   disepakati terpisah: pada container existing hanya database latihan yang
   boleh dihapus, bukan container atau volume-nya. Pada alternatif container
   khusus, hanya container/data uji yang sudah dicatat. Jangan memakai prune
   global atau menghapus volume existing. Simpan bukti non-sensitif: backup ID, checksum, image ID, versi,
   durasi, exit dan pemeriksaan metadata. Bukti ini menjadi checkpoint restore;
   keberadaan panduan ini saja bukan bukti pelaksanaan.

Pemulihan production saat insiden adalah pekerjaan terpisah: menentukan waktu
backup yang diterima, menyiapkan role/config/provider, menguji aplikasi dan
melakukan cutover terkontrol. Latihan di atas tidak mengizinkan menimpa database
production. Backup ini hanya database; file gambar Spaces, secret aplikasi dan
konfigurasi VM memerlukan rencana pemulihan masing-masing.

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
