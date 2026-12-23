# Audit ETH Cargo sambil belajar

## Penutupan scope — 19 Desember 2026

**Penerimaan production dan bukti operasional dalam scope selesai.** Main
`5dbfcc7…` dan staging `e92da23…` memiliki tree identik. Output operator
mengonfirmasi health aplikasi/database, image ID API/CMS/CRM sama antarscope,
metadata recovery accepted ketiga komponen dan ledger migration 16/0.
Journal maintenance 03:15 WIB selesai sukses dan menghapus empat image expired.
Backup setelah rilis pukul 12 WIB sukses lokal/remote dan Healthchecks ACK.

[Laporan akhir](closure-2026-12-19.md) mencatat identitas lengkap, sumber bukti,
batas uji dan backlog. Rollback live, expiry backup tujuh hari dan pemulihan
PG17/aplikasi penuh belum terbukti; akses/aturan rilis serta monitoring aplikasi
tetap ditunda sesuai keputusan pengguna. Bagian keputusan dan checkpoint di
bawah adalah riwayat, bukan status bahwa penerimaan production masih menunggu.

## Scope aktif dan backlog — keputusan 18 Desember 2026

Pengguna menetapkan fokus dev/revisi atasan terlebih dahulu. Urutan berikut
menjadi batas penyelesaian audit ini; tidak menambah audit akses/monitoring
sebagai syarat baru sebelum rilis atau laporan akhir.

1. Pengguna mengerjakan revisi di dev, lalu PR ke staging, CI dan uji revisi.
   Pendamping tidak mengubah pekerjaan revisi lokal pengguna tanpa permintaan.
2. **Penerimaan production:** review seluruh diff staging → main; pastikan
   revisi yang ikut sudah disetujui, backup dan baseline rollback tersedia,
   serta kompatibilitas migration bila schema/data berubah. Setelah pengguna
   merge, periksa rilis, identitas artifact, health, hasil migration dan state
   recovery production. Flag recovery global sudah aktif; helper production
   baru akan membacanya. Jalur sukses staging bukan bukti rollback gagal/live
   production; tidak memicu kegagalan sengaja sebagai efek samping penerimaan.
3. **Penutupan bukti operasional:** konfirmasi bukti backup/Healthchecks dan
   timer storage versi baru yang tersedia. Untuk bukti yang jadwal/umur
   retensinya belum tercapai atau tidak tersedia, catat batas dan tindak lanjut
   secara eksplisit; jangan menyatakan berhasil atau memperpanjang audit tanpa batas.
4. **Laporan akhir:** rangkum hasil, perubahan, verifikasi, batas dan backlog.
   Penutupan berlaku pada scope ini, bukan sertifikasi keamanan menyeluruh.

| Backlog yang dikeluarkan dari scope aktif | Status saat ditunda |
| --- | --- |
| Audit lanjutan akses VM/SSH dan aturan rilis GitHub, termasuk required checks/approval | Ditunda atas permintaan pengguna; pemeriksaan dasar sebelumnya tetap menjadi bukti historis, konfigurasi tidak diubah pada keputusan scope ini |
| Monitoring aplikasi dari luar VM dan notifikasi gangguan akses | Baru inventaris systemd, Docker dan nama file cron; operator mengonfirmasi belum ada layanan selain Healthchecks backup. Belum memilih layanan, memasang, atau mengaktifkan monitoring aplikasi |

Pembatasan RAM juga tetap ditunda sesuai keputusan sebelumnya. Dengan scope
ini development/rilis boleh dilanjutkan melalui review, CI dan penerimaan
staging/production. Kelayakan rilis dinilai dari perubahan dan bukti aktual;
backlog yang ditunda tidak dianggap sudah ditangani. Sementara monitoring
aplikasi belum ada, gangguan akses masih perlu diketahui lewat pemeriksaan
manual/laporan pengguna; heartbeat backup bukan bukti semua aplikasi tersedia.

## Riwayat pemeriksaan

**Audit retensi image — 18 Desember, read-only:** source planner dan dry-run VM
09:49 WIB menunjukkan perlindungan manifest CRM meluas ke seluruh family dengan
SHA sama. 49 dari 62 baris KEEP memiliki alasan CRM source (40 non-CRM), 16
hanya memiliki alasan CRM. Simulasi metadata sintetis dua scope menaikkan KEEP
28 → 34 → 40 tanpa perubahan inventaris, policy atau pemanggilan apply.
keep_previous=2 bukan batas dua image lama karena perlindungan digabung.
Rekomendasi: scope retensi per komponen, pisahkan source/worktree dari artifact,
pertahankan referensi rollback aktif, lalu perkecil migration image sebagai
paket terpisah. Tidak menghapus atau mengubah policy/kode/VM.
[Temuan, reproduksi dan rekomendasi](storage-retention-review-2026-12-18.md).

