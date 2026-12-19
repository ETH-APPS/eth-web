# Rancangan backup database lokal dan off-VM

**Status 15 Desember 2026, 09:47:04 WIB:** backup terenkripsi lokal dan
Spaces aktif. Backup database nyata pertama lolos pemeriksaan readback,
hash, ownership dan anonymous origin/CDN (403/403). Jadwal 6 jam dan retensi
7 hari dikonfigurasi. Pembaruan journal: job jadwal 12 WIB sukses lokal dan
remote pada 12:10:24–25 WIB setelah dua retry lock; expiry nyata masih perlu
dibuktikan. Restore dasar ke Mac PG18.4 selesai 10:26:45 WIB;
metadata sesudahnya menunjukkan 21 tabel dan 16 catatan migration. Uji aplikasi,
kesetaraan seluruh data dan pemulihan PG17 tetap terpisah.
Lihat [runbook terbaru](database-backup-offsite.md).

## Riwayat rancangan dan penerimaan

Checkpoint berikut adalah kondisi pada waktunya, bukan status terbaru.

**15 Desember 09:13:35 WIB:** journal operator membuktikan tiga job format
terenkripsi sukses terjadwal pukul 14 Desember 18 WIB, 15 Desember 00/06 WIB.
Timer menunggu 12 WIB. Config key existing root 600 sudah dibuat, tetapi
probe privasi/upload bucket belum diterima dan remote tetap off. Baca
[runbook/bukti terbaru](database-backup-offsite.md); checkpoint di bawah riwayat.

**Status operator terbaru, 14 Desember 16:43:36 WIB:** commit `3234961…`
sudah dipasang, manual backup production terenkripsi local-only sukses dan
lolos checksum/permission. Timer kalender 00/06/12/18 WIB enabled/active,
menunggu pemicu pertama format baru pukul 18 WIB. Remote belum diaktifkan;
credential khusus job, probe privasi dan upload belum diterima. Riwayat
rancangan/review di bawah tidak menggantikan [bukti operator](../audit/README.md).

**Checkpoint review ulang sekitar 16:30 WIB:** revisi gate privasi diterima
pada scope source/fixture, pendamping mengulang 78 tes dan reproduksi P1.
[Hasil review ulang](../audit/backup-offsite-rereview-2026-12-14.md).
Kandidat masih lokal; penyiapan commit dan seluruh penerimaan operator terpisah.
Pembaruan sebelumnya di bawah tetap menjadi riwayat, bukan alasan memasang
source yang belum ada pada SHA kandidat baru.

**Review implementasi awal 14 Desember sekitar 16:18 WIB:** suite 73 tes
diulang pendamping dan lulus. Ada revisi wajib pada scope gate privasi; probe
di subfolder tersendiri belum membuktikan akses pada lokasi backup sebenarnya.
[Temuan dan instruksi revisi](../audit/backup-offsite-review-2026-12-14.md).
Source masih lokal dan belum dipasang; job VM tetap paket per jam sebelumnya.

**Status source:** paket 6 jam/7 hari diimplementasikan lokal untuk review.
Lihat [runbook kandidat](database-backup-offsite.md) untuk kontrak aktual dan
gate operator. Checkpoint di bawah tetap bukti historis; jadwal VM dan akses
bucket tidak diubah pada pengerjaan ini.

**Checkpoint 14 Desember, 15:45:17 WIB:** age 1.4.0 tersedia di Mac/VM,
identity Mac terlindungi password, salinan terenkripsi di Drive lolos readback,
uji dummy lintas mesin lolos, recipient root-owned sudah dipasang. **Program
backup belum diintegrasikan dengan age/bucket dan masih berjalan per jam.**
Selanjutnya [handoff kode/tes lokal](database-backup-offsite-handoff.md).
Catatan persiapan di bawah bersifat berurutan; status pending pada checkpoint
awal tidak menggantikan hasil sesudahnya. Privasi bucket dan restore DB belum
terbukti, main tetap ditahan.

## Keputusan terbaru — 14 Desember 2026