**Recovery aktif dan jalur sukses staging diterima — 18 Desember:** source
perbaikan 74fc132… masuk staging fcdb3b5…. Setelah preflight dan round-trip
snapshot tiga komponen, operator membuat flag global lalu rerun rilis staging.
Ketiga pointer `accepted`, journal swap tidak ada, container staging healthy
pada 10:22:52 WIB, dan smoke browser operator tidak menunjukkan masalah.
Production masih helper b9f6d8a… tanpa recovery pada snapshot terakhir; promosi
helper baru akan membaca flag global yang sudah aktif. Pengujian kegagalan/
replay VM belum dilakukan. Riwayat checkpoint sebelum aktivasi tetap di bawah.
Lihat [bukti](configuration-recovery-review-2026-12-17.md) dan
[kontrak operator](../deployment/configuration-recovery-plan.md#perilaku-otomatis-dan-tindak-lanjut-operator).

**Paket recovery masuk staging — 17 Desember 21:23 WIB:** PR #98 merged
sebagai `1aa9edf…`; rilis staging 50072472236 success termasuk storage step.
Belum bukti recovery aktif atau rollback nyata; flag VM dan pembaca storage
terpasang masih perlu dicek read-only sebelum aktivasi. [Bukti GitHub](configuration-recovery-review-2026-12-17.md#rilis-staging-sebelum-aktivasi--17-desember-2123-wib).

**Review ulang recovery — 17 Desember sekitar 20:58 WIB:** dua temuan metadata
predecessor dan cakupan sukses ditutup pada source/fixture. Pendamping mengulang
35 pemeriksaan recovery dan 37 tes storage, semuanya lulus. Recovery default
off; siap penyiapan commit terpisah, belum aktivasi VM. Sebelum aktif, pembaca
storage terpasang wajib mendukung predecessor SHA penuh. [Bukti dan prasyarat](configuration-recovery-review-2026-12-17.md#review-ulang--17-desember-sekitar-2058-wib).

**Review recovery lokal — 17 Desember sekitar 15:48 WIB:** pendamping mengulang
31 pemeriksaan recovery, seluruhnya lulus. Tambahan observasi fixture membuktikan
metadata predecessor CMS/API dan CRM kosong ketika recovery aktif meskipun
baseline ada; tes recovery-on sukses lengkap belum tersedia. Perlu revisi
metadata/coverage sebelum commit atau aktivasi. Satu error backup opt-in agent
berasal dari guard disk lokal <20 GiB, tidak disembunyikan atau diubah policynya.
[Temuan, reproduksi dan tindak lanjut](configuration-recovery-review-2026-12-17.md).

**Rancangan pemulihan konfigurasi — 17 Desember:** pengguna meminta pencatatan
kontrak dan handoff implementasi/tes lokal. Snapshot harus cocok dengan runtime,
bukan sekadar salinan /etc yang mungkin sudah diedit. Recovery per komponen
default off, tidak restore DB atau menimpa env operator; perubahan credential
dipisahkan dari pemulihan otomatis. Tidak mengubah kode/CI/VM atau membuat
flag aktivasi. [Kontrak dan matriks tes agent](../deployment/configuration-recovery-plan.md).

**Penutupan pemeriksaan dasar production — 17 Desember 11:22:59 WIB:**
4/4 marker sukses menunjuk main `d800533…`. Bukti operator sudah mencocokkan
image runtime, artifact staging API/CMS/CRM, manifest CMS/API, backup lokal
pramigration, image API/CMS sebelumnya, migration selesai dan bundle 7/7.
Pemeriksaan dasar identitas rilis selesai; bukan uji seluruh fungsi, keamanan
atau rollback nyata. Pembahasan berikutnya fokus batas rollback image/DB dan
konfigurasi sebelum mengusulkan perubahan. [Rangkuman dan batas bukti](deployment-rollback-review-2026-12-17.md#penutupan-pemeriksaan-dasar-rilis--17-desember-112259-wib).

**Audit gagal/rollback — 17 Desember sekitar 10:12 WIB:** PR #94 merged ke
main `d800533…`. Workflow production 49965088181 completed/success, termasuk
release stack dan maintenance; delapan file source exact SHA cocok dengan
lokal yang diperiksa. Belum ada inspect runtime VM. Rollback per komponen,
tidak atomik seluruh stack; migration tetap, Compose/env lama tidak dipulihkan
utuh. Predeploy dump lokal berbeda dari backup rutin terenkripsi. Tidak
menjalankan kegagalan/deploy/test atau mengubah kode. [Bukti, dampak dan prioritas](deployment-rollback-review-2026-12-17.md).

**CMS diterima di GitHub / persiapan rilis — 17 Desember 10:02 WIB:** PR #93
merged sebagai `c3d32e5…`; Check CMS, Check Web dan rilis staging success.
Check selesai sebelum merge ini. PR juga membawa perubahan menyembunyikan
badge reCAPTCHA, bukan CI CMS saja. [Bukti CI CMS](cms-ci-review-2026-12-17.md#penerimaan-github--diperiksa-17-desember-1002-wib).

Pengguna ingin mempromosikan perubahan badge ke main. GET GitHub compare
`9b0b23a…...c3d32e5…` menunjukkan 9 commit staging-only / 23 changed files,
termasuk CI web/API/CMS, dokumentasi dan source monitoring backup. Tidak ada
file migration pada daftar tersebut. Branch diverged (41 commit main-only,
kebanyakan riwayat merge); ini bukan bukti 41 fitur berbeda atau file akan
ditimpa. Review hasil merge PR tetap diperlukan. Source backup yang ikut
merge tidak otomatis memasang ulang paket systemd di VM.

Commit badge `36a457f…` hanya menambah `.grecaptcha-badge { visibility: hidden; }`
di Home. Pencarian source app/shared UI belum menemukan branding pengganti.
[FAQ resmi Google](https://developers.google.com/recaptcha/docs/faq)
mengizinkan penyembunyian dengan branding reCAPTCHA yang tetap terlihat di
alur pengguna. Rekomendasi: lengkapi pemberitahuan tersebut atau pertahankan
badge, verifikasi pencarian produk di staging, lalu review PR staging → main
dan tunggu check terkait hijau sebelum merge. Audit menyeluruh tidak harus
selesai dahulu. Merge main memicu workflow production. Belum membuat PR,
merge, deploy atau mengubah kode pada pemeriksaan kesiapan ini.

**Review CI CMS — 17 Desember 09:16 WIB:** kandidat tiga file diterima lokal.
Pendamping mengulang frozen install offline, typecheck, build dan HTTP:
30 pass, 0 fail, 1 skip browser existing. Actionlint 1.7.12 lulus dan fixture
selesai tanpa proses tersisa pada salinan review. Belum ada run GitHub,
commit/push/deploy dari review. [Bukti dan batasnya](cms-ci-review-2026-12-17.md).

**Inventaris CMS — 17 Desember 08:56 WIB:** typecheck, build dan empat script
tes tersedia; tes HTTP panduan impor belum memiliki script package. Belum ada
workflow PR CMS pada source lokal dan daftar workflow staging GitHub yang
diperiksa. Tahap awal disarankan typecheck → build → lima suite HTTP fake,
tanpa PostgreSQL; browser dan integrasi DB dipisahkan serta skip dilaporkan.
Tidak menjalankan tes/build atau mengubah kode. [Peta source dan rencana](ci-checks-2026-12-14.md#pemeriksaan-ulang-cms--17-desember-2026-0856-wib).

**CI API diterima di GitHub — diperiksa 17 Desember 08:52 WIB:** PR #92
head `0dc45ab…` merged ke staging sebagai `8de816d…`, tepat 1 commit/3 file.
Check API pada ubuntu-latest lulus seluruh langkah termasuk PostgreSQL,
migration, tes dan build. Rilis staging dan storage step juga success.
Namun merge 16 Desember 17:21:34 WIB mendahului akhir job CI 17:22:50 WIB;
run ini tidak ditunggu sebelum merge. Rules/bypass dan runtime VM belum
diverifikasi. [Bukti GitHub dan dampaknya](api-ci-review-2026-12-16.md#penerimaan-github--diperiksa-17-desember-2026-0852-wib).

**Review CI API — 16 Desember 17:12 WIB:** tiga file kandidat diterima pada
scope source/lokal. Pengulangan pendamping memakai PostgreSQL 17 disposable:
16 migration, lint, full typecheck, 236 tes dan build lulus. Guard port dan
dotenv juga diuji; container fixture sudah dihapus, postgres-local tetap
sama. Belum ada run GitHub atau aturan merge yang dibuktikan. Tidak ada
commit/push/deploy dari review. [Bukti review dan batasnya](api-ci-review-2026-12-16.md).

**Inventaris CI API — 16 Desember 16:49:15 WIB:** belum ada workflow PR API.
Lint, schema validate/generate, full typecheck, 2 spec dan 12 suite HTTP serta
build tersedia. Suite DB menulis data sintetis dan beberapa mengubah seluruh
tabel/singleton fitur: rancang PostgreSQL 17 disposable pada runner GitHub,
bukan database existing VM/Mac. Config env override dan serialisasi suite
perlu dipertahankan saat implementasi. [Peta source dan batas inventaris](ci-checks-2026-12-14.md#pemeriksaan-ulang-api--16-desember-2026-164915-wib).

**CI web diterima di GitHub — 16 Desember 16:47:25 WIB:** PR #91 dengan head
`edcd981…` memiliki run Check Web sukses pada ubuntu-latest; install/prepare,
typecheck, tes logika dan build semuanya sukses. PR sudah merged 16:37:18 WIB
ke staging sebagai `5e66c44…`, dan rilis staging beserta maintenance sukses.
Scope PR 3 commit/16 file, termasuk monitoring dan dokumentasi Ducking, bukan
hanya tiga file CI. Required checks dan runtime VM sesudah merge belum
diperiksa ulang. [Bukti API dan link run](web-ci-review-2026-12-16.md#penerimaan-github--diperiksa-16-desember-164725-wib).

**Review CI web tahap pertama — 16 Desember:** tiga file kandidat diterima
pada scope source/lokal. Pendamping mengulang frozen install offline,
typecheck, 26 tes logika dan build dalam salinan tanpa env; seluruhnya lulus.
Actionlint dan SHA action juga cocok. Workflow masih untracked, belum run
GitHub atau required check. [Bukti review dan batasnya](web-ci-review-2026-12-16.md).

**Audit CI web dilanjutkan 16 Desember 11:55:34 WIB:** source lokal HEAD
`97d0f271…` masih belum memiliki PR check khusus web. Typecheck dan 14 script
tes web tersedia, sedangkan workflow release membangun/merilis setelah merge
tanpa memanggil suite tes web secara eksplisit. [Peta pemeriksaan ulang](ci-checks-2026-12-14.md#pemeriksaan-ulang-web--16-desember-2026-115534-wib).
Ini pembacaan source, bukan bukti run GitHub terbaru atau aturan merge efektif.

Screenshot dashboard Healthchecks yang dikirim operator setelah heartbeat
manual menunjukkan Check backup Up/hijau dan last ping sekitar satu menit,
jadwal Cron serta grace 45 menit sesuai. Waktu screenshot tidak tercantum;
ini melengkapi ACK manual, belum bukti heartbeat terjadwal pukul 12 WIB atau
alarm failure/missing-ping. URL rahasia yang terlihat tidak disalin ke dokumen.

**Monitoring aktif — 16 Desember 11:26:17 WIB:** satu backup nyata selesai
lokal+remote dan pengirim memperoleh ACKNOWLEDGED. Event pada Check dashboard,
heartbeat terjadwal dan alarm gagal/terlewat belum diterima pada checkpoint ini.

### Pengembalian timer, aktivasi dan heartbeat pertama

Setelah uji paket dengan monitoring off, operator mengaktifkan kembali timer;
output enabled/active/waiting, next 16 Desember 05:00 UTC (12:00 WIB),
LastTrigger 15 Desember 23:00:24 UTC. Jam pemeriksaan timer tidak tercantum.
Aktivasi **16 Desember 11:25:08 WIB** memperlihatkan HEALTHCHECKS_CONFIG_OK
dan HEALTHCHECKS_ENABLED, flag `/etc/eth-release/backup-healthchecks-enabled`
root:root 600. Command memvalidasi config UUID lewat modul terpasang dan
membuat flag exclusive di bawah mutex, tanpa mengirim ping pada aktivasi.

Job manual berikutnya mulai **11:26:15 WIB**; journal operator sejak
04:26:10 UTC menunjukkan local success **11:26:16**, remote success
**11:26:17**, keduanya ID `age-v1-20261216T042615699510Z-d870c285599b`,
271736 byte. Sesudah remote success, pada **11:26:17** tercatat
`[eth-backup-monitor] event=success outcome=sent reason=ACKNOWLEDGED`.
Pemeriksaan **11:26:27**: MainPID 0, Result success, ExecMainStatus 0,
inactive/dead. Ini bukti backup nyata diikuti ACK HTTP provider; dashboard
Check yang dituju, heartbeat terjadwal dan alarm failure/missing-ping masih
perlu diterima. Tidak ada token/URL rahasia ditampilkan. Snapshot dan
langkah pemasangan sebelumnya dicatat di bawah sebagai riwayat.

## Pemasangan monitoring — bukti operator 16 Desember 2026

Commit paket `7fbe665d4803dfadfea09e2a7a2a11c1c67e30b9` diambil ke repo
VM oleh operator; checksum installer dilaporkan cocok dengan review. Installer
disiapkan root 600 di `/root/eth-backup-monitoring.lIv6PAlP/backup.sh`.
Timer dinonaktifkan **11:19:28 WIB**, service inactive/MainPID 0. Switch remote
dipindahkan privat **11:20:05 WIB** di bawah mutex backup. Paket dipasang
**11:20:45 WIB**, snapshot `21eaa5394dbb4779a00ce96c58bc9282` pada
`/var/lib/eth-backup-install/`.

Verifikasi **11:21:26 WIB** menunjukkan lima checksum program/unit cocok
dengan source review, root:root 644, timeout 35min 20s, NeedDaemonReload=no,
timer disabled dan service inactive. Switch remote dikembalikan **11:22:14
WIB**, root:root 600; flag monitoring masih tidak ada. Job manual mulai
**11:22:56 WIB** menghasilkan local success 11:22:57 dan remote success
11:22:58, ID `age-v1-20261216T042256904788Z-92da5b371299`, 271736 byte.
Pemeriksaan **11:23:46 WIB**: MainPID 0, inactive/dead, Result success,
ExecMainStatus 0. Sumber: output operator installer, sha256sum/stat,
systemctl show dan journal unit sejak 04:22:50 UTC.

Ini bukti paket backup baru berfungsi sebelum monitoring diaktifkan; belum
heartbeat nyata. Pada checkpoint ini timer masih disabled, perlu dikembalikan
enabled/active, kemudian aktivasi monitoring dan penerimaan heartbeat dilakukan
terpisah. Tidak ada nilai URL/credential/key yang ditampilkan. Review source
tetap dibedakan dari hasil runtime dan bukti alert failure/missing-ping.

**Review monitoring lokal 16 Desember, 11:07:46 WIB:** implementasi diterima
pada scope source/fixture, 51 tes backup diulang pendamping dan lulus tanpa
skip. Tidak ditemukan temuan yang menghalangi penyiapan paket. Belum commit,
push, instalasi VM atau aktivasi. [Bukti review dan batasnya](backup-monitoring-review-2026-12-16.md).

## Persiapan monitoring eksternal — 16 Desember 2026

Menurut laporan operator, akun Healthchecks.io dan Check
`ETH Cargo — Backup Database Production` sudah dibuat. Jadwal Cron
`0 0,6,12,18 * * *`, timezone Asia/Jakarta; grace awal salah satuan 45 jam
kemudian diperbaiki operator menjadi 45 menit. Email pada Check sudah ON dan
email dari tombol Test! diterima. Ini membuktikan jalur notifikasi percobaan,
belum heartbeat dari backup VM atau alarm jadwal yang terlewat.

Source backup yang diperiksa belum memiliki pengiriman heartbeat. Ping URL
harus disimpan privat dan tidak dikirim ke chat/Git/log; menyiapkan penerima
dan jadwal belum mengaktifkan monitoring backup secara menyeluruh. Integrasi
VM dan pengujian sukses/gagal/terlewat masih terpisah.

Pada **16 Desember 10:50:23 WIB (03:50:23 UTC)**, operator memperlihatkan
HEALTHCHECKS_CONFIG_SAVED, url_format UUID, root:root 600 pada
`/etc/eth-release/backup-healthchecks.json`. Schema satu-field `ping_url`.
Nilai tidak dikirim ke chat/dokumen. Percobaan sebelumnya gagal sebelum
pembuatan file akibat placeholder pada URL; operator menggantinya dengan
URL asli dan memperbarui entri Passwords. Konfigurasi tersimpan belum berarti
heartbeat terkirim. [Handoff implementasi monitoring](../deployment/database-backup-monitoring-handoff.md)
disiapkan untuk kode/fixture lokal dahulu, tanpa instalasi atau aktivasi VM.

**Pembaruan 15 Desember 12:10:25 WIB:** backup remote otomatis jadwal 12 WIB
berhasil setelah dua retry akibat DEPLOY_LOCK_BUSY. Bukti journal dijelaskan
di bawah. Restore dasar ke Mac PG18.4 dan cleanup latihan juga selesai.
Expiry nyata 7 hari, monitoring eksternal dan pemulihan PG17/aplikasi tetap terbuka.

**Checkpoint 15 Desember 09:47:04 WIB:** backup production terenkripsi aktif
lokal dan remote. Satu job nyata off-VM lolos authenticated readback/hash/
ownership serta anonymous origin/CDN=403. Jadwal 6 jam aktif; remote terjadwal
berikutnya (12 WIB) dan expiry nyata 7 hari belum dibuktikan.
Uji restore dasar setelah checkpoint ini sudah lolos, seperti dicatat di bawah.
Checkpoint lama di bawah menyimpan riwayat, bukan status terkini.

## Backup remote terjadwal dan retry lock — 15 Desember 2026

Sumber: output operator `sudo journalctl -u eth-postgres-backup.service
--since '2026-12-15 04:59:00 UTC' --until '2026-12-15 05:40:00 UTC'
--no-pager -o short-iso`. Waktu pengambilan output tidak tercantum;
timestamp event dipakai sebagai bukti waktu eksekusi.

| Event | Waktu WIB | Hasil |
| --- | --- | --- |
| Service mulai | 12:00:24 | Job dimulai pada jadwal 12 WIB |
| Retry pertama | 12:00:24 | DEPLOY_LOCK_BUSY, retry 1/2 dalam 300 detik |
| Retry kedua | 12:05:24 | DEPLOY_LOCK_BUSY, retry 2/2 dalam 300 detik |
| Backup lokal | 12:10:24 | local success, 261896 byte |
| Backup remote / unit selesai | 12:10:25 | remote success, deactivated/finished successfully |

Kedua success memakai ID `age-v1-20261215T050024364728Z-e5d3aa66ea14`.
Nama ID merekam awal job; dump terjadi setelah penantian lock, sehingga
jangan memakai timestamp ID sebagai waktu snapshot DB yang persis. Log
membuktikan retry lalu keberhasilan run ini; pemegang lock tidak diketahui
dari output ini saja. Tidak ada backup manual baru yang dijalankan untuk
memeriksa journal. Hash/ownership/privasi exact objek jadwal ini belum
diperiksa ulang secara independen. Expiry 7 hari nyata tetap belum terbukti.

## Uji restore dasar di Mac — 15 Desember 2026

Sumber: output operator authenticated GET, SCP/shasum, pipeline age dan
pg_restore serta query metadata read-only. Backup yang diuji:
`age-v1-20261215T024539625134Z-2aa0275e465f`, 261795 byte, SHA-256 ciphertext
`11f2468b084e3b39817405057917713ed6d4d0a8d00874bc17873c1ced9966ff`.
Objek diambil dari bucket memakai credential VM, diverifikasi, lalu disalin
ke Mac tanpa memindahkan credential bucket atau identity privat ke VM.

Context `orbstack`, container `postgres-local`, target `eth_restore_test`.
Server dan pg_restore lokal 18.4; sumber dump PostgreSQL 17. Target diperiksa
tanpa objek pg_class/fungsi non-sistem pada query awal. Operator mematikan
Expose ports to LAN dan melaporkan koneksi lokal tetap berfungsi; akses LAN
tidak diuji dari perangkat lain. Pipeline decrypt/archive-list lolos
**10:24:35 WIB**. Command restore single-transaction/no-owner/no-privileges
berjalan **10:26:40–10:26:45 WIB**, output RESTORE_COMMAND_OK.

Query metadata berikutnya (jam tidak tercantum) menghasilkan 21 tabel public,
16 baris migration, 0 baris dengan finished_at NULL dan rolled_back_at NULL,
serta migration terakhir secara nama `20261210140300_cargo_shipping_rates`.
Tidak ada isi pelanggan ditampilkan. Rantai bucket → dekripsi → restore →
metadata dasar lolos pada PostgreSQL 18.4. Kesetaraan seluruh record terhadap
snapshot sumber, penggunaan oleh aplikasi dan restore pada PG17 belum diuji.
Selang lima detik bukan RTO seluruh pemulihan.

Cleanup database selanjutnya disetujui pengguna secara eksplisit, hanya target
latihan. Koneksi pgAdmin idle diputus lewat Disconnect Database; query nama/OID
`eth_restore_test`/`80881` lalu menunjukkan 0 koneksi. Guard tepat
`80881:eth_restore_test:0` mendahului DROP DATABASE tanpa FORCE; operator
melaporkan DROP DATABASE. Query read-only EXISTS atas nama target menghasilkan
`f` (jam tidak tercantum). Database latihan sudah tidak ada. Tidak ada perintah
penghapusan container/volume atau database lain, tetapi kesehatan database
lain tidak diverifikasi ulang. Cleanup file Mac kemudian selesai: exact set
empat file (ciphertext dan tiga log), tipe/owner/mode/nlink/ukuran serta hash
ciphertext diperiksa, unlink nama persis dan rmdir folder latihan kosong.
Output operator MAC_RESTORE_FILES_REMOVED mengonfirmasi path
`restore.coG0Cbvp` tidak ada (jam tidak tercantum). Tidak ada penghapusan pada
identity/recipient atau backup rutin; unlink tidak membuktikan secure erase.
File unduhan terenkripsi latihan VM kemudian diinventaris sebagai satu file
reguler 0600, 261795 byte, dalam `eth-restore-download.rx38oqwk`. Command tanpa
sudo memeriksa owner/tipe/nlink/mode/ukuran, exact set nama dan SHA-256 sebelum
unlink satu file dan rmdir folder kosong. Output operator
VM_RESTORE_DOWNLOAD_REMOVED mencakup cek path tidak ada (jam tidak tercantum).
Cleanup latihan selesai; tidak ada target penghapusan pada backup rutin,
bucket, recipient atau identity. Ini bukan verifikasi ulang kesehatan layanan,
backup rutin atau keutuhan key, maupun bukti secure erase.
[Prosedur dan bukti rinci](../deployment/database-backup-offsite.md#uji-restore-di-mac--prosedur-dan-bukti-operator).

## Konfigurasi bucket — 15 Desember 2026

Pengguna melaporkan akses SSH lokal yang sempat bermasalah sudah kembali
berfungsi. Tidak ada perubahan password/konfigurasi SSH dari pekerjaan
pendamping; penyebab gangguan tidak diperiksa atau disimpulkan.

Pada **09:12:19 WIB** (02:12:19 UTC), output script persiapan credential
operator menunjukkan CREDENTIAL_CONFIG_OK, `/etc/eth-release/backup-spaces.json`
root:root 600 dan remote tetap nonaktif, tanpa upload. Script menyalin field
SPACES terpilih dari API production satu kali, memvalidasi bucket/region/
endpoint, membuat owner_id lokal dan menulis file exclusive. Nilai credential
tidak dikirim ke chat atau dokumentasi. Ini bukti persiapan config menurut
output script, belum autentikasi provider/probe privasi atau upload.
Langkah berikutnya verifikasi job otomatis format terenkripsi yang dijadwalkan
sejak sore kemarin, kemudian probe dummy dalam tahap terpisah. Tidak perlu
mengaktifkan switch remote untuk probe; main tetap ditahan.

### Job terenkripsi terjadwal — pemeriksaan 15 Desember, 09:13:35 WIB

Sumber output pengguna `systemctl show` timer/service dan journal unit sejak
14 Desember 10:59 UTC. Timer active/waiting, LastTriggerUSec=14 Desember
23:00:05 UTC (**15 Desember 06:00:05 WIB**), next 15 Desember 05:00 UTC
(**12:00 WIB**). Service inactive/dead, Result=success dan ExecMainStatus=0.

| Waktu log sukses WIB | Backup ID | Bytes |
| --- | --- | ---: |
| 14 Desember 18:00:20 | age-v1-20261214T110019943721Z-180a7793d470 | 251286 |
| 15 Desember 00:00:24 | age-v1-20261214T170024330855Z-fc319bca7ed3 | 251286 |
| 15 Desember 06:00:05 | age-v1-20261214T230005285018Z-08ef9b39473a | 251286 |

Ketiganya mencatat local success dan systemd Finished/Deactivated successfully.
Ini menutup bukti pemicu otomatis format baru; bukan pemeriksaan ulang hash/
permission tiap artifact atau uji restore. Artifact manual sebelumnya sudah
lolos verifikasi independen. Berikutnya probe private PUT/authenticated
readback/anonymous access atas satu dummy terenkripsi pada prefix backup,
tanpa dump database dan tanpa enable remote. Probe belum dijalankan pada
checkpoint ini; retensi umur 7 hari nyata juga belum terbukti.

### Probe Spaces nyata — 15 Desember, 09:16:22 WIB

Operator menjalankan exact installed entry `sudo /usr/bin/python3 -I
/usr/local/lib/eth-release/backup-v2/offsite.py --probe`. Output:
probe ID `age-v1-20261215T021622158039Z-ff4cefa4928d`, diikuti
`probe passed; activation remains separate`.

Menurut source reviewed yang checksum terpasangnya sudah cocok, keberhasilan
ini memerlukan private PUT dummy terenkripsi pada pola key backup production,
authenticated GET dengan ukuran/hash sesuai, ownership HEAD sesuai, anonymous
origin 403 dan CDN 403/404. Ini bukti probe entry melaporkan sukses terhadap
Spaces nyata; angka status persis dan metadata receipt belum diperlihatkan
operator. Tidak membuka PostgreSQL, tidak membuat backup DB baru dan tidak
menulis switch aktivasi. Objek dummy serta record cleanup masih ada;
receipt/permission/config binding akan diperiksa pada langkah berikutnya.
Hasil terbatas objek/jalur/waktu probe, bukan seluruh bucket, seluruh CDN/
custom domain atau jaminan akses masa depan. Retensi dan restore production
belum diterima. Jangan mengulang probe tanpa alasan karena membuat objek baru.

Pada **09:17:32 WIB**, script operator membaca receipt schema 2 root:root 600
(regular file), memvalidasi kind probe, exact ID/key serta readback_verified=true.
Hasil: checked_at_utc=2026-12-15T02:16:22.869835+00:00, origin=403, cdn=403,
PROBE_RECEIPT_OK dan switch remote tidak ada. Ini bukti tambahan receipt untuk
jalur origin/CDN bawaan; tidak memperlihatkan credential/binding secret.
Langkah berikutnya explicit delete-probe hanya objek dummy ID di atas,
mempertahankan receipt sebagai histori. Belum ada hasil penghapusan/aktivasi
atau backup database remote pada checkpoint ini.

Output operator berikutnya menunjukkan `probe deleted` untuk exact ID
`age-v1-20261215T021622158039Z-ff4cefa4928d`. Waktu tidak ikut dikirim.
Menurut source, perintah ini memerlukan record lokal dan HEAD ownership/kind/
hash yang sesuai, kemudian DELETE sukses; record cleanup dihapus dan receipt
tetap disimpan. Ini bukan konfirmasi purge seluruh object version bila
provider mengaktifkan versioning. Tidak menghapus media atau backup nyata.

Persiapan lokal dan probe representatif selesai. Remote masih off pada alur
yang dikerjakan; belum membuat switch. Pendamping meminta persetujuan
pengguna untuk mengaktifkan upload backup production dan menjalankan satu
job nyata pertama, karena batas sebelumnya belum mengizinkan upload database.
Jika disetujui, validasi ulang receipt terhadap config/recipient dan mutex,
buat switch root 600, lalu manual service dan readback/status remote.
Tidak perlu mempromosikan staging ke main atau memindahkan identity ke VM.

Pengguna kemudian menyetujui secara eksplisit aktivasi remote dan uji satu
backup nyata: "oke gas kita aktifin sekarang". Tidak meminta persetujuan ulang.
Langkah aktivasi disiapkan: cek hash core/offsite installed, ambil mutex backup,
validasi gate schema 2/binding terhadap credential dan recipient saat ini,
buat switch root 600 dengan exclusive/no-follow. Ini tidak memicu probe baru
atau menampilkan credential; hasil operator aktivasi belum tersedia. Job
manual nyata dan bukti upload/readback menyusul setelah switch terverifikasi.

### Remote diaktifkan — 15 Desember, 09:45:00 WIB

Output script operator: PROBE_BINDING_OK, REMOTE_ENABLED,
`/etc/eth-release/backup-remote-enabled` root:root 600. Script memeriksa hash
dua program terpasang terhadap kandidat 3234961…, mengambil mutex backup,
memvalidasi receipt schema 2/binding terhadap config/recipient saat ini dan
ID probe yang diterima, lalu membuat switch exclusive/no-follow dengan isi
enabled+LF dan fsync. Tidak mencetak credential atau memakai identity privat.

Ini bukti aktivasi switch, bukan upload backup database berhasil. Timer yang
sudah aktif kini dapat menjalankan mode remote. Satu job manual nyata akan
dijalankan sesuai persetujuan pengguna; hasil local/remote/readback/status
belum tersedia pada checkpoint ini. Retensi 7 hari nyata dan restore belum
teruji; probe hanya mewakili objek/jalur pada waktu pengujiannya.

### Backup database remote pertama — 15 Desember, 09:45 WIB

Operator memulai manual service pada **09:45:39 WIB**, MainPID=3318014,
activating/start. Pemeriksaan **09:45:54 WIB**: MainPID=0, inactive/dead,
Result=success, ExecMainStatus=0. Journal mencatat **09:45:40 WIB** local success
dan remote success, keduanya ID
`age-v1-20261215T024539625134Z-2aa0275e465f`, bytes=261795, diikuti
Deactivated successfully dan Finished.

Menurut source installed yang hash-nya divalidasi saat aktivasi, remote success
memerlukan authenticated GET seluruh ciphertext dengan ukuran/hash sesuai,
ownership metadata dan inventory/retensi remote selesai. Ini bukti job nyata
melaporkan sukses off-VM, bukan hanya marker enabled atau dummy probe.
Langkah berikutnya pemeriksaan read-only status point lokal/remote, ciphertext
readback/hash dan akses anonim exact objek backup DB; belum menjalankan ulang
job atau mengunduh plaintext/restore. Retensi penghapusan setelah umur 7 hari,
job remote terjadwal berikutnya dan restore DB nyata tetap belum dibuktikan.

Pada **09:47:04 WIB**, pemeriksaan read-only tambahan operator menghasilkan
REMOTE_BACKUP_CHECK_OK. Script memeriksa root/bundle mode 700, empat file
ciphertext/metadata/status root 600, local-status dan remote-status success
dengan last_success point sama, ukuran 261795, encrypted=true, hash ciphertext
lokal cocok metadata, recipient fingerprint cocok, gate binding valid,
authenticated GET ciphertext ukuran/hash cocok serta HEAD ownership kind
backup sesuai. SHA-256 ciphertext:
`11f2468b084e3b39817405057917713ed6d4d0a8d00874bc17873c1ced9966ff`.
Anonymous GET atas exact objek DB menghasilkan origin=403 dan CDN=403.
Tidak membuat backup kedua, tidak mendekripsi data, tidak menampilkan
credential atau mengakses isi tabel pelanggan pada langkah ini.

**Penerimaan awal upload database terenkripsi selesai pada scope yang diuji.**
Kalender 00/06/12/18 WIB aktif; retensi artifact terjadwal lokal/remote
dikonfigurasi umur 7 hari. Backup lama plaintext/pradeploy tidak ikut
dimigrasikan/dihapus installer. Remote terjadwal pertama setelah aktivasi,
expiry nyata 7 hari, restore dan monitoring eksternal belum dibuktikan.
Kontrol akses terbukti pada objek/jalur/waktu uji, bukan seluruh bucket/domain
atau perubahan policy masa depan. Perubahan catatan masih lokal; tidak ada
commit/push/deploy aplikasi oleh pendamping pada pencatatan ini.

### Posisi branch sebelum pembahasan production — 15 Desember, 09:27 WIB

Pengguna menanyakan apakah paket backup masih di dev, karena ingin menaikkan
perubahan staging ke production. API publik read-only `/branches/{dev,staging,main}`
dan `/compare/staging...dev`, `/compare/main...staging` pada 02:27:05 UTC:

| Branch | SHA |
| --- | --- |
| dev | 3234961b3b32d36a1acc2cd9194532010fc4e621 |
| staging | c78baaea8e6a387da5083fecf93d77fd6b49db22 |
| main | 81e59266688a8d787506d2a8ab05b634932d3b28 |

Paket enkripsi/remote backup 3234961 belum masuk staging/main. Refactor rilis
4ededa34 sudah masuk staging melalui PR #86. Diff main→staging masih sembilan
commit termasuk fitur tarif kargo, perubahan estimator kargo/RMB, UI artikel/
CMS, rename workflow, antrean/backup lama dan refactor v2. PR staging→main
membawa cakupan tersebut, bukan otomatis memilih satu fitur. Status diverged
adalah riwayat Git, bukan bukti perubahan ekstra tanpa melihat diff.

Job backup yang sudah diinstal operator dari 3234961 berjalan pada database
production di VM walaupun source Git-nya baru di dev. Workflow/helper rilis
kandidat staging tidak memasang ulang backup-v2 atau mengaktifkan remote;
merge aplikasi bukan pemasangan job backup. Aktivasi remote tetap menunggu
jawaban pengguna sebelumnya; pertanyaan tentang promosi bukan izin upload DB
atau merge main. Tidak ada PR/merge/deploy pada pemeriksaan ini.

## Persiapan pemasangan backup terenkripsi — 14 Desember 2026

Commit paket `3234961b3b32d36a1acc2cd9194532010fc4e621` dibuat pendamping di
dev atas permintaan pengguna: 18 file kode/tes/docs. Pemeriksaan isi commit
memastikan dependency installer tersedia, 226 target tautan lokal ditemukan
dan byte kode sama dengan yang direview/diuji. File lokal untracked
`deploy/release-launcher.sh` tidak disertakan dan tetap utuh; pemeriksaan
berikutnya membuktikan ia salinan launcher ca986495 dengan satu typo, bukan
dependency aktif (installer mengambil deploy/release/launcher.sh).

Pengguna melakukan push; `git ls-remote origin refs/heads/dev` oleh pendamping
mengonfirmasi SHA yang sama. Pengguna kemudian mengambil exact SHA ke VM.
Pada **16:38:01 WIB**, `git show --no-patch` dan checksum blob installer
di VM sesuai: `31830283b449e7525d3ad1f3c32d53162d407618d3ece377e28cbc319566d62f`.

Persiapan operator berikutnya menghasilkan
`/root/eth-backup-v2.rVcHMxRz/backup.sh`: checksum OK, bash -n lolos,
directory root:root 700 dan file root:root 600. Waktu persiapan file tidak
tercantum. Belum menjalankan installer, menonaktifkan timer, dump baru atau
upload. Langkah berikutnya preflight status timer/service, kapasitas dan
ketiadaan switch remote, lalu menjeda timer dalam tahap operator tersendiri.
Source kandidat tidak mengaktifkan upload; promosi main tetap ditahan.

### Instalasi operator — 14 Desember, 16:39–16:40 WIB

Pada **16:39:13 WIB**, output `systemctl show` pengguna: timer enabled dan
active/waiting, service inactive/dead Result=success. `df -h` menunjukkan
50G available, 48% terpakai pada root 98G; `df -i` 5260719 inode free.
Pemeriksaan keberadaan switch (termasuk symlink) menyatakan
`backup-remote-enabled` tidak ada. Tidak membaca credential atau data DB.

Pada **16:39:54 WIB**, operator `systemctl disable --now` timer: symlink
timers.target.wants dihapus, timer disabled/inactive/dead; service MainPID=0,
inactive/dead/static. Tidak memaksa penghentian service atau menghapus dump.

Pada **16:40:28 WIB**, checksum installer root diperiksa ulang dan OK, lalu
operator menjalankan installer dengan SHA `3234961…`. Output sukses:
snapshot `96d83a84f32342d8999b1a5cc9113ba0` pada
`/var/lib/eth-backup-install/`, paket terpasang, timer remains disabled.
Belum ada bukti dump terenkripsi production pertama, timer 6 jam aktif,
probe bucket atau upload. Berikutnya cocokkan checksum/owner/mode file,
policy yang dipertahankan dan unit efektif sebelum manual backup local-only.

Pada **16:41:18 WIB**, operator memeriksa empat checksum file terpasang dengan
`sha256sum --check --strict`: backup.py, offsite.py, service dan timer seluruhnya
OK terhadap blob kandidat. `stat` menunjukkan seluruhnya root:root 644.
`systemctl show`: service static/inactive/dead, TimeoutStartUSec=35min,
timer disabled/inactive/dead, NeedDaemonReload=no pada keduanya. Paket dan
unit terpasang sesuai source; belum bukti eksekusi job baru. Langkah berikutnya
memastikan remote switch tetap tidak ada lalu satu job manual local-only.

### Backup terenkripsi lokal pertama — 14 Desember, 16:41–16:42 WIB

Pada **16:41:54 WIB**, guard operator memeriksa lexists switch remote dan
mencetak REMOTE_OFF; `systemctl start --no-block` memulai service, MainPID
2534816 activating/start. Result awal bukan bukti selesai. Pada **16:42:15
WIB**, pemeriksaan ulang menunjukkan MainPID=0, inactive/dead, Result=success,
ExecMainStatus=0. Journal unit mulai 09:41:50 UTC mencatat local success pada
**16:41:55 WIB**, ID `age-v1-20261214T094155121954Z-4e2e292ef297`, bytes=251286,
diikuti Deactivated successfully dan Finished. Timer masih disabled sejak
langkah instalasi; belum diaktifkan kembali pada checkpoint ini.

Ini bukti systemd/job melaporkan sukses lokal, belum pemeriksaan independen
artifact checksum/permission/status remote. Langkah berikutnya memeriksa
metadata dan ciphertext di folder encrypted-v1 tanpa membaca plaintext
database. Belum ada probe/upload bucket atau uji restore backup nyata.

Pada **16:43:04 WIB**, script read-only operator memverifikasi directory
encrypted-v1 dan bundle root:root 700; ciphertext, metadata dan dua status
root:root 600, tanpa symlink pada path yang diperiksa. Bundle hanya berisi
database.dump.age dan backup.json. Header age valid, ukuran 251286, SHA-256
`b55edef7457746f54c498e4c33e7d3b564723a1612ab9a81f960083d1dca8691` cocok
metadata. encrypted=true, local outcome success/last_success sesuai point,
remote disabled dan switch remote tidak ada. Output CIPHERTEXT_CHECK_OK.
Validation tetap archive-list-only; tidak ada dekripsi/restore data nyata.
Penerimaan artifact manual lokal selesai, berikutnya aktivasi timer 6 jam;
retensi setelah 7 hari dan eksekusi terjadwal format baru belum dibuktikan.

Pada **16:43:36 WIB**, operator mengaktifkan timer dengan enable --now.
Symlink timers.target.wants dibuat. `systemctl show` mengonfirmasi enabled,
active/waiting dan TimersCalendar `*-*-* 00,06,12,18:00:00 Asia/Jakarta`;
next_elapse/NextElapseUSecRealtime=14 Desember 11:00 UTC (**18:00 WIB**).
LastTriggerUSec=09:00:20 UTC (16:00:20 WIB) masih riwayat pemicu sebelum
update, bukan bukti eksekusi otomatis format terenkripsi. Manual job sudah
lolos, job terjadwal format baru menunggu pembuktian setelah 18 WIB. Remote
belum diaktifkan; pemeriksaan curl dan persiapan credential/probe terpisah.

Pada **16:44:27 WIB**, output pengguna `/usr/bin/curl --version` dan stat:
curl 8.5.0, paket security patched `8.5.0-2ubuntu10.16`, HTTPS tersedia,
root:root 755. Memenuhi pemeriksaan versi/executable paket remote; belum uji
SigV4/TLS terhadap Spaces. Pengguna mengklarifikasi secara eksplisit: gunakan
key existing uploader media, bukan key baru khusus backup, bucket sama dan
prefix berbeda dengan enkripsi. Ini pilihan deployment, bukan bukti izin
key dibatasi ke prefix atau objek privat.

Persiapan berikutnya salinan credential satu kali dari field SPACES yang
sudah terpasang pada API production ke config job root 600, tanpa mencetak
nilainya atau membaca seluruh env. owner_id HMAC baru dibuat lokal. Job tetap
membaca config privatnya sendiri, bukan container API pada setiap jadwal.
Belum ada bukti config dibuat, probe atau upload; perubahan credential pada
API kelak tidak otomatis memperbarui config backup dan perlu penerimaan ulang.

**Review ulang backup 14 Desember sekitar 16:30 WIB:** P1 scope probe ditutup
pada lingkup source/fixture. Pendamping menjalankan 78 tes (semua lulus,
0 skipped) dan mengulang reproduksi lama: probe target public ditolak,
receipt tidak dibuat dan tidak ada traffic backup remote. Receipt schema 2,
ownership kind serta cleanup terkontrol diperiksa. Siap menyiapkan commit,
belum memasang/mengaktifkan; [bukti dan batas review ulang](backup-offsite-rereview-2026-12-14.md).
Job VM tetap backup lokal per jam, main tetap ditahan.

**Review backup off-VM 14 Desember sekitar 16:18 WIB:** pendamping menjalankan
ulang suite 73 tes, semuanya lulus tanpa skip. Reproduksi tambahan menunjukkan
gate dapat lolos saat subfolder probe private tetapi lokasi backup public
menurut fixture. Tidak menyatakan bucket pengguna terbuka. Desain probe dari
handoff awal juga perlu dikoreksi. Paket **perlu revisi, belum diterima untuk
VM**; rincian, bukti dan prompt revisi ada di
[review kandidat backup](backup-offsite-review-2026-12-14.md).
Tidak mengubah kode atau menjalankan operasi VM/bucket pada review ini.

## Checkpoint terbaru — commit v2 dan keputusan backup

Pada 14 Desember 2026, atas permintaan pengguna setelah agent pelaksana terkena
limit, pendamping menyelesaikan commit lokal
`4ededa34e6bf44a024ebc15a47e5f418f7e7bb3d` di `dev`. Isi 92 file meliputi
source v2, tes dan dokumentasi; tidak ada perubahan aplikasi. Pemeriksaan
packaging: 30 blob dependensi tersedia, marker exact `eth-release-v2\n`,
source utama/harness sama dengan byte reviewed, target 488 tautan lokal
tersedia, whitespace lulus, working tree bersih saat commit selesai. Suite
aplikasi/deployment tidak diulang karena kode tidak berubah sejak review ulang.
`git ls-remote --exit-code origin refs/heads/dev` kemudian menunjukkan SHA
yang sama di GitHub; pendamping tidak melakukan push. Pengguna mengirim output
fetch exact SHA berhasil di VM. Bootstrap berikutnya dicatat terpisah di bawah;
fetch sendiri bukan bukti pemasangan atau deployment.

Pengguna juga menyampaikan jawaban pengelola bucket: gunakan bucket yang sama,
backup setiap **6 jam**, retensi **7 hari**, dan terenkripsi. Dicatat sebagai
target paket berikutnya di [rancangan backup](../deployment/database-backup-plan.md).
Pembuktian privasi objek, pengelolaan kunci dekripsi, uploader/verifikasi dan
retensi belum diterapkan. Source/bukti VM terakhir tetap backup lokal per jam,
24 titik, tanpa enkripsi/upload; journal yang diperlihatkan pukul 14:36:31 WIB
kemudian membuktikan empat eksekusi terjadwal melaporkan sukses (rincian di
bawah). Perubahan lanjutan pendamping hanya Markdown dan belum di-commit;
operasi VM dilakukan pengguna dan dicatat terpisah. Checkpoint lama di bawah
dipertahankan sebagai riwayat, bukan status terbaru.

### Bootstrap launcher v2 oleh operator — 14 Desember, 13:52:20 WIB

Sumber bukti: output perintah VM yang dikirim pengguna, bukan akses SSH
pendamping. Pada 13:32:42 WIB, `git show --no-patch` membuktikan commit
`4ededa34e6bf44a024ebc15a47e5f418f7e7bb3d` tersedia di repository VM;
`git show <SHA>:deploy/install/release.sh | sha256sum` menghasilkan
`2301ed7d7e277771c2942f4d76a1bcfde000cdbf2cedabaacbe02a01ef7828d9`.
Installer disiapkan pada `/root/eth-release-v2.TGrgrgPl/release.sh`, root 600,
folder root 700, checksum dan `bash -n` lolos.

Pada 13:37:24 WIB, `ps` menampilkan Runner.Listener tanpa Runner.Worker,
backup/maintenance inactive dan `lslocks` tidak menampilkan lock ETH. Pengguna
kemudian menghentikan unit runner; output MainPID=0, inactive/dead. Waktu
penghentian tidak tercantum; runner masih dijeda pada checkpoint ini.

Pada 13:52:20 WIB, pengguna menjalankan installer reviewed dengan SHA kandidat:

- Snapshot: `/var/lib/eth-release/bootstrap-backups/20261214T065220Z-vlAHbn3P`.
- Delapan launcher di `/usr/local/sbin/` (enam legacy + staging/production
  stack) root:root 755, seluruhnya checksum
  `95f928b717133d7ab7936deb5e27a992a7748fc6d3094bb9bf99e91710723d01`.
- `/etc/sudoers.d/github-runner-deploy-eth-stack` root:root 440, checksum
  `620331818299bb4a6883ae9471c7a0e9aeeffcf9f7cb56d3671a5342e395f24b`;
  file kandidat lulus `visudo -cf` pada installer.
- Installer selesai dengan pesan sukses, tanpa menjalankan deployment aplikasi.

Pemeriksaan lanjutan operator pada **14:02:45 WIB**: `visudo -c` menyatakan
seluruh konfigurasi parsed OK. `sudo -l -U github-runner` menampilkan sembilan
izin NOPASSWD berpath tetap dan tanpa argumen: enam entry legacy, dua entry
stack, dan maintenance storage; tidak terlihat izin shell/perintah bebas pada
daftar tersebut. Pada **14:05:43 WIB**, operator menjalankan `systemctl start`
unit runner. Output `systemctl show`: MainPID=2410261, active/running, enabled.
Service runner sudah aktif kembali; status Online/koneksi GitHub belum
diverifikasi langsung dari GitHub. Rilis aplikasi v2 belum diterima.
Bootstrap ini tidak membuktikan aplikasi memakai artifact/source baru, tidak
memasang Compose tunnel baru dan tidak mengubah jadwal/enkripsi/upload backup.

### Kondisi awal dan cakupan PR staging — 14 Desember, 14:06–14:07 WIB

Output pengguna `date -Is`, `docker ps --format` dan `stat` pada **14:06:37 WIB**:

- Sebelas container terlihat berjalan. Delapan aplikasi dan dua PostgreSQL
  ditandai healthy; status Docker cloudflared tidak menampilkan healthcheck.
- Empat aplikasi staging bertag `812117bdeb5f`; production web bertag
  `81e59266688a`, production API/CMS/CRM bertag `c3f3e4af1adc`.
  Ini tag yang diamati, bukan pembuktian ulang label SHA atau image ID.
- Kedua `/etc/eth-crm/{staging,production}/ready` root:root 644 dan
  `/usr/local/sbin/maintain-eth-storage` root:root 755. Keberadaan/mode bukan
  bukti perilaku runtime helper baru atau sukses cleanup berikutnya.

Pemeriksaan GitHub API publik read-only pada **14:07:21 WIB**:
`GET /repos/ETH-APPS/eth-web/compare/staging...dev` menunjukkan base staging
`812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9`, head dev `4ededa34…`, tiga commit
yang akan ditambahkan: rename workflow `eb56d05…`, backup/antrean `ca986495…`,
refactor v2 `4ededa34…`. Status diverged (ahead 3, behind 45), merge base
`5c908a6542f0240623bc7b9fd81a3343cb63f3b0`.

`git rev-parse <staging>^{tree} <merge-base>^{tree}` lokal menghasilkan tree
identik `e2ef06937b2032242388a05e99f2e459f09ae147`; `git diff --name-status
<staging> <dev> -- apps packages package.json pnpm-lock.yaml pnpm-workspace.yaml`
kosong. Jadi selisih riwayat itu tidak otomatis berarti perubahan aplikasi
tambahan pada kandidat. Bukti ini tidak menjamin hasil merge/artefak/CI nanti;
periksa ulang head dan diff PR sebelum merge pengguna.

`GET /repos/ETH-APPS/eth-web/pulls?state=open&base=staging&head=ETH-APPS:dev`
mengembalikan daftar kosong. CLI `gh` tidak login; API publik cukup untuk
pemeriksaan ini, bukan akses menulis PR. Belum membuat PR, merge, menjalankan
workflow atau deployment. Perubahan Markdown terbaru/keputusan backup masih
lokal, di luar kandidat `4ededa34…`.

### Rilis staging v2 — PR #86, 14 Desember 2026

Pengguna melaporkan sudah merge dan seluruh platform staging dapat diakses.
Ini keterangan pengguna, belum pengujian endpoint independen atau bukti
identitas artifact VM. Pemeriksaan API publik GitHub sekitar **14:24 WIB**:

- [PR #86](https://github.com/ETH-APPS/eth-web/pull/86) merged pada
  **14:15:09 WIB**, head dev `4ededa34e6bf44a024ebc15a47e5f418f7e7bb3d`,
  merge/staging SHA `c78baaea8e6a387da5083fecf93d77fd6b49db22`.
- `GET /git/commits/<merge-SHA>` memberikan tree
  `f450a078874c4a3833e34e3174f1e9c576bc2728`, identik dengan hasil lokal
  `git rev-parse 4ededa34…^{tree}`. Identitas tree bukan identitas image.
- [Workflow run 49233629280](https://github.com/ETH-APPS/eth-web/actions/runs/49233629280),
  attempt 1, event push, head SHA sesuai merge, completed/success. API job
  `151463162536` menunjukkan langkah Release staging stack sukses
  **14:15:17–14:22:41 WIB**, maintenance storage sukses
  **14:22:41–14:22:46 WIB**. Ini bukti langkah workflow dijalankan, bukan
  bukti independen setiap efek helper/cleanup atau keselamatan aplikasi.

Sumber: `GET /branches/staging`, `GET /actions/workflows/deploy-staging.yml/runs`,
`GET /actions/runs/49233629280/jobs`, `GET /pulls/86`, dan `GET /git/commits/<SHA>`.
Tidak mengambil log mentah atau memicu workflow. SHA/image ID/health runtime,
volume PostgreSQL dan kondisi production pascarilis perlu diperiksa berikutnya.
Promosi main belum dilakukan dalam sesi ini; backup bucket dan perubahan
6 jam/7 hari/enkripsi belum diterapkan oleh paket rilis ini.

#### Identitas image staging pascarilis

Output pengguna berikutnya dari loop read-only `docker inspect --format
'{{.Image}}' <container>` lalu `docker image inspect --format` atas image ID
tersebut menunjukkan keempat label `org.opencontainers.image.revision` sama
dengan SHA merge/workflow `c78baaea8e6a387da5083fecf93d77fd6b49db22`.
Baris waktu pemeriksaan tidak ikut ditempel pengguna; jangan menisbatkan waktu
API GitHub di atas sebagai waktu snapshot image ini.

| Container staging | Image ID |
| --- | --- |
| eth-web-staging-staging-web-1 | sha256:aaedefdde6a46e767aa11805adfcb5974e43fe9456d15d3b10e16b0534a55fc2 |
| eth-cms-staging-api-1 | sha256:1ae320996603b1f784bc0da6127b10c2ce9f741a3b27ea3e153f8823f3814b44 |
| eth-cms-staging-cms-1 | sha256:c272b1a94d6a9056bcb3238ff81479580bd474f2082104ffdbd5e0ae47a11e60 |
| eth-crm-staging-crm-staging-1 | sha256:ee0a6a108d7547fe309928fae114e76404fc8a7e72ded0c5e335a2b3c174b832 |

Rantai container → image ID → label source cocok dengan workflow dan tree
reviewed. Ini identitas menurut metadata yang tersedia, bukan attestation
build independen atau pengujian seluruh fitur. Health, mount volume database,
identitas/status production dan penerimaan fungsional pascarilis masih perlu
bukti terpisah; pemeriksaan ini tidak membaca data pelanggan atau secret.

#### Health dan mount database — 14 Desember, 14:27:00 WIB

Output pengguna `date -Is`, `docker ps --format` dan `docker inspect --format`
khusus `.Mounts` kedua PostgreSQL:

- Sebelas container berjalan; empat aplikasi staging bertag `c78baaea8e6a`
  healthy (API/CMS up 6 menit, web/CRM up 4 menit).
- Empat aplikasi production healthy dengan tag yang sama seperti snapshot
  prarilis 14:06:37 WIB: web `81e59266688a`, API/CMS/CRM `c3f3e4af1adc`,
  masing-masing up 3 hari. Ini belum pembandingan ulang image ID production.
- Kedua PostgreSQL healthy, uptime staging 13 hari dan production 2 minggu.
  Cloudflared up 11 hari; output status tidak menunjukkan healthcheck Docker.

| PostgreSQL | Volume | Source host | Target container |
| --- | --- | --- | --- |
| staging | eth-cms-staging_postgres_data | /var/lib/docker/volumes/eth-cms-staging_postgres_data/_data | /var/lib/postgresql/data |
| production | eth-cms-production_postgres_data | /var/lib/docker/volumes/eth-cms-production_postgres_data/_data | /var/lib/postgresql/data |

Kedua mount bertipe volume dan cocok dengan baseline. Ini membuktikan tujuan
mount menurut Docker pada waktu tersebut, bukan pembuktian isi/kelengkapan
data atau restore. Tidak menampilkan isi database, env atau log mentah.
Pemeriksaan network/port pascarilis dan penerimaan fungsional masih terbuka.

#### Network dan port — 14 Desember, 14:28:15 WIB

Output pengguna `docker inspect --format` hanya atas `.HostConfig.PortBindings`
dan `.NetworkSettings.Networks` menunjukkan `ports={}` pada seluruh sebelas
container. Tidak ada binding port host pada container yang diperiksa; akses
publik melalui tunnel tetap jalur terpisah. Keanggotaan network:

| Kelompok | Staging | Production |
| --- | --- | --- |
| Web | eth-cms-staging_egress + eth-web_default | eth-cms-production_egress + eth-web_default |
| API | eth-cms-staging_egress + eth-cms-staging_internal | eth-cms-production_egress + eth-cms-production_internal |
| CMS | eth-cms-staging_internal + eth-web_default | eth-cms-production_internal + eth-web_default |
| CRM | eth-web_default | eth-web_default |
| PostgreSQL | eth-cms-staging_internal saja | eth-cms-production_internal saja |

Cloudflared hanya `eth-web_default`. Alias environment web-staging,
cms-staging/cms-production, crm-staging/crm-production tersedia. Alias `api`
ada pada network API masing-masing environment; web staging tidak menjadi
anggota network API production dan sebaliknya. Ini cocok dengan source
Compose kandidat/baseline. Sifat Internal=true network telah dicatat pada
inventaris sebelumnya, tidak di-query ulang oleh perintah ini.

Gateway tetap bersama, termasuk alias generik `cms` milik kedua CMS; tidak
menyimpulkan isolasi total staging/production. Duplikasi entri alias CRM pada
endpoint container yang sama terlihat di metadata; itu sendiri bukan bukti
benturan alias antar-container. Network belum diganti nama atau dipindahkan
sebagai bagian refactor ini. Keanggotaan/alias bukan bukti seluruh alur traffic
atau aturan akses efektif telah diuji; metadata migration dan penerimaan
fungsional masih menjadi pemeriksaan berikutnya.

#### Metadata migration staging — 14 Desember, 14:30:04 WIB

Pengguna menjalankan SELECT read-only terhadap tiga field metadata
`public._prisma_migrations`: migration_name, finished_at IS NOT NULL,
rolled_back_at IS NOT NULL, dengan PGOPTIONS default_transaction_read_only=on.
Output 16 baris cocok dengan 16 directory migration pada source reviewed
`4ededa34…` (tree identik merge `c78baaea…`), seluruhnya finished=t dan
rolled_back=f. Terakhir `20261210140300_cargo_shipping_rates`.
Daftar source diperiksa pendamping memakai `git ls-tree -d --name-only
4ededa34…:apps/api/prisma/migrations`.

Tidak ditemukan nama migration pending atau record gagal/belum selesai pada
metadata yang ditampilkan. Ini tidak memeriksa schema drift/checksum seluruh
migration atau membuktikan isi data. Tidak menjalankan Prisma migrate/status,
migration, restore atau membaca tabel pelanggan. Pemeriksaan dasar berikutnya
adalah bundle helper/Compose dan marker sukses staging; penerimaan fitur
menyeluruh serta backup off-VM tetap scope terpisah.

#### Bundle dan marker sukses — 14 Desember, 14:31:50 WIB

Output pengguna `awk` yang memvalidasi format SHA dan `sha256sum` menunjukkan
marker CMS/web/CRM/stack staging semuanya
`c78baaea8e6a387da5083fecf93d77fd6b49db22`. Bundle ada di
`/var/lib/eth-release/stack-staging/v2-c78baaea8e6a387da5083fecf93d77fd6b49db22`.

| File bundle | SHA-256 hasil VM, cocok source reviewed |
| --- | --- |
| protocol | e00082a9ca6680b14422fdb632edae88b25bdf29508f83ef2890f280e61d2cfe |
| helper.sh | c5daaf3017a342f9e03eacad6db508727aa9924ed91a02bf97145f29e10cc732 |
| compose.yaml | 411c0e7919033f271a3d824efb4a3344d95b1e876a637b8e7b4650d3d401d729 |
| common.sh | 3fdf18b0d492e86073e19183214ff4df3b1f349652fb9fee6e8ebf10fc430bd5 |
| cms.sh | acaea19ea8d08e24e49a1ab62327f838864cc28e6c1fb312b07bbcd204e36d0d |
| web.sh | 8a3894c6d8e13a995e1d1d1d0800760f4528f6de6703184384cabe096a283482 |
| crm.sh | fb8cf347bfbaf4e722991f0b3931d1a3260931e720ff51c57f2b94051b826e8e |

Pendamping menghitung pembanding dari blob `git show 4ededa34…:<path-source>`
melalui Python hashlib, bukan dari working tree mutable. Tree source merge
dan kandidat sudah cocok pada pemeriksaan GitHub. File
`/etc/eth-cms/staging/cms.compose.yaml` masih
`5bcc27c5f54c54eb0ceeffd2f2d7cc68466ed14faffa3fd4219589a36c99b97e`, sama dengan
Compose v1 baseline. Ini sesuai pengecualian transisi: staging v2 memakai
Compose dari bundle, sementara validator production v1 masih membaca file lama.

**Penerimaan dasar mekanisme deployment v2 staging selesai pada lingkup bukti
yang diperiksa:** PR/workflow, label source dan image ID container, health,
mount volume, keanggotaan network/port, metadata 16 migration, bundle source,
dan marker sukses cocok. Pengguna melaporkan platform staging dapat diakses.
Ini belum pengujian seluruh fitur, pemeriksaan isi data/schema drift, audit
keamanan menyeluruh atau bukti restore/backup off-VM. Promosi main tetap tahap
terpisah setelah meninjau diff staging→main dan persetujuan merge pengguna;
jangan mengasumsikan cakupannya hanya refactor tanpa memeriksa perubahan fitur.

### Bukti backup otomatis — 14 Desember, 14:36:31 WIB

Pengguna menjalankan `date -Is`, `systemctl show` timer/service backup dan
`journalctl -u eth-postgres-backup.service --since '2026-12-14 04:00:00 UTC'
--no-pager -o short-iso -n 40`. Output menunjukkan timer active/waiting,
LastTriggerUSec=14:00:04 WIB, pemicu berikutnya 15:00 WIB. Service
Result=success, ExecMainStatus=0, inactive/dead setelah job oneshot selesai;
inactive pada service bukan bukti timer berhenti.

| Waktu log sukses (WIB) | Backup ID | Ukuran byte |
| --- | --- | ---: |
| 11:00:10 | hourly-20261214T040010115177Z-d8d145d231cd | 248956 |
| 12:00:08 | hourly-20261214T050008357910Z-8269c60f3fcc | 249160 |
| 13:00:04 | hourly-20261214T060004484913Z-765b47d6b556 | 249238 |
| 14:00:04 | hourly-20261214T070004469502Z-709921380f41 | 249318 |

Keempat run memiliki pesan job success local-only dan systemd Finished serta
Deactivated successfully. Bukti pemicu otomatis pertama yang ditunggu sejak
11:00 WIB sudah terpenuhi; ini bukti timer memicu dan job melaporkan sukses,
bukan hanya timer enabled. Pemeriksaan checksum/permission artifact manual
10:11 WIB tetap bukti terpisah; empat artifact otomatis belum diperiksa ulang
secara independen di filesystem dan belum diuji restore. Rotasi setelah batas
24 titik, notifikasi, backup terenkripsi/privat di bucket dan target jadwal
6 jam/retensi 7 hari belum diterapkan atau diterima oleh pemeriksaan ini.
Tidak start backup baru, membaca dump atau mengubah timer pada langkah ini.

### Promosi main ditahan — 14 Desember, pemeriksaan GitHub 14:38:30 WIB

API publik read-only `GET /branches/main`, `/branches/staging`,
`/compare/main...staging` dan daftar PR terbuka staging→main menunjukkan:
main `81e59266688a8d787506d2a8ab05b634932d3b28`, staging
`c78baaea8e6a387da5083fecf93d77fd6b49db22`; sembilan commit baru terhadap
main, status diverged (ahead 9, behind 39), merge base
`c3f3e4af1adcac4168841ed12f267b8f40a60bf7`. Belum ada PR staging→main terbuka
pada pemeriksaan tersebut.

Cakupan bukan hanya refactor deployment: fitur pengaturan tarif kargo dari
CMS, perubahan kalkulator kargo/RMB, UI artikel/CMS dan shared UiSelect ikut
berbeda. `git diff --stat <main> 4ededa34… -- apps packages` mengonfirmasi
perubahan aplikasi, dokumentasi aplikasi dan tests. Satu migration tambahan
`20261210140300_cargo_shipping_rates` menambah CargoShippingRate dan inisialisasi
pengaturan. Pemeriksaan ini membaca source, bukan data DB production, dan
bukan audit penuh kebenaran fitur/migration.

**Keputusan eksplisit pengguna:** fitur belum disetujui production; tetap di
staging. Promosi staging→main ditahan, tidak membuat/merge PR production atau
merilis fitur tersebut. Launcher kompatibel yang sudah terpasang dipertahankan;
menahan main tidak berarti mengembalikan bootstrap atau rilis staging.

Pekerjaan selanjutnya dapat berfokus pada desain paket backup 6 jam/7 hari,
enkripsi dan off-VM. Pemasangan job backup terpisah dari promosi aplikasi dan
tetap memerlukan source/diff/tes reviewed serta sesi operator tersendiri.
Penanggung jawab/lokasi kunci dekripsi dan pembuktian akses privat belum
ditetapkan; belum membuat kunci, uploader, objek uji atau upload database.

**Klarifikasi pengguna berikutnya, 14 Desember:** developer hanya pengguna
sendiri; untuk saat ini pengguna menjadi satu pemegang kunci pemulihan dan
belum membutuhkan akses PM/orang lain. Lokasi penyimpanan kunci privat dan
salinan pemulihannya belum dipilih. Belum membuat atau membaca kunci enkripsi;
key bucket tetap berbeda dari kunci dekripsi backup. Ini keterangan pengguna,
bukan verifikasi adanya password manager atau penyimpanan kunci.

Klarifikasi lanjutan: pengguna menemukan Passwords di Mac dan mengonfirmasi
sudah memakainya. Pendamping memilih rancangan file identity age yang
dilindungi passphrase (passphrase di Passwords), dengan pemeriksaan versi alat
di Mac/VM sebelum pembuatan. Dokumentasi resmi age dibaca sebagai acuan fitur,
bukan bukti alat terpasang. Lokasi salinan cadangan belum dipilih; belum ada
kunci dibuat, upload atau perubahan program/jadwal VM pada pembahasan ini.

Output lampiran instalasi Mac berikutnya mengonfirmasi `brew install age`
selesai: age 1.4.0 pada `/opt/homebrew/Cellar/age/1.4.0`. Homebrew menjalankan
auto-update dan cleanup lokal otomatis; tidak terkait cleanup storage VM.
Waktu eksekusi tidak tercantum. Inventaris tool yang sebelumnya dijalankan
pengguna pada VM menyatakan age/age-keygen/brew belum tersedia; pada Mac hanya
Homebrew tersedia sebelum instalasi ini. Belum membuat kunci atau memasang
alat enkripsi di VM; kompatibilitas format Mac/VM masih perlu dipastikan.

Pengguna kemudian mengirim `apt-cache policy age` dari VM: Installed none,
Candidate `1.1.1-1ubuntu0.24.04.3`, repo noble-updates/noble-security universe.
Waktu output tidak tercantum; ini informasi cache APT, bukan hasil instalasi.
Pendamping membaca rilis resmi upstream 1.4.0/SIGSUM dan API asset Linux amd64;
rencana memakai binary upstream versi yang sama dengan Mac, diverifikasi
digest sebelum instalasi di path terpisah. Belum melakukan instalasi VM atau
pembuatan kunci pada checkpoint ini; acuan digest di rancangan backup.

Persiapan archive VM berikutnya: output pengguna menunjukkan checksum unduhan
`/tmp/eth-age-1.4.0.T5p6rQhC/age.tar.gz` OK. Pada **15:18:46 WIB**,
`tar --list --verbose` menunjukkan directory age/, tujuh binary dan LICENSE,
tanpa symlink/path keluar directory pada daftar. Belum menjalankan binary atau
memasang alat pada output tersebut. Langkah pemasangan berikutnya dibatasi
program age saja, salinan root+checksum ulang; tidak membuat kunci di VM.

Pemasangan operator pada **15:19:52 WIB** berhasil: archive root
`/root/eth-age-install.Xj0HPPUP/age.tar.gz` checksum OK,
`/usr/local/bin/age` root:root 755 dan output versi v1.4.0. Ini membuktikan
binary yang dipasang dapat dijalankan untuk version, belum pengujian enkripsi
lintas Mac/VM atau integrasi job backup. Tidak membuat kunci/backup atau
mengubah timer. Selanjutnya persiapan passphrase di Passwords dilakukan
pengguna pada Mac; tidak mencetak atau mengirim passphrase ke chat.

Hasil pembuatan identity Mac berikutnya dilaporkan berhasil: directory
`/Users/_ngrhap/.eth-cargo-backup` _ngrhap:staff 700 dan file
`recovery-key.age` _ngrhap:staff 600. Waktu tidak ikut dikirim. Belum diuji
dekripsi atau disiapkan salinan cadangan terpisah. Potongan teks tanpa label
pada pesan tidak dicatat nilainya; pendamping meminta asal teks (public key
atau passphrase) saja, tanpa meminta ulang nilai. Belum menyimpulkan paparan
rahasia; pemakaian kunci menunggu klarifikasi tersebut.

Pengguna mengonfirmasi potongan teks tadi bagian output Public key age-keygen.
Tidak meminta nilai ulang atau mengganti credential berdasarkan potongan itu.
Persiapan dilanjutkan ke uji buka identity di Mac dan ekstraksi recipient publik;
hasil dekripsi dan pembuktian enkripsi lintas Mac/VM belum tersedia.

Uji buka identity Mac berikutnya berhasil menurut output pengguna:
`recipient.txt` _ngrhap:staff 600, SHA-256
`44c5cb456ff76077c8c4325938db6361a375d394013f26c698feb014cafc21fb`,
KEY_OPEN_OK. Tidak menerima/mencatat isi identity atau passphrase. Waktu output
tidak tercantum. Hasil membuktikan dekripsi file identity dan parsing recipient,
belum round-trip data dummy, backup/restore atau integrasi job VM/bucket.

Tes Mac selanjutnya menghasilkan ENCRYPT_DECRYPT_OK menurut output pengguna:
age mengenkripsi teks fixture dengan recipient publik, dekripsi memakai file
identity terenkripsi, cmp tidak menemukan selisih. Waktu tidak tercantum.
Tidak ada data pelanggan/database atau API bucket digunakan. Bukti ini belum
uji enkripsi VM, upload privat/readback, restore PostgreSQL atau pengaturan
backup 6 jam/7 hari. Tahap berikutnya memilih lokasi salinan recovery-key.age
di luar Mac sebelum aktivasi; belum ada bukti salinan cadangan tersebut.

Pilihan lokasi berikutnya dari pengguna: tidak ada flashdisk, iCloud penuh,
dan tidak diberi akun kerja; Google Drive pribadi tersedia. Rencana menyimpan
salinan recovery-key.age yang terenkripsi saja dengan akses Restricted,
password terpisah di Passwords. Belum ada upload/download ulang/checksum salinan
atau pemeriksaan izin akun. Tidak meminta alamat akun, file kunci atau password
ke chat; bukan klaim penyimpanan pribadi sudah diterima secara teknis/kebijakan.

Pengguna mengonfirmasi langkah upload dan pengaturan Restricted selesai.
Konfirmasi ini keterangan pengguna, belum pembuktian file yang diunduh dari
Drive identik dengan asalnya. Langkah berikutnya readback manual di Mac dan
cmp/SHA-256; tidak mengirim file atau password kepada pendamping.

Output readback pengguna berikutnya menunjukkan dua file identity terenkripsi
(asli Mac dan download ulang Drive) ber-SHA-256 sama
`447d09c3569f9a8257d50d1d09fec6c05a8a3d7e396dcec175bce2e86bbbdc60` dan
RECOVERY_COPY_OK. Waktu tidak tercantum. Ini bukti byte salinan cocok dengan
identity asli yang sebelumnya lolos tes dummy, bukan uji restore database atau
pembuktian akses akun disaster. Persiapan berikutnya transfer recipient publik
ke VM; alamat/alias SSH ditanyakan tanpa meminta credential. Belum upload DB,
mengubah job/timer, atau mempromosikan main.

Transfer recipient publik dilakukan pengguna melalui scp dari Mac ke akun
ethapps via LAN: 100%, 1960 byte, nama tujuan
`eth-backup-recipient-44c5cb456ff7.txt` di home ethapps. Waktu tidak tercantum.
Alamat koneksi bukan credential dan tidak diperlukan dalam bukti checksum ini.
Belum pembuktian checksum sisi VM, belum konfigurasi recipient root-owned job
dan belum enkripsi lintas mesin; identity privat tidak disertakan pada perintah.

**15:42:01 WIB:** output pengguna menunjukkan checksum recipient publik di
home ethapps OK dan VM_ENCRYPT_OK, artifact dummy
`/home/ethapps/eth-backup-encryption-test.ZiuOCAF8/test.age`, SHA-256
`25ecd758bf86ff23a31bb9d0a7bd3af30aaff7d7059112da43778eacaf73b3a2`.
Tidak menjalankan pg_dump atau koneksi bucket. Langkah berikutnya transfer
artifact dummy ke Mac, verifikasi hash dan dekripsi dengan identity Mac; belum
ada bukti hasil dekripsi lintas mesin pada checkpoint ini.

Output pengguna berikutnya di Mac: scp dummy 1699 byte, checksum download
`from-vm.770kmuDR/test.age` OK dan VM_MAC_ROUNDTRIP_OK setelah dekripsi dengan
identity Mac dan perbandingan teks fixture. Waktu Mac tidak tercantum. Uji
lintas mesin dummy diterima; tidak membuktikan backup/restore PostgreSQL atau
privasi bucket. Berikutnya persiapan recipient root-owned pada path tetap
`/etc/eth-release/backup-recipient.txt`, belum ada bukti pemasangannya.

**15:45:17 WIB:** output operator pemasangan recipient menunjukkan archive
persiapan `/root/eth-backup-recipient.jV5cuNEi/recipient.txt` checksum OK dan
`/etc/eth-release/backup-recipient.txt` root:root 600, SHA-256
`44c5cb456ff76077c8c4325938db6361a375d394013f26c698feb014cafc21fb`.
Persiapan alat/identity/recipient dan tes dummy lintas Mac/VM diterima. Program
backup tetap lokal per jam, tanpa enkripsi/upload. Handoff implementasi lokal
[paket off-VM](../deployment/database-backup-offsite-handoff.md) disusun sebagai
tahap berikutnya, tanpa instalasi/probe bucket atau data nyata. File untracked
`deploy/release-launcher.sh` baru terlihat saat penyiapan handoff dan dibiarkan;
seluruh perubahan pendamping pada tahap ini Markdown, belum commit/push.

**Review ulang implementasi deployment v2, 14 Desember 11:46 WIB:**
[dua temuan review pertama](deployment-v2-review-2026-12-14.md) ditutup pada
scope kode/fixture; [review ulang](deployment-v2-rereview-2026-12-14.md)
mencatat 40 skenario launcher dan 66 pemeriksaan helper/stack lulus dalam
eksekusi pendamping. Tidak ada penghambat baru ditemukan pada revisi ini.
Belum ada commit kandidat, bootstrap atau penerimaan runtime v2 di VM.
Pendamping tidak mengubah kode implementasi atau staged README.

## Arahan kerja terbaru — 14 Desember 2026

Pengguna memilih **rapikan satu paket struktur deployment dahulu, kemudian
belajar dari struktur akhir**, agar pembahasan tidak berulang dan revisi tidak
terlupa. Pendamping fokus pada Markdown, strategi, prompt dan review; agent lain
mengerjakan kode. Acuan kerja tunggal:
[rencana penyederhanaan deployment](../deployment-restructure-plan.md).
Rencana belum diimplementasikan. Status rancangan/kode/pemasangan VM/bukti
runtime dicatat terpisah; kode lulus tes tidak otomatis berarti berjalan di VM.

Paket ini mencakup penataan folder, helper utama stack, template Compose,
gabungan tunnel HTTP/2 dan CRM wajib. CI/required checks, topologi network,
retensi/ukuran image dan off-VM backup tetap backlog terpisah. Bukti histori
di bawah dipertahankan. Posisi operasional terakhir: launcher/maintenance dan
backup lokal source ca986495… sudah dipasang pengguna; timer aktif, backup
manual lolos checksum, pemicu otomatis pertama belum dibuktikan. Bucket
menunggu pengelola. Tidak melakukan tindakan VM dalam perubahan Markdown ini.

## Riwayat pemetaan dan pembelajaran

**Pemetaan CI 14 Desember 2026:** pengguna meminta inventaris pemeriksaan
web/API/CMS/CRM tanpa mengubah kode, dan pembahasan satu aplikasi per giliran.
Hasil source serta metadata workflow GitHub dirangkum di
[peta pemeriksaan CI](ci-checks-2026-12-14.md). Mulai penjelasan dari web;
tes yang tersedia dibedakan dari gate PR, build rilis dan probe runtime.
Tidak menjalankan test/build atau perubahan VM dalam pemetaan ini.

Disusun 11 Desember 2026. Ini urutan kerja dan tempat mencatat pemahaman
pengguna. Rencana dua hari adalah arah kerja, bukan janji semua area tuntas
dalam dua hari. Alur belajar awal satu topik per giliran; pada 13 Desember
pengguna meminta inventaris dituntaskan dahulu sebelum pembahasan menyeluruh.

## Cara kerja

1. **Arahan tahap inventaris 13 Desember:** tuntaskan pengumpulan/pencocokan bukti
   CI/CD dan VM dahulu. Penjelasan konsep lengkap ditunda sampai peta siap;
   jangan menganggap pengguna sudah memahami semua bagian yang diperiksa.
2. Baca source atau berikan blok perintah VM read-only sesuai kebutuhan.
   Sebelum perintah, jelaskan singkat metadata yang dibaca dan scope output.
3. Pengguna menjalankan perintah VM dan mengirim hasil yang sudah disaring.
   Jangan kirim token, password, connection string, isi env, atau data pelanggan.
   Hindari dump `docker inspect` dan log mentah yang dapat memuat secret.
4. Sampaikan hasil penting secara ringkas, bedakan fakta terverifikasi,
   keterangan pengguna/dokumen, dan dugaan; tanpa kuis/penjelasan panjang dulu.
5. Catat sumber, waktu, kesimpulan, dan batas verifikasi. Perbarui status
   pemahaman sesuai konfirmasi pengguna, lalu pilih topik berikutnya.

Pemeriksaan awal tetap read-only. Deploy, restart, migration, restore, cleanup,
perubahan konfigurasi, dan tes yang menulis data dibahas sebagai pekerjaan
terpisah sebelum dijalankan. Temuan dan saran perbaikan dicatat dahulu.

## Posisi audit — 13 Desember 2026

Laporan inventaris tahap ini: [repository, CI/CD dan VM](inventory-2026-12-13.md).
Peta utama sudah dirangkum dengan batas verifikasi; ini bukan penutupan audit
keamanan atau instruksi menerapkan refactor/deployment.

Setelah rangkuman, pengguna memilih membahas revisi bertahap dan meminta
rancangan paket backup terlebih dahulu. Rancangan konkret ada di
[backup database per jam](../deployment/database-backup-plan.md). Frekuensi per
jam mengikuti pilihan pengguna; angka retensi, kunci dan notifikasi masih
usulan. Pada 14 Desember pengguna meminta **menyiapkan paket lokal per jam**,
tanpa upload: [implementasi dan runbook](../deployment/database-backup.md).
Script/service/timer dan tes lokal disiapkan; belum ada pemasangan, aktivasi,
backup production atau perubahan layanan VM. Audit kode aplikasi tetap ditunda.

### Bucket menunggu pengelola — 14 Desember 2026

Bukti dari output pengguna pukul **08:46:24 WIB** (`2026-12-14T01:46:24.367Z`),
melalui Node AWS SDK dalam container API production:

| Perintah SDK read-only | Hasil |
| --- | --- |
| HeadBucket, cargoindo, endpoint sgp1.digitaloceanspaces.com | HTTP 200 |
| GetBucketAcl | AccessDenied, HTTP 403 |
| GetBucketPolicy | AccessDenied, HTTP 403 |

Fakta: operasi HeadBucket diterima, pembacaan ACL/policy ditolak. **Belum
terverifikasi**: scope key untuk upload privat, policy publik efektif, akses
anonim origin/CDN, enkripsi dan retensi off-VM. Tidak menyimpulkan key hanya
bisa membuat objek publik; uploader gambar di source memang meminta ACL
`public-read`. Tidak membaca isi objek, mengunggah database/objek dummy,
mengubah policy atau mencetak credential pada pemeriksaan tersebut.

Keputusan pengguna: catat bucket **menunggu konfirmasi pengelola**, siapkan
backup lokal setiap jam terlebih dahulu. Pembuktian private object memakai
dummy dan konfigurasi off-VM tetap tahap terpisah. Retensi default template
lokal 24 titik, cadangan ruang 20 GiB ditambah batas dump 1 GiB; belum menjadi
policy VM. Dump lokal root-only belum dienkripsi dan berada dalam failure
domain VM yang sama. Tidak ada klaim kesiapan pemulihan bencana dari paket ini.

### Paket backup lokal — 14 Desember 2026

Sesuai permintaan pengguna, disiapkan job Python production-only, policy
template, service/timer per jam WIB, installer operator dari reviewed SHA,
tes dan [runbook](../deployment/database-backup.md). Tidak ada uploader atau
perubahan workflow/helper/Compose. Installer sendiri tidak start/enable job;
aktivasi dan backup production pertama belum dilakukan. Belum commit/push,
staging area tetap kosong dan pekerjaan lokal sebelumnya dipertahankan.

Hasil verifikasi lokal diselesaikan sekitar **09:06 WIB** (clock pemeriksaan
`2026-12-14 02:06:46 UTC`; integrasi selesai sesudahnya):

- `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests -p
  'test_database_backup.py' -v`: 16 unit tests lulus; dua integrasi opt-in
  dilewati oleh perintah default, kemudian dijalankan terpisah.
- `RUN_POSTGRES_BACKUP_INTEGRATION=1 RUN_BACKUP_INSTALL_INTEGRATION=1` dengan
  `python3 deploy/tests/test_database_backup.py PostgresIntegration
  InstallerIntegration -v`: **dua integrasi lulus**. PostgreSQL 17 hanya
  memakai tabel dummy, tanpa network/port/volume project; dump paket direstore
  ke database fixture lain dan sentinel cocok. Container fixture dihapus.
- Sandbox installer Linux tanpa network/socket Docker, source read-only:
  instalasi awal, policy existing dipertahankan, penolakan unit aktif dan
  symlink diuji; tidak menyalakan timer atau mengakses database. Systemd/fetch
  memakai stub sehingga bukan verifikasi systemd Ubuntu VM sebenarnya.
- `bash -n deploy/install-database-backup.sh`, `git diff --check`,
  `git diff --cached --check` lulus. Whitespace/newline 12 file terkait serta
  143 tautan Markdown lokal diperiksa; target tersedia.

Saat paket awal disiapkan, launcher dan maintenance langsung gagal jika lock
sibuk. Tindak lanjut di repository menyiapkan waktu tunggu hingga 600 detik
untuk [launcher](../deployment/release-flow.md#pembaruan-enam-launcher-oleh-operator)
dan [maintenance](../deployment/storage-lifecycle.md#otomatis-dan-cara-membaca-hasilnya),
serta [dua retry backup](../deployment/database-backup.md#lock-dan-dampak-operasional)
khusus bentrok lock. Belum ada penerapan VM dari perubahan tersebut. Belum ada
notifikasi eksternal, enkripsi dump lokal, restore backup production atau
salinan off-VM. Jam backup/retensi sukses perlu dibuktikan sesudah timer
benar-benar dipasang dan diaktifkan; tes lokal bukan bukti runtime VM.

### Lanjutan audit CI/CD

Pengguna mengarahkan agar **CI/CD, server, flow dan mekanisme VM dilanjutkan
dahulu**. Pembacaan awal auth CMS/API dipertahankan sebagai catatan, tetapi
audit kode aplikasi ditunda. Peralihan sebelumnya ke kode terlalu dini;
pemetaan mekanisme CI/CD belum berarti pemeriksaan CI/CD/VM sudah tuntas.

Berikutnya, satu pemeriksaan per giliran:

1. Baca konfigurasi systemd Docker dan runner: enabled/startup, active state,
   restart policy dan counter service. Bukan reboot/restart atau uji kegagalan;
   metadata konfigurasi belum membuktikan pemulihan setelah reboot nyata.
2. Lengkapi owner/permission direktori runner, repositori dan bundle rilis
   yang belum dicakup stat entry point; jangan membaca kredensial runner/SSH.
3. Lengkapi lokasi/retensi log host/runner di luar batas log Docker serta
   indikator kegagalan/monitoring yang tersedia, tanpa raw log berisi secret
   atau data pelanggan.
4. Tuntaskan batas inventaris backup, off-VM privat, retensi dan bukti restore
   yang dapat diakses read-only. Akses host VMware/policy bucket/GitHub yang
   tidak tersedia tetap dinyatakan belum terverifikasi, bukan dipaksa menjadi
   klaim aman ataupun diminta berulang tanpa jalur akses.

Bukti VM terdahulu adalah snapshot 11–12 Desember; setiap pembacaan baru
13 Desember hanya memperbarui field yang benar-benar diperiksa, bukan seluruh
inventaris runtime.

### Startup dan restart service — 13 Desember 2026

Output pengguna **13 Desember 2026 pukul 13:54:37 WIB** (06:54:37 UTC),
dari `date -Is` dan
`systemctl show docker.service 'actions.runner.*.service' --no-pager`, hanya
field Id, UnitFileState, ActiveState, SubState, Restart dan NRestarts:

| Unit | UnitFileState | ActiveState / SubState | Restart | NRestarts |
| --- | --- | --- | --- | --- |
| docker.service | enabled | active / running | always | 0 |
| actions.runner.ETH-APPS-eth-web.eth-apps-production.service | enabled | active / running | no | 0 |

Fakta: kedua service aktif dan dikonfigurasi enabled untuk startup. Docker
memiliki kebijakan systemd restart always; runner tidak dijadwalkan restart
otomatis oleh systemd melalui Restart. Restart always bukan perintah untuk
membatalkan stop manual; keberhasilan boot/recovery aktual belum diuji.
NRestarts=0 adalah counter otomatis systemd yang ditampilkan, bukan bukti
seluruh riwayat proses bebas crash atau tidak pernah restart internal.

Restart=no tidak sendirinya membuktikan listener runner tidak memiliki
retry/pemulihan. `runsvc.sh` memanggil `RunnerService.js`; script JavaScript
tersebut memiliki logika relaunch listener untuk kondisi tertentu. Jika proses
service pembungkus berhenti, kebijakan systemd Restart=no tetap berbeda dari
pemulihan child listener internal.

Rujukan: [systemd.service](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html),
[runsvc.sh resmi](https://github.com/actions/runner/blob/main/src/Misc/layoutbin/runsvc.sh),
[RunnerService.js resmi](https://github.com/actions/runner/blob/main/src/Misc/layoutbin/RunnerService.js).
**Pencocokan script runner:** output `date -Is` dan `sudo sha256sum` dari
pengguna **13 Desember 2026 pukul 13:56:26 WIB** (06:56:26 UTC):

| Script VM | SHA-256 | Hasil pembanding source resmi |
| --- | --- | --- |
| /opt/actions-runner/runsvc.sh | `ee4b86d321069855b60f7806a6f7979da8ed29d737c255125da905a331451c56` | Cocok, 532 byte |
| /opt/actions-runner/bin/RunnerService.js | `843c5d27f4e92ce2b11d3ae0ba974f200e705eb762475c06fe0d732cb585331d` | Cocok, 4832 byte |

Agent membandingkan pada **13 Desember 2026 pukul 13:57:15 WIB** melalui
Python urllib/hashlib: membaca SHA main dari API publik actions/runner, lalu
byte dua file melalui raw.githubusercontent.com dengan commit dipatok
`75697f7df6b1104a47f8109b276e38f700fd921f`. Kedua hash sama dengan keluaran VM.
Source pembanding:
[runsvc.sh pinned](https://github.com/actions/runner/blob/75697f7df6b1104a47f8109b276e38f700fd921f/src/Misc/layoutbin/runsvc.sh),
[RunnerService.js pinned](https://github.com/actions/runner/blob/75697f7df6b1104a47f8109b276e38f700fd921f/src/Misc/layoutbin/RunnerService.js).
Tidak mengunduh/menjalankan paket runner atau menggunakan kredensial GitHub.

Mekanisme dalam source yang dibaca: pengawas internal meluncurkan listener,
dan kondisi tertentu menjadwalkan relaunch setelah 5 detik; beberapa kode exit
justru menghentikan service, dan ada batas retry/kondisi konfigurasi. Ini
bukan jaminan pemulihan semua kegagalan. Counter restart systemd tidak mencakup
seluruh relaunch child listener yang dikelola script tersebut.

**Batas:** checksum membuktikan kecocokan dua file yang dipilih, bukan versi
seluruh paket/binary runner, konfigurasi efektif lingkungan, atau kode yang
sudah dimuat proses aktif. Tidak membuktikan pemulihan pernah berhasil pada
VM; tidak sengaja menghentikan listener/service untuk mengujinya. Kebijakan
Restart=no tetap dicatat sebagai sifat service, bukan langsung dinyatakan
kesalahan konfigurasi tanpa mempertimbangkan mekanisme resmi ini.

Berikutnya baca owner/permission direktori dan file runner, repository sumber
serta root state bundle rilis. Tidak membaca kredensial atau mengubah Restart,
enable, unit file, melakukan reboot/restart maupun uji crash.

### Permission awal runner, repo dan state rilis

Output pengguna **13 Desember 2026 pukul 13:59:14 WIB** (06:59:14 UTC),
melalui `date -Is` dan `sudo stat -c '%F | %U:%G | %a | %n'`:

| Path | Jenis | Owner:group | Mode |
| --- | --- | --- | --- |
| /opt | directory | root:root | 755 |
| /opt/actions-runner | directory | github-runner:github-runner | 755 |
| /opt/actions-runner/bin | symbolic link | github-runner:github-runner | 777 |
| /opt/actions-runner/runsvc.sh | regular file | github-runner:github-runner | 755 |
| /opt/actions-runner/bin/RunnerService.js | regular file | github-runner:github-runner | 644 |
| /opt/eth-web | directory | ethapps:ethapps | 755 |
| /var/lib | directory | root:root | 755 |
| /var/lib/eth-release | directory | root:root | 750 |

Mode symlink bin belum membuktikan target directory world-writable; pada
snapshot awal target belum dibaca, hasil lanjutannya dicatat di bawah. File runner yang diperiksa
memiliki owner github-runner, repo sumber ethapps, root state bundle root.
Belum menyimpulkan seluruh batas akses efektif dari mode Unix ini: ACL,
permission isi repo dan bundle historis lain belum dicakup.

Berikutnya kumpulkan metadata target bin, kredensial runner/SSH (nama/path dan
permission saja, tanpa isi), serta enam target dan bundle helper/Compose pada
SHA rilis yang sudah dicocokkan. Ini memperluas inventaris metadata, bukan
autorisasi membuka secret. Jika bundle lama sudah tidak tersedia, catat
sebagai batas snapshot dan lanjut dari metadata terbaru; jangan membuat ulang.
Pengguna menegaskan ingin pengumpulan selesai dulu lalu belajar flow CI/CD/VM;
tidak menafsirkan kata selesai/fix sebagai perintah memperbaiki konfigurasi.

**Metadata lanjutan, 13 Desember 2026 pukul 14:02:32 WIB** (07:02:32 UTC),
dari pengguna melalui `readlink -f`, `stat -Lc` pada bin dan `stat -c` pada
path yang diminta. Tidak ada isi file kredensial dibuka.

| Cakupan | Hasil metadata |
| --- | --- |
| Target bin runner | `/opt/actions-runner/bin.2.338.2`, directory github-runner:github-runner 755 |
| .runner, .credentials, .env, .path | Regular file github-runner:github-runner 664 |
| .credentials_rsaparams | Regular file github-runner:github-runner 600 |
| /opt/eth-web/.git | Directory ethapps:ethapps 775 |
| /home/ethapps | Directory ethapps:ethapps 750 |
| /home/ethapps/.ssh | Directory ethapps:ethapps 700 |
| eth-web-deploy dan known_hosts dalam .ssh | Regular file ethapps:ethapps 600 |
| Enam root target cms/web/crm staging/production di /var/lib/eth-release | Directory root:root 750 |
| Enam directory bundle SHA staging 812117b… dan production 81e5926… | Directory root:root 700 |
| Enam helper.sh dalam bundle tersebut | Regular file root:root 755 |
| Enam compose.yaml dalam bundle tersebut | Regular file root:root 644 |

**Hasil/batas:** target bin yang diperiksa tidak memiliki bit write untuk group
atau others; 777 yang terlihat sebelumnya adalah mode symlink. Nama directory
bin.2.338.2 bukan verifikasi versi binary runner yang sedang aktif. Bundle
yang dipilih berada pada directory root 700; helper/Compose dan directory
target tidak memiliki bit write untuk group/others. Ini hanya enam bundle
yang sudah dicocokkan source-nya, bukan seluruh riwayat/current release baru.

**Catatan review akses lokal:** empat file konfigurasi/credential metadata
runner bermode 664; dengan parent runner 755, mode tersebut memberi read
untuk others serta write untuk group github-runner. Isi dan sensitivitas
masing-masing file tidak diperiksa; jangan menyimpulkan token/password bocor
hanya dari nama .credentials/.env. File rsaparams terpisah bermode 600.
Permission lebih ketat/config sensitivitas menjadi tinjauan setelah audit,
bukan perubahan chmod sekarang. Mode .git 775 memberi write group ethapps;
keanggotaan yang pernah dibaca tidak mencakup runner, tetapi ACL efektif dan
seluruh isi repo belum diperiksa. Tidak menyatakan batas akses keseluruhan
sudah aman berdasarkan stat saja.

Berikutnya kumpulkan lokasi/ukuran/mode log journald dan runner _diag,
directive retensi journald eksplisit dan daftar unit gagal. Hanya metadata/
konfigurasi terpilih, tanpa isi log, token, credential, atau data pelanggan.
Sesudah itu lengkapi metadata backup dan refresh snapshot runtime untuk
laporan inventaris. Kontrol yang tidak dapat diakses dicatat belum terverifikasi;
pengujian restore/rollback/reboot tetap pekerjaan terpisah yang belum dilakukan.

### Metadata log host/runner — 13 Desember 2026

Output pengguna **13 Desember 2026 pukul 14:05:10 WIB** (07:05:10 UTC),
dari `journalctl --disk-usage`, `du -sh`, stat directory, filter directive
`systemd-analyze cat-config systemd/journald.conf`, metadata delapan file
terbaru di _diag serta `systemctl --failed --no-pager --full`:

| Cakupan | Hasil |
| --- | --- |
| Archived dan active journal | 83.5M menurut journalctl |
| /var/log/journal | 84M menurut du; directory root:systemd-journal 2755 |
| /run/log/journal | 0 menurut du; directory root:systemd-journal 2755 |
| /opt/actions-runner/_diag | 22M menurut du; directory github-runner:github-runner 775 |
| Directive journald eksplisit yang terpilih | /usr/lib/systemd/journald.conf.d/syslog.conf: ForwardToSyslog=yes |
| systemctl --failed | 0 loaded units listed |

Dalam output filter yang diminta tidak terlihat Storage, SystemMaxUse/
KeepFree, batas runtime, MaxRetentionSec/MaxFileSec atau Compress eksplisit.
Ini bukan bukti journal tanpa batas retensi: default versi terpasang dan
kondisi efektif perlu dibedakan dari override config. ForwardToSyslog=yes
membuat inventaris tujuan syslog/rotasinya relevan; belum menyimpulkan daemon
penerima aktif atau lokasi/retensinya hanya dari directive forwarding.

Delapan file _diag yang ditampilkan adalah regular logs milik github-runner
bermode 644, ukuran 12028–261349 byte. File terbaru menurut mtime:
`Runner_20261213-061916-utc.log`, mtime 13 Desember 2026 13:19:21 WIB;
`Runner_20261209-063154-utc.log` juga memiliki mtime 13 Desember 13:19:16 WIB.
Enam sisanya Worker logs 10–11 Desember. Filename/mtime tidak membuktikan
penyebab startup/restart atau seluruh riwayat proses; retensi keseluruhan
runner belum diketahui dari delapan file tersebut. Mode 644 memberi read
others menurut bit mode; isi/redaksi log tidak diperiksa dan tidak menyatakan
token/data pelanggan terekspos hanya dari metadata.

Tidak ada unit systemd berstatus failed dalam tampilan saat itu, bukan bukti
seluruh container, fitur, job GitHub, jaringan atau proses sehat. Ukuran log
tersebut tidak terlihat sebagai porsi besar terhadap disk 98G pada snapshot
disk sebelumnya, tetapi pemakaian disk total/pertumbuhan saat build belum
diperbarui oleh perintah log ini. Tidak membaca isi journal/runner log, tidak
vacuum/rotate/truncate, tidak mengubah journald/logrotate atau restart service.

Metadata lanjutan syslog/logrotate dan backup tersedia di bawah. Hasil
metadata backup tidak dianggap uji integritas/restore. Batas off-VM/host VMware
dan policy bucket yang tidak dapat diakses tetap dicatat belum terverifikasi;
status proteksi branch diperbarui melalui endpoint GitHub publik di bawah.

### Syslog, rotasi dan backup terbaru — 13 Desember 2026

Sumber pengguna: lampiran `833a008d-e022-4605-8c31-6bb436d4f1a0/Pasted text.txt`.
Perintah syslog/timer/stat/awk mulai **14:08:12 WIB** (07:08:12 UTC), metadata
backup Python mulai **14:08:16 WIB** (07:08:16 UTC). Tidak membaca isi log/dump.

| Pemeriksaan | Hasil |
| --- | --- |
| rsyslog.service | enabled, active/running, Result=success, ExecMainStatus=0 |
| logrotate.service | static, inactive/dead, Result=success, ExecMainStatus=0; status ini bukan sendiri bukti job gagal |
| logrotate.timer | Last 13 Desember 07:00:24 WIB; next 14 Desember 07:00 WIB |
| eth-storage-maintenance.timer | Last 13 Desember 03:15:13 WIB; next 14 Desember 03:15 WIB; ini waktu trigger, bukan pemeriksaan hasil service terbaru |
| /var/log/syslog, auth.log, kern.log | syslog:adm 640; ukuran masing-masing 43602, 19845 dan 0 byte |
| /etc/logrotate.d/rsyslog | root:root 644, 248 byte |

Global `/etc/logrotate.conf` memilih weekly, rotate 4, su root adm, create dan
include /etc/logrotate.d. Rule rsyslog yang difilter memilih syslog/mail.log/
kern.log/auth.log/user.log/cron.log, weekly, rotate 4, missingok, notifempty,
compress dan delaycompress. Timer harian memeriksa kebutuhan rotasi; bukan
berarti rule weekly berubah menjadi rotasi harian. Konfigurasi tersedia dan
status service tercatat, tetapi metadata ini belum membuktikan penghapusan
setiap arsip atau retensi aktual seluruh log. Listing 12 file logrotate.d tidak
menunjukkan nama khusus runner; isi selain rule/global yang dipilih belum
diaudit, jadi tidak menyimpulkan tidak ada mekanisme retensi _diag sama sekali.

| Backup pada path yang diperiksa | Hasil metadata |
| --- | --- |
| /var/backups/eth-cms/staging | Folder tidak tersedia; bukan bukti tidak ada backup staging di lokasi/metode lain |
| /var/backups/eth-cms/production | 36 dump, total 4260367 byte, 0 file .partial |
| Dump tertua menurut mtime | 29 November 2026 20:03:45 WIB |
| Dump terbaru menurut mtime | `20261210T092224Z-2314818-c3f3e4af1adc.dump`; 10 Desember 2026 16:22:25 WIB; 221849 byte; root UID/GID 0:0, mode 600 |
| Dua dump sebelumnya yang ditampilkan | 10 Desember 08:51:53 WIB, 196392 byte; 9 Desember 14:31:18 WIB, 189654 byte; keduanya UID/GID 0:0, mode 600 |

**Prioritas:** dump terbaru di folder production berumur sekitar 69 jam
46 menit saat pemeriksaan. Target backup per jam yang diminta untuk setelah
audit belum terbukti diterapkan. Jadwal PostgreSQL khusus tidak terlihat pada
18 timer yang ditampilkan; nama dpkg-db-backup bukan bukti backup database
aplikasi. Pemeriksaan cron sebelumnya tetap bukti bertanggal 11 Desember,
bukan pemeriksaan ulang seluruh scheduler hari ini. Lokasi backup lain,
salinan off-VM, integritas dump, retensi terjadwal dan restore masih belum
terverifikasi. Tidak membaca, menyalin, menghapus, mengunggah atau me-restore
dump. Ketiadaan .partial bukan bukti seluruh backup sukses/teruji.

### GitHub dan akses HTTP publik — pembaruan 13 Desember 2026

Agent membaca endpoint publik GitHub melalui Python urllib tanpa kredensial
pada **14:10:41 WIB**. Ini memperbarui batas akses sebelumnya: endpoint admin
dan log run tetap belum tersedia, tetapi metadata branch/rules/workflow publik
berhasil dibaca.

| Branch | HEAD publik | Protected / enforcement |
| --- | --- | --- |
| dev | `5c908a6542f0240623bc7b9fd81a3343cb63f3b0` | protected=false, protection.enabled=false, required_status_checks.enforcement_level=off, contexts/checks kosong |
| staging | `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9` | Nilai proteksi sama; GET rules/branches/staging menghasilkan [] |
| main | `81e59266688a8d787506d2a8ab05b634932d3b28` | Nilai proteksi sama; GET rules/branches/main menghasilkan [] |

**Temuan terverifikasi dari metadata tersebut:** proteksi branch/required
checks tidak aktif menurut API untuk tiga branch yang dibaca, dan tidak ada
active ruleset rules yang dikembalikan untuk staging/main. Ini memperkuat
keterangan pengguna sebelumnya; tidak lagi hanya mengandalkan halaman Rules
kosong. Daftar pemegang hak write/admin dan kontrol organisasi lain di luar
aturan branch tersebut belum diperiksa. Risiko: aturan PR/review dalam
AGENTS.md belum dipaksakan oleh proteksi branch yang teramati, sementara
push branch rilis memicu helper berhak root di VM.

Endpoint/sumber: `https://api.github.com/repos/ETH-APPS/eth-web/branches/{dev,staging,main}`,
`.../rules/branches/{staging,main}`, `.../actions/workflows`,
`.../actions/runs?per_page=30`. Menurut dokumentasi REST GitHub, protected
mencakup branch protections/rulesets; endpoint rules branch mengembalikan
active rules termasuk level organisasi, bukan evaluate/disabled.
Rujukan: [branches](https://docs.github.com/en/rest/branches/branches),
[rules branch](https://docs.github.com/en/rest/repos/rules#get-rules-for-a-branch).

Workflows API mengembalikan tiga workflow active: Check CRM (`ci-crm.yml`),
Release staging (`deploy-web-staging.yml`) dan Release production
(`deploy-web.yml`). Rename lokal belum muncul di daftar GitHub.
Run rilis terbaru yang ditemukan pada 30 run terbaru:

- [Staging 48746712723](https://github.com/ETH-APPS/eth-web/actions/runs/48746712723):
  push, SHA `812117b…`, completed/success, attempt 3, created 11 Desember
  15:38:57 WIB, updated 16:02:29 WIB. Rentang waktu ini mencakup metadata
  rerun; bukan durasi satu build/attempt. Tidak mengarang sebab attempt sebelumnya.
- [Production 48513814220](https://github.com/ETH-APPS/eth-web/actions/runs/48513814220):
  push, SHA `81e5926…`, completed/success, attempt 1, created 10 Desember
  16:22:10 WIB, updated 16:25:12 WIB.

Pemeriksaan publik pada waktu yang sama, HEAD /api/health, tanpa cookie/auth,
tanpa follow redirect atau membaca body: CMS dan CRM kedua environment HTTP
200, www HTTP 301 menuju ethcargoindo.com/api/health; response melalui
Cloudflare. Web production dan staging HEAD /api/health HTTP 404, lalu
**GET /api/health diuji 14:11:44 WIB dan keduanya HTTP 200**, CF-Cache-Status
DYNAMIC. Jangan menyatakan web mati dari hasil HEAD tersebut. Header noindex,
nofollow ada pada staging dan CMS/CRM; web production tanpa header tersebut
pada respons yang diperiksa. Ini hanya reachability/probe endpoint publik,
bukan verifikasi login/fitur, policy Cloudflare Access atau seluruh konfigurasi
DNS/tunnel. Tidak mengakses endpoint RMB/provider atau isi halaman/data bisnis.

### Repo/worktree lokal — pembaruan 13 Desember 2026

Agent membaca pada **14:13:49 WIB** dengan git --no-optional-locks status,
rev-list, config URL origin yang disanitasi tanpa credential/query, worktree
list, status worktree yang tersedia dan lsof TCP 3000–3003. Tidak fetch atau
mengubah index/worktree. dev HEAD `5c908a6…`, upstream origin/dev, cached
ahead/behind 0/0; HEAD publik dev yang baru dibaca juga sama. Origin tujuan
HTTPS github.com/ETH-APPS/eth-web.git; ini berbeda dari akses SSH 443 helper VM.

| Worktree terdaftar | HEAD / kondisi |
| --- | --- |
| Checkout utama /Users/_ngrhap/dev/wigatha/eth-cargo/eth-web | dev `5c908a6…`; unstaged/untracked dokumentasi dan rename workflow lokal, tidak ada staged change |
| /private/tmp/eth-web-main-cutover | codex/main-cutover `642a600…`; path tidak ada, Git menandai prunable; tidak melakukan prune |
| Kilo cms…/maroon-watcher | detached `3b94858…`; status clean |
| Kilo eth-web…/lean-twilight | detached `81e5926…`; status clean |
| Kilo node-modules…/desert-winterberry | detached `49103c3…`; status clean |
| Kilo web…/resilient-flamingo | detached `bed9961…`; status clean |

Unstaged tracked: penghapusan dua workflow nama lama; perubahan deploy/README,
deploy/cms-production.md, deploy/crm.md, docs/README dan docs/cms/02-deployment-plan.
Untracked: dua workflow nama baru, README.md, docs/audit/ dan
docs/deployment-map.md. Status adalah snapshot, bukan atribusi penulis tiap
perubahan. Worktree/pekerjaan agent lain dipertahankan. lsof tidak menampilkan
listener TCP 3000–3003 dari pemeriksaan user agent; tidak menjalankan aplikasi
dev atau memeriksa database lokal. Runtime dev belum dianggap terverifikasi.

### Snapshot runtime penutup — 13 Desember 2026

Sumber pengguna: lampiran `3537332a-6138-4c0b-bf2a-189fa746be92/Pasted text.txt`.
Docker ps, image inspect dan inspect container dimulai **14:22:53 WIB**
(07:22:53 UTC); query metadata PostgreSQL dan df dimulai **14:23:14 WIB**
(07:23:14 UTC). Lampiran berhenti setelah df -i; hasil docker system df dan
systemctl show maintenance/logrotate yang tertulis pada blok perintah belum
terlihat. Jangan mengisi hasil perintah hanya karena perintah tercantum.

**Container/image:** sebelas container running, delapan aplikasi dan dua
PostgreSQL healthy; cloudflared running tanpa health pada tampilan Docker ps.
Delapan image ID aplikasi sama persis dengan snapshot sebelumnya dan label
SHA sesuai source yang dipetakan. Pembandingan diulang agent menggunakan
Python regex pada lampiran dan daftar delapan ID yang sudah diverifikasi.

| Environment / aplikasi | Tag | Image ID singkat | Label source SHA |
| --- | --- | --- | --- |
| Staging API | eth-cms-api:812117bdeb5f | 5631ba54c2c3… | 812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9 |
| Staging CMS | eth-cms-web:812117bdeb5f | 9e3ae076c99f… | Sama dengan staging API |
| Staging web | eth-web-staging:812117bdeb5f | 902ce73868d9… | Sama dengan staging API |
| Staging CRM | eth-crm:812117bdeb5f | e3c69c5c4c95… | Sama dengan staging API |
| Production API | eth-cms-api:c3f3e4af1adc | 386cf5487610… | c3f3e4af1adcac4168841ed12f267b8f40a60bf7 |
| Production CMS | eth-cms-web:c3f3e4af1adc | 62addf63e7ac… | Sama dengan production API |
| Production web | eth-web-web:81e59266688a | 7817a3856aef… | 81e59266688a8d787506d2a8ab05b634932d3b28 |
| Production CRM | eth-crm:c3f3e4af1adc | 77cc11192614… | Sama dengan production API |

Docker mengembalikan RepoDigests untuk kedelapan image aplikasi dalam bentuk
nama repository lokal @sha256 dengan nilai digest sama seperti image ID pada
snapshot ini. Ini bukti nilai Docker yang dilaporkan, bukan bukti image sudah
dipush ke registry eksternal, ditandatangani, atau build reproducible. ID penuh
ada pada bukti image sebelumnya dan lampiran terbaru.

Cloudflared memakai tag latest, image ID dan RepoDigest
`sha256:faa8e0a1475f137c910be6025f43c8e4092fdd35461b31e19fd1390657a1ff39`.
Label revisi source tidak tersedia; SHA source build vendor **belum
terverifikasi**. Token tetap bind read-only pada path yang sudah dipetakan.

**Koreksi collector:** query image dari agent mengakses .Config.Labels tanpa
guard dan berhenti pada image PostgreSQL yang tidak mempunyai key Labels.
Ini kesalahan format query, bukan kegagalan PostgreSQL. Karena loop memakai
break, ID/digest image PostgreSQL production maupun staging belum tercetak.
Kumpulkan hanya Id/RepoDigests berdasarkan Image ID container, tanpa label
project atau mengasumsikan tag mutable pasti menunjuk image container.

**Koreksi selesai, 13 Desember 2026 14:27:19 WIB** (07:27:19 UTC): pengguna
membaca Image ID masing-masing container PG lalu inspect Id/RepoDigests,
tanpa mengakses Labels. Kedua container memakai image ID
`sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7`
dan RepoDigest
`postgres@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7`.
Kesamaan image tidak menggabungkan database/volume. Source Git build vendor
belum terverifikasi; ini image/digest PostgreSQL yang benar-benar direferensikan
container pada snapshot. Dua output terakhir Docker system df dan status
maintenance/logrotate belum diberikan; dicatat sebagai batas data terbaru pada
laporan, bukan alasan mengklaim mekanismenya berhasil/gagal atau menunda seluruh
inventaris yang sudah tersedia.

Semua container yang diperiksa memakai unless-stopped dan bindings kosong.
Keanggotaan network sesuai snapshot terdahulu: web/API pada network egress
masing-masing environment; API/CMS/PostgreSQL pada internal yang relevan;
web/CMS/CRM/tunnel pada gateway bersama sesuai peran yang telah dicatat.
Volume database tetap eth-cms-staging_postgres_data dan
eth-cms-production_postgres_data, mounted rw ke /var/lib/postgresql/data.
App containers tidak memiliki mount yang ditampilkan.

RestartCount sepuluh container selain PostgreSQL staging tetap 0. PostgreSQL
staging tetap 14, StartedAt tetap 1 Desember 10:15:42 WIB, healthy saat
snapshot; PostgreSQL production StartedAt 29 November 20:03:39 WIB. Tidak
menafsirkan counter lama sebagai kegagalan baru atau riwayat lengkap VM.

| Metadata database | Staging | Production |
| --- | --- | --- |
| Database yang dibaca dalam container PostgreSQL | eth_apps_staging | eth_apps_production |
| Role yang menjalankan query metadata | eth_apps_staging | eth_cms_production |
| server_version | 17.12 (Debian 17.12-1.pgdg12+1) | Sama |
| Migration records / finished / unfinished / rolled_back | 16 / 16 / 0 / 0 | 15 / 15 / 0 / 0 |
| Last finished_at | 11 Desember 2026 11:07:15 WIB | 10 Desember 2026 16:22:28 WIB |

Query memakai PGOPTIONS default_transaction_read_only=on, hanya current_database,
current_user, SHOW server_version dan agregat metadata _prisma_migrations.
Ini role/database sesi inspeksi PostgreSQL, bukan pembuktian ulang credential
atau role koneksi API. Nama migration lengkap cocok dengan source pada
pemeriksaan 12 Desember; pembaruan ini memeriksa agregat, bukan checksum SQL
atau schema drift. Tidak membaca isi tabel pelanggan atau menjalankan migration.

**Disk:** backup production dan path volume production masih pada filesystem
yang sama `/dev/mapper/ubuntu--vg-ubuntu--lv`, ext4 /, total 98G, used 38G,
available 56G, use 41%; inode total 6553600, used 1022057, free 5531543,
use 16%. Dibanding snapshot lama used 69G/use 74%, pemakaian turun, tetapi
penyebabnya **belum diketahui**; agent tidak menjalankan cleanup/prune/deploy.
Jangan menyimpulkan retensi sudah dibenahi atau backup menjadi off-VM karena
disk lebih longgar. Data Docker/cache terbaru dan hasil service maintenance
terakhir menunggu keluaran yang belum terlihat di lampiran.

## Konteks pengguna

Dicatat dari percakapan 11 Desember 2026:

- Project banyak dibangun dengan AI. Pengguna ingin memahami kode, CI/CD, dan
  deployment serta menilai praktiknya sambil belajar.
- Status keamanan dan backup belum diketahui pengguna. Ini pertanyaan audit,
  bukan bukti bahwa sistem aman ataupun tidak memiliki backup.
- Pengguna memiliki akses VM; agent belum berhasil autentikasi SSH.
- Provider RMB hanya untuk production karena kuota. Jangan mengaktifkan
  provider staging atau menghabiskan kuota untuk diagnosis. Kurs expired
  staging menjadi batas pengujian yang diterima saat ini.
- Satu fitur di staging menunggu pembahasan Senin sebelum production. Identitas
  fitur/SHA belum dikonfirmasi; jangan menganggap branch harus sama.
- Akses staging akan diperiksa pada tahap keamanan.

## Urutan audit

Hari pertama diarahkan ke tahap 0–3; hari kedua ke tahap 4–6. Jika pembahasan
butuh lebih lama, lanjutkan dari tahap terakhir. Temuan berdampak langsung pada
data atau akses didahulukan tanpa memperbaikinya diam-diam.

| Tahap | Pertanyaan | Bukti / hasil yang dicari | Status |
| --- | --- | --- | --- |
| 0. Pahami peta | Web, CMS, API, database, Docker, dan VM mengerjakan apa? | Telusuri satu request sederhana; pengguna bisa menjelaskan alurnya dengan kata sendiri. | Dasar aplikasi, SHA, VM/image/container dan volume dipahami; network, storage dan alur CI/CD sudah dibahas. Batas pemahaman tiap konsep tetap dicatat terpisah |
| 1. Cocokkan runtime | Versi apa yang aktif? Fitur apa yang belum dipromosikan? | Source SHA, run GitHub, image revision/ID/digest, container/health, kecocokan helper dan Compose VM dengan source. | Delapan image dipetakan; enam Compose aktif dan 12 file bundle cocok dengan source. Versi launcher historis teridentifikasi; manifest production CMS/API dan CRM cocok dengan image yang diperiksa. Batas label/provenance, timestamp snapshot dan verifikasi lain tetap dicatat |
| 2. Backup dan pemulihan | Kalau VM/database rusak, data bisa kembali sampai kapan? | Jadwal, metadata backup terakhir, salinan di luar VM, retensi, cakupan database/file Spaces, bukti restore, kebutuhan RPO/RTO. | Pembaruan 13 Desember: 36 dump production di folder yang diperiksa, terbaru 10 Desember (~70 jam); folder staging konvensional tidak tersedia. Jadwal per jam/off-VM/restore belum terbukti |
| 3. Keamanan akses dan VM | Siapa bisa masuk dan bagian mana terbuka? | SSH/sudo, akun deploy/runner, firewall/port, jaringan Docker, lokasi/permission secret, akses staging, CPU/RAM/disk, volume dan retensi log. | Socket host, UFW/SSH baseline, sudo operator/runner, owner helper dan permission konfigurasi dipetakan. Health/log, kapasitas dan resource diperiksa; tidak ada limit eksplisit pada field Docker yang dibaca. Akses staging, kontrol lain dan beban puncak masih terbuka |
| 4. CI/CD dan rilis | Apa yang diperiksa sebelum rilis? Apa yang terjadi saat gagal? | PR/proteksi branch, approval, test gate tiap aplikasi, hak runner/root, build/promosi image, migration, health check, rollback dan dependensi image. | CI PR khusus CRM; source build/health/rollback dipetakan. API publik 13 Desember menunjukkan dev/staging/main protected=false dan required checks off; active rules staging/main kosong. Aktor write/admin, log run gagal dan bukti uji pemulihan masih terbuka |
| 5. Keamanan dan kualitas kode | Bagaimana request salah atau pengguna tanpa izin ditangani? | Auth/sesi/permission → validasi/upload/HTML → database/provider → error/log → tes dan struktur frontend/backend. Satu alur per sesi. | Pembacaan awal login CMS/API dicatat; ditunda atas arahan pengguna 13 Desember untuk melanjutkan CI/CD/server/VM dahulu. Cakupan kode belum selesai |
| 6. Prioritas perbaikan | Mana yang perlu segera dan mana yang bisa nanti? | Risiko dengan bukti/dampak, tradeoff, rencana perbaikan/verifikasi, dan runbook yang diperbarui. | Prioritas awal CI/CD dan pemulihan dicatat di bawah; masih dapat berubah setelah audit kode dan bukti yang belum tersedia |

Best practice dinilai dari kebutuhan: melindungi data, membatasi akses, melacak
rilis, mendeteksi kegagalan, dan memungkinkan pemulihan. Menambah tool atau
memperumit arsitektur tidak otomatis memperbaiki hasil.

## Ringkasan awal CI/CD dan tindak lanjut — 12 Desember 2026

Ini rangkuman pemeriksaan source rilis staging `812117b…`, production
`81e5926…`, dan bukti VM bertanggal pada bagian rinci. Tidak melakukan
pemeriksaan VM baru atau memicu rilis saat merangkum. Peta belajar singkat ada
di [deployment-map.md](../deployment-map.md).

**Yang telah dicocokkan:** workflow menyerahkan SHA ke launcher, enam bundle
helper/Compose cocok dengan source masing-masing, dan metadata rilis/image
production CMS/API serta CRM konsisten dengan container yang diperiksa.
Staging memiliki empat image aplikasi berlabel `812117b…` pada snapshot
09:37:48 WIB. Ini bukti inventaris/provenance yang tersedia, bukan penilaian
seluruh kode aman atau seluruh fitur benar.

| Urutan audit/tindak lanjut | Fakta dan batas bukti | Dampak / langkah berikutnya |
| --- | --- | --- |
| 1. Gate rilis dan akses GitHub | `ci-crm.yml` memeriksa CRM pada PR yang sesuai filter path; source tiga workflow belum memanggil lint/test API/CMS/web sebelum merge. Pembaruan API publik 13 Desember: dev/staging/main protected=false, required checks off; active rules staging/main kosong. Workflow push rilis tidak mengaitkan job dengan GitHub environment approval. | Lengkapi cakupan CI dan rancangan proteksi melalui pengelola berwenang setelah audit. Helper pinned SHA berjalan sebagai root; kontrol siapa boleh mengubah/merilis source deploy adalah bagian penting batas kepercayaan, meski sudo runner dibatasi. |
| 2. Pemulihan dan migration | Production helper membuat backup sebelum migration. Dump lokal dan database teramati pada filesystem VM yang sama. Backup berkala/off-VM privat/restore belum terbukti; target pengguna per jam belum diterapkan. Rollback helper mengembalikan image aplikasi, bukan database. | Verifikasi tujuan backup privat, retensi dan pemulihan terisolasi. Audit kompatibilitas migration dengan API lama dan kebutuhan pemulihan jika rollback image tidak cukup. Jangan menganggap rollback pasti berhasil atau tanpa jeda layanan. |
| 3. Cakupan pemeriksaan hasil rilis | API health memakai SELECT 1, CMS health mengembalikan status ok; web memeriksa dua rute artikel dengan status HTTP, CRM memeriksa halaman placeholder/health. | Audit tes perilaku fitur dan cakupan probe; status healthy/HTTP 200 belum membuktikan login, tarif, upload atau seluruh fitur bekerja. Tes yang menulis hanya dipertimbangkan di environment/data uji terisolasi pada tahap terpisah. |
| 4. Kapasitas build dan retensi | Maintenance storage pernah selesai sukses tetapi memilih nol kandidat image karena aturan proteksi, termasuk referensi manifest CRM. Cleanup lifecycle terakhir workflow dapat dilewati jika step sebelumnya gagal; cache build memiliki mekanisme prune tersendiri. | Benahi referensi/retensi dan ukuran image migration setelah audit; target satu versi rollback selain aktif tetap menjaga artifact promosi/inflight. Log run gagal detail belum tersedia, jadi sebab setiap kegagalan disk tidak dipastikan. |
| 5. Penyederhanaan file | Pengguna menyetujui target satu helper seluruh stack dan evaluasi satu template Compose. File gabungan belum dibuat; struktur sekarang punya fungsi valid yang perlu dipertahankan. | Refactor setelah audit membawa gate SHA, isolasi environment/volume, perbedaan build/promosi, backup/migration, health dan penanganan gagal. Penyatuan helper bukan bukti deployment menjadi atomik atau lebih cepat. |

Rujukan source utama: `.github/workflows/ci-crm.yml`, workflow release
staging/production pada SHA di atas (nama lokal setelah rename
`deploy-staging.yml`/`deploy.yml`), `deploy/release-launcher.sh`,
`deploy/deploy-cms-staging.sh`, `deploy/deploy-cms-production.sh`,
`deploy/deploy-web-staging.sh`, `deploy/deploy-web.sh`, `deploy/deploy-crm.sh`
dan `deploy/storage-lifecycle.py`. Output sudo/systemctl/docker/manifest,
metadata backup, filesystem dan batas akses GitHub dicatat bersama waktu di
bagian bukti masing-masing. Mekanisme source tidak otomatis dianggap pernah
berhasil diuji di VM.

Rencana audit kode setelah pembahasan CI/CD/VM: satu alur **login CMS → API**,
membaca autentikasi, sesi dan pengecekan permission di server. Pembacaan awal
sudah dicatat, kelanjutannya ditunda atas arahan pengguna 13 Desember. Jangan
mencoba login, menggunakan token/sesi pengguna, mengubah permission atau menulis
data saat inventaris read-only. Audit CI/CD belum dinyatakan tuntas:
identitas pemegang hak write/admin, kontrol GitHub yang belum tercakup,
kualitas test, bukti rollback/restore dan beberapa kontrol runtime masih terbuka.

## Catatan belajar

**Belum dibahas** berarti belum ada konfirmasi, bukan penilaian bahwa pengguna
tidak tahu. Setelah pengguna mengatakan sudah paham, simpan penjelasan singkat
dan contoh project. Jika masih belum jelas, tambahkan contoh pada topik itu saja.

| Topik | Pemahaman | Pegangan awal |
| --- | --- | --- |
| Web/CMS → API → database | Sudah dipahami; konfirmasi pengguna 11 Desember 2026 | Web untuk landing page publik; CMS mengatur konten web; keduanya memakai API yang mengakses database. |
| Object storage dan database | Belum dibahas | Database menyimpan catatan terstruktur; object storage menyimpan file seperti gambar. |
| VM, image, container, volume | Konsep dipahami; konfirmasi pengguna 11 Desember 2026. Teknis sedang dibahas. | VM komputer server; image paket aplikasi; container proses yang memakai paket; volume menyimpan data di luar umur container. |
| Build aplikasi dan empat Dockerfile | Dipahami; konfirmasi pengguna 11 Desember 2026 | Node berasal dari base image siap pakai; yang dibangun aplikasi. Paket tiap aplikasi terpisah, base layer dapat berbagi cache. Optimasi build ditunda ke tahap CI/CD. |
| SHA commit dan source SHA image | Sudah dipahami; konfirmasi pengguna 11 Desember 2026 | Git menghitung ID setiap commit, termasuk merge commit baru. Helper menyalin SHA source ke label image; image ID mengidentifikasi paket yang berbeda dari commit. |
| Branch dan promosi artifact | Sedang dibahas | Source SHA production dapat berbeda dari SHA artifact staging yang dipromosikan; cocokkan bukti rilis dan image aktif. |
| Pengelompokan deployment | Dipahami; konfirmasi pengguna 11 Desember 2026 | Satu workflow per environment mengoordinasikan helper CMS/API, web, dan CRM. API punya image/container sendiri, tetapi helper dan Compose digabung dengan CMS. |
| Template Compose per environment | Dipahami dalam diskusi; pengguna meminta pola CMS diterapkan pada web dan CRM setelah audit selesai | Satu template dapat dipakai staging/production dengan parameter berbeda; project/container/network/volume tetap terpisah sesuai konfigurasi masing-masing. |
| Rilis image aplikasi | Dipahami; konfirmasi pengguna 11 Desember 2026 | Rilis memproses API/CMS, web dan CRM; tidak hanya web. Build dapat memakai cache atau image yang tersedia. |
| Retensi image lama | Dipahami; pengguna mengonfirmasi dan meminta optimasi setelah audit | Build beberapa rilis menambah artifact; retensi adalah perlindungan minimum, bukan batas total image. Kebutuhan aktif/promosi/rollback tetap dilindungi. |
| Network Docker | Sudah dibahas satu per satu; pengguna mengidentifikasi kebutuhan CMS mengakses API melalui app, bukan jaringan database. Pemahaman lengkap belum diuji. | Tunnel untuk akses aplikasi; app untuk komunikasi web–API dan jalur keluar; internal untuk kelompok database. |
| Volume database | Dasar dipahami melalui tiga jawaban skenario pada 11 Desember 2026 | Ganti container dengan volume sama mempertahankan data; disk VM rusak dapat menghilangkan volume; volume baru kosong tidak berarti volume lama terhapus, periksa mount dan gunakan kembali volume yang benar. |
| CI: build dan tes perilaku | Perbedaan dasar dipahami; konfirmasi pengguna 12 Desember 2026 | Kalkulator dapat berhasil dibangun/dibuka walaupun logika ongkir salah. Build bukan bukti hasil perhitungan benar; tes perlu memeriksa hasil terhadap ekspektasi. |
| CI otomatis | Dasar dipahami; pengguna mengonfirmasi 12 Desember 2026 setelah penjelasan ditulis versus dijalankan | Test tersedia di repository belum berarti dijalankan CI; workflow harus memanggil perintahnya. Test ada, test berjalan, test lolos dan check diwajibkan adalah hal berbeda. |
| CD, migration, rollback | Penjelasan awal diberikan; pemahaman menyeluruh belum dikonfirmasi | CD mengirim versi aplikasi; migration mengubah struktur/data database. Mengembalikan aplikasi belum tentu mengembalikan database. |
| Backup, restore, RPO/RTO | Kebutuhan backup dipahami dari skenario kerusakan disk; praktik restore dan RPO/RTO belum dibahas | Volume bukan backup. Salinan di luar disk/VM diperlukan untuk menghadapi kehilangan VM; pemulihan tetap perlu diuji. |
| Auth, permission, secret, noindex | Belum dibahas | Identitas, izin ruangan, dan kunci berbeda peran. Noindex meminta mesin pencari tidak mengindeks; bukan kunci akses. |

### SHA: identitas revisi source dan identitas image

Pengguna telah mengonfirmasi memahami SHA dan meminta lanjut memeriksa label
image API/CMS/CRM pada 11 Desember 2026. Ringkasan: Git menghitung SHA saat
commit dibuat; merge commit baru mendapat SHA baru, sedangkan fast-forward
hanya memindahkan penunjuk branch. Helper menyalin SHA tersebut ke label image.
Penjelasan di bawah dipertahankan sebagai referensi belajar.

SHA adalah keluarga algoritma hash: menghitung kode identitas dari suatu input.
Dalam percakapan ini, “SHA commit” berarti ID commit Git. Commit seperti
catatan revisi tersimpan: mencatat snapshot source, hubungan dengan revisi
sebelumnya, serta metadata seperti penulis dan pesan commit.

Analogi: source adalah resep, commit adalah revisi resep yang disimpan dengan
nomor identitas otomatis, image adalah paket hasil masak. `source_sha` pada
image adalah label yang menyebut revisi resep asalnya.

Contoh web staging: `d0fe1565ae9bc8ad4d20fade3dfa5aae749ade88` adalah ID
commit source; `d0fe1565ae9b` pada tag image adalah singkatan awal ID itu.
Image ID `sha256:7c673bca...` mengidentifikasi image, bukan commit Git.
Keduanya mengidentifikasi objek berbeda, jadi tidak dibandingkan sebagai
angka yang harus sama. Label `source_sha` menghubungkan image ke commit.

Alur pemeriksaan: SHA pemicu GitHub Actions → label source SHA image → image
yang dipakai container. Label adalah keterangan build yang kita cocokkan,
bukan bukti keamanan. Commit berbeda bisa memiliki source tree sama karena
metadata/riwayat merge berbeda; hasil build dari commit sama pun belum tentu
menghasilkan image ID sama.

## Titik awal bukti

Snapshot inventaris **11 Desember 2026 sekitar 10.47–10.49 WIB** dari pemeriksaan
di chat sebelumnya; belum diperiksa ulang setelahnya:

- GitHub API melaporkan run [staging 48511764969](https://github.com/ETH-APPS/eth-web/actions/runs/48511764969)
  dan [production 48513814220](https://github.com/ETH-APPS/eth-web/actions/runs/48513814220)
  sukses, masing-masing dengan source `c3f3e4af1adcac4168841ed12f267b8f40a60bf7`
  dan `81e59266688a8d787506d2a8ab05b634932d3b28`.
- GET `/api/health` web/CMS/CRM di kedua environment HTTP 200. Ini belum
  membuktikan semua dependency sehat atau identitas image aktif.
- GET `/api/rmb-rate` production HTTP 200; staging HTTP 503
  `RMB_RATE_EXPIRED`. Keputusan pengguna tentang kuota dicatat di atas.
- API proteksi branch HTTP 401; SSH VM ditolak autentikasi. Enforcement
  GitHub dan keadaan internal VM belum terverifikasi.
- Repository berubah setelah snapshot tersebut. Jangan memakai SHA inventaris
  sebagai klaim head/runtime terbaru; periksa lagi pada tahap 1.

Belum ada temuan yang ditutup melalui perbaikan dalam tahap dokumentasi ini.

## Format hasil berikutnya

Tambahkan catatan singkat per topik: **tanggal/waktu**, apa yang diperiksa,
sumber file/perintah, hasil yang sudah disaring, kesimpulan, batas verifikasi,
pemahaman pengguna, dan tindakan berikutnya. Bedakan **terverifikasi**,
**keterangan pengguna/dokumentasi**, dan **dugaan**. Tutup temuan hanya setelah
ada bukti verifikasi yang sesuai.

## Contoh teknis pertama: web menjadi container

11 Desember 2026, dibaca dari source lokal; belum dicocokkan dengan file VM.
Pengguna meminta penjelasan teknis disertai lokasi file.

| File | Peran |
| --- | --- |
| [apps/web/Dockerfile](../../apps/web/Dockerfile) | Instruksi membuat image: Node 24, instal dependency sesuai lockfile, build Nuxt, salin `.output` ke tahap runtime, jalankan dengan user `node`. |
| [deploy/web.compose.yaml](../../deploy/compose/apps.compose.yaml) | Konfigurasi menjalankan image web production: nama/tag image, environment, network, restart policy, health check, dan rotasi log. |
| [deploy/deploy-web.sh](../../deploy/release/deploy-stack.sh) | Helper yang memilih SHA/tag, membangun atau memakai ulang image, lalu menjalankan Compose. Ini script deployment, jangan dijalankan sebagai pemeriksaan. |
| [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml) | Pemicu push main/manual; runner memanggil launcher VM. Detail launcher dibahas pada tahap CI/CD. |

Dockerfile mendefinisikan cara membangun paket; Compose mendefinisikan cara
menjalankan paket. `EXPOSE 3000` pada Dockerfile tidak membuka port host dengan
sendirinya. Compose web production ini tidak memiliki `ports`; akses publik
dirancang melalui tunnel/jaringan Docker. Kecocokan runtime perlu bukti VM.

Output `sudo docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'`
telah diterima dari pengguna; ringkasan awal ada di bawah. Image ID dan label
revision kemudian dicocokkan pada catatan lanjutan, termasuk pembaruan staging
812117b pada 12 Desember. Snapshot awal bukan klaim runtime terbaru.

## Bukti VM dan build dari pengguna — 11 Desember 2026

Sumber: output `sudo docker ps` yang ditempel pengguna dan lampiran log berjudul
“Release CMS/API then web staging succeeded ... in 8m 28s”. Waktu eksekusi
absolut tidak disertakan; umur container dan waktu relatif UI tidak dijadikan
timestamp rilis. Ini bukti yang dikirim pengguna, bukan inspeksi langsung agent.

| Environment | Image yang tercantum di docker ps | Status pada output |
| --- | --- | --- |
| Staging | API `eth-cms-api:d0fe1565ae9b`, CMS `eth-cms-web:d0fe1565ae9b`, web `eth-web-staging:d0fe1565ae9b`, CRM `eth-crm:d0fe1565ae9b` | Keempat container healthy, umur 18–21 menit |
| Production | API `eth-cms-api:c3f3e4af1adc`, CMS `eth-cms-web:c3f3e4af1adc`, web `eth-web-web:81e59266688a`, CRM `eth-crm:c3f3e4af1adc` | Keempat container healthy, umur 19 jam |
| Database | PostgreSQL `postgres:17-bookworm`, satu container per environment | Keduanya healthy, umur 10/11 hari |
| Tunnel | `cloudflare/cloudflared:latest` | Up 7 hari; tidak menampilkan health status |

Kolom port hanya menunjukkan `3000/tcp`, `3001/tcp`, atau `5432/tcp`, tanpa
pemetaan host seperti `0.0.0.0:3000->3000/tcp`. Output ini tidak menunjukkan
port host dipublikasikan untuk container tersebut, tetapi bukan audit firewall.
Tidak adanya container migration pada `docker ps` bukan bukti migration tidak
berjalan; perintah ini hanya menampilkan container aktif.

Log staging menyebut source `d0fe1565ae9bc8ad4d20fade3dfa5aae749ade88`, merge
PR #84. Log melaporkan migration `20261210140300_cargo_shipping_rates` diterapkan
dan “All migrations have been successfully applied.” Ini bukti pada waktu run,
bukan query status migration sekarang. Log CRM mencatat artifact SHA yang sama
dan image `sha256:63c4c01a53c649785848eb0a66bae5fd543548a43fbe5f4c61967c47f1e4f85c`;
identitas image container aktif belum dicocokkan. Output tidak cukup untuk
menetapkan identitas seluruh fitur yang menunggu pembahasan Senin.

Langkah belajar berikutnya masih dalam Docker: baca identitas runtime web
staging dan production, kemudian aplikasi lain. `docker ps` memberi ringkasan;
`docker inspect` dengan field terpilih memberi nama image/tag dan image ID yang
dipakai container. Tag dapat berpindah; image ID mengidentifikasi image lokal.
Pemeriksaan label source SHA dilakukan sesudahnya. Jangan cetak seluruh inspect.

Hasil berikutnya dari pengguna pada percakapan 11 Desember 2026 (waktu
eksekusi VM tidak disertakan): `sudo docker inspect` dengan field `.Name`,
`.Config.Image`, dan `.Image` menunjukkan:

| Container | Image/tag saat container dibuat | Image ID yang dipakai |
| --- | --- | --- |
| `eth-web-staging-staging-web-1` | `eth-web-staging:d0fe1565ae9b` | `sha256:7c673bcad397cc9c53e48bab6e8c3285bb86134e21299ebd2f94dbbfcabcd288` |
| `eth-web-web-1` | `eth-web-web:81e59266688a` | `sha256:7817a3856aef66727e9ffafeeb80fdcc9d7e346515d73ee5ebc6218e69c53545` |

Kesimpulan dari output pengguna: kedua container menggunakan image berbeda.
Ini sesuai kemungkinan versi environment berbeda, bukan bukti regresi.
Output lanjutan `sudo docker image inspect` dari pengguna pada percakapan
11 Desember 2026, tanpa waktu eksekusi absolut, mencatat label
`org.opencontainers.image.revision` lewat kedua image ID tersebut:

- Web staging: `d0fe1565ae9bc8ad4d20fade3dfa5aae749ade88`, cocok dengan source
  dalam lampiran log rilis staging PR #84.
- Web production: `81e59266688a8d787506d2a8ab05b634932d3b28`, cocok dengan
  source run production 48513814220 yang dibaca sebelumnya melalui GitHub API.

Rantai container → image ID → label revisi → source rilis web sudah cocok
berdasarkan bukti yang tersedia. Label adalah metadata saat build, bukan
attestation independen atau bukti build reproducible. Image ID Docker tidak
otomatis sama dengan manifest digest di log. Ini belum menyimpulkan keamanan
atau ketepatan konfigurasi aplikasi yang berjalan.

Penjelasan lanjutan: environment staging memiliki image web, API, CMS, dan CRM
terpisah, ditambah image migration API. Akhiran tag rilis yang sama tidak
berarti satu image memuat semua aplikasi. Pemeriksaan web belum memverifikasi
identitas runtime API/CMS/CRM.

Output `sudo docker inspect` berikutnya dari pengguna pada percakapan
11 Desember 2026, tanpa waktu eksekusi absolut, melengkapi identitas runtime:

| Container | Image/tag | Image ID yang dipakai |
| --- | --- | --- |
| `eth-cms-staging-api-1` | `eth-cms-api:d0fe1565ae9b` | `sha256:c1df80208a23d7bdeaa4b7d92eaa4675611ce0b92aa6aa6b1d6748a014844c24` |
| `eth-cms-staging-cms-1` | `eth-cms-web:d0fe1565ae9b` | `sha256:b3d32b527d35cada9a8b3f630db736dc825b0bc03882220384f173edb777eaaa` |
| `eth-crm-staging-crm-staging-1` | `eth-crm:d0fe1565ae9b` | `sha256:63c4c01a53c649785848eb0a66bae5fd543548a43fbe5f4c61967c47f1e4f85c` |
| `eth-cms-production-api-1` | `eth-cms-api:c3f3e4af1adc` | `sha256:386cf5487610e08c572a3e9172bb1746a68082aade860a11d57fe760d847da4c` |
| `eth-cms-production-cms-1` | `eth-cms-web:c3f3e4af1adc` | `sha256:62addf63e7ac2e5250804e9ccd8c8b0a83beb15a37879f8cecc55800a781144a` |
| `eth-crm-production-crm-production-1` | `eth-crm:c3f3e4af1adc` | `sha256:77cc1119261445b591024cc2fd3da5d70cf16f81dc055efe4d9131549b3105a6` |

Image ID API staging cocok dengan nilai manifest list pada export log build
API; ID CRM staging cocok dengan nilai image pada baris akhir helper CRM.
Ini perbandingan khusus run tersebut, bukan aturan bahwa semua image ID
selalu sama dengan manifest digest.
Output lanjutan `sudo docker image inspect` dari pengguna pada percakapan
11 Desember 2026 (waktu eksekusi absolut tidak disertakan) menunjukkan:

| Image runtime | Label source SHA |
| --- | --- |
| API, CMS, CRM staging — masing-masing ID pada tabel di atas | `d0fe1565ae9bc8ad4d20fade3dfa5aae749ade88` |
| API, CMS, CRM production — masing-masing ID pada tabel di atas | `c3f3e4af1adcac4168841ed12f267b8f40a60bf7` |

Label staging cocok dengan source log rilis PR #84. Label production menunjuk
source run staging 48511764969 yang dibaca pada inventaris awal; source tree
commit tersebut sama dengan commit rilis production 81e5926 pada pemeriksaan
Git lokal sebelumnya. Ini konsisten dengan promosi artifact, tetapi belum
membuktikan transaksi promosi tertentu tanpa run/manifest production.

API/CMS/CRM production dirancang memakai artifact staging sebelumnya.
SHA artifact tidak harus sama dengan SHA merge main, dan image-nya tidak harus
sama dengan staging sekarang yang sudah mendapat rilis baru. Bukti promosi
perlu dicocokkan dengan run/manifest production pada tahap CI/CD.

### Network Docker aplikasi, database dan tunnel

Sumber: output pengguna dari `sudo docker inspect` dengan field `.Name` dan
nama `.NetworkSettings.Networks`, diterima pada percakapan 11 Desember 2026;
waktu eksekusi absolut tidak disertakan.

| Container | Network yang terhubung |
| --- | --- |
| `eth-web-staging-staging-web-1` | `eth-cms-staging_egress`, `eth-web_default` |
| `eth-cms-staging-api-1` | `eth-cms-staging_egress`, `eth-cms-staging_internal` |
| `eth-web-web-1` | `eth-cms-production_egress`, `eth-web_default` |
| `eth-cms-production-api-1` | `eth-cms-production_egress`, `eth-cms-production_internal` |
| `eth-cms-staging-cms-1` | `eth-cms-staging_internal`, `eth-web_default` |
| `eth-cms-production-cms-1` | `eth-cms-production_internal`, `eth-web_default` |
| `eth-crm-staging-crm-staging-1` | `eth-web_default` |
| `eth-crm-production-crm-production-1` | `eth-web_default` |
| `eth-cms-staging-postgres-1` | `eth-cms-staging_internal` |
| `eth-cms-production-postgres-1` | `eth-cms-production_internal` |
| `eth-web-named-tunnel-cloudflared-1` | `eth-web_default` |

Web dan API berbagi network egress environment masing-masing, cocok dengan
Compose repository. Tidak terlihat koneksi langsung web staging ke network API
production atau sebaliknya pada output ini. Kedua web berbagi `eth-web_default`
untuk jalur tunnel menurut konfigurasi repository; staging/production tidak
sepenuhnya terpisah pada semua jaringan. Keanggotaan network saja belum
membuktikan destination URL, konektivitas request, atau isolasi firewall.
Flag network diverifikasi pada output lanjutan di bawah, bukan dari namanya.

Keanggotaan tujuh container tambahan berasal dari output lanjutan pengguna
pada percakapan 11 Desember 2026, tanpa waktu eksekusi absolut. Database hanya
terhubung ke network internal masing-masing pada output ini; CMS berbagi
network tersebut dengan API dan database. Tunnel, kedua CMS/CRM/web berada
di `eth-web_default`, sesuai Compose repository. Keanggotaan CMS pada network
database tidak berarti aplikasi CMS melakukan query database langsung; akses
kode aplikasi yang dirancang tetap melalui API. Ini juga bukan bukti database
tidak dapat dijangkau melalui host atau jalur lain.

Output lanjutan pengguna dari `sudo docker network inspect` pada percakapan
11 Desember 2026, tanpa waktu eksekusi absolut:

| Network | Driver | Internal |
| --- | --- | --- |
| `eth-cms-staging_internal` | `bridge` | `true` |
| `eth-cms-production_internal` | `bridge` | `true` |
| `eth-cms-staging_egress` | `bridge` | `false` |
| `eth-cms-production_egress` | `bridge` | `false` |
| `eth-web_default` | `bridge` | `false` |

Flag internal dan driver egress sesuai deklarasi pada `deploy/cms.compose.yaml`
bagian `networks`. Checksum Compose CMS VM telah cocok dengan source pada
pemeriksaan berikutnya di bawah.
Mount database dan path Compose telah dibaca dari metadata container di bawah.
Pengguna meminta pengumpulan/cocokkan bukti dilanjutkan dahulu, lalu penjelasan
konsep diulang setelah peta jelas. Belum ada perubahan network yang dilakukan.

Pembahasan lanjutan: nama `egress` pada project ini mencakup dua fungsi:
komunikasi lokal web–API dan jalur keluar API menuju provider. Web–API pada
network yang sama tidak perlu melewati internet. Pengguna meminta penamaan
yang lebih mudah dibaca; catat untuk setelah audit, belum ubah network VM.
Usulan nama berdasarkan environment dan fungsi, tanpa prefix CMS:
`eth-staging-app` dan `eth-production-app` untuk network yang sekarang bernama
`eth-cms-staging_egress` dan `eth-cms-production_egress`. Nama masih usulan,
bukan keputusan bahwa topologi existing sudah lolos audit.

Rujukan pola komunikasi network bersama dan pemisahan frontend/backend:
[Docker Compose networks](https://docs.docker.com/reference/compose-file/networks/),
dibaca 11 Desember 2026. Pola ini didukung Docker, tetapi validitas mekanisme
bukan penetapan desain keseluruhan paling tepat atau sistem aman. Audit masih
perlu menilai jaringan tunnel bersama kedua environment, keanggotaan CMS pada
jaringan database, serta kebutuhan koneksi masing-masing layanan. Perubahan
nama kelak harus memperbarui Compose/helper dan menjaga koneksi runtime.

Keputusan target pengguna untuk setelah audit: CMS staging/production mengakses
API melalui network app environment masing-masing, lalu dilepas dari network
internal database. Sebelum diterapkan, verifikasi base URL API, resolusi nama,
akses login/sesi dan fitur CMS, dependensi helper/probe serta perilaku rilis
dan rollback. Pertahankan jalur tunnel menuju CMS. Target network database
dibatasi ke layanan yang memerlukan database, termasuk API dan migration.
Belum mengubah Compose, koneksi container, atau layanan VM.

### Penyimpanan PostgreSQL dan source Compose

Pemahaman pengguna sudah diuji dengan tiga skenario: container diganti dengan
volume sama, disk VM rusak total, dan container memakai volume baru kosong
sementara volume lama masih ada. Ketiga jawaban sesuai konsep dasar; pengguna
mengidentifikasi perlunya backup dan koreksi pemilihan volume. Tidak ada
penggantian volume atau pemulihan database nyata yang dijalankan dalam diskusi.
Saat refactor Compose nanti, pertahankan referensi volume existing dan validasi
mount sebelum menerima deployment; database kosong tidak otomatis berarti
data di volume lama hilang.

Sumber: output `sudo docker inspect` dari pengguna pada percakapan 11 Desember
2026, tanpa waktu eksekusi absolut. Field yang dibaca hanya path Compose pada
label container dan metadata mount, bukan isi database atau environment.

| Environment | Compose pada label container | Named volume | Lokasi host |
| --- | --- | --- | --- |
| Staging | `/etc/eth-cms/staging/cms.compose.yaml` | `eth-cms-staging_postgres_data` | `/var/lib/docker/volumes/eth-cms-staging_postgres_data/_data` |
| Production | `/etc/eth-cms/production/cms.compose.yaml` | `eth-cms-production_postgres_data` | `/var/lib/docker/volumes/eth-cms-production_postgres_data/_data` |

Kedua mount bertipe `volume`, target `/var/lib/postgresql/data`, cocok dengan
deklarasi volume pada `deploy/cms.compose.yaml`. Volume berbeda untuk kedua
environment. Ini bukti lokasi data persisten, bukan bukti backup atau restore.
Label Compose mencatat path saat container dibuat; isi file VM diperiksa
dengan checksum pada output lanjutan berikut.

Perhitungan SHA-256 read-only dari object Git lokal untuk
`deploy/cms.compose.yaml` pada source staging
`d0fe1565ae9bc8ad4d20fade3dfa5aae749ade88` dan source rilis production
`81e59266688a8d787506d2a8ab05b634932d3b28` menghasilkan nilai yang sama:
`5bcc27c5f54c54eb0ceeffd2f2d7cc68466ed14faffa3fd4219589a36c99b97e`.
Metode: `git show <source-sha>:deploy/cms.compose.yaml`, lalu hash byte output
dengan Python hashlib.sha256; tidak mengubah checkout. Output `sudo sha256sum`
kedua path Compose VM yang dikirim pengguna pada percakapan 11 Desember 2026
(tanpa waktu eksekusi absolut) memberikan checksum sama persis di atas.
Dengan bukti ini, isi file Compose CMS staging/production pada saat dibaca
cocok byte per byte dengan source rilis masing-masing. Ini belum memverifikasi
nilai env atau seluruh konfigurasi container yang telah dibuat.

Pemeriksaan berikutnya adalah Compose web/CRM. Ekspektasi dihitung dari object
Git memakai metode yang sama; source staging `d0fe1565ae9bc8ad4d20fade3dfa5aae749ade88`,
source production `81e59266688a8d787506d2a8ab05b634932d3b28`:

| Path VM yang akan diperiksa | Source repository | SHA-256 yang diharapkan |
| --- | --- | --- |
| `/etc/eth-web/staging/web.compose.yaml` | `deploy/web-staging.compose.yaml` | `96b54b8353617831fcc4e34d67bb96d59a8752b204af784211475b8563933194` |
| `/etc/eth-web/web.compose.yaml` | `deploy/web.compose.yaml` | `ece74dcd923f4fe8b8c0578eba2dca2fdd5182241faf2e7fdae77db72aaf2458` |
| `/etc/eth-crm/staging/crm.compose.yaml` | `deploy/crm-staging.compose.yaml` | `ba46b70e244b33474589191c357b37b1ffae6e30efafa90419b4f23f30c65691` |
| `/etc/eth-crm/production/crm.compose.yaml` | `deploy/crm-production.compose.yaml` | `cd1f5464afba135f5b1573a264722991317645a482c8ea6070ede4fe3a088c74` |

Output `sudo sha256sum` web/CRM diterima dari pengguna pada percakapan
11 Desember 2026, tanpa waktu eksekusi absolut. Keempat nilai cocok persis
dengan ekspektasi tabel di atas. Dengan dua file CMS sebelumnya, keenam file
Compose telah cocok byte per byte dengan source rilis yang diperiksa.
Pengumpulan command VM dihentikan sementara sesuai permintaan pengguna;
pembahasan dilanjutkan satu pertanyaan sampai dipahami sebelum pindah topik.

### Catatan untuk tahap CI/CD: pengelompokan deployment

Pengguna memahami perbedaan satu workflow dengan beberapa helper/Compose dan
meminta usulan penyederhanaan dicatat untuk audit nanti. Evaluasi apakah
pengelompokan CMS/API, web, dan CRM saat ini memudahkan pemeliharaan atau perlu
dirapikan/disatukan. Pertimbangkan urutan migration, perbedaan build web dan
promosi artifact, penanganan kegagalan/rollback, serta volume dan project name.
Jumlah file lebih sedikit bukan ukuran tunggal efisiensi. Belum mengubah
pengelompokan atau perilaku deployment dan belum membuat PR untuk usulan ini.

Preferensi lanjutan pengguna: boleh menyatukan helper staging/production agar
instruksi bersama lebih mudah dipelihara, dengan syarat perilaku dan performa
runtime tetap terjaga. Pengguna meminta dicatat dahulu dan pembahasan pertanyaan
dilanjutkan; ini bukan instruksi menjalankan refactor/deploy sekarang.
Penyatuan helper saja tidak mengubah performa proses aplikasi; manfaat waktu
build/deploy tidak otomatis dan perlu diukur. Perubahan kelak harus menjaga
isolasi environment, validasi source/artifact, migration, health check, rollback,
serta kontrak launcher/sudoers. Ini tidak otomatis menyetujui penggabungan semua
aplikasi, container, atau database menjadi satu.

**Target yang disetujui pengguna, 12 Desember 2026:** setelah audit, gunakan
satu helper untuk mengatur seluruh stack API, migration, CMS, web dan CRM.
Ini memperluas preferensi penyatuan helper di atas; image/container tetap
terpisah dan staging/production tetap terisolasi. Pertahankan perbedaan
build/promosi artifact, backup production sebelum migration, migration sebelum
pergantian API, health check serta penanganan gagal/rollback. Rincian kontrak
launcher/sudoers dan transisi ditentukan dari hasil audit. Persetujuan ini
mencatat target refactor, bukan menjalankan implementasi/deployment sekarang.

Permintaan pengguna setelah pembahasan Compose: **setelah seluruh audit selesai**,
satukan Compose staging/production web menjadi satu template web, dan Compose
staging/production CRM menjadi satu template CRM. Sertakan komentar singkat
dalam bahasa Inggris yang menjelaskan parameter/pemilihan environment dan
perbedaan penting. Komentar hanya penjelasan; pemilihan environment harus
diterapkan oleh parameter dan validasi yang jelas.

Targetnya mempertahankan konfigurasi efektif dan perilaku kedua environment:
image, project/service identity, hostname/alias, network, sumber env/secret,
health check, restart dan logging. Cocokkan hasil Compose terparameterisasi
dengan baseline masing-masing environment sebelum dirilis; sesuaikan mapping
launcher/helper serta dokumentasi. Tidak menggabungkan web dan CRM menjadi
satu aplikasi. Belum melakukan refactor Compose atau deployment pada tahap ini.

Usulan terbaru pengguna memperluas pembahasan: apakah seluruh stack aplikasi
(web, CMS, API, CRM, PostgreSQL dan migration) dapat didefinisikan dalam satu
template Compose dengan pemilihan environment. Evaluasi opsi ini setelah audit,
bukan mengunci keputusan sebelumnya untuk template per aplikasi. Tidak ada
bukti keputusan arsitektur awal yang menjelaskan mengapa pembagian file saat
ini dipilih; grouping CMS/API memang mengoordinasikan migration dan dependensi,
tetapi tidak membuktikan web harus selalu dipisah.

Penyatuan file memungkinkan; tidak sama dengan menggabungkan container/data.
Namun konfigurasi existing mengikat nama project, service, network dan volume
pada helper, launcher, serta storage lifecycle. Jika nantinya mengubah Compose
project, pertahankan referensi volume database yang sudah ada atau rancang
transisinya secara eksplisit; jangan membuat aplikasi memakai volume kosong
tanpa sengaja. Verifikasi source artifact/promosi, urutan rilis, rollback dan
isolasi environment sebelum menyatakan rancangan gabungan siap diterapkan.

Permintaan tambahan pengguna: setelah audit, gabungkan
`deploy/named-tunnel.compose.yaml` dan override
`deploy/named-tunnel.http2.compose.yaml` menjadi satu file Compose tunnel.
Pertahankan command efektif dengan `--protocol http2`, image, network,
token-file mount read-only, restart policy dan rotasi log. Bandingkan hasil
konfigurasi gabungan sebelum/sesudah, perbarui referensi operasi serta salinan
VM; sertakan komentar singkat bahasa Inggris bila diperlukan. Ini perubahan
struktur file, bukan permintaan mengganti protokol atau membuat tunnel baru.
Belum mengubah file tunnel atau layanan VM.

Penamaan workflow telah dirapikan lokal menjadi `deploy.yml` (production) dan
`deploy-staging.yml` (staging), isi identik dengan file lama. Belum commit/push
dalam pekerjaan ini; jangan menganggap nama baru sudah aktif di GitHub/VM.

Lokasi CRM staging untuk pembahasan: workflow `deploy-staging.yml` memanggil
entry point `/usr/local/sbin/deploy-eth-crm-staging` di VM. Payload bersama
`deploy/deploy-crm.sh` memakai `ETH_RELEASE_SCOPE=staging` atau `production`;
Compose staging ada di `deploy/crm-staging.compose.yaml`, salinan VM di
`/etc/eth-crm/staging/crm.compose.yaml`. Pengguna mengonfirmasi pola helper
bersama dipahami pada percakapan 11 Desember 2026.

### Backup production: metadata awal

Sumber: output pengguna dari `sudo find /var/backups/eth-cms/production
-maxdepth 1 -type f -printf ... | sort -r | head -n 15`, diterima pada percakapan
11 Desember 2026; waktu eksekusi absolut tidak dicantumkan. Tidak membaca isi
backup atau data pelanggan. Daftar terbatas 15 file terbaru, bukan total file.

- File terbaru pada daftar:
  `20261210T092224Z-2314818-c3f3e4af1adc.dump`.
- Mtime: `2026-12-10 09:22:25.118078446 UTC`, setara 10 Desember
  **16:22:25 WIB**. Mtime bukan bukti waktu snapshot/keberhasilan restore.
- Ukuran: **221849 byte**; owner/group `root:root`; mode `0600`.
- Seluruh 15 file yang ditampilkan berekstensi `.dump`, owner/group
  `root:root` dan mode `0600`. Rentang mtime yang terlihat 5–10 Desember.
- Waktu file terbaru konsisten dengan rilis production yang sebelumnya
  dipetakan; source helper membuat custom pg_dump sebelum migration dan
  memeriksa daftar archive dengan pg_restore --list sebelum memberi nama akhir.
  Source ini tidak membuktikan file terbaru dapat dipulihkan seluruhnya.

Kesimpulan terverifikasi dari metadata pengguna: file dump ada pada lokasi
backup VM yang didokumentasikan dan berukuran nonzero. Integritas file, cakupan
data, jadwal berkala, retensi backup, salinan di luar VM, monitoring kegagalan,
dan bukti restore masih belum terverifikasi. Tidak menganggap volume atau
keberadaan file backup di VM yang sama sebagai perlindungan kehilangan VM.
Output lanjutan pengguna `systemctl list-timers --all --no-pager --full`
menampilkan 18 timer sistem. Tidak terlihat nama timer khusus backup PostgreSQL
ETH Cargo. `dpkg-db-backup.timer` bukan bukti backup database aplikasi; belum
membaca definisi service. Daftar timer sistem ini tidak mencakup semua bentuk
penjadwalan (cron, user timer, scheduler di luar VM, dan lain-lain).

`eth-storage-maintenance.timer` tercantum dengan LAST
`2026-12-10 20:15:04 UTC` = **11 Desember 2026 03:15:04 WIB**, NEXT
`2026-12-11 20:15:00 UTC` = **12 Desember 2026 03:15:00 WIB**.
LAST menunjukkan timer terpicu; hasil service dibaca pada bagian audit storage
berikutnya, sedangkan jumlah kandidat/hasil cleanup timer masih perlu log.
Output tidak menyertakan timestamp saat command dijalankan, tetapi metadata
jadwal di atas lengkap dan bukan angka historis dari runbook.

Output lanjutan pengguna `sudo ls -l` lokasi cron standar menunjukkan:
`/var/spool/cron/crontabs` kosong, `/etc/cron.d` berisi `e2scrub_all` dan
`sysstat`; job harian bernama apport, apt-compat, dpkg, logrotate, man-db dan
sysstat; job mingguan man-db. Direktori hourly/monthly kosong. `/etc/crontab`
ada, mode 0644 root:root. Nama file belum menunjukkan job backup ETH Cargo,
tetapi isi jadwal maupun script belum diperiksa; ini tidak membuktikan tidak
ada backup berkala atau salinan eksternal.

Hasil klasifikasi awk dari pengguna pada percakapan 11 Desember 2026:
`/etc/crontab:19–22` diklasifikasikan pemanggil job periodik;
`/etc/cron.d/e2scrub_all:1–2` dan `/etc/cron.d/sysstat:6,9` sebagai job lain.
Tidak ada baris terklasifikasi indikasi backup berdasarkan kata kunci yang
dipakai. Output tidak mencetak command, argumen atau environment.

Kesimpulan sementara: backup berkala belum ditemukan di daftar timer dan
lokasi cron standar yang diperiksa. Klasifikasi kata kunci tidak menelusuri
isi script, dan tidak menyingkirkan mekanisme di luar VM atau penjadwalan lain.
Jangan menyatakan backup berkala pasti tidak ada. Jika backup hanya dibuat
saat rilis, perubahan setelah snapshot terakhir berisiko belum tersalin;
ini skenario risiko, bukan penetapan kebutuhan RPO yang sudah disepakati.
Output lanjutan pengguna `sudo df -hT` pada direktori backup production dan
`/var/lib/docker/volumes/eth-cms-production_postgres_data/_data` menunjukkan
keduanya berada pada filesystem `/dev/mapper/ubuntu--vg-ubuntu--lv`, tipe
`ext4`, mount `/`. Kapasitas terbaca 98G, terpakai 69G (74%), tersedia 25G
(angka human-readable dibulatkan). Ini snapshot output yang dikirim, bukan
pengukuran penggunaan disk terus-menerus atau bukti jumlah disk fisik.

Temuan prioritas: data aktif dan backup lokal berbagi filesystem. Backup lokal
tersebut tidak menyediakan salinan independen jika filesystem/VM hilang.
Salinan off-VM, snapshot/backup host virtualisasi, dan restore masih belum
terverifikasi; jangan menyatakan pasti tidak ada. Dokumentasi menyebut VM
kantor, tetapi pengelola/teknologi backup host belum diketahui dalam audit ini.
Keterangan pengguna berikutnya: perusahaan kemungkinan membeli server fisik
dan membuat VM di server lokal tersebut; pengguna belum mengetahui platform
virtualisasi atau mekanisme backup host. Catat sebagai keterangan tentatif,
bukan inventaris host yang sudah terverifikasi. Pengguna melaporkan hasil
`systemd-detect-virt` adalah `vmware` pada percakapan 11 Desember 2026;
waktu eksekusi absolut tidak disertakan. Ini identifikasi keluarga virtualisasi
dari guest, bukan bukti produk/versi VMware, topologi host, atau keberadaan
backup/snapshot. Pengguna mengonfirmasi hanya memiliki akses akun `ethapps`
di VM Ubuntu, tidak memiliki dan tidak diberikan akses seluruh server/host.
Backup VMware/host dan lokasi salinan di luar guest tetap belum terverifikasi
karena batas akses ini. Jangan meminta kredensial atau memperluas akses;
jika diperlukan kelak, metadata backup host bisa dimintakan pengguna kepada
pengelola berwenang tanpa agent menghubungi pihak lain.

Hasil pembacaan field terpilih manifest production terbaru dari pengguna pada
percakapan 11 Desember 2026, tanpa waktu eksekusi absolut:

| Field | Nilai |
| --- | --- |
| Manifest | `20261210T092224Z-2314818-81e59266688a8d787506d2a8ab05b634932d3b28.json` |
| sourceSha | `81e59266688a8d787506d2a8ab05b634932d3b28` |
| artifactSourceSha | `c3f3e4af1adcac4168841ed12f267b8f40a60bf7` |
| imageTag | `c3f3e4af1adc` |
| databaseBackup | `/var/backups/eth-cms/production/20261210T092224Z-2314818-c3f3e4af1adc.dump` |
| apiImageId | `sha256:386cf5487610e08c572a3e9172bb1746a68082aade860a11d57fe760d847da4c` |
| cmsImageId | `sha256:62addf63e7ac2e5250804e9ccd8c8b0a83beb15a37879f8cecc55800a781144a` |

Source cocok dengan run production yang dipetakan. Artifact SHA cocok dengan
label source image API/CMS; kedua image ID cocok dengan output container
production yang diterima sebelumnya. Path backup sama dengan file terbaru
berukuran 221849 byte pada daftar metadata. Rantai catatan rilis production
CMS/API → artifact aktif → file backup lokal konsisten dengan bukti tersedia.
Manifest adalah catatan helper, bukan bukti restore atau integritas seluruh
archive, dan tidak memverifikasi promosi CRM yang punya manifest tersendiri.
Tidak membaca dump/data pelanggan atau mencetak seluruh environment/log.

Checkpoint berikutnya: bahas kebutuhan bisnis untuk toleransi kehilangan
perubahan data (RPO) sebelum merekomendasikan frekuensi backup. Jadwal/off-VM,
retensi, monitoring, cakupan media Spaces dan uji restore tetap belum selesai.
Tidak menjalankan backup baru, restore, cleanup, atau perubahan jadwal.

Klarifikasi pengguna: production saat ini **masih konten, tarif dan kurs
estimasi**, belum pencatatan transaksi impor atau transfer uang nyata. Rencana
masa depan mencakup proses impor end-to-end dan transfer IDR–RMB harian.

Rekomendasi awal agent yang kemudian diterima pengguna untuk **diterapkan
setelah audit**: backup database per jam untuk kondisi sekarang, terpisah dari trigger
deployment, dengan salinan di luar VM, perlindungan akses/enkripsi, retensi,
pemantauan kegagalan dan uji restore terisolasi pada pekerjaan terpisah.
Target pemulihan mendekati satu jam perlu membuktikan ketepatan jadwal,
durasi dump/transfer dan keberhasilan backup off-VM; interval satu jam sendiri
bukan jaminan kehilangan data maksimal satu jam. Ukuran dump 221849 byte bukan
pengukuran ukuran database atau bukti beban backup pasti rendah. Backup
sebelum migration tetap punya fungsi tersendiri.

Sebelum transaksi impor/uang masuk production, tinjau ulang kebutuhan RPO/RTO.
Evaluasi base backup fisik + arsip WAL berkelanjutan untuk pemulihan titik waktu
dan replica pada failure domain berbeda bila dibutuhkan. Dump pg_dump existing
tidak dapat dijadikan base backup untuk replay WAL. Backup berkelanjutan
asinkron tidak menjamin nol kehilangan transaksi. Target tidak kehilangan
transaksi uang yang sudah dikonfirmasi memerlukan desain durability,
pencatatan/rekonsiliasi transaksi, dan mode replikasi yang sesuai, bukan hanya
meningkatkan frekuensi dump atau menambah replica pada host yang sama.

Rujukan PostgreSQL 17 dibaca pada pembahasan rekomendasi:
[SQL dump](https://www.postgresql.org/docs/17/backup-dump.html),
[continuous archiving/PITR](https://www.postgresql.org/docs/17/continuous-archiving.html),
[standby dan replikasi](https://www.postgresql.org/docs/17/warm-standby.html).
Frekuensi per jam adalah rekomendasi berdasarkan konteks pengguna, bukan
angka baku yang diwajibkan dokumentasi PostgreSQL. Belum menjalankan backup,
upload, restore, atau perubahan konfigurasi.

Keputusan pengguna: interval **satu jam** disetujui sebagai target pekerjaan
setelah audit, bukan jadwal yang sudah aktif. Pengguna menanyakan tujuan
penyimpanan off-VM karena hanya memiliki akses guest. Opsi yang diprioritaskan
untuk evaluasi: object storage eksternal, misalnya DigitalOcean Spaces yang
sudah digunakan project untuk media, dengan bucket backup privat terpisah dari
media publik dan kredensial backup khusus. VM mengirim salinan lewat internet;
tidak membutuhkan akses administrator VMware untuk jalur ini, tetapi tetap
membutuhkan bucket dan izin yang disediakan pemilik akun/perusahaan.
Tujuan bucket/account, biaya, retensi, enkripsi, hak akses pemulihan dan kontrol
penghapusan belum dipilih/disetujui atau diterapkan. Jangan memakai ulang
credential/policy publik media secara otomatis, jangan mencetak secret, dan
jangan mengunggah data dalam tahap audit read-only.

Rujukan: [akses Spaces](https://docs.digitalocean.com/products/spaces/how-to/manage-access/)
dan [permission objek](https://docs.digitalocean.com/products/spaces/how-to/set-file-permissions/),
dibaca pada pembahasan tujuan backup. Bucket privat di luar VM adalah usulan
tujuan, bukan bukti salinan off-VM existing sudah ada.

Klarifikasi pengguna berikutnya: bucket dikelola pihak perusahaan lain;
pengguna hanya diberi bucket dan key untuk upload gambar. Pengguna menanyakan
apakah backup dapat memakai bucket yang sama. Secara mekanisme memungkinkan
objek media publik dan objek backup privat berada pada bucket yang sama,
tetapi hak akses key, kebijakan bucket, listing, retensi dan izin penggunaan
untuk backup belum diverifikasi. Prefix `backups/production/` sendiri bukan
pembatas akses. Bucket/key terpisah tetap opsi isolasi yang lebih jelas,
bukan syarat teknis wajib sebelum mengevaluasi reuse bucket existing.

Source `apps/api/src/articles/article-object-storage.ts` menetapkan
`ACL: 'public-read'` saat upload gambar. Jangan memakai jalur upload media ini
untuk dump database. Alur backup memerlukan uploader khusus dengan objek
privat dan enkripsi, serta verifikasi tidak dapat dibaca anonim dan tidak
terkena policy publik seluruh bucket. Kunci pemulihan/enkripsi harus tetap
tersedia jika VM hilang. Enkripsi, akses key/policy, kuota/retensi dan akses
restore dinilai sebelum memilih tujuan; belum menjalankan upload atau
pengujian tulis. Implementasi existing baru membuktikan upload gambar dan
dump lokal, bukan backup otomatis per jam/off-VM.

Pengguna meminta setelah audit mengecek apakah bucket existing mendukung
backup privat, lalu menerapkan rotasi agar file lama tidak terus menumpuk.
Catat keinginan menghapus backup existing setelah ada backup baru, tetapi
jangan menerapkannya sebagai overwrite/penghapusan salinan terakhir sebelum
backup pengganti berhasil diunggah dan diverifikasi. Rekomendasi agent:
pertahankan beberapa titik pemulihan, karena backup terbaru dapat ikut memuat
kesalahan data yang baru diketahui belakangan. Jumlah/umur retensi backup
belum disepakati; bedakan dengan keputusan satu versi rollback **image**.
Tidak ada file backup atau objek Spaces yang dihapus.

Checkpoint audit backup: keberadaan dump lokal, metadata, hubungan dengan
rilis production dan filesystem bersama telah dipetakan. Jadwal per jam,
off-VM privat, rotasi, alert, cakupan media dan uji restore menjadi pekerjaan
yang masih terbuka, bukan audit backup yang dinyatakan selesai. Pengguna
meminta lanjut audit; prioritas berikutnya penggunaan disk VM/Docker akibat
laporan deployment gagal karena disk penuh. Mulai dari `sudo docker system df`
untuk ringkasan image/container/volume/build cache. Ini pembacaan statistik,
bukan cleanup; nilai reclaimable tidak berarti semua resource aman dihapus.

### Storage VM: ringkasan Docker

Sumber: output pengguna `sudo docker system df`, diterima pada percakapan
11 Desember 2026; waktu eksekusi absolut tidak disertakan.

| Jenis | Total | Active | Size | Reclaimable menurut Docker |
| --- | --- | --- | --- | --- |
| Images | 54 | 10 | 22.18GB | 20.18GB (91%) |
| Containers | 12 | 11 | 90.11kB | 4.096kB (4%) |
| Local Volumes | 2 | 2 | 134.1MB | 0B (0%) |
| Build Cache | 173 | 0 | 40.87GB | 8.027GB |

Build cache adalah kategori terbesar pada laporan, tetapi bukan berarti
40.87GB seluruhnya bisa dibebaskan. Jangan menjumlahkan semua kategori sebagai
pemakaian fisik unik atau menjumlahkan estimasi penghematan; layer dapat berbagi
storage. Image yang Docker anggap reclaimable juga dapat dilindungi kebijakan
promosi/rollback project. Volume database tetap dipertahankan.

Helper repository mempunyai target unused build cache 10GB dan pemeriksaan
minimal 20GiB free sebelum build. Angka cache 40.87GB sendiri belum membuktikan
helper gagal; perlu cocokkan shared/private cache, builder, versi CLI dan
hasil maintenance. Belum menetapkan penyebab spesifik run gagal disk penuh.
Output pengguna `sudo docker buildx du --builder default | tail -n 4` pada
percakapan 11 Desember 2026: **Shared 32.84GB**, **Private 8.027GB**,
**Reclaimable 40.87GB**, **Total 40.87GB**. Nilai reclaimable berbeda dari
ringkasan Docker system df karena cache shared bisa direklamasi sebagai record,
tetapi layer yang masih diperlukan resource lain tetap tersimpan. Tidak
mengasumsikan prune akan membebaskan 40.87GB atau menjanjikan penghematan
persis 8.027GB. Ini tidak membuktikan helper target 10GB gagal berjalan.

Tabel Images dari `sudo docker system df -v` diterima sebagai lampiran pengguna
pada percakapan 11 Desember 2026 (tanpa timestamp eksekusi absolut). Delapan
image `eth-cms-api-migrate` memiliki SIZE sekitar 2.39–2.72GB per image dan
UNIQUE SIZE 2.048–2.374GB; jumlah kolom UNIQUE SIZE kedelapannya **17.758GB**
(dihitung dari angka tampilan yang dibulatkan). Semua menunjukkan CONTAINERS=0.
Itu tidak menjadikannya aman dihapus karena image migration sengaja bersifat
one-shot dan masih bisa menjadi artifact promosi/rollback. Penjumlahan kolom
unique bukan jaminan ruang fisik yang akan bebas: referensi build cache masih
perlu diperhitungkan.

Sebagai perbandingan, API runtime sekitar 626MB (unique sekitar 285MB),
web sekitar 358–381MB (unique sekitar 28–51MB), dan banyak CRM lama 335MB
tetapi unique hanya 11.68kB. Jumlah image saja bukan ukuran penghematan.
Image lama Caddy/hello-world dan web tag pendek masih ada, tetapi kontribusi
ukurannya jauh lebih kecil daripada kelompok migration pada tabel.

Source API Dockerfile membentuk target migration dari stage build, mencakup
dependency build dan repo; log sebelumnya menunjukkan chmod rekursif serta
export/unpack yang mahal. Source `storage-lifecycle.py` fungsi `protect_sha`
melindungi semua image yang label revisinya sama; retensi manifest CRM bisa
ikut menahan artifact migration besar dengan SHA sama. Ini kandidat alasan
retensi luas dan peluang optimasi image migration, bukan bukti source tool VM
telah identik atau alasan lengkap kegagalan disk penuh.

Output field terpilih policy aktif `/etc/eth-release/storage-policy.json`
diterima dari pengguna pada percakapan 11 Desember 2026, tanpa timestamp
eksekusi absolut: `enabled=True`, `keep_previous=2`, `min_age_hours=24`,
`min_free_gib=20`, `min_free_inodes=500000`. Ini mengonfirmasi konfigurasi
mengizinkan mode APPLY; bukan bukti setiap job cleanup berhasil. Target satu
versi rollback yang diminta untuk setelah audit belum diterapkan.

Penjelasan pertumbuhan image: helper staging menyiapkan API runtime, migration
dan CMS untuk setiap target SHA rilis. Image dengan tag/revisi target yang
sudah cocok dapat digunakan ulang. Target SHA baru dapat menambah image
baru walaupun belum ada perubahan migration. Penggantian container tidak
menghapus image lama. `keep_previous=2` adalah perlindungan minimum, bukan
batas maksimal dua image VM; kandidat promosi, artifact aktif, catatan rilis
dan umur minimum dapat memperbesar jumlah yang disimpan. Log staging yang
dikirim sebelumnya menunjukkan nol kandidat image setelah perlindungan.

Status penyebab kegagalan: risiko tekanan kapasitas terlihat, tetapi belum
memeriksa log run gagal untuk membedakan filesystem benar-benar penuh,
ambang minimum 20GiB/inode tidak terpenuhi, atau sebab lain. Tidak menampilkan
environment dan tidak menjalankan prune/cleanup.
Rujukan: [Docker buildx du](https://docs.docker.com/reference/cli/docker/buildx/du/).

Pengguna mengonfirmasi pemahaman dan meminta dua pekerjaan **setelah audit**:
perkecil image migration serta benahi retensi agar artifact tidak terus
menumpuk. Ubah target migration menjadi paket yang hanya membawa kebutuhan
migration setelah dependency/permission diverifikasi, bukan mengurangi
kelengkapan migration. Target retensi satu versi rollback selain aktif tetap
harus menjaga artifact promosi dan rilis yang sedang berjalan; jangan hanya
mengubah angka tanpa memperbaiki aturan referensi terkait.

Hasil metadata `systemctl show eth-storage-maintenance.service` dari pengguna:
`Result=success`, `ExecMainCode=1`, `ExecMainStatus=0`,
`ActiveState=inactive`, `SubState=dead`; mulai `2026-12-10 20:15:04 UTC`,
selesai `2026-12-10 20:15:08 UTC` = **11 Desember 03:15:04–03:15:08 WIB**.
Ini bukti service terakhir selesai sukses, bukan bukti image tertentu terhapus.
Source service memakai Type=oneshot; inactive/dead setelah proses selesai
konsisten dengan mode tersebut, bukan otomatis kegagalan.

Journal tersaring untuk run `2026-12-10 20:15:00–20:16:00 UTC` dikirim pengguna:
mode APPLY, keep_previous=2, min_age_hours=24; **candidates images=0,
worktrees=0, manifests=0**. Ketujuh image migration yang tercantum saat itu
(a1bdf8206d84, 2dd6ecfa01d4, bd5dd3394aeb, 4c84c3671367,
c3f3e4af1adc, c81f7ba6afa9, 3e9a7b357aa1) semuanya memiliki alasan
`retained CRM manifest source`, sebagian ditambah referensi production,
riwayat image, kandidat branch atau rollback. Rilis staging d0fe1565ae9b
yang terlihat pada inventaris berikutnya belum tercantum dalam run timer ini;
jangan menganggap snapshot waktu berbeda harus identik.

Temuan terverifikasi untuk run tersebut: service sukses tetapi tidak ada
kandidat cleanup, bukan proses cleanup yang gagal menghapus kandidat.
Perlindungan artifact lintas aplikasi pada manifest CRM tampak dalam log,
sesuai perilaku `protect_sha` pada source yang dibaca. Penyebab spesifik run
deployment gagal karena disk tetap membutuhkan log kegagalan tersebut.
Tidak menjalankan service/cleanup baru atau mencetak log aplikasi mentah.

Verifikasi berikutnya: checksum tool storage, wrapper, service dan timer yang
dipasang di VM. Ekspektasi SHA-256 dari source production 81e5926 dan staging
d0fe156 sama untuk keempat file:

| Path VM | Source repository | SHA-256 yang diharapkan |
| --- | --- | --- |
| `/usr/local/lib/eth-release/storage-lifecycle.py` | `deploy/storage-lifecycle.py` | `a1a2bfc41db325a7524a14c5e945a6e495a522c4fd329c69a25e78d1260e4430` |
| `/usr/local/sbin/maintain-eth-storage` | `deploy/maintain-eth-storage.sh` | `cafcfc7806db9da39f4a5d66e5c89fe81c1ea00b5b3de9103130c51e49bdf6fe` |
| `/etc/systemd/system/eth-storage-maintenance.service` | `deploy/eth-storage-maintenance.service` | `1b362ce7930481e50d0005f70d38359266a79b1905d9f24e19cd4311812a4401` |
| `/etc/systemd/system/eth-storage-maintenance.timer` | `deploy/eth-storage-maintenance.timer` | `7df70a6c07335f444211cc0525cae8ef9c40a723b1dfb73ef3ec0c06207abf56` |

Metode lokal: git show dari object kedua source rilis, hash byte output dengan
Python hashlib.sha256. Output `sudo sha256sum` keempat path VM kemudian diterima
dari pengguna pada percakapan 11 Desember 2026, tanpa timestamp eksekusi absolut;
**seluruh checksum sama persis** dengan tabel di atas. Tool Python, wrapper,
file service dan timer pada disk VM cocok byte per byte dengan source rilis
yang diperiksa. Ini tidak otomatis membuktikan tidak ada drop-in/override
systemd atau menutup audit permission/sudoers. Policy aktif tidak dibandingkan
dengan default enabled=false karena perbedaan aktivasi memang disengaja.

Checkpoint storage: image migration besar, perlindungan artifact lintas
aplikasi dan service maintenance sukses tanpa kandidat hapus sudah terbukti
untuk snapshot/run yang diperiksa. Penyebab spesifik deployment gagal belum
ditetapkan. Pengguna menjelaskan kegagalan diikuti cleanup manual dan rerun
sampai sukses, sehingga mengira log gagal tidak tersedia. Ini keterangan
pengguna; command cleanup manual dan dampaknya belum diperiksa. Bedakan
`No space left on device`, guard free space di bawah 20GiB, inode habis dan
kegagalan lain. Jangan menganggap semua error storage sama. Tidak melakukan
cleanup atau mengubah policy saat audit.

Penelusuran GitHub read-only: metadata 100 run yang dibaca sebelum jeda limit
memuat tujuh run dengan run_attempt > 1. Pada kelanjutan **12 Desember 2026**,
metadata endpoint `/actions/runs/48212497222/attempts/1/jobs` kembali menunjukkan
attempt 1 run staging 9 Desember 2026 gagal pada langkah CMS/API; web, CRM dan
`Review release storage and capacity` berstatus skipped. Waktu mulai job
`2026-12-09T02:22:09Z` = 9 Desember 09:22:09 WIB. Run yang sama akhirnya sukses
pada attempt 2 menurut metadata yang sudah dibaca. Ini bukti bahwa attempt
gagal tidak otomatis hilang ketika attempt terbaru sukses.

Endpoint log attempt `/actions/runs/48212497222/attempts/1/logs` pada pemeriksaan
12 Desember mengembalikan HTTP 403 dengan pesan `Must have admin rights to
Repository.`; gh auth status juga menunjukkan CLI belum login. Tidak mengambil
token, cookie, atau memperluas permission. Pemeriksaan akses log sebelum jeda
sempat tidak dieksekusi karena review persetujuan otomatis terkena limit
penggunaan; kelanjutan normal kemudian mencapai respons GitHub 403 tersebut.

Kesimpulan terverifikasi: pada attempt ini, kegagalan CMS/API melewatkan
maintenance akhir workflow. Penyebab detail kegagalan belum terbukti tanpa
log error; jangan menyebut disk penuh sebagai penyebab terverifikasi untuk
run ini. Tindak lanjut log dapat dilakukan bila akses read yang sesuai tersedia,
tanpa mengulang kegagalan atau menjalankan deploy. Audit guest tetap lanjut.
Rujukan riwayat attempt:
[run staging attempt 1](https://github.com/ETH-APPS/eth-web/actions/runs/48212497222/attempts/1),
[GitHub previous attempts](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs).

### Socket host dan firewall VM

Output `sudo ss -lntup` dari pengguna diterima pada percakapan **12 Desember
2026**, tanpa timestamp eksekusi absolut. Hanya membaca metadata socket;
tidak memindai jaringan luar atau mengubah layanan.

| Layanan | Alamat/port | Catatan |
| --- | --- | --- |
| SSH (sshd/systemd) | TCP `0.0.0.0:22`, `[::]:22` | Listen seluruh interface IPv4/IPv6; bukan bukti akses internet |
| Resolver DNS sistem | TCP/UDP `127.0.0.53:53`, `127.0.0.54:53` | Listen loopback |
| systemd-network | UDP IPv6 link-local interface ens160 port 546 | Metadata socket DHCPv6 |

Tidak terlihat socket host port aplikasi 3000/3001/3002/3003, PostgreSQL 5432,
HTTP 80 atau HTTPS 443 pada output ini. Daftar socket saja tidak mencakup semua
publikasi port Docker melalui aturan NAT; sebelumnya output docker ps/Compose
juga tidak menunjukkan published ports aplikasi/database. Jangan menyimpulkan
isolasi firewall atau keterjangkauan internet hanya dari ss. Konfigurasi
router/firewall host/tunnel masih perlu dicocokkan.

Output lanjutan pengguna `sudo ufw status verbose` diterima 12 Desember 2026,
tanpa timestamp eksekusi absolut: UFW **active**, logging on low, default
deny incoming / allow outgoing / deny routed, new profiles skip. Allow masuk
yang ditampilkan hanya TCP 22 dari Anywhere IPv4 dan Anywhere IPv6. Ini tidak
membatasi SSH ke subnet kantor pada lapisan UFW, tetapi keterjangkauan internet
masih bergantung pada jaringan/router dan kontrol lain yang belum diverifikasi.

Jangan menyimpulkan UFW menutup seluruh akses container: publikasi port Docker
dapat melalui aturan NAT sebelum aturan UFW. Rujukan dibaca 12 Desember:
[Docker dan firewall](https://docs.docker.com/engine/network/packet-filtering-firewalls/).
Pemetaan port, aturan Docker dan firewall jaringan perlu diperiksa terpisah.

Output whitelist `sudo /usr/sbin/sshd -T` dari pengguna diterima 12 Desember
2026, tanpa timestamp eksekusi absolut:

| Opsi | Nilai |
| --- | --- |
| maxauthtries | 6 |
| permitrootlogin | without-password |
| pubkeyauthentication | yes |
| passwordauthentication | yes |
| kbdinteractiveauthentication | no |
| permitemptypasswords | no |
| authenticationmethods | any |

Makna menurut [OpenSSH sshd_config](https://man.openbsd.org/sshd_config),
dibaca 12 Desember: without-password adalah alias prohibit-password; password
dan keyboard-interactive untuk root dilarang, bukan seluruh login root.
AuthenticationMethods any menerima salah satu metode yang diizinkan, bukan
akses tanpa autentikasi. MaxAuthTries 6 berlaku per koneksi, bukan bukti
lockout akun atau perlindungan brute-force lintas koneksi.

Password login diizinkan pada baseline; keberhasilan login user tertentu
tetap bergantung pada aturan lain. Output tanpa konteks `-C` belum mengevaluasi
semua Match block/user/alamat atau menjamin konfigurasi daemon yang sedang
berjalan identik. Output pemindaian directive Include/Match berikutnya dari
pengguna hanya menampilkan `/etc/ssh/sshd_config:12:Include
/etc/ssh/sshd_config.d/*.conf`; tidak ada Match/Include lain pada path yang
dipindai. Tidak ditemukan pengecualian user/alamat pada file tersebut. Ini
tetap bukan percobaan login atau verifikasi semua lapisan PAM/akun/daemon.
Penilaian pembatasan sumber SSH, kebutuhan login root langsung, dan key-only
dimasukkan audit; jangan mengubah autentikasi sebelum akses pengganti dan
ketergantungan runner/operasional diverifikasi. Tidak reload/restart SSH,
mengubah firewall, atau melakukan percobaan login.

### Akun VM dan izin deployment

Output `id` dari pengguna diterima 12 Desember 2026, tanpa timestamp eksekusi:

| Akun | UID/GID | Kelompok |
| --- | --- | --- |
| ethapps | 1000/1000 | ethapps, adm, cdrom, sudo, dip, plugdev, lxd |
| github-runner | 110/110 | github-runner |

Kedua akun ada di VM. Akun github-runner tidak terlihat sebagai anggota grup
sudo/docker/lxd pada output ini, tetapi izin sudo langsung masih mungkin.
Source sudoers memang memberi akun tersebut NOPASSWD ke entry point helper
root tertentu, bukan perintah Docker bebas. Identitas service dipetakan pada
output systemd berikutnya di bawah, bukan dari nama akun saja.

Keanggotaan lxd pada ethapps perlu ditinjau kebutuhannya. Menurut
[dokumentasi LXD](https://canonical.com/lxd/docs/latest/explanation/security/),
akses lokal ke socket LXD memberikan hak luas; layanan/socket dan izin LXD
aktual belum diperiksa. Jangan menguji eskalasi atau membuat instance LXD.

Output pengguna `sudo -l -U github-runner` diterima 12 Desember 2026, tanpa
timestamp eksekusi: runner diberi `(root) NOPASSWD` hanya ke tujuh path yang
terlihat, masing-masing dengan argumen `""`:

- `/usr/local/sbin/deploy-eth-cms-production`
- `/usr/local/sbin/deploy-eth-cms-staging`
- `/usr/local/sbin/deploy-eth-crm-staging`
- `/usr/local/sbin/deploy-eth-crm-production`
- `/usr/local/sbin/deploy-eth-web`
- `/usr/local/sbin/deploy-eth-web-staging`
- `/usr/local/sbin/maintain-eth-storage`

Daftar ini cocok dengan gabungan sudoers source deployment/storage. Tidak
terlihat izin sudo shell atau docker bebas pada output tersebut. `""` membatasi
argumen command line, bukan stdin; kontrak stdin SHA dan validasi source tetap
bagian audit launcher. Default yang tercantum mencakup env_reset, mail_badpass,
use_pty dan secure_path, dengan secure_path berulang dari beberapa entry.
Rujukan sintaks argumen:
[sudoers Ubuntu](https://manpages.ubuntu.com/manpages/noble/man5/sudoers.5.html).

Output `sudo stat` dari pengguna diterima 12 Desember 2026, tanpa timestamp
eksekusi absolut: `/usr`, `/usr/local`, `/usr/local/sbin` semuanya directory
root:root 0755; ketujuh entry point sudo di atas regular file root:root 0755.
Tidak terlihat symlink atau izin tulis group/others pada objek yang diperiksa.
Ini mendukung pembatasan edit oleh runner, bukan audit lengkap seluruh jalur
eksekusi. Payload, library Python, direktori bundle, config, dependency serta
kontrol branch rilis tetap perlu dinilai.

Metadata systemd dari pengguna diterima 12 Desember 2026:

| Properti | Nilai |
| --- | --- |
| Id | `actions.runner.ETH-APPS-eth-web.eth-apps-production.service` |
| User | `github-runner` |
| Group / SupplementaryGroups | Keduanya kosong pada output |
| WorkingDirectory | `/opt/actions-runner` |
| MainPID | `1057748` |
| ActiveState / SubState | `active` / `running` |
| FragmentPath | Awalan `/etc/systemd/system/actions.runner.ETH-APPS-eth-web.eth-a…`; terpotong pager, path lengkap belum diverifikasi |

Konfigurasi unit memakai akun github-runner. Group kosong memakai grup default
user, dan SupplementaryGroups kosong tidak menambah grup di luar data akun;
rujukan [systemd.exec](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html).
Output pengguna `ps -p 1057748 -o pid,ppid,user,group,comm` diterima
12 Desember 2026: PID 1057748, PPID 1, command `runsvc.sh`, USER dan GROUP
terpotong menjadi `github-+` oleh lebar kolom. Proses yang ditampilkan bukan
bernama root, tetapi identitas lengkap tetap dicocokkan melalui UID/GID.
Output numerik lanjutan dari pengguna pada percakapan 12 Desember 2026:

| PID | PPID | UID | GID | comm |
| --- | --- | --- | --- | --- |
| 1057748 | 1 | 110 | 110 | runsvc.sh |
| 1057753 | 1057748 | 110 | 110 | MainThread |
| 1057786 | 1057753 | 110 | 110 | Runner.Listener |

UID/GID 110 cocok dengan akun github-runner yang dipetakan. Proses utama dan
listener yang terlihat bukan root, sesuai konfigurasi unit. Ini snapshot,
bukan jaminan semua job/helper sepanjang waktu berjalan tanpa root (helper
deployment memang dapat dipanggil via izin sudo yang dibatasi). Tidak membaca
args/environ. Output lanjutan pengguna `sudo -l` pada sesi ethapps,
diterima 12 Desember 2026: **`(ALL : ALL) ALL`**. Akun ethapps memiliki hak
sudo penuh pada guest VM ini, berbeda dari runner yang hanya tujuh helper.
Ini tidak memberikan atau membuktikan akses administrator host VMware/server
fisik. Hak operator yang luas bukan otomatis salah konfigurasi, tetapi akun
ini merupakan batas kepercayaan administratif yang perlu perlindungan akses
dan penetapan pemilik/pengguna yang jelas. Tidak mencoba perintah eskalasi.

### Metadata konfigurasi dan secret

Output pengguna `sudo find` type/owner/mode/path pada `/etc/eth-cms`,
`/etc/eth-web`, `/etc/eth-crm`, `/etc/eth-release`, kedalaman dua, diterima
12 Desember 2026. Tidak membuka isi env/token atau mengikuti symlink.

| Objek | Owner/group dan mode yang terlihat |
| --- | --- |
| `/etc/eth-cms/staging` dan `/etc/eth-cms/production` | root:root 0700 |
| api.env, cms.env, postgres.env kedua environment dan salinan api.env historis yang tercantum | root:root 0600 |
| `/etc/eth-web/staging` | root:root 0700 |
| staging/ducking.env, ducking-signing-secret, ducking-signing-secret-gateway | root:root 0600 |
| `/etc/eth-web/ethcargo-tunnel-token` | root:65532 0440 |
| `/etc/eth-release` dan storage-policy.json | root:root 0750 dan 0600 |
| Direktori CRM staging/production; ready dan Compose | root:root 0755; root:root 0644 |

Compose umum root:root 0644; override tunnel http2 root:root 0600. Tidak ada
symlink yang tercantum. Permission konvensional membatasi file secret utama
yang terlihat, tetapi ACL, isi/keunikan secret, seluruh lokasi lain dan jalur
akses melalui proses/Docker belum dinilai.

Masih ada file historis Caddy/Compose/env/helper pada direktori konfigurasi.
`/etc/eth-cms/production/Caddyfile.before-production` dan
`/etc/eth-web/staging/Caddyfile.before-web-staging` adalah ethapps:ethapps 0664,
namun parent environment root:root 0700 membatasi traversal. Jangan menyebut
isinya bocor hanya dari mode file, dan jangan menghapus karena nama before
saja. Tinjau referensi/retensi file historis setelah audit; ukurannya belum
dibaca dan tidak dianggap penyebab utama disk penuh tanpa bukti.

Output inspect field terpilih tunnel dari pengguna diterima 12 Desember 2026:
`eth-web-named-tunnel-cloudflared-1` memakai User `65532:65532`, GroupAdd null,
Privileged false. Mount `/etc/eth-web/ethcargo-tunnel-token` menuju
`/run/secrets/ethcargo-tunnel-token` memiliki RW false. Grup pembaca file 65532
konsisten dengan grup container; mount token read-only cocok dengan source
Compose. Ini memverifikasi parameter tersebut, bukan seluruh keamanan tunnel
atau rotasi token. Nilai token tidak dibaca.

Inspect konfigurasi delapan container aplikasi dari pengguna diterima
12 Desember 2026: seluruhnya Config.User **node**, Privileged **false**,
CapAdd **null**, jumlah Mounts **0**. Ini sesuai deklarasi USER node pada
Dockerfile runtime; belum memeriksa identitas proses aktual di setiap container.
Tidak ada mount pada daftar tersebut (termasuk mount socket Docker), tetapi
capability default, security options, rootfs writable, akses melalui network
dan isolasi keseluruhan masih perlu audit. CapAdd null tidak berarti semua
capability default telah dihapus. Tidak mencetak Config.Env.

**Perubahan runtime selama audit:** tag keempat aplikasi staging kini
`812117bdeb5f` (web eth-web-staging, API eth-cms-api, CMS eth-cms-web,
CRM eth-crm), menggantikan snapshot d0fe1565ae9b sebelumnya. Tag production
yang ditampilkan masih web 81e59266688a dan API/CMS/CRM c3f3e4af1adc;
image ID production tidak dibaca ulang pada command ini.

GitHub API read-only pada 12 Desember menemukan run
[48746712723](https://github.com/ETH-APPS/eth-web/actions/runs/48746712723),
Release staging to VM, source `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9`,
created `2026-12-11T08:38:57Z` = **11 Desember 15:38:57 WIB**, completed/success.
Pembacaan ulang container → image ID → label revision dikirim pengguna,
dimulai pada **2026-12-12T02:37:48+00:00 = 12 Desember 09:37:48 WIB**:

| Container staging | Image ID aktif | Label source SHA |
| --- | --- | --- |
| eth-web-staging-staging-web-1 | `sha256:902ce73868d9b73869531013d52cdfbb337bbc0db564342af097c92ac65946a0` | `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9` |
| eth-cms-staging-api-1 | `sha256:5631ba54c2c3807d2cfba1905bee80f0a2ce550747fedb0c17f9f0672305d8e1` | `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9` |
| eth-cms-staging-cms-1 | `sha256:9e3ae076c99fe31ab1275dd44758df75efc1bf9b611d431e3ca9b8470687b138` | `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9` |
| eth-crm-staging-crm-staging-1 | `sha256:e3c69c5c4c951ceb879c1cd61bb082ad34ade4d681f9c4401f79f5c209aeb247` | `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9` |

Semua label cocok dengan source run staging 48746712723. Ini rantai metadata
rilis yang konsisten, bukan attestation independen atau penetapan sistem aman.
Jangan menyebut identitas d0fe156 sebagai runtime staging terbaru; snapshot
lama tetap dipertahankan sebagai bukti historis.

Hash object Git source 812117b untuk tiga Compose staging dihitung read-only:
CMS `5bcc27c5f54c54eb0ceeffd2f2d7cc68466ed14faffa3fd4219589a36c99b97e`,
web `96b54b8353617831fcc4e34d67bb96d59a8752b204af784211475b8563933194`,
CRM `ba46b70e244b33474589191c357b37b1ffae6e30efafa90419b4f23f30c65691`.
Ketiganya sama dengan source/file VM yang cocok pada pemeriksaan sebelumnya;
tidak ada perubahan source Compose pada rilis baru untuk ketiga file ini.
Ini bukan pembacaan ulang file disk VM pada timestamp snapshot baru.

Inspect HostConfig.NetworkMode, PortBindings dan PublishAllPorts dari pengguna
diterima 12 Desember 2026 untuk delapan aplikasi, dua PostgreSQL dan tunnel.
**Kesebelas container memiliki PortBindings={} dan PublishAllPorts=false**;
tidak ada NetworkMode host. Web/API masing-masing environment menampilkan mode
network egress environment terkait, CMS/CRM/tunnel eth-web_default, dan kedua
database network internal masing-masing. NetworkMode bukan daftar lengkap
keanggotaan multi-network; jangan menganggap koneksi kedua container telah
dilepas hanya karena tidak muncul pada field tersebut.

Kesimpulan pada konfigurasi yang dibaca: tidak ada publikasi port host Docker
untuk container tersebut, konsisten dengan Compose dan akses tunnel. Ini bukan
port scan eksternal, audit routing langsung, aturan NAT manual atau firewall
router perusahaan. Jangan menyimpulkan isolasi total atau sistem aman dari
PortBindings, UFW dan ss saja.

### OS, CPU dan memori guest VM

Output pengguna diawali `2026-12-12T02:40:52+00:00`, setara
**12 Desember 2026 09:40:52 WIB**:

| Metadata | Hasil |
| --- | --- |
| PRETTY_NAME OS | Ubuntu 24.04.2 LTS |
| Kernel berjalan | 6.8.0-147-generic |
| nproc | 4 CPU tersedia bagi proses |
| RAM | total 15Gi, used 2.0Gi, free 3.3Gi, shared 55Mi, buff/cache 10Gi, available 13Gi |
| Swap | total 4.0Gi, used 37Mi, free 4.0Gi |

Snapshot tidak menunjukkan RAM hampir habis. Buff/cache dapat digunakan ulang
saat dibutuhkan; jangan menyimpulkan memory leak dari angka cache atau hanya
free 3.3Gi. Swap terpakai 37Mi bukan bukti OOM atau tekanan memori saat build
sebelumnya. Tidak mengukur puncak build, throughput, CPU utilization atau
kapasitas fisik host VMware. Versi OS/kernel bukan bukti seluruh security
update sudah terpasang. Tidak menampilkan machine-id, boot-id, isi memori/
data pelanggan, memasang paket atau mengubah resource VM.

Versi tooling yang dikirim pengguna pada percakapan 12 Desember 2026:

| Tool | Versi |
| --- | --- |
| Docker client | 29.9.2 |
| Docker engine | 29.9.2 |
| Docker Compose | v5.6.1 |
| Docker Buildx | v0.38.1, commit `0dbe87f36ed472fe36b6796c3f70b4210a731fc5` |

Client/engine cocok versinya. Ini inventaris versi, bukan kesimpulan sudah
terbaru, bebas kerentanan atau seluruh flag berperilaku sesuai harapan.
Tidak upgrade/install tool. Evaluasi advisory/dukungan dan kebijakan update
masih terbuka.

Snapshot VM 12 Desember 2026 pukul **11:13:49 WIB** (04:13:49 UTC), dari
`date -Is` dan `sudo docker inspect --format` yang hanya memilih status,
health, restart counter/policy serta jenis dan batas log:

| Container | State / health | RestartCount |
| --- | --- | --- |
| Web, API, CMS dan CRM staging (4 container) | running / healthy | masing-masing 0 |
| PostgreSQL staging | running / healthy | **14** |
| Web, API, CMS dan CRM production (4 container) | running / healthy | masing-masing 0 |
| PostgreSQL production | running / healthy | 0 |
| Cloudflared | running / none | 0 |

Kesebelas container memakai restart policy `unless-stopped` dan driver log
`json-file`, `max-size=10m`, `max-file=3`, sesuai konfigurasi source yang
sebelumnya diperiksa. `none` pada tunnel berarti tidak ada Docker healthcheck,
bukan hasil healthcheck gagal. Batas rotasi sekitar 3 × 10 MB per container
untuk file log tersebut; ini bukan batas seluruh penggunaan disk/log VM.

Pemeriksaan lanjutan **12 Desember 2026 pukul 11:17:36 WIB** (04:17:36 UTC),
dari `date -Is` dan whitelist `docker inspect` Created/StartedAt/RestartCount/
OOMKilled:

| PostgreSQL | Dibuat (WIB) | Terakhir mulai (WIB) | RestartCount | OOMKilled |
| --- | --- | --- | --- | --- |
| Staging | 29 November 2026 13:34:13 | 1 Desember 2026 10:15:42 | 14 | false |
| Production | 29 November 2026 20:03:38 | 29 November 2026 20:03:39 | 0 | false |

Dengan StartedAt staging sekitar 11 hari sebelum pemeriksaan dan status
healthy pada snapshot sebelumnya, counter 14 belum menunjukkan restart yang
sedang berulang saat audit. Penyebab dan waktu masing-masing restart lama
**belum terverifikasi**. OOMKilled=false pada state saat ini tidak membuktikan
tidak pernah terjadi OOM sebelumnya. Tidak membaca raw log PostgreSQL atau
isi data pelanggan. Batas memori container belum diperiksa.

Pemeriksaan migration staging **12 Desember 2026 pukul 11:18:09 WIB**
(04:18:09 UTC): pengguna menjalankan `docker exec` pada
`eth-cms-staging-postgres-1`, menggunakan `psql -X -v ON_ERROR_STOP=1` dengan
`PGOPTIONS="-c default_transaction_read_only=on"`. Query hanya memilih
`migration_name`, `started_at`, `finished_at`, `rolled_back_at` dari
`public._prisma_migrations`, urut `started_at`; tidak memilih logs atau data
pelanggan.

- Terdapat **16 baris**, seluruhnya memiliki `finished_at` dan
  `rolled_back_at` kosong. Tidak terlihat record migration gagal/belum selesai
  atau rollback pada riwayat yang dikembalikan.
- Daftar nama cocok dengan **seluruh 16 migration** pada source artifact
  staging `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9`. Pembanding repository:
  `git ls-tree -r --name-only 812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9 -- apps/api/prisma/migrations`;
  file `migration_lock.toml` bukan migration.
- Berdasarkan nama dan status riwayat tersebut, **tidak ada migration pending
  terhadap source SHA staging yang diverifikasi sebelumnya**. Migration paling
  akhir `20261210140300_cargo_shipping_rates` selesai 11 Desember 2026
  11:07:15 WIB (04:07:15 UTC).
- Pemeriksaan ini belum membandingkan checksum SQL dengan record database
  atau struktur tabel aktual; bukan bukti tidak ada schema drift/perubahan
  manual. Source SHA berasal dari label image yang sudah diperiksa, bukan
  pembuktian ulang isi artifact migration.

Pemeriksaan migration production **12 Desember 2026 pukul 11:18:44 WIB**
(04:18:44 UTC), melalui perintah read-only yang sama pada container
`eth-cms-production-postgres-1`:

- Terdapat **15 baris**, seluruhnya memiliki `finished_at` dan
  `rolled_back_at` kosong. Tidak terlihat record gagal/belum selesai atau
  rollback pada riwayat yang dikembalikan.
- Seluruh nama cocok dengan 15 migration pada source artifact API production
  `c3f3e4af1adcac4168841ed12f267b8f40a60bf7`. Pembanding repository:
  `git ls-tree -r --name-only c3f3e4af1adcac4168841ed12f267b8f40a60bf7 -- apps/api/prisma/migrations`.
  **Tidak ada migration pending terhadap versi artifact ini**, berdasarkan
  nama dan status riwayat. Batas pemeriksaan checksum/schema drift tetap sama
  seperti staging di atas.
- Migration terakhir `20261210140200_backfill_import_guide_author` selesai
  10 Desember 2026 pukul 16:22:28 WIB (09:22:28 UTC).
- Selisih staging adalah `20261210140300_cargo_shipping_rates`: ada pada
  source dan riwayat staging, tidak ada pada source artifact maupun riwayat
  production. Ini konsisten dengan beda versi rilis, bukan migration hilang
  dari versi production yang sedang diverifikasi. Persetujuan promosi fitur
  tetap menunggu pengguna; tidak mempromosikan apa pun dalam audit.

| Environment | Source artifact API | Migration source / tercatat selesai | Pending terhadap versi tersebut |
| --- | --- | --- | --- |
| Staging | `812117bdeb5f…` | 16 / 16 | Tidak terlihat |
| Production | `c3f3e4af1adc…` | 15 / 15 | Tidak terlihat |

Tidak menjalankan migration, `resolve`, atau perubahan data. Source lokasi:
`apps/api/prisma/migrations/` dan service postgres `deploy/cms.compose.yaml`.
Pemeriksaan batas resource **12 Desember 2026 pukul 11:19:33 WIB**
(04:19:33 UTC), dari pengguna: `sudo docker ps -q | xargs -r sudo docker
inspect --format` dengan field HostConfig.Memory, NanoCpus, CpuQuota,
CpuPeriod dan PidsLimit. Kesebelas container aktif (delapan aplikasi, dua
PostgreSQL, satu tunnel) mengembalikan nilai sama:

| Field | Nilai runtime |
| --- | --- |
| Memory | 0 |
| NanoCpus | 0 |
| CpuQuota / CpuPeriod | 0 / 0 |
| PidsLimit | `<no value>` |

Tidak ada batas RAM, kuota CPU atau batas jumlah proses yang ditetapkan
secara eksplisit melalui field Docker tersebut. Angka 0 bukan berarti alokasi
RAM/CPU nol. Penelusuran source `deploy/*compose*.yaml` dengan `rg` untuk
mem_limit/mem_reservation/cpus/cpu_quota/cpu_period/pids_limit/resources/limits
juga tidak menemukan deklarasi terkait. Batas cgroup induk/daemon, CPU set,
pengaturan bobot dan batas proses OS belum diverifikasi; jangan menyimpulkan
tidak ada batas efektif apa pun dari lima field ini saja.

**Risiko yang perlu dinilai:** staging dan production berbagi VM, sehingga
lonjakan RAM/CPU/proses satu layanan atau build dapat mengganggu layanan lain.
Belum ada bukti snapshot ini menunjukkan overload atau bahwa inilah penyebab
14 restart PostgreSQL staging. RAM available pada snapshot kapasitas sebelumnya
sekitar 13 GiB; itu bukan pengukuran beban puncak saat build.

Catatan untuk setelah audit: tentukan anggaran resource tiap environment,
aplikasi/database dan build runner berdasarkan pengukuran normal/puncak,
sisakan kapasitas OS, lalu rencanakan limit yang tidak mematikan proses normal.
Perubahan resource ditunda; belum menetapkan angka atau mengubah Compose/VM.
Snapshot pemakaian **12 Desember 2026 pukul 11:20:15 WIB** (04:20:15 UTC),
dari pengguna: `sudo docker stats --no-stream --format` yang hanya memilih
nama, CPUPerc, MemUsage, MemPerc dan PIDs:

| Layanan | RAM staging (MiB) | RAM production (MiB) |
| --- | --- | --- |
| Web | 73.86 | 212.2 |
| API | 118.7 | 164.6 |
| CMS | 41.57 | 46.61 |
| CRM | 40.54 | 40.74 |
| PostgreSQL | 20.57 | 25.8 |

Tunnel memakai 21.73 MiB. Total penjumlahan angka RAM yang dilaporkan untuk
kesebelas container **806.92 MiB (~0.79 GiB)**. CPU masing-masing 0–0.03%;
web production 0.01%, tunnel 0.03%, lainnya 0.00% pada tampilan ini. Tidak
terlihat pemakaian tinggi pada sampel tersebut. PIDs yang dilaporkan 6–11 per
container. Limit RAM yang ditampilkan **15.62 GiB di setiap baris bukan
reservasi terpisah sebesar itu untuk setiap container**; konsisten dengan
kapasitas bersama dan Memory=0 pada pemeriksaan HostConfig sebelumnya.

Angka total container bukan total RAM VM: tidak mencakup seluruh proses host,
runner, cache dan aktivitas build. Perbedaan RAM web/API staging-production
pada satu sampel belum membuktikan leak atau masalah efisiensi. Satu snapshot
tidak membuktikan kecukupan kapasitas untuk traffic puncak/build; status traffic
dan aktivitas build saat itu tidak diverifikasi. Tidak menjalankan load test.

Langkah berikutnya kembali melengkapi kecocokan launcher deployment VM.
Source `deploy/release-launcher.sh` dan installer menunjukkan keenam entry
point CMS/web/CRM memakai salinan source launcher yang sama; nama entry point
menentukan target. SHA-256 file source pada checkout, source staging `812117b…`,
source rilis production `81e5926…` dan source artifact API `c3f3e4a…` semuanya
`bbd762b459da5c0f48a15fab694d9abbb7e7ee36449ea8c7c920594c033bf9d9`, dihitung
dari byte file dengan Python hashlib dan `git show <sha>:deploy/release-launcher.sh`.
Hasil checksum VM dari pengguna **12 Desember 2026 pukul 11:21:10 WIB**
(04:21:10 UTC), melalui `date -Is` dan `sudo sha256sum` pada enam entry point:

| Launcher VM di `/usr/local/sbin/` | SHA-256 file | Source yang cocok |
| --- | --- | --- |
| deploy-eth-cms-staging, deploy-eth-cms-production, deploy-eth-web-staging, deploy-eth-web | `5cd3ff27de25af144861694906901c1b2035d6079da7fe1e164a8238b5d1a14e` | `deploy/release-launcher.sh` pada `02bcd51244e422510e8a844bc02a41314367f84e` |
| deploy-eth-crm-staging, deploy-eth-crm-production | `bbd762b459da5c0f48a15fab694d9abbb7e7ee36449ea8c7c920594c033bf9d9` | `deploy/release-launcher.sh` pada `f5d9dc729854e1a3245c028a8b8d0104fd122efe` dan source rilis yang dibandingkan di atas |

**Perbedaan aktual dengan source sekarang:** empat launcher CMS/web masih cocok
dengan versi lama, bukan keenam file identik. Penelusuran lokal
`git log --all --format=%H -- deploy/release-launcher.sh` diikuti hashlib atas
`git show <sha>:deploy/release-launcher.sh` menemukan dua versi file yang
berbeda, keduanya cocok dengan kelompok checksum VM. Versi lama ditambahkan
pada commit 30 November 2026 21:08:59 WIB; versi berikutnya pada 3 Desember 2026
09:26:00 WIB. Tanggal commit bukan waktu instalasi VM.

Diff kedua versi (`git diff 02bcd512… f5d9dc72… -- deploy/release-launcher.sh`)
menambahkan pemilihan entry point/path Compose/validasi CRM, meneruskan
`ETH_RELEASE_SCOPE` ke payload, dan memperbarui komentar. Payload CMS/web
yang dibaca tidak menggunakan `ETH_RELEASE_SCOPE`; payload CRM memerlukannya.
Ini menjelaskan fungsi tambahan versi baru, tetapi tidak membuktikan kapan
atau oleh siapa launcher VM dipasang. Tidak terlihat perubahan logika
CMS/web lain dalam diff tersebut. Perbedaan checksum ini cocok dengan versi
historis yang dikenal, bukan bukti mandiri modifikasi tidak sah atau alasan
melakukan reinstall sekarang.

**Batas:** cocoknya checksum launcher tidak membuktikan versi payload yang
pernah dijalankan atau artifact runtime; launcher stabil memanggil payload
terpisah. Berikutnya baca `last-successful-sha` untuk enam target di
`/var/lib/eth-release/`, lalu checksum bundle helper/Compose terhadap SHA
tercatat. Catatan sukses bukan pengganti verifikasi image runtime. Tidak
menjalankan launcher, install, fetch, atau deployment. Rujukan mekanisme:
`deploy/release-flow.md`, `deploy/install-release-launcher.sh` dan
`deploy/install-crm-deploy.sh`.

Pemeriksaan catatan sukses **12 Desember 2026 pukul 11:26:12 WIB**
(04:26:12 UTC), dari pengguna: `sudo find /var/lib/eth-release -mindepth 2
-maxdepth 2 -type f -name last-successful-sha` dan awk yang hanya mencetak
baris berisi 40 karakter hex lowercase:

| Target di `/var/lib/eth-release/` | last-successful-sha |
| --- | --- |
| cms-staging, web-staging, crm-staging | `812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9` |
| cms-production, web-production, crm-production | `81e59266688a8d787506d2a8ab05b634932d3b28` |

Keenam target mengembalikan SHA valid. Catatan staging konsisten dengan source
label keempat image staging yang sebelumnya dipetakan; catatan production
konsisten dengan SHA pemicu rilis production.
API/CMS/CRM production menggunakan artifact berlabel `c3f3e4a…`, sehingga
catatan rilis `81e5926…` tidak diharapkan harus sama dengan label artifact yang
dipromosikan. Manifest CMS/API menghubungkan kedua SHA tersebut; manifest
promosi CRM production masih belum diperiksa.

Menurut source launcher, marker hanya ditulis setelah helper mengembalikan
sukses. Ini catatan lokal yang dapat berubah, bukan bukti independen seluruh
langkah rilis atau riwayat kegagalan. Belum membaca timestamp/mode marker pada
pemeriksaan ini, dan belum mencocokkan byte bundle helper dengan source.

Pembanding source untuk tahap bundle berikutnya dihitung lokal dari
`git show <last-successful-sha>:deploy/<helper>` menggunakan Python hashlib
SHA-256, tanpa checkout atau menjalankan helper:

| Bundle target | File source helper | SHA-256 source helper |
| --- | --- | --- |
| cms-staging | `deploy/deploy-cms-staging.sh` | `c5421b8295f38122c0f871dfa2689157fdd1d156a3b433ad31e7776029048186` |
| web-staging | `deploy/deploy-web-staging.sh` | `582c7d922075e8dad4dc4ef9b5e549425b279572eb86f6815de69e12405213c9` |
| crm-staging | `deploy/deploy-crm.sh` | `974163025745cdfe45b23131bcc323b0f7509460ae9e2cb83a09156ed34892c3` |
| cms-production | `deploy/deploy-cms-production.sh` | `0b25beb9d4824e0c8fa9685adc89afe78c522570c9735f2da7ee227f0a9b21eb` |
| web-production | `deploy/deploy-web.sh` | `cc4a82ca49506ff657f51f6934fe413f3f6e54119efab3f52fa8a1e2ab3337a9` |
| crm-production | `deploy/deploy-crm.sh` | `974163025745cdfe45b23131bcc323b0f7509460ae9e2cb83a09156ed34892c3` |

Enam checksum source Compose pada SHA marker juga telah dihitung; cocok
dengan pembanding dan checksum Compose aktif yang diterima sebelumnya.
**Hasil checksum bundle VM, 12 Desember 2026 pukul 11:27:05 WIB**
(04:27:05 UTC), dari pengguna melalui `date -Is` dan `sudo sha256sum` pada
`/var/lib/eth-release/{cms,web,crm}-staging/812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9/{helper.sh,compose.yaml}`
serta target production yang sama pada SHA
`81e59266688a8d787506d2a8ab05b634932d3b28`:

- Seluruh **6 helper.sh cocok** dengan checksum source helper pada tabel di
  atas; seluruh **6 compose.yaml cocok** dengan source Compose pada SHA
  masing-masing dan checksum Compose aktif yang diperiksa sebelumnya.
- Dengan demikian **12 dari 12 file bundle yang diperiksa cocok byte-for-byte
  berdasarkan SHA-256**. Ini melengkapi pemeriksaan isi bundle, bukan hanya
  kecocokan nama direktori atau marker SHA.
- Dibaca enam bundle untuk marker sukses yang sudah diterima, bukan semua
  bundle historis. Permission direktori/file bundle, timestamp eksekusi,
  riwayat kegagalan dan kelengkapan seluruh proses rilis belum dibuktikan dari
  checksum. Cocoknya helper tidak otomatis membuktikan semua langkah helper
  pernah dijalankan; pemeriksaan image/container dan manifest tetap terpisah.
- Tidak membaca env/secret, tidak menjalankan bundle, dan tidak melakukan
  sinkronisasi, fetch, install, cleanup atau deployment.

**Manifest promosi CRM production, 12 Desember 2026 pukul 11:28:47 WIB**
(04:28:47 UTC), dari pengguna: Python pathlib/json membaca manifest JSON
terbaru menurut mtime di `/var/lib/eth-crm-deploy/production/manifests/`,
hanya mencetak nama file, sourceSha, artifactSourceSha dan imageId. Kemudian
`docker inspect --format` membaca tag dan image ID container CRM production.

| Bukti | Nilai |
| --- | --- |
| Manifest terpilih | `20261210T092446Z-2319301-81e59266688a8d787506d2a8ab05b634932d3b28.json` |
| sourceSha | `81e59266688a8d787506d2a8ab05b634932d3b28` |
| artifactSourceSha | `c3f3e4af1adcac4168841ed12f267b8f40a60bf7` |
| imageId pada manifest dan container | `sha256:77cc1119261445b591024cc2fd3da5d70cf16f81dc055efe4d9131549b3105a6` |
| Container / tag | `eth-crm-production-crm-production-1` / `eth-crm:c3f3e4af1adc` |

Image ID manifest sama persis dengan container aktif pada pemeriksaan ini.
sourceSha cocok dengan marker sukses CRM production dan source workflow rilis
yang sebelumnya diperiksa; artifactSourceSha cocok dengan label image ID yang
sama pada pemeriksaan sebelumnya. Ini melengkapi rantai metadata rilis CRM
production → artifact yang dipromosikan → image container. File manifest lokal
dan label image bukan attestation independen atau bukti keamanan; tidak
membuktikan tidak pernah ada perubahan runtime di antara snapshot. Lokasi dan
struktur manifest dikonfirmasi dari `deploy/deploy-crm.sh`.

**Pemeriksaan akses staging tanpa autentikasi, 12 Desember 2026 pukul
11:29:50 WIB** (04:29:50 UTC), langsung dari koneksi agent menggunakan
Python `http.client.HTTPSConnection`, verifikasi TLS default dan timeout 12s,
tanpa cookie/kredensial, tidak mengikuti redirect dan tidak membaca body:

| Method / hostname / path | HTTP | Location | X-Robots-Tag |
| --- | --- | --- | --- |
| HEAD staging.ethcargoindo.com / | 200 | tidak ada | noindex, nofollow |
| HEAD cms-staging.ethcargoindo.com / | 200 | tidak ada | noindex, nofollow |
| HEAD cms-staging.ethcargoindo.com /dashboard | 200 | tidak ada | noindex, nofollow |
| GET cms-staging.ethcargoindo.com /api/auth/me | 401 | tidak ada | noindex, nofollow |
| HEAD crm-staging.ethcargoindo.com / | 200 | tidak ada | noindex, nofollow |

Percobaan sebelumnya pukul 11:29:34 WIB gagal resolusi DNS dalam sandbox;
pemeriksaan ulang dengan akses jaringan yang diizinkan berhasil. Kegagalan
sandbox bukan bukti DNS layanan bermasalah. Hanya status dan header terpilih
yang dicetak; tidak mencetak Set-Cookie, token atau isi halaman/data pelanggan.

Fakta: halaman merespons tanpa tantangan login dari sumber koneksi pemeriksaan,
sementara endpoint identitas CMS menolak request tanpa sesi. **Tidak berarti
data dashboard terbuka.** Source staging `812117b…` pada
`apps/cms/nuxt.config.ts` menetapkan `ssr: false`; middleware frontend
`apps/cms/app/middleware/auth.global.ts` mengarahkan pengguna tanpa sesi ke
login, dan `apps/cms/server/api/auth/me.get.ts` memakai `currentCmsUser` dari
`apps/cms/server/utils/auth.ts`. Status 200 halaman awal konsisten dengan
frontend client-side; tidak menjalankan browser/JS atau mencoba login.

Dokumentasi `deploy/README.md` menyebut Cloudflare Access belum aktif dan
noindex bukan pembatas akses. Header noindex terkonfirmasi pada lima request
ini; konfigurasi/policy Cloudflare aktual, kemungkinan pengecualian IP dan
perilaku dari sumber lain **belum terverifikasi**. Tidak menganggap seluruh
endpoint CMS terlindungi hanya karena satu endpoint mengembalikan 401.
Target akses staging (hanya internal atau preview publik) perlu dikonfirmasi
sebelum memberi rekomendasi kebijakan. Tidak mengubah akses, mencoba password,
menggunakan sesi pengguna, atau menguji operasi tulis.

RestartCount berlaku untuk container saat ini, bukan seluruh riwayat aplikasi;
container pengganti dapat memiliki counter 0. Health healthy bukan bukti semua
fitur/dependency berfungsi. Pembatasan log Docker tidak mencakup log journald,
runner/build atau worktree di luar Docker. Tidak menjalankan restart, tes
kegagalan maupun perubahan konfigurasi.

Checkout lokal pada pembacaan berikutnya HEAD
`5c908a6542f0240623bc7b9fd81a3343cb63f3b0`, commit UI 11 Desember 15:36:59 WIB;
perubahan audit lokal tetap dipertahankan. Tidak melakukan fetch/reset/commit/
push/deploy dalam pemeriksaan ini. Pembacaan API tidak memicu workflow.
Inventaris ini belum mencakup semua secret, misalnya key SSH deploy dan
kredensial internal runner. Tidak mengubah permission, grup/sudoers,
menjalankan helper atau restart service.

## CI/CD: pemeriksaan sebelum merge

Dibaca **12 Desember 2026 sekitar 13:23 WIB**. Pengguna meminta urutan audit
berikutnya; setelah peta runtime utama, lanjut memeriksa gate sebelum rilis.
Target pembatasan akses staging belum diputuskan pengguna dan tetap terbuka;
tidak mengubah akses sambil melanjutkan pemeriksaan source CI.

Catatan belajar **12 Desember 2026**: pengguna menyatakan belum memahami CI/CD.
Mulai dari build versus tes perilaku; pengguna menjawab bahwa build tetap bisa
berhasil meskipun hasil ongkir salah karena logika kode keliru. Konsep dasar
tersebut sudah dipahami. Selanjutnya jelaskan bahwa tes perlu ditulis dan
dipanggil workflow untuk menjadi pemeriksaan CI otomatis; keberadaan script
di repository saja tidak cukup. Pemahaman tentang pemicu workflow, required
checks, approval dan CD belum diuji. Tidak menganggap jawaban tentang build
sebagai bukti pengguna sudah memahami seluruh CI/CD.

Pada pembahasan berikutnya pengguna mengonfirmasi paham setelah diluruskan:
contoh test sudah ditulis, tetapi workflow hanya build sehingga test tidak
dijalankan. Langkah belajar berikutnya adalah required status checks: check
yang berjalan tidak otomatis menjadi syarat wajib merge.

Sumber/perintah read-only:

- `git ls-tree -r --name-only 812117bdeb5fd4002a7ec3b8a8bc46607dff5bd9 -- .github/workflows`.
- `git show 812117b…:.github/workflows/ci-crm.yml` dan
  `git show 812117b…:.github/workflows/deploy-web-staging.yml`.
- `git show 81e5926…:.github/workflows/deploy-web.yml`.
- `git grep` pada empat Dockerfile di SHA `812117b…`, serta
  `git show 812117b…:apps/api/package.json` untuk script build/lint/test.

**Fakta source pada SHA tersebut:** hanya ada tiga workflow: Check CRM,
Release staging to VM dan Release production to VM. Penamaan lokal yang baru
`deploy-staging.yml`/`deploy.yml` belum dipromosikan; source rilis yang diperiksa
masih memakai nama `deploy-web-staging.yml`/`deploy-web.yml`.

| Aplikasi | CI saat PR dalam source yang diperiksa | Build/tes yang dideklarasikan |
| --- | --- | --- |
| CRM | Ada, `ci-crm.yml`, PR menuju dev/staging/main dengan filter path | Build/typecheck target check, build runtime, smoke runtime terisolasi |
| API | Tidak ada workflow PR khusus/umum yang mencakupnya | Dockerfile menjalankan Prisma generate + Nest build; lint, test dan test:e2e tersedia sebagai script tetapi tidak dipanggil workflow yang diperiksa |
| CMS | Tidak ada workflow PR khusus/umum yang mencakupnya | Build Nuxt dalam Dockerfile saat build image; belum terlihat gate test/lint PR |
| Web | Tidak ada workflow PR khusus/umum yang mencakupnya | Build Nuxt dalam Dockerfile saat build image; belum terlihat gate test/lint PR |

Check CRM menggunakan `ubuntu-latest`, token `contents: read`, checkout
`persist-credentials: false`, timeout 30 menit dan membatalkan run CI lama
untuk PR/ref yang sama. Filter path mencakup apps/crm, packages/ui, manifest
workspace/lockfile, .dockerignore, deploy/*crm* dan workflow CI itu sendiri;
perubahan hanya apps/api, apps/cms atau apps/web tidak memicu Check CRM.
Smoke menjalankan container sementara dengan network none dan memeriksa
root, /login, /logo.png dan /api/health. Ini mekanisme dalam source, belum
verifikasi riwayat eksekusi/hasil Check CRM untuk seluruh PR.

Workflow deployment dipicu push staging/main atau manual pada branch yang
sesuai, menggunakan runner self-hosted VM dan launcher root yang telah
dipetakan. Tidak ada job PR lint/test bersama sebelum deployment di kedua
workflow tersebut. Build dan health saat deploy memberi pemeriksaan lain,
tetapi **build berhasil bukan bukti perilaku fitur benar**, dan pemeriksaan
sesudah merge tidak menggantikan gate sebelum merge.

**Temuan untuk audit berikutnya:** cakupan CI sebelum merge belum merata;
kesalahan perilaku API/CMS/web berpotensi tidak terdeteksi otomatis oleh
workflow PR yang diperiksa. Keberadaan script test lokal tidak membuktikan
test dijalankan otomatis; belum menilai kualitas/kelengkapan test yang ada.
Test manual atau proses di luar tiga workflow ini belum diketahui.

**Belum terverifikasi:** apakah Check CRM wajib lolos agar merge diizinkan,
jumlah/aturan reviewer, larangan bypass/direct push, ruleset/branch protection,
environment approval dan enforcement aktual GitHub. File workflow yang
mendefinisikan check berbeda dari pengaturan GitHub yang mewajibkannya. Akses
API pengaturan sebelumnya terbatas; tidak menyatakan branch tanpa proteksi
hanya berdasarkan YAML. Berikutnya bahas/check pengaturan enforcement itu,
lalu urutan deployment dan penanganan gagal. Tidak menjalankan test, build,
workflow, perubahan settings atau rilis dalam pemeriksaan ini.

Langkah baca pengaturan GitHub **12 Desember 2026**: halaman
`https://github.com/ETH-APPS/eth-web/rules` belum dapat diakses melalui tool web
agent; ini batas akses pemeriksaan, bukan bukti tidak ada aturan. Pengguna
diminta membuka halaman rules saat login lalu mengirim daftar aturan yang
terlihat, tanpa membuat/mengubah aturan. Daftar kosong belum menyingkirkan
kemungkinan classic branch protection; pemeriksaan itu dilakukan terpisah.
Rujukan mekanisme dan cara melihat aturan:
[GitHub — managing rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/managing-rulesets-for-a-repository)
dan [required status checks](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets).
**Keterangan pengguna, 12 Desember 2026** (tanpa waktu pemeriksaan absolut):
halaman Rules yang diminta dibuka kosong, dan pengguna belum pernah mengatur
rules di GitHub. Ini bukti laporan tampilan pengguna, bukan hasil pembacaan
API/screenshot oleh agent. Belum ada required check atau kewajiban approval
yang terbukti enforced dari bukti yang diterima.

Pemeriksaan berikutnya diarahkan ke **Settings → Branches → Branch protection
rules** di `https://github.com/ETH-APPS/eth-web/settings/branches`, untuk
menyingkirkan kemungkinan classic branch protection terpisah dari rulesets.
Pengguna kemudian menyatakan akses ke pengaturan itu tidak tersedia, serta
meyakini aturannya kosong. **Pisahkan keterangan dari verifikasi teknis:**
menurut pengguna aturan tidak ada; agent belum melihat konfigurasi branch
efektif/API terautentikasi. Daftar Rules kosong dan keyakinan pengguna belum
membuktikan tidak ada aturan dari konfigurasi lain/organisasi. Tidak meminta
pengguna terus membuka settings yang tidak dapat diakses; lanjut bagian audit
yang dapat dibaca. Rujukan UI/mekanisme:
[GitHub — managing a branch protection rule](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule).
Kondisi aturan efektif dan pengecualian/bypass tetap belum terverifikasi;
tidak membuat aturan, mengubah setting, mencoba merge/direct push atau memicu
workflow untuk mengujinya. Jika proteksi ternyata tidak tersedia, risiko yang
perlu dicatat adalah alur PR/review/CI bergantung pada disiplin operator,
bukan paksaan aturan merge yang sudah terbukti.

### CD: apa yang terjadi setelah merge ke staging

Dibahas pada percakapan **12 Desember 2026**, setelah batas akses pengaturan
GitHub dicatat. CD diperkenalkan sebagai bagian yang mengirim/merilis versi
aplikasi ke environment. Pemahaman pengguna tentang CD/runner belum diuji;
jangan menganggap sudah paham hanya dari jawaban tentang CI.

Alur dari source rilis staging `812117b…`:

1. Merge PR menuju staging memperbarui branch staging. Workflow
   `.github/workflows/deploy-web-staging.yml` bereaksi pada event push ke
   staging; ada juga pemicu manual. YAML tidak membedakan update dari merge
   dengan push langsung: pembatasan cara update memerlukan aturan branch.
2. Job menggunakan runner **self-hosted di VM**, bukan runner ubuntu-latest
   seperti CI CRM. Runner adalah program pelaksana instruksi workflow;
   service/proses `github-runner` UID110 sudah diverifikasi pada snapshot VM.
3. Runner meneruskan SHA rilis ke launcher staging melalui sudo yang dibatasi.
   Launcher memilih helper/Compose bundle yang sebelumnya telah dicocokkan.
4. Workflow menjalankan CMS/API, lalu web, lalu CRM jika marker ready tersedia,
   kemudian storage maintenance jika helper terpasang. Proses build, migration,
   penggantian container dan health check ditangani helper; rincian ini dibahas
   satu per satu, bukan dijalankan selama audit.

Source/perintah read-only: `git show 812117b…:.github/workflows/deploy-web-staging.yml`,
`deploy/release-launcher.sh`, bundle helper staging yang sudah cocok checksum,
serta output systemctl/ps akun runner pada catatan VM sebelumnya. Ini
penjelasan mekanisme yang tersedia; bukti run dan artifact bertanggal tetap
terpisah dari klaim semua rilis pernah melalui setiap langkah tersebut.
Tidak merge/push, dispatch workflow, menjalankan launcher atau mengubah akses.

### Langkah pertama workflow: meminta rilis CMS/API staging

Dibaca/dijelaskan **12 Desember 2026**. Pada source workflow staging
`812117b…`, step pertama meneruskan `$GITHUB_SHA` melalui stdin ke
`/usr/local/sbin/deploy-eth-cms-staging`, menggunakan sudo non-interaktif.
SHA menentukan revisi rilis yang diminta; bukan instruksi mengambil sembarang
isi checkout terbaru tanpa identitas revisi.

| Bagian | Lokasi | Peran |
| --- | --- | --- |
| Workflow | `.github/workflows/deploy-web-staging.yml` pada source rilis; nama lokal setelah rename `deploy-staging.yml` | Menentukan pemicu, runner, urutan step dan SHA yang dikirim |
| Launcher VM | `/usr/local/sbin/deploy-eth-cms-staging` | Pintu masuk tetap: memeriksa permintaan, menyiapkan helper/Compose pinned SHA, kemudian menjalankan helper |
| Helper versi rilis | `deploy/deploy-cms-staging.sh`, tersimpan sebagai `helper.sh` dalam bundle VM | Mengatur pekerjaan Docker/database untuk rilis CMS/API staging |

Source launcher **yang cocok dengan empat file CMS/web VM** adalah versi
`02bcd512…`, SHA-256 `5cd3ff27…`, sehingga pembacaan handoff menggunakan
`git show 02bcd512…:deploy/release-launcher.sh` (case target, pembacaan stdin,
ekstraksi helper/Compose dan pemanggilan helper). Source workflow dibaca dengan
`git show 812117b…:.github/workflows/deploy-web-staging.yml`. Checksum bundle
staging telah cocok pada pemeriksaan VM 11:27:05 WIB sebelumnya.

GitHub mengatur tugas; runner yang sudah berjalan di VM melaksanakan step
workflow. Build/penggantian container dikerjakan helper di VM. Memahami tiga
peran ini belum berarti pengguna sudah memahami isi helper, migration,
rollback atau implikasi hak root. Tidak mengeksekusi baris deploy sebagai
contoh belajar; hanya membaca source.

### Helper staging: menyiapkan image CMS/API

Pembacaan source **12 Desember 2026**, SHA rilis staging `812117b…`:
`deploy/deploy-cms-staging.sh` bagian `revision_matches`, `build_image` dan
pemanggilannya (baris 185–209 dan 278–284), serta Dockerfile API/CMS pada SHA
yang sama. Helper menyiapkan tiga image dari dua Dockerfile:

| Image | Dockerfile / target | Tugas ketika dijalankan |
| --- | --- | --- |
| eth-cms-api:<tag-SHA> | apps/api/Dockerfile / runtime | Menjalankan server API |
| eth-cms-api-migrate:<tag-SHA> | apps/api/Dockerfile / migration | Menjalankan Prisma migrate deploy untuk perubahan database yang telah di-commit |
| eth-cms-web:<tag-SHA> | apps/cms/Dockerfile / runtime | Menjalankan aplikasi CMS |

Tag diambil dari singkatan SHA rilis, minimal 12 karakter. Sebelum build,
helper memeriksa keberadaan image dan kecocokan label
`org.opencontainers.image.revision` dengan SHA penuh. Jika cocok, image
digunakan ulang. Jika tidak, helper memanggil build target terkait dengan
label revisi yang diminta. Rerun SHA sama dapat memakai image yang tersedia;
build SHA baru dapat memakai layer cache Docker. Ini perilaku source, bukan
bukti image migration tertentu sudah diperiksa di VM pada tahap ini.

Build API menjalankan Prisma generate/Nest build; build CMS menjalankan Nuxt
build. Target migration membawa Prisma CLI dan CMD migrate deploy; membuat
image itu belum menjalankan migration terhadap database. Penggantian
container API/CMS juga terjadi setelah tahap penyiapan image. Pada audit ini
tidak menjalankan build, CLI migration atau helper. Pemahaman pengguna tentang
peran image migration belum dikonfirmasi; pembahasan migration menyusul.

### Migration: perubahan database sebelum pergantian API

Pembacaan source **12 Desember 2026**, staging `812117b…`: helper menunggu
PostgreSQL healthy (baris 309–313), menjalankan service migrate satu kali
(315–316), lalu mengganti API dan memeriksa health-nya (355–360), kemudian
CMS (362–365). Compose mendefinisikan image migration, jaringan internal,
restart no, dan dependensi API pada migration selesai sukses. Helper memakai
up --no-deps saat swap; eksekusi migration dilakukan eksplisit sebelumnya.
Ini penelusuran source, bukan menjalankan ulang migration di VM.

Contoh yang dibaca dari repository:
`apps/api/prisma/migrations/20261210140300_cargo_shipping_rates/migration.sql`
membuat tabel CargoShippingRate dan memasukkan tiga baris konfigurasi awal
FCL/LCL/AIR. Migration dapat mengubah struktur maupun isi awal database;
build image saja tidak melakukan perubahan database tersebut. File ini cocok
dengan nama migration yang selesai pada riwayat staging, dan belum termasuk
source artifact/riwayat production yang diperiksa sebelumnya.

Source production `81e5926…` pada `deploy/deploy-cms-production.sh` baris
409–425 menunggu kesiapan database, membuat backup dump, memeriksa nonempty
dan daftar arsip, lalu migration. Pemeriksaan daftar arsip bukan uji restore.
Pada staging, blok sebelum migration yang dibaca tidak membuat backup setara.
Kompatibilitas perubahan database dengan API lama yang masih berjalan serta
API sebelumnya jika rollback tetap perlu audit kode; keberhasilan record
migration tidak membuktikan kompatibilitas itu. Pengguna menjawab bahwa API
dapat error ketika endpoint mengakses tabel yang belum tersedia; ketergantungan
runtime pada struktur database sudah dipahami pada tingkat dasar. Jawaban juga
mengaitkan generate Prisma dengan kesesuaian tabel, sehingga perbedaan berikut
perlu diluruskan sebelum menyimpulkan pemahaman menyeluruh.

**Prisma generate versus migration**, pembahasan 12 Desember 2026:

- `prisma generate` membuat kode Prisma Client dari `schema.prisma`. Pada
  project ini provider prisma-client menulis ke `apps/api/src/generated/prisma`.
  Ini menyiapkan kode/tipenya untuk dipakai API, bukan membuat tabel database.
- `prisma migrate deploy` menerapkan file migration yang pending ke database.
  Ini langkah yang mengubah struktur/data sesuai SQL migration.
- `apps/api/package.json:10` menjalankan `prisma generate && nest build`.
  Client yang belum dibuat/tidak sesuai source dapat menyebabkan build gagal;
  tabel database yang belum dibuat dapat menyebabkan error ketika query
  dijalankan walaupun generate/build sudah berhasil. Generate sukses belum
  membuktikan struktur database aktual cocok dengan source.

Sumber: script build, generator/schema dan `apps/api/prisma.config.ts` yang
dibaca, serta dokumentasi resmi **Prisma CLI v7** yang sesuai dependency project:
[generate](https://www.prisma.io/docs/cli/v7/generate) dan
[migrate deploy](https://www.prisma.io/docs/cli/v7/migrate/deploy), diakses
12 Desember 2026. Tidak menjalankan kedua perintah. Pemahaman perbedaan
generate/migration masih menunggu konfirmasi pengguna.

### Setelah migration: mengganti API/CMS dan membaca health check

Source staging `812117b…` dibaca **12 Desember 2026**:
`deploy/deploy-cms-staging.sh:351–369` mengganti service API dengan image tag
rilis, menunggu running/healthy maksimal 180 detik, lalu mengganti CMS dan
menunggu status yang sama. `wait_healthy` (160–182) dapat gagal lebih awal
untuk exited/dead/unhealthy/missing; 180 detik bukan durasi tunggu wajib.
Perintah swap memilih satu service dengan --no-build/--no-deps/--force-recreate,
bukan menghapus volume atau mengganti PostgreSQL pada step tersebut.

Yang diperiksa health check menurut source:

| Layanan | Probe Docker dalam Compose | Implementasi endpoint |
| --- | --- | --- |
| API | HTTP lokal 127.0.0.1:3001/health; menerima status 2xx | HealthService memakai Prisma untuk SELECT 1, lalu mengembalikan status ok |
| CMS | HTTP lokal 127.0.0.1:3000/api/health; menerima status 2xx | Handler mengembalikan status ok tanpa query database/upstream API |

Lokasi: `deploy/cms.compose.yaml:52–57,77–82`,
`apps/api/src/health/health.controller.ts`,
`apps/api/src/health/health.service.ts:8–10` dan
`apps/cms/server/api/health.get.ts`. Interval probe 30 detik, timeout 5 detik,
retries 5; start period API 20 detik dan CMS 15 detik.

**Batas:** API healthy mendukung bukti koneksi database untuk query sederhana,
bukan kecocokan seluruh tabel/migration atau hasil perhitungan fitur. CMS
healthy mendukung bukti server endpoint merespons, bukan login/akses API atau
jalur HTTPS publik. Guard akhir helper `production_unchanged` membandingkan ID
web production dan tunnel, bukan semua container production. Penggantian satu
container secara force-recreate belum membuktikan rilis tanpa downtime;
dampak aktual pada request belum diukur. Pembahasan kegagalan/rollback menyusul.
Tidak melakukan HTTP probe baru, swap, restart, load test atau perubahan app.
Pengguna meminta lanjut tanpa kuis generate; tidak menandai seluruh konsep
generate/migration sebagai sudah dipahami tanpa konfirmasi.

### Rollback CMS/API: upaya kembali ke image sebelumnya

Pembacaan source staging `812117b…`, **12 Desember 2026**:
`deploy/deploy-cms-staging.sh:287–369`. Pengguna memahami tujuan rollback
sebagai kembali ke versi yang sebelumnya berjalan, tetapi mengaitkannya
dengan aplikasi pasti tidak berhenti. Bagian jaminan ketersediaan perlu
diluruskan; tidak menandai pemahaman zero downtime/database rollback lengkap.

Sebelum swap, helper mengambil tag API/CMS lama dan memastikan keduanya
healthy serta tag cocok. Jika swap sudah dimulai lalu helper gagal, trap
mencoba membuat ulang kedua container dengan tag lama dan menunggu keduanya
healthy. Ini memakai image sebelumnya, bukan menghidupkan kembali container
lama dengan identitas yang sama. Jika tidak ada versi sebelumnya (rilis
pertama), handler menghentikan/menghapus container aplikasi baru, bukan
mengembalikan versi yang belum pernah ada.

**Batas dan dampak:**

- --force-recreate dapat menimbulkan jeda layanan selama penggantian maupun
  pemulihan. Source ini belum membuktikan deployment/rollback tanpa downtime;
  durasi dan dampak aktual pada request belum diukur.
- Handler ini mengembalikan image aplikasi, bukan membatalkan migration atau
  melakukan restore database. Perubahan database sudah dilakukan sebelum trap
  swap dipasang. API lama harus kompatibel dengan hasil migration; jika
  tidak, rollback image saja belum cukup untuk memulihkan fitur.
- Handler dapat gagal memulihkan kondisi healthy dan menulis pesan URGENT;
  keberadaan handler bukan bukti rollback pernah diuji/berhasil di VM.
- Jika pemulihan aplikasi berhasil, workflow tetap berstatus gagal melalui
  exit code kegagalan awal. Status Actions gagal tidak otomatis berarti
  aplikasi masih mati, dan aplikasi healthy tidak berarti kandidat baru lolos.
- Handler ini mencakup CMS/API staging, bukan transaksi rollback seluruh
  stack. Web/CRM berikutnya tidak otomatis mengembalikan semua komponen jika
  kegagalannya terjadi pada tahap lain.

Catatan audit lanjutan: evaluasi kompatibilitas migration dengan versi API
lama, cakupan probe setelah rollback dan prosedur kegagalan rollback sebelum
penggabungan helper. Tidak menguji kegagalan, menghentikan container, rollback,
restore, menjalankan migration atau mengubah kode/layanan pada pemeriksaan ini.

### Rilis web setelah CMS/API

Catatan lanjutan rilis web staging, **12 Desember 2026**, dari source
`812117b…`: setelah helper CMS/API berhasil, workflow memanggil launcher web
staging. `deploy/deploy-web-staging.sh:205–212` memakai ulang image dengan
tag/label SHA cocok atau build melalui `apps/web/Dockerfile`, dengan argumen
NUXT_NOINDEX=true. Image yang dipakai `eth-web-staging:<tag-SHA>`.

`deploy/web-staging.compose.yaml` mengarahkan NUXT_API_BASE_URL ke
http://api:3001 pada network eth-cms-staging_egress dan menyediakan alias
web-staging pada gateway eth-web_default. Setelah force-recreate service,
helper memeriksa alias staging, running/healthy, URL API, keanggotaan network
staging serta tidak bergabung network API production, lalu status HTTP 200
untuk /api/article-homepage dan /artikel (helper baris 245–252).

Ini lebih luas daripada probe health web saja, tetapi probe artikel hanya
memeriksa status HTTP, bukan kesesuaian isi artikel atau seluruh fitur.
Probe lokal dari container belum membuktikan DNS/HTTPS publik, noindex pada
seluruh respons, login CMS atau fitur lain. Helper web tidak menjalankan
migration database sendiri pada alur yang dibaca. Tidak build, mengakses data
artikel, menjalankan probe atau mengganti container dalam pemeriksaan ini.

### Rilis CRM setelah web

Source staging `812117b…` dibaca **12 Desember 2026**. Workflow menjalankan
langkah CRM setelah web berhasil, jika `/etc/eth-crm/staging/ready` tersedia.
Source `deploy/deploy-crm.sh` dipakai staging/production dengan scope dari
launcher; pembahasan berikut berfokus pada staging.

- Helper menyiapkan `eth-crm:<tag-SHA>`. Jika image belum tersedia, Dockerfile
  CRM melakukan nuxt prepare, typecheck dan build. Image yang tersedia tetap
  diperiksa label revisinya; mismatch menyebabkan gagal, bukan otomatis rebuild.
- Container CRM diganti, lalu helper memeriksa healthy, network/alias gateway,
  image ID dan identitas container lain yang dilindungi. Snapshot pembanding
  meliputi semua container di luar project CRM yang sedang dirilis.
- `routes_ok` memeriksa HTTP 200 dan status ok pada /api/health, serta judul
  Segera hadir pada / dan /login. Probe lokal ini bukan tes login sungguhan,
  akses database/API, jalur HTTPS publik atau fitur transaksi.
- Sesudah probe berhasil, helper menulis manifest sourceSha,
  artifactSourceSha, imageId, previousImageId dan previousArtifactSha. Struktur
  ini sama dengan manifest CRM production yang sudah dibaca pengguna dan
  dicocokkan dengan container pada snapshot 11:28:47 WIB.
- Jika gagal setelah swap, handler mencoba image CRM sebelumnya dan mengulang
  health/runtime/routes check. Workflow tetap gagal; komponen lain yang
  sebelumnya berhasil tidak mendapat rollback seluruh stack otomatis.

Sumber: `deploy/deploy-crm.sh:39–42,101–144,166–247`,
`deploy/crm-staging.compose.yaml`, `apps/crm/Dockerfile`,
`apps/crm/server/api/health.get.ts` dan README CRM pada SHA yang sama. Daftar
file server pada SHA tersebut hanya berisi health endpoint; README menyebut
CRM masih placeholder dan integrasi backend/sesi/fitur bisnis adalah arah
berikutnya, bukan fungsi yang sudah dihubungkan. Tidak menganggap rencana
integrasi tersebut sebagai kondisi aplikasi yang berjalan. Tidak menjalankan
build, login, probe baru atau deployment; source dan snapshot VM dibedakan.

## Audit kode awal: identitas dan izin masuk CMS

Pembacaan source **12 Desember 2026**, checkout dev HEAD `5c908a6…`.
`git diff --stat` terhadap staging `812117b…` kosong untuk path auth API,
endpoint auth CMS dan utils auth/api yang dibaca. Perbandingan production
artifact `c3f3e4a…` dengan staging juga kosong pada path tersebut serta
decorator/controller artikel yang dipakai sebagai contoh. Temuan source ini
relevan ke revisi yang dibandingkan, bukan pembuktian ulang runtime/sesi VM.

Alur yang dibaca:

1. `apps/cms/app/composables/useAuth.ts` memanggil layanan login CMS.
   `apps/cms/server/api/auth/login.post.ts` memeriksa Origin dan tipe input,
   kemudian meneruskan email/password ke endpoint API /auth/login. Tidak
   mencoba login sungguhan selama audit.
2. `apps/api/src/auth/auth.service.ts:103–115` mencari akun berdasarkan email
   yang dinormalisasi dan memverifikasi password hash dengan Argon2. Jika
   kredensial tidak cocok, kode melempar UnauthorizedException; jika cocok,
   API mengeluarkan token melalui issueTokens. IssueTokens membuat record sesi
   refresh, sehingga menjalankan login nyata akan menulis database dan tidak
   dilakukan pada tahap read-only.
3. `apps/cms/server/utils/auth.ts:18–20,43–48` memeriksa apakah user memiliki
   permission CMS_ACCESS sebelum menyimpan sesi CMS. Jika tidak, kode mencoba
   revoke refresh token lalu menolak 403. Kredensial benar tidak otomatis
   memberikan izin CMS. Mekanisme revoke ini dibaca, bukan diuji pada akun.
4. Contoh perlindungan backend: `apps/api/src/articles/article.controller.ts`
   memakai @CmsAccess pada route CMS media yang diperiksa.
   `apps/api/src/articles/cms-access.decorator.ts` memasang AccessGuard dan
   permission CMS_ACCESS. `apps/api/src/auth/auth.guard.ts` memverifikasi token
   dan memeriksa izin; `verifyAccessToken` membaca user/permission terkini dari
   database melalui source auth.service.ts. Ini bukan sekadar menyembunyikan
   menu atau redirect browser.

Pegangan belajar: autentikasi memeriksa identitas, otorisasi memeriksa hak
akses. Analogi: kartu identitas yang sah tidak otomatis memberi akses ke
seluruh ruangan. Pemahaman pengguna mengenai perbedaan ini belum dikonfirmasi.

**Batas audit awal:** belum menginventarisasi semua route dan guard, memeriksa
seluruh penanganan sesi/cookie/refresh/logout, kualitas hashing/config aktual,
rate limit/lockout, error/log kebocoran informasi atau kualitas tes auth.
Keberadaan mekanisme di source belum membuktikan seluruh endpoint terlindungi
atau sistem aman. Tidak membaca isi akun pelanggan, hash/password/token
aktual, secret env, cookie atau sesi browser; tidak menjalankan test/login,
query database atau perubahan source aplikasi. Pemeriksaan berikutnya
menelusuri penyimpanan dan penggunaan sesi CMS.

### Retensi image lama

Penjelasan dari source `deploy/storage-lifecycle.md`, `deploy/storage-policy.json`
dan log staging yang dikirim pengguna: penggantian container tidak otomatis
menghapus image lama. Tool maintenance terpisah memilih image yang sudah tidak
dilindungi. Policy menyimpan minimal dua versi sebelumnya, memberi batas umur
minimal 24 jam untuk kandidat penghapusan, dan melindungi image yang dirujuk
container, promosi, migration, dan catatan rollback. Jumlah image dapat lebih
dari tiga karena beberapa aturan perlindungan berlaku bersamaan.

Log staging pengguna menunjukkan maintenance benar-benar berjalan mode APPLY
dengan `keep_previous=2`, `min_age_hours=24`, kandidat `images=0 worktrees=0
manifests=1`. Jadi tidak ada kandidat image untuk dihapus pada run tersebut;
ini bukan bukti semua image lama selalu dihapus. Timer 03.15 WIB tercantum pada
source dan dokumentasi; daftar timer VM yang dikirim kemudian mengonfirmasi
waktu pemicu terakhir; metadata service kemudian mengonfirmasi success,
dan journal kemudian menunjukkan nol kandidat image/worktree/manifest.
Policy repository default `enabled=false` untuk instalasi awal; jangan
menganggap itu nilai policy VM yang sudah aktif dalam log. Cleanup image bukan
backup database dan tidak menghapus volume database sebagai bagian kebijakan ini.

Permintaan lanjutan pengguna: kurangi riwayat image lama karena Actions sering
gagal akibat disk penuh menurut laporan pengguna. Interpretasi yang disampaikan:
satu versi rollback selain image aktif untuk setiap aplikasi/environment;
bukan satu image total untuk seluruh VM. Disk penuh berulang masih keterangan
pengguna; belum ada log run gagal terbaru untuk menetapkan penyebab spesifik.

Prioritas audit storage: nilai target satu versi rollback dengan perlindungan
image aktif staging/production, kandidat promosi, migration dan deploy yang
sedang berlangsung. Jangan menghapus versi rollback terakhir sebelum image
pengganti sehat. Saat build, image kandidat dapat menambah jumlah sementara.
Tidak cukup sekadar mengubah JSON: validator `storage-lifecycle.py` sekarang
mewajibkan `keep_previous >= 2`; umur minimum, manifest dan referensi rollback
juga dapat mempertahankan lebih banyak image. Belum mengubah policy/kode VM
atau menjalankan cleanup.

Workflow rilis memanggil maintenance storage sesudah seluruh langkah aplikasi;
tanpa kondisi `always()`, kegagalan langkah sebelumnya dapat melewatinya.
Helper juga membersihkan build cache sebelum/sesudah build, berbeda dari
retensi image rilis. Timer harian 03.15 WIB telah terlihat pada daftar timer
VM; metadata service terakhir success. Evaluasi penempatan cleanup sebelum build
dengan lock yang benar dan proteksi rilis; jangan hanya mengandalkan cleanup
akhir untuk mencegah kegagalan disk penuh sebelum build selesai.

### Catatan untuk tahap CI/CD: durasi build

Pengguna meminta potensi optimasi dicatat dahulu; belum meminta PR/perubahan.
Durasi 8m 28s sendiri belum membuktikan masalah. Pecahan dari log:

| Langkah | Durasi |
| --- | --- |
| CMS/API staging, termasuk build image migration dan pergantian aplikasi | 5m 45s |
| Web staging | 1m 53s |
| CRM staging | 38s |
| Maintenance storage | 5s |

Temuan dari log dan source Dockerfile:

- `FROM node:24-slim` memakai image Node yang sudah jadi, bukan mengompilasi
  Node.js dari source. Base yang sama dapat berbagi layer/cache pada Docker
  daemon yang sama; tiap container tetap memiliki proses Node sendiri.
- Empat Dockerfile memisahkan paket dan lifecycle empat aplikasi. Kemiripan
  deklarasi Node tidak otomatis perlu digabung menjadi satu container.
- Instal dependency API 72.4s, CMS 60.7s, web 61.6s; ada download lambat dan
  retry. Instal dependency CRM berstatus CACHED. Jangan menganggap gangguan
  jaringan dalam satu run sebagai kondisi permanen.
- API/CMS/web memakai `COPY . .` sebelum instal dependency; perubahan pada file
  dalam build context dapat membatalkan cache instal. CRM menyalin manifest
  lebih dahulu. Evaluasi cache dependency/context pada tahap 4.
- Build image migration memakai ulang instal/build API (CACHED), tetapi
  `chmod -R a+rX /repo` memakan 23.1s dan export/unpack 96.8s. Evaluasi cakupan
  file, ukuran image migration dan permission tanpa menghilangkan fungsinya.
- Maintenance mencatat ruang kosong 24.45 GiB; ini snapshot run tersebut.
  Cocokkan dengan kapasitas sekarang dan ambang build helper pada tahap VM.

Tindak lanjut: ukur ulang beberapa run, ukuran image dan penggunaan cache,
lalu nilai manfaat/perubahan terhadap waktu, storage, serta ketepatan rilis.
Jangan memangkas guard promosi atau migration demi mempercepat build.

## Bacaan sesuai tahap

- Peta: [README utama](../../README.md), [indeks docs](../README.md),
  [development](../development.md).
- Runtime/rilis: [deployment](../../deploy/README.md),
  [release flow](../deployment/release-flow.md), [CRM](../deployment/crm.md).
- Database/storage: [CMS production](../deployment/cms-production.md),
  [storage lifecycle](../deployment/storage-lifecycle.md), [API README](../../apps/api/README.md).
- Kode: [backend guidelines](../backend-guidelines.md),
  [frontend architecture](../frontend-architecture.md), [logging](../logging.md).

## Pemasangan enam launcher — 14 Desember 2026

Bukti berikut berasal dari output perintah VM yang dijalankan pengguna, bukan
akses SSH agent. Source reviewed `ca986495bacf9709ac8afc24260f84301a9c8223`
telah tersedia di Git VM melalui fetch exact SHA tanpa mengganti checkout.

- **09:49:34 WIB:** `date -Is` dan `ps -eo pid,ppid,uid,comm` tersaring
  menampilkan `Runner.Listener` PID 1279721, UID 110; tidak menampilkan
  `Runner.Worker`. Pemeriksaan `lslocks` sebelumnya tidak menampilkan lock
  `eth-*`. Ini snapshot, bukan jaminan tidak ada job berikutnya.
- **09:50:41 WIB:** `stat` dan `sha256sum` enam launcher: semua root:root 755;
  empat CMS/web masih `5cd3ff27de25af144861694906901c1b2035d6079da7fe1e164a8238b5d1a14e`,
  dua CRM masih `bbd762b459da5c0f48a15fab694d9abbb7e7ee36449ea8c7c920594c033bf9d9`.
- Installer disalin dari object Git ke
  `/root/eth-launcher-update.FNyVWriz/install-release-launcher.sh`.
  `sha256sum --check --strict` OK terhadap
  `b095cc7f380104cc09a8e35c431b31dce32b83d60f7a54697dc913bd5cdc3707`;
  `bash -n` lolos; folder root:root 700 dan file root:root 600.
- Service runner `actions.runner.ETH-APPS-eth-web.eth-apps-production.service`
  semula active/running/enabled, MainPID 1279686. Pengguna menghentikannya
  setelah guard `pgrep -x Runner.Worker`; output sesudah stop menunjukkan
  MainPID 0, inactive/dead. Timestamp stop tidak ikut ditampilkan.
- **09:54:09 WIB:** pengguna menjalankan `sudo bash` pada installer tersebut
  dengan SHA reviewed. Output melaporkan snapshot
  `/var/lib/eth-release/bootstrap-backups/20261214T025409Z-wCAEZaVQ`,
  seluruh enam launcher root:root 755 dan checksum
  `5a9abc79fdbc3744163310be613958ff1eb23431fb8cc532608893ab139a074b`,
  identik dengan source `deploy/release-launcher.sh` pada SHA reviewed.
  Pesan akhir: seluruh enam entry point diperbarui, tanpa deployment aplikasi.

Ini bukti pemasangan launcher, belum bukti antrean deployment pernah dipakai
oleh workflow nyata. Source installer tidak menjalankan deployment aplikasi
atau backup. Tool/unit maintenance baru dan paket backup per jam belum
dipasang pada tahap ini; bucket tetap menunggu konfirmasi pengelola. Aplikasi
dan database tidak diprobe ulang pada langkah pemasangan ini. Setelah pemasangan,
pengguna menjalankan `sudo systemctl start` service runner yang sama. Output
`systemctl show` mengonfirmasi MainPID **2218720**, active/running. Timestamp
restart tidak ikut ditampilkan. Ini bukti service runner berjalan kembali,
bukan bukti koneksi GitHub atau keberhasilan run deployment baru.

## Baseline maintenance sebelum pembaruan — 14 Desember 2026

Output pengguna pukul **09:56:47 WIB** (`2026-12-14T02:56:47+00:00`),
melalui `sha256sum` empat file dan `systemctl show` service/timer:

| File VM | SHA-256 sebelum pembaruan |
| --- | --- |
| `/usr/local/lib/eth-release/storage-lifecycle.py` | `a1a2bfc41db325a7524a14c5e945a6e495a522c4fd329c69a25e78d1260e4430` |
| `/usr/local/sbin/maintain-eth-storage` | `cafcfc7806db9da39f4a5d66e5c89fe81c1ea00b5b3de9103130c51e49bdf6fe` |
| `/etc/systemd/system/eth-storage-maintenance.service` | `1b362ce7930481e50d0005f70d38359266a79b1905d9f24e19cd4311812a4401` |
| `/etc/systemd/system/eth-storage-maintenance.timer` | `7df70a6c07335f444211cc0525cae8ef9c40a723b1dfb73ef3ec0c06207abf56` |

Service Result=success, inactive/dead; timer Result=success, active/waiting.
NextElapseUSecRealtime menunjukkan 14 Desember 20:15 UTC, yaitu **15 Desember
03:15 WIB**. Result ini tidak membuktikan kandidat cleanup atau retensi efektif
pada run berikutnya. Belum memperbarui tool/unit, menjalankan cleanup atau
memasang/mengaktifkan backup per jam pada langkah baseline tersebut.

### Persiapan dua file maintenance baru

Pengguna mengekstrak dua blob dari source reviewed
`ca986495bacf9709ac8afc24260f84301a9c8223` ke folder privat
`/root/eth-storage-update.4jChOLwk`. Output `sha256sum --check --strict` OK:

- `storage-lifecycle.py`:
  `4acee86c7e839badef2668e99519b6a2401510138fdae77e0e059a75a4fbc63e`.
- `eth-storage-maintenance.service`:
  `f47d02abfab178306c2b8971890328fce893eeaaee17e23500f85d439c26e6fe`.

Compile Python tanpa eksekusi module menghasilkan `Python syntax: OK`.
`sudo systemd-analyze verify` pada unit candidate tidak mengeluarkan error;
blok `set -euo pipefail` melanjutkan ke `stat`. Folder root:root 700 dan kedua
file root:root 600. Timestamp persiapan tidak ikut ditampilkan. Ini validasi
unit memakai systemd VM, belum bukti eksekusi job atau penantian lock nyata.
Wrapper dan timer existing identik dengan blob reviewed sehingga dua file itu
tidak perlu diganti. File aktif tool/unit belum diganti pada tahap persiapan;
belum menjalankan cleanup atau memasang/mengaktifkan backup per jam.

### Salinan pemulihan maintenance sebelum mengganti file aktif

Output pengguna **14 Desember 2026, 09:59:39 WIB**
(`2026-12-14T02:59:39+00:00`): `cp -p` dua file aktif ke
`/root/eth-storage-before.DaHuUqO1`. Checksum salinan melalui
`sha256sum --check --strict` keduanya OK terhadap baseline tool
`a1a2bfc41db325a7524a14c5e945a6e495a522c4fd329c69a25e78d1260e4430`
dan unit service
`1b362ce7930481e50d0005f70d38359266a79b1905d9f24e19cd4311812a4401`.
Folder root:root 700, dua file root:root 644. Ini salinan file program/unit
untuk pemulihan pemasangan, bukan dump database. File aktif belum diganti dan
cleanup/backup per jam belum dijalankan pada tahap salinan tersebut.

### Dua file maintenance diperbarui — 14 Desember 2026

Output pengguna pukul **10:02:30 WIB** (`2026-12-14T03:02:30+00:00`):
`sudo flock --verbose --nonblock /run/lock/eth-release-deploy.lock bash -s`
mendapat lock. Empat pemeriksaan checksum (dua target lama dan dua candidate)
OK. Hasil akhir pada target aktif:

- `/usr/local/lib/eth-release/storage-lifecycle.py` SHA-256
  `4acee86c7e839badef2668e99519b6a2401510138fdae77e0e059a75a4fbc63e`.
- `/etc/systemd/system/eth-storage-maintenance.service` SHA-256
  `f47d02abfab178306c2b8971890328fce893eeaaee17e23500f85d439c26e6fe`.
- Keduanya root:root 644; checksum identik dengan source reviewed
  `ca986495bacf9709ac8afc24260f84301a9c8223`.
- Setelah `systemd-analyze verify` dan `systemctl daemon-reload`,
  `systemctl show` melaporkan `TimeoutStartUSec=25min`, inactive/dead dan
  `NeedDaemonReload=no`.

Teks echo perintah yang ditempel pengguna tampak bercampur/berulang. Kesimpulan
pemasangan didasarkan pada output akhir checksum, izin dan properti systemd,
bukan rekonstruksi seluruh teks echo tersebut. Tidak menyarankan mengulang
blok pembaruan yang mensyaratkan checksum target lama. Perintah yang diberikan
tidak memanggil tool maintenance/cleanup, start/enable timer, deploy atau
backup. Paket backup per jam belum dipasang pada checkpoint ini. Antrean
maintenance baru belum dibuktikan lewat eksekusi nyata di VM; uji sebelumnya
memakai fixture lokal, bukan cleanup VM.

### Installer backup disiapkan, belum dijalankan

Pengguna mengekstrak `deploy/install-database-backup.sh` dari reviewed SHA
`ca986495bacf9709ac8afc24260f84301a9c8223` ke
`/root/eth-backup-install.9knMDiCB/install-database-backup.sh`.
`sha256sum --check --strict` OK terhadap
`5efa183f1fc57814b78fb77006d501727505792e74d2c5982e64f3e5976c1917`.
Blok `set -euo pipefail` melanjutkan sesudah `bash -n` ke `stat`: folder
root:root 700, file root:root 600. Timestamp langkah ini tidak ikut ditampilkan.
Pada bukti tersebut hanya file installer yang disiapkan; paket backup belum
dipasang, belum membuat dump dan belum start/enable timer backup.

### Installer backup dijalankan — 14 Desember 2026

Pada **10:05:38 WIB** (`2026-12-14T03:05:38+00:00`), pengguna menjalankan
`sudo bash /root/eth-backup-install.9knMDiCB/install-database-backup.sh`
dengan source reviewed `ca986495bacf9709ac8afc24260f84301a9c8223`.
Output melaporkan paket backup lokal terpasang dari SHA tersebut, existing
policy dipertahankan, timer tetap disabled, dan tidak membuat dump/upload/
restore/deployment aplikasi. Source installer yang telah direview memang
tidak memanggil start/enable unit backup. Pada checkpoint output installer
ini checksum file tujuan, nilai policy, serta status unit setelah pemasangan
belum ditampilkan; verifikasi terpisah diperlukan sebelum menjalankan backup
pertama dan mengaktifkan timer. Tidak ada pembuktian backup/restore production
atau off-VM dari pesan sukses pemasangan ini.

### Paket backup terpasang diverifikasi — 14 Desember 2026

Output pengguna pukul **10:06:40 WIB** (`2026-12-14T03:06:40+00:00`), melalui
`sha256sum`, `stat`, pembacaan empat key policy dan `systemctl show`:

| Target VM | SHA-256 |
| --- | --- |
| `/usr/local/lib/eth-release/database-backup.py` | `ee7be2d96e05190684072f6077447e6e1635cec3186574e19a3fb63ff4e06f37` |
| `/etc/eth-release/database-backup-policy.json` | `3ba29f96495e795fc99c457477ace71d75d5e9b13481a29f542fd1470767b9fa` |
| `/etc/systemd/system/eth-postgres-backup.service` | `316196ea75748a3e0705a1e16a94cb968997e4adf2ecd59ef170bbd1c23951f1` |
| `/etc/systemd/system/eth-postgres-backup.timer` | `9468448e600c697693f58a5e3148e6675aea8f7a146a69e8bcd7b043cde052b4` |

Semua identik dengan blob pada source reviewed
`ca986495bacf9709ac8afc24260f84301a9c8223`. Program dan dua unit root:root 644,
policy root:root 600; directory
`/var/backups/eth-cms/production/scheduled` root:root 700.

Policy aktual: `keep_last=24`, `min_free_gib=20`, `min_free_inodes=500000`,
`max_dump_mib=1024`. Ini mempertahankan 24 titik sukses, bukan jaminan tepat
24 jam riwayat. Job meminta headroom awal 20 GiB ditambah batas dump 1 GiB.
Retensi hanya scope scheduled job; backup pradeploy di parent tidak disentuh.

Service inactive/dead, UnitFileState=static, TimeoutStartUSec=19min;
timer inactive/dead, UnitFileState=disabled. Keduanya NeedDaemonReload=no.
Static service dapat dipanggil manual/timer; yang perlu di-enable untuk jadwal
adalah timer. Bukti ini memverifikasi pemasangan/policy, belum keberhasilan
backup production. Belum start service atau enable timer backup pada checkpoint
ini; upload/off-VM dan enkripsi tetap belum diimplementasikan.

### Percobaan backup production manual pertama — 14 Desember 2026

Pengguna memanggil `sudo systemctl start --no-block eth-postgres-backup.service`
pada **10:11:13 WIB** (`2026-12-14T03:11:13+00:00`). Snapshot langsung setelah
start menunjukkan MainPID 2231308, activating/start dan waktu exit kosong;
Result=success/ExecMainStatus=0 saat itu belum membuktikan job selesai.

Pada **10:11:58 WIB** (`2026-12-14T03:11:58+00:00`), `systemctl show`
melaporkan MainPID 0, inactive/dead, Result=success dan ExecMainStatus=0.
Kolom ExecMainStartTimestamp/ExecMainExitTimestamp pada snapshot kedua kosong.
Journal khusus unit sejak 03:11 UTC mengonfirmasi:

```text
[eth-backup] success local-only backup=hourly-20261214T031114119990Z-f4845cc1dd36 bytes=248799
eth-postgres-backup.service: Deactivated successfully.
Finished eth-postgres-backup.service - Back up ETH production PostgreSQL to private local storage.
```

Ini bukti job manual melaporkan sukses membuat dump lokal. Timestamp exit tepat,
metadata/checksum/izin file hasil, serta pemulihan backup production belum
diverifikasi pada checkpoint journal ini. Tidak menjalankan start backup kedua,
restore, upload atau enable timer. Timer per jam masih belum diaktifkan.

### File backup manual pertama diverifikasi

Pengguna menjalankan Python read-only untuk memeriksa artifact
`/var/backups/eth-cms/production/scheduled/hourly-20261214T031114119990Z-f4845cc1dd36/`.
Output seluruh assertion lolos dan berakhir `FILE_CHECK_OK`:

- Directory scheduled dan directory artifact root:root 700; `database.dump`,
  `backup.json` dan `status.json` root:root 600, tidak berupa symlink.
- Database pada metadata: `eth_apps_production`.
- `dump_started_at_utc=2026-12-14T03:11:14.120284+00:00`,
  `created_at_utc=2026-12-14T03:11:14.684218+00:00`
  (14 Desember 10:11:14 WIB). Ini timestamp metadata, bukan pengukuran seluruh
  durasi service. Waktu pemeriksaan file sendiri tidak ikut ditampilkan.
- Ukuran file aktual sama dengan metadata, **248799 byte**, nonzero.
- SHA-256 dihitung ulang dari file dan cocok:
  `ecbeb2c00e5cf00edfe2407654936ab4e7c8650ce03a1468e91dc803d57e6270`.
- `status.json` outcome=success dan last_success.backup_id sama dengan
  directory artifact tersebut.
- Metadata: `validation=archive-list-only`, `storage=local-only`,
  `encrypted=False`.

Ini bukti satu backup production manual ada dan integritas byte/izin sesuai
metadata. Archive list bukan restore penuh; tidak menjalankan restore atau
menampilkan isi record. Enkripsi/off-VM belum tersedia dan belum menjadi
perlindungan terhadap hilangnya VM. Timer belum diaktifkan pada bukti file
tersebut; keberhasilan job terjadwal pertama masih perlu dibuktikan sesudah
aktivasi timer yang terpisah.

### Timer backup per jam diaktifkan — 14 Desember 2026

Output pengguna pada **10:19:30 WIB** (`2026-12-14T03:19:30+00:00`):
`sudo systemctl enable --now eth-postgres-backup.timer` membuat symlink unit
di `/etc/systemd/system/timers.target.wants/`. `systemctl show` sesudahnya
mengonfirmasi UnitFileState=enabled, ActiveState=active, SubState=waiting.
NextElapseUSecRealtime=14 Desember 04:00 UTC, yaitu **11:00 WIB** hari yang
sama. LastTriggerUSec kosong: pada snapshot ini belum ada pemicu otomatis;
backup manual yang sudah diverifikasi tidak dihitung sebagai pemicu timer.

### Penamaan helper perlu konsisten — pembahasan 14 Desember

Pengguna menyoroti `deploy-web.sh` tanpa suffix production dan helper CRM
bersama dibanding helper aplikasi lain yang terpisah staging/production.
Catat sebagai bagian penyederhanaan helper yang sudah direncanakan. Helper
CRM bersama memang mendukung kedua scope; ketiadaan dua file bukan ketiadaan
deployment staging/production. Jika lima helper existing sementara tetap
dipertahankan, nama environment perlu konsisten. Target satu helper stack
yang sebelumnya disepakati lebih tepat dinilai dahulu agar tidak menambah
duplikasi file hanya untuk simetri nama. Nama akhir belum ditetapkan;
entry point VM tetap harus membatasi target dan mempertahankan kontrak sudo.
Belum rename source/helper VM, mengubah launcher, atau menambah helper CRM
pada pembahasan ini.

### Keputusan revisi workflow CRM — pembahasan 14 Desember

Pengguna meminta mencatat penyederhanaan setelah memahami kondisi file
`/etc/eth-crm/<environment>/ready`: target CRM menjadi langkah wajib pada
workflow staging/production, bukan langkah yang diam-diam dilewati jika marker
tidak ada. Revisi nanti menghapus conditional skip pada workflow dan tetap
menghasilkan kegagalan yang jelas bila provisioning belum lengkap. Jangan
otomatis menghapus marker atau validasinya dalam helper/installer; perannya
perlu ditinjau bersama kontrak provisioning. Belum mengubah workflow, file VM
atau menjalankan rilis CRM pada pembahasan ini. Keputusan ini tidak berarti
CRM mesti dibangun ulang pada setiap rilis; aturan reuse/promosi tetap terpisah.

Status terbaru: jadwal backup lokal per jam sudah diaktifkan oleh pengguna,
tetapi eksekusi terjadwal pertama dan rotasi 24 titik belum dibuktikan.
Periksa journal/status setelah pemicu kalender tanpa memulai service manual
lagi, agar bukti otomatis terpisah. Dump lokal masih belum dienkripsi;
off-VM menunggu konfirmasi pengelola bucket, restore production serta
notifikasi eksternal belum tersedia/terverifikasi. Tidak menganggap enabled
timer sebagai bukti seluruh mekanisme pemulihan siap.