Promosi aplikasi staging→main ditahan atas keputusan pengguna karena fitur
belum disetujui production. Penyiapan paket backup boleh dilanjutkan secara
terpisah; bukan alasan mempromosikan fitur atau langsung mengubah job VM.
Pengguna menyatakan developer hanya dirinya dan untuk sekarang menjadi satu
pemegang kunci pemulihan; belum ada kebutuhan akses PM/orang lain. Lokasi
penyimpanan dan salinan pemulihan di luar VM/bucket belum dipilih. Tentukan
keduanya sebelum pembuatan/aktivasi kunci; keputusan pemegang tidak berarti
kunci sudah dibuat atau backup terenkripsi sudah tersedia.

Pengguna kemudian mengonfirmasi aplikasi Passwords tersedia dan sudah dipakai
di Mac. Rancangan penyimpanan: Passwords menyimpan passphrase pelindung file
kunci privat; file kunci privat sendiri disimpan terenkripsi di Mac dan
memerlukan salinan cadangan terlindungi di lokasi terpisah yang belum dipilih.
Tidak menganggap sinkronisasi Passwords sebagai backup file kunci.

Alat yang dipilih untuk diperiksa adalah [age](https://github.com/FiloSottile/age),
yang mendukung recipient publik dan identity file terlindungi passphrase.
Versi serta kompatibilitas Mac/VM harus dicocokkan sebelum menentukan format
recipient atau membuat kunci; belum ada pemasangan/pembuatan kunci. Langkah
berikutnya hanya inventaris `age`, `age-keygen`, dan Homebrew di Mac. Kunci
privat/passphrase tidak boleh dicetak ke chat, dimasukkan Git atau dikirim ke VM.

**Pembaruan persiapan Mac:** pengguna mengirim output `brew install age` yang
selesai memasang age 1.4.0 pada `/opt/homebrew/Cellar/age/1.4.0` (waktu perintah
tidak tercantum). Homebrew juga melakukan auto-update dan cleanup cache/versi
lama lokal. Tidak ada bukti kunci dibuat atau perubahan VM dari instalasi Mac
ini. Inventaris awal VM dari pengguna menyatakan age/age-keygen belum tersedia;
versi paket VM dan dukungan format recipient perlu diperiksa berikutnya.

Output pengguna `apt-cache policy age` di VM: belum terpasang, kandidat cache
Ubuntu `1.1.1-1ubuntu0.24.04.3`. Rilis upstream 1.4.0 memakai format kunci
default baru; jangan mengasumsikan dukungan recipient sama pada VM 1.1.1.
Rencana persiapan memakai upstream 1.4.0 Linux amd64 pada path terpisah dari
paket Ubuntu, dengan pemeriksaan archive sebelum instalasi. API GitHub rilis
resmi v1.4.0 melaporkan asset `age-v1.4.0-linux-amd64.tar.gz`, 19429511 byte,
digest SHA-256 `63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd`.
Metadata ini bukan bukti binary di VM sudah diunduh, diverifikasi atau dipasang.

Pengguna kemudian mengunduh archive ke
`/tmp/eth-age-1.4.0.T5p6rQhC/age.tar.gz` dan checksum yang ditampilkan cocok
dengan digest di atas. Pada **14 Desember 15:18:46 WIB**, `tar --list --verbose`
menampilkan directory age/, tujuh program dan LICENSE, seluruhnya regular
file selain directory; tidak terlihat symlink/path traversal. Tahap berikutnya
memasang hanya `age` pada `/usr/local/bin/age` dari salinan root yang checksum-nya
diperiksa ulang. Tidak perlu age-keygen/plugin di VM untuk alur recipient native
ini; kunci dibuat di Mac. Hasil pemasangan VM belum tersedia pada checkpoint ini.

**Pemasangan VM diterima 14 Desember 15:19:52 WIB:** output pengguna menunjukkan
salinan root `/root/eth-age-install.Xj0HPPUP/age.tar.gz` checksum OK,
`/usr/local/bin/age` root:root 755, eksekusi `--version` menghasilkan v1.4.0.
Hanya program age dipasang; bukan backup job baru atau perubahan timer.
Kunci privat belum dibuat. Langkah berikutnya pengguna menyiapkan passphrase
unik di Passwords pada Mac sebelum menjalankan pembuatan identity terenkripsi.
Nilai passphrase tidak diminta/dicatat pendamping.

Pengguna mengonfirmasi entri Passwords sudah disimpan. Nilainya tidak dibaca
atau dicatat. Berikutnya pembuatan identity terlindungi passphrase di Mac,
langsung melalui pipe age-keygen→age --passphrase, tanpa file identity mentah.
Hasil pembuatan dan pembuktian dekripsi belum tersedia; salinan cadangan di
lokasi terpisah harus disiapkan sebelum backup terenkripsi diaktifkan.

Pengguna kemudian mengirim hasil pembuatan file di Mac:
`/Users/_ngrhap/.eth-cargo-backup` owner _ngrhap:staff mode 700,
`recovery-key.age` mode 600, dengan pesan berhasil. Waktu perintah tidak
tercantum. Uji buka kunci/dekripsi dan salinan cadangan belum tersedia.
Ada potongan teks tanpa label pada pesan pengguna; nilainya tidak disalin ke
dokumentasi. Asalnya perlu diklarifikasi (public recipient vs passphrase)
sebelum pemakaian kunci; belum menyimpulkan adanya kebocoran credential.

Pengguna mengklarifikasi bahwa potongan tersebut berasal dari output Public
key age-keygen, bukan passphrase. Klarifikasi ini menutup pertanyaan asal teks;
tidak ada dasar dari pesan itu untuk mengganti password/kunci. Langkah berikutnya
uji dekripsi identity ke pipe dan ekstraksi recipient publik ke recipient.txt,
tanpa mencetak atau menulis identity mentah. Hasil uji belum tersedia.

Hasil pengguna berikutnya: `recipient.txt` pada directory kunci Mac dibuat
dengan owner _ngrhap:staff, mode 600, SHA-256
`44c5cb456ff76077c8c4325938db6361a375d394013f26c698feb014cafc21fb`, dan
KEY_OPEN_OK. Ini bukti dekripsi identity memakai passphrase berhasil serta
recipient dapat diekstrak. Waktu perintah tidak tercantum. Belum membuktikan
round-trip enkripsi/dekripsi data dummy atau restore database; recipient belum
dipasang di VM, salinan cadangan identity belum tersedia.

Pengguna kemudian mengirim ENCRYPT_DECRYPT_OK dari tes Mac: teks dummy
dienkripsi memakai recipient.txt, didekripsi memakai recovery-key.age dengan
passphrase, dan cmp berhasil. Waktu/directory test tidak ikut dikirim. Ini
bukti round-trip dummy di Mac, bukan uji lintas VM, backup database atau restore.
Sebelum aktivasi backup terenkripsi, salinan recovery-key.age di luar Mac harus
disiapkan dan diverifikasi; lokasi sedang ditanyakan kepada pengguna. Password
tetap terpisah di Passwords; isi identity/passphrase tidak diminta pendamping.

Pengguna menyatakan tidak punya flashdisk, iCloud penuh, dan tidak mendapat
akun kerja; memilih Google Drive pribadi untuk salinan identity terenkripsi.
Alamat akun tidak diminta/dicatat. Salinan hanya recovery-key.age, akses
Restricted dan daftar penerima perlu dicek; passphrase tetap di Passwords.
Pilihan ini bukan bukti upload selesai, akun terlindungi verifikasi dua langkah,
akses terbatas efektif, atau kepatuhan terhadap aturan perusahaan. File harus
diunduh kembali ke lokasi lain lalu dibandingkan checksum sebelum salinan
diterima; dokumentasikan kepemilikan/serah-terima kunci bila tanggung jawab berubah.

Pengguna kemudian menyatakan seluruh langkah upload dan pembatasan akses
selesai. Dicatat sebagai konfirmasi pengguna, bukan inspeksi Drive independen.
Berikutnya unduh ulang recovery-key.age ke Mac dengan nama terpisah dan
bandingkan byte/checksum dengan file asli. Hasil readback belum tersedia;
pendamping tidak menerima/mengunduh file kunci.

Readback pengguna berhasil: file asli recovery-key.age dan
`/Users/_ngrhap/Downloads/recovery-key-from-drive.age` sama-sama SHA-256
`447d09c3569f9a8257d50d1d09fec6c05a8a3d7e396dcec175bce2e86bbbdc60`,
cmp lolos dan RECOVERY_COPY_OK. Waktu perintah tidak tercantum. Dikombinasikan
dengan uji dummy sebelumnya, salinan terenkripsi yang diunduh identik dengan
identity yang dapat dipakai dekripsi. Akses Restricted/penyimpanan Drive tetap
berdasarkan konfirmasi pengguna; tidak menguji akses akun saat Mac hilang atau
aturan perusahaan. Berikutnya transfer recipient publik ke VM dan tes lintas
VM/Mac; tujuan SSH masih diminta. Identity/passphrase tidak dikirim ke VM/chat.

Pengguna memberi dua jalur SSH (LAN dan publik), lalu menjalankan scp dari
Mac melalui LAN. Output transfer recipient.txt 100%, 1960 byte, tujuan file
`/home/ethapps/eth-backup-recipient-44c5cb456ff7.txt`. Waktu transfer tidak
tercantum. Ini bukti transfer menurut scp, belum pembandingan checksum di VM
atau pemasangan recipient root-owned untuk job. Langkah berikutnya checksum
VM terhadap digest recipient Mac dan enkripsi dummy sebagai ethapps memakai
age 1.4.0; private identity/passphrase tetap di luar VM.

**Uji VM 14 Desember 15:42:01 WIB:** checksum recipient yang ditransfer cocok
dengan digest Mac. age di VM berhasil mengenkripsi teks dummy tanpa kunci
privat/password, menghasilkan
`/home/ethapps/eth-backup-encryption-test.ZiuOCAF8/test.age`, SHA-256
`25ecd758bf86ff23a31bb9d0a7bd3af30aaff7d7059112da43778eacaf73b3a2`,
VM_ENCRYPT_OK. Berikutnya file dummy diambil ke directory baru pada Mac,
checksum dicocokkan dan hasil dekripsi dibandingkan teks fixture. Hasil uji
lintas mesin belum tersedia; job/database/bucket tetap belum diubah.

Pengguna kemudian mengirim hasil scp artifact dummy ke Mac (100%, 1699 byte),
checksum OK pada `from-vm.770kmuDR/test.age` dan VM_MAC_ROUNDTRIP_OK.
Artinya age VM mengenkripsi menggunakan recipient tersebut dan identity Mac
berpassphrase dapat mendekripsi hasil ke teks fixture yang sama (cmp lolos).
Waktu output Mac tidak tercantum. Ini belum pengujian dump PostgreSQL,
upload/readback bucket atau pemulihan layanan.

Target konfigurasi recipient job berikutnya:
`/etc/eth-release/backup-recipient.txt`, root:root 600, checksum recipient sama
dengan pembuktian Mac/VM. Persiapan operator harus menggunakan salinan root
yang checksum-nya diperiksa dan tidak menimpa target existing tanpa review.
Hasil pemasangan recipient belum tersedia; uploader/job belum memakai path ini.

**Pemasangan recipient diterima 14 Desember 15:45:17 WIB:** salinan persiapan
root `/root/eth-backup-recipient.jV5cuNEi/recipient.txt` checksum OK, tujuan
`/etc/eth-release/backup-recipient.txt` root:root 600, digest cocok recipient
yang diuji Mac/VM. Persiapan alat/kunci dan uji dummy lintas mesin selesai.
Job backup aktif tetap versi lokal per jam; belum membaca recipient ini.
Berikutnya [handoff revisi program backup](database-backup-offsite-handoff.md)
untuk kode/tes/runbook lokal, tanpa operasi VM/bucket atau upload database.

Pengguna menyampaikan jawaban pengelola bucket melalui chat: gunakan bucket
`cargoindo` yang sama, backup **setiap 6 jam**, simpan **7 hari**, dan wajib
terenkripsi. Ini menggantikan pilihan jadwal per jam dan usulan retensi remote
bertingkat pada rancangan awal. Pada jadwal normal ada sekitar 28 titik dalam
seminggu; jumlah 28 saja tidak membuktikan aturan umur 7 hari ketika job gagal.

Target paket berikutnya: enkripsi sebelum upload, objek privat pada prefix
backup khusus, verifikasi integritas hasil upload, lalu rotasi berdasarkan
kebijakan umur yang direview. Kunci dekripsi harus tersedia bagi pihak yang
berwenang di luar VM/bucket; pemegang saat ini pengguna sendiri, sedangkan
penyimpanan dan cara pemulihannya belum ditetapkan. Enkripsi melindungi isi;
izin objek/policy membatasi pengambilan
file. Jawaban pengelola bukan bukti teknis bahwa akses anonim sudah ditolak.

**Belum diterapkan:** source timer masih per jam dan policy lokal `keep_last=24`.
Bukti VM terakhir juga menunjukkan timer per jam aktif, dump lokal belum
dienkripsi, tanpa uploader. Penerapan 6 jam/7 hari, retensi lokal yang sesuai,
enkripsi dan upload perlu paket kode/tes serta penerimaan VM terpisah. Backup
pradeploy tidak ikut dihapus oleh retensi backup terjadwal. Jangan menghapus
salinan terakhir saat pengganti gagal; perilaku kedaluwarsa ketika job gagal
harus dijelaskan pada implementasi dan statusnya terlihat.

Refactor deployment kandidat `4ededa34e6bf44a024ebc15a47e5f418f7e7bb3d` tidak
memuat perubahan jadwal/enkripsi/upload ini. Bagian awal di bawah menyimpan
riwayat penyiapan paket lokal per jam; target lanjutan mengikuti keputusan baru.

**Bukti paket lokal per 14:36:31 WIB:** journal yang dikirim pengguna
menunjukkan empat job terjadwal sukses local-only pukul 11/12/13/14 WIB;
timer active/waiting, pemicu berikutnya 15 WIB. Ini menutup ketidakpastian
pemicu otomatis pertama pada checkpoint awal di bawah. Bukti dump/restore
production, retensi penuh dan off-VM tetap terpisah.

## Konteks rancangan awal dan paket lokal

**Rancangan awal 13 Desember; status diperbarui 14 Desember 2026.**
Disusun dari hasil inventaris read-only VM pada 13 Desember 2026.
Pengguna memilih backup per jam; rincian retensi, kunci pemulihan dan notifikasi
di bawah merupakan usulan yang perlu diselesaikan dalam paket implementasi.
Saat menyusun rancangan awal tidak membuat dump, mengunggah objek, menjalankan
restore atau mengubah VM. Pengujian fixture lokal pada tahap berikutnya
dicatat terpisah di bawah dan pada runbook lokal; bukan operasi production.

## Tahap lokal yang disiapkan — 14 Desember

Pengguna meminta menyiapkan backup lokal per jam sambil menunggu konfirmasi
pengelola bucket. [Paket dan runbook lokal](database-backup.md) sudah disiapkan
di repository: job, policy template, service/timer, installer tanpa aktivasi
dan tes fixture. **Pembaruan operasional sekitar 10:30 WIB:** operator sudah
memasang source `ca986495…`, membuat satu backup production manual dan
memverifikasi checksum/izin. Policy aktual keep_last=24; timer enabled sejak
10:19:30 WIB, tetapi pemicu otomatis pertama 11:00 WIB belum dibuktikan.
Lihat [bukti bertahap](../audit/README.md). Tes dengan data dummy dan
archive list bukan bukti restore backup production.

Antrean lokal kini disiapkan: launcher menunggu global lock hingga 600 detik;
backup yang bentrok mencoba lagi setelah sekitar 5 dan 10 menit, tanpa
menjalankan proses lain atau menandai sukses palsu. Lihat [perilaku lock dan
status](database-backup.md#lock-dan-dampak-operasional) serta [pembaruan enam
launcher](release-flow.md#pembaruan-enam-launcher-oleh-operator). Pemasangan dan
penerimaan systemd di VM tetap tahap tersendiri.

**Bucket tertunda:** output pengguna pada 14 Desember 2026 pukul 08:46:24 WIB
menunjukkan `HeadBucket=200`, `GetBucketAcl=403 AccessDenied` dan
`GetBucketPolicy=403 AccessDenied` untuk `cargoindo`, endpoint
`sgp1.digitaloceanspaces.com`. Itu tidak membuktikan kemampuan upload privat
atau bahwa objek akan tertutup dari akses publik. Menunggu konfirmasi
pengelola dan, pada tahap terpisah, pembuktian memakai objek dummy. Tidak ada
upload database/objek uji atau perubahan bucket saat pemeriksaan ini.

Desain enkripsi/off-VM di bawah adalah tahap lanjutan; belum diimplementasikan
dalam paket lokal dan bukan prasyarat yang diasumsikan sudah tersedia.

## Tujuan dan cakupan awal

- Production lebih dahulu, database `eth_apps_production`. Pengguna menyatakan
  pemakaian sekarang konten, tarif dan kurs estimasi, belum transaksi uang/impor
  nyata. Kebutuhan pemulihan dievaluasi ulang sebelum transaksi nyata aktif.
- Target lanjutan satu titik setiap enam jam ketika jadwal dan upload berhasil;
  bukan jaminan bila job gagal, VM mati atau koneksi/storage bermasalah.
- Jadwal melalui systemd timer di VM, independen dari merge/GitHub Actions.
  Backup sebelum migration production yang sudah ada tetap dipertahankan.
- Dump PostgreSQL format custom, memakai client yang sesuai versi server.
  Gunakan backup logis, bukan menyalin volume PostgreSQL yang sedang aktif.
- Database dump tidak mencakup file gambar Spaces atau seluruh secret/config
  VM. Pemulihan role/config dan akses secret perlu runbook terpisah; opsi dump
  existing --no-owner/--no-privileges memerlukan penyiapan owner/izin tujuan.

## Alur yang diusulkan

```text
Timer tiap 6 jam → lock & cek kapasitas → pg_dump ke file sementara privat
  → cek exit/format/checksum → enkripsi → upload objek privat unik
  → verifikasi objek → catat sukses → rotasi sesuai kebijakan
```

1. Cegah backup bertumpuk dengan lock dan koordinasikan dengan deployment/
   migration production. Tetapkan timeout/retry yang jelas; jangan menganggap
   skip karena lock sama dengan backup sukses. Jangan menahan rilis tanpa batas.
2. Buat dump ke .partial, directory root 700 dan file root 600. Periksa exit
   code, ukuran nonzero dan daftar archive; baru tandai hasil dump lengkap.
   pg_restore --list bukan bukti restore seluruh data berhasil.
3. Enkripsi dengan tool standar teruji sebelum upload. Rancangan public-key
   memungkinkan VM menyimpan kunci enkripsi publik; kunci pemulihan privat
   dikelola pihak berwenang di luar VM dan harus tersedia saat disaster.
   Jangan hanya menyimpan kunci pemulihan bersama VM yang hendak dilindungi.
4. Upload file terenkripsi memakai nama timestamp/ID unik. Hindari menimpa
   satu objek latest sebagai satu-satunya salinan. Jangan memakai uploader
   gambar aplikasi yang menetapkan ACL public-read.
5. Verifikasi ukuran/integritas dari readback objek terenkripsi dengan SHA-256
   atau mekanisme checksum end-to-end yang terbukti didukung. Metadata checksum
   yang dikirim sendiri atau ETag tidak otomatis membuktikan SHA-256 isi objek.
   Catat status/durasi/ukuran/checksum/object key dan waktu backup, tanpa token,
   password, connection string atau isi data.
6. Rotasi hanya pada path/prefix yang dikelola job ini, setelah titik baru
   berhasil diverifikasi pada penyimpanan terkait. Kegagalan tidak menghapus
   salinan terakhir yang berhasil. Batasi kapasitas spool/retry dan periksa
   free space agar upload gagal berkepanjangan tidak memenuhi disk VM.

## Penyimpanan dan retensi target

| Bagian | Rancangan |
| --- | --- |
| Lokal | Directory existing /var/backups/eth-cms/production/scheduled/; masih 24 titik per jam, penyesuaian retensi lokal masuk paket berikutnya |
| Off-VM | Bucket cargoindo yang sama, prefix khusus misalnya backups/postgres/production/, objek privat dan terenkripsi sebelum upload |
| Jadwal/retensi target | Setiap 6 jam, umur simpan 7 hari sesuai keputusan pengguna; belum diterapkan, bukan retensi harian/mingguan bertingkat |
| Backup lama/pradeploy | Jangan dihapus otomatis oleh pemasangan job baru; pertahankan referensi manifest rilis dan pisahkan kebijakan retensinya |
| Secret | Config sensitif root 600 di luar Git; key backup khusus dengan hak minimum bila tersedia |
| Status | Metadata sukses lokal yang terlindungi; keberhasilan lokal dan remote dibedakan |
| Kegagalan | Job exit gagal, status tercatat, notifikasi ke tujuan yang ditentukan; pemantauan umur backup remote diperlukan juga saat VM mati |

Jadwal 6 jam dan retensi 7 hari sudah dipilih, tetapi belum terpasang.
Jangan menerjemahkan permintaan tidak menumpuk menjadi menghapus seluruh titik
pemulihan lama setiap jam. Rotasi tidak boleh menyasar media, backup pradeploy
existing atau objek di luar prefix allowlist. Batas spool/minimum disk perlu
disesuaikan ukuran dump dan ruang yang diperlukan build/deployment.

## Gate privasi bucket sebelum data nyata diunggah

Bucket media yang sama boleh dievaluasi jika policy dan key benar-benar
mendukung objek backup privat. Prefix backups/ hanya pengelompokan nama,
bukan pembatas keamanan. Permission objek, bucket policy, akses anonim origin/
CDN dan kemampuan list/read/write/delete key perlu dinilai; kemampuan upload
gambar tidak membuktikan kemampuan backup privat.

Mulai dengan metadata/policy read-only bila akses memungkinkan. Jika perlu
probe tulis, gunakan objek dummy nonsensitif pada scope terpisah setelah paket
tersebut direview; belum dilakukan sekarang. AccessDenied pada pembacaan policy
bukan bukti policy privat. Jika bukti tidak cukup atau policy membuat backup
terbuka, gunakan bucket/akses backup yang disediakan pengelola berwenang.
Enkripsi tidak dipakai sebagai alasan sengaja mempublikasikan objek backup.

## Paket implementasi dan bukti penerimaan

Siapkan di repository: script backup, policy template tanpa secret, service/
timer, installer yang terkontrol, status kegagalan, tes dan runbook pemulihan.
Timer belum di-enable dan script belum dipanggil workflow saat baru ditambahkan.
Jangan mengubah kontrak launcher/payload rilis untuk menyisipkan dependensi
root yang tidak ikut dipatok SHA tanpa review desain tersendiri.

Verifikasi awal menggunakan data dummy/fixture, bukan layanan/data production:

- Dump/restore PostgreSQL 17 pada container/database uji terisolasi; gunakan
  [test yang sudah ada](../../deploy/tests/test-postgres-backup.sh) sebagai referensi.
  Keberadaan script tersebut bukan bukti telah dijalankan pada VM/backup nyata.
- Tes kegagalan dump/enkripsi/upload/readback, lock, ruang kurang, .partial,
  metadata status serta retensi yang tidak keluar dari allowlist.
- Tes bahwa media, backup pradeploy dan salinan terakhir tidak terhapus; tidak
  ada credential/data muncul pada log/error. Gunakan fake storage atau objek
  dummy untuk tes provider, tanpa kuota RMB atau koneksi aplikasi production.
- Buktikan private access dan verifikasi encrypted artifact sebelum upload
  dump production pertama. Penyiapan kunci pemulihan/tujuan notifikasi adalah
  bagian penerimaan, bukan asumsi tersedia.

Aktivasi VM adalah tahap operasional setelah paket/diff/hasil tes direview.
Uji restore pertama dari backup nyata dilakukan pada target uji yang disetujui,
tanpa mount volume production, tanpa port publik dan tanpa memulai API/provider.
Uji itu menyalin data sehingga scope penanganannya harus jelas; jangan membaca
atau menampilkan isi record pelanggan dalam laporan. Catat bukti keberhasilan
restore dan waktu pemulihan; jadwalkan pengulangan berkala, usulan bulanan,
dengan pemegang kunci/lingkungan yang berwenang.

Sebelum transfer/impor nyata membesar, nilai ulang RPO/RTO, durasi dump/restore
dan kebutuhan strategi pemulihan lebih rapat. Jadwal enam jam ini tidak
otomatis memenuhi kebutuhan sistem transaksi di masa depan.

## Sumber

- Snapshot inventaris VM 13 Desember 2026: dump production terbaru yang
  diperlihatkan berumur sekitar 70 jam; lokasi dump dan database ada pada
  filesystem yang sama; restore/off-VM belum terbukti pada saat itu.
- [Helper production](../../deploy/release/deploy-stack.sh): pg_dump custom sebelum
  migration, file .partial, pg_restore --list, rename dan mode 600.
- [Uploader gambar](../../apps/api/src/articles/article-object-storage.ts): ACL
  public-read; jalur ini tidak digunakan untuk backup database.
- [PostgreSQL 17 SQL dump](https://www.postgresql.org/docs/17/backup-dump.html)
  dan [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html): dump
  konsisten dan pemulihan archive. Dump online tetap dapat berinteraksi dengan
  lock DDL; jangan menjanjikan dampak nol untuk seluruh workload.
- [Spaces file permissions](https://docs.digitalocean.com/products/spaces/how-to/set-file-permissions/):
  objek publik/privat berbeda; kondisi bucket aktual tetap perlu diverifikasi.
