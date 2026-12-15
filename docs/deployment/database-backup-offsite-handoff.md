# Handoff: backup production terenkripsi ke Spaces

**Review ulang sekitar 16:30 WIB:** implementasi/revisi lokal diterima pada
scope pemeriksaan; pendamping menjalankan 78 tes, semua lulus tanpa skip.
[Bukti review ulang](../audit/backup-offsite-rereview-2026-12-14.md). Instruksi
di bawah menyimpan kontrak tugas; tahap berikutnya penyiapan commit terpisah,
bukan instalasi/aktivasi langsung.

**Pembaruan review 14 Desember sekitar 16:18 WIB:** implementasi awal lolos
73 tes, tetapi gate privasi subfolder probe belum mewakili target backup.
[Review dan instruksi revisi](../audit/backup-offsite-review-2026-12-14.md)
menggantikan pilihan subfolder probe pada rancangan awal di bawah. Revisi
lokal dan review ulang diperlukan sebelum commit/pemasangan atau probe nyata.

## Tugas dan batas

Implementasikan paket backup di repository `eth-web`, branch `dev`. Baca
[AGENTS.md](../../AGENTS.md), [indeks docs](../README.md),
[development](../development.md), [indeks deployment](../../deploy/README.md),
[runbook backup](database-backup.md), [rancangan terbaru](database-backup-plan.md),
[alur rilis](release-flow.md), [storage](storage-lifecycle.md), serta
[bukti operasional](../audit/README.md). Checkpoint lama bukan kondisi terbaru.

Pengguna memilih: database production setiap **6 jam**, retensi **7 hari**,
enkripsi sebelum upload, bucket existing `cargoindo`. Tugas ini kode/fixture/
runbook lokal. Jangan mengakses VM/bucket/credential/identity pengguna, membuat
kunci nyata, upload objek uji/database, menjalankan installer di VM, memicu
workflow, stage/commit/push/PR/merge. Laporkan hasil untuk review dahulu.
Promosi main ditahan: fitur staging belum disetujui production.

Periksa branch/HEAD/upstream, worktree, staged/unstaged/untracked sebelum edit.
Pertahankan semua pekerjaan lain. Saat handoff disusun HEAD lokal `4ededa34…`
dan delapan Markdown operasional telah dimodifikasi; ada file untracked
`deploy/release-launcher.sh` yang bukan hasil pekerjaan pendamping. Jangan
menghapus, memindahkan atau memasukkannya sebagai implementasi alternatif.
Ikuti keadaan aktual bila berbeda dan laporkan.

## Fakta awal yang telah dibuktikan

- Staging v2 `c78baaea8e6a387da5083fecf93d77fd6b49db22` sudah merged dan lolos
  pemeriksaan dasar. Tree identik kandidat `4ededa34…`; main belum dipromosikan.
- VM mempunyai backup lokal per jam dari paket `ca986495…`, policy keep_last=24,
  cadangan ruang 20 GiB, inode 500000, batas dump 1 GiB. Empat job terjadwal
  sukses pukul 11/12/13/14 WIB pada 14 Desember; backup lokal belum dienkripsi.
- age 1.4.0 terpasang di Mac dan `/usr/local/bin/age` pada VM. Recipient native
  baru didukung, uji dummy VM encrypt → Mac decrypt/cmp lolos.
- Recipient VM sudah dipasang operator **14 Desember 15:45:17 WIB**:
  `/etc/eth-release/backup-recipient.txt`, root:root 600, SHA-256
  `44c5cb456ff76077c8c4325938db6361a375d394013f26c698feb014cafc21fb`.
- Identity privat terlindungi passphrase hanya di Mac/salinan terenkripsi
  Google Drive pribadi pengguna. Readback salinan byte-identik terbukti;
  Restricted dilaporkan pengguna. Password di Passwords, tidak di VM/Git/chat.
  Jangan membaca file-file kunci pengguna, termasuk melalui fixture.
- Pengelola dilaporkan mengizinkan bucket yang sama. Endpoint
  `https://sgp1.digitaloceanspaces.com`, region sgp1. HeadBucket 200,
  GetBucketAcl/GetBucketPolicy 403 pada pemeriksaan lama; privasi objek belum
  terbukti. Uploader gambar API meminta public-read dan bukan jalur backup.

## Source awal dan invariants

Mulai dari `deploy/ops/backup/backup.py`, `policy.json`,
`deploy/install/backup.sh`, `deploy/systemd/eth-postgres-backup.{service,timer}`,
dan `deploy/tests/test_database_backup.py`. Helper rilis/storage bukan tujuan
refactor tambahan. Jangan mengubah source aplikasi, network, database schema,
artifact, sudoers runner atau mengaktifkan remote lewat merge aplikasi.

Pertahankan verifikasi container PostgreSQL production tunggal/healthy,
client versi 17, dump custom read-only melalui socket, cap ukuran/disk,
timeout di container, archive validation, file/metadata privat dan atomic
publication. pg_restore --list bukan uji restore. Tidak boleh menerima path,
command atau target DB bebas dari runner/environment pemanggil.

Pertahankan mutex backup dan retry khusus bentrok lock deployment dua kali
300 detik. Evaluasi durasi lock: proses jaringan tidak boleh menahan deployment
tanpa batas. Semua timeout dump/enkripsi/upload/readback/retry dan unit harus
mempunyai budget yang sesuai. Jangan menelan kegagalan atau menambah retry
deployment/migration. Perubahan lock jika perlu wajib dibuktikan fixture.

## Perilaku paket baru

1. Timer kalender WIB pukul **00:00, 06:00, 12:00, 18:00**, Persistent=true.
   Verifikasi parsing jadwal systemd; catch-up bukan replay semua jadwal lewat.
2. Dump divalidasi lalu dienkripsi memakai executable age yang root-owned dan
   recipient tetap di atas. Tidak memerlukan identity/password dekripsi pada
   VM. Hindari file plaintext yang dipertahankan setelah artifact terenkripsi
   selesai; batasi partial/spool dan jalur pembersihannya pada milik job.
   Tidak menjanjikan secure erase pada storage. Jangan mengubah dump pradeploy.
3. Simpan titik terenkripsi lokal juga. Target retensi umur 7 hari untuk backup
   terjadwal lokal/remote; sekitar 28 titik pada jadwal normal, bukan mengganti
   aturan umur dengan hitungan 28. Dokumentasikan pengecualian pelindung titik
   terakhir saat pengganti gagal, clock skew, bounded spool dan status expired.
   Backup lama lokal plaintext jangan dihapus/dienkripsi ulang otomatis oleh
   installer. Kompatibilitas ID/schema/policy/status lama harus jelas.
4. Upload hanya ciphertext ke prefix khusus production pada bucket yang sama,
   terpisah dari media; contoh `backups/postgres/production/`. Objek unik per ID,
   private, tanpa public-read/presigned URL. Tidak mengubah policy/ACL bucket
   global, lifecycle bucket, CORS atau CDN media. Gunakan SDK/alat terpelihara,
   bukan implementasi crypto atau signing S3 sendiri. Jelaskan/patok dependency
   dan cara memasangnya tanpa merusak Python sistem/aplikasi. Pilih kebutuhan
   runtime secukupnya dan dokumentasikan sumber/verifikasi dependency.
5. Konfigurasi credential khusus job root 600 di luar Git; jangan menambahkan
   secret template nyata, membaca `.env` pengguna atau memuat `.env` sebagai
   shell script. Jangan mengambil credential dari API container pada setiap
   backup. Ketersediaan key/izin aktual adalah penerimaan operator terpisah.
   Batasi endpoint HTTPS, bucket/prefix, proxy/redirect, role/region dan path
   konfigurasi. Jangan memperluas akses root/runner untuk menjalankan upload.
6. Readback ciphertext via authenticated GET dan hitung SHA-256/ukuran sampai
   selesai sebelum remote dianggap berhasil. ETag atau metadata hash yang
   dikirim sendiri tidak cukup. Tangani multipart/stream besar dengan batas
   memori, waktu, retry dan cleanup artifact milik job; jangan false success.
7. Status lokal dan remote terpisah, pertahankan last_success yang sesuai saat
   gagal. Log hanya reason code/ID/ukuran/status nonsensitif; jangan cetak raw
   SDK exception, HTTP body/header, token, env, URL bertanda tangan atau data.
   Jika remote diwajibkan tapi gagal, unit harus melaporkan kegagalan; dump
   lokal yang berhasil tetap terlihat sebagai titik pemulihan lokal.
8. Retensi remote memakai prefix allowlist dan identitas/metadata artifact
   milik job yang tervalidasi. Tangani pagination dan kegagalan delete secara
   terlihat; jangan menyasar media, objek asing, dump pradeploy, manifest rilis
   atau semua isi bucket. Rotasi setelah titik pengganti pada penyimpanan
   terkait selesai diverifikasi. Jelaskan kemampuan key list/get/put/delete
   serta efek versioning jika tersedia, tanpa mengasumsikan kemampuan aktual.

## Gate privasi dan rollout (revisi setelah review)

Remote default disabled dan tidak otomatis aktif karena source/policy baru.
Siapkan prosedur/probe operator tersendiri dengan **dummy nonsensitif yang
dienkripsi**, bukan PostgreSQL production. Scope menulis hanya satu objek
probe unik dengan builder, prefix dan pola key **yang sama** seperti backup
production, bukan subfolder/nama pengecualian. Bedakan probe melalui kind
yang ikut ditandatangani pada metadata ownership dan catatan lokal per ID.
Retensi hanya menyasar kind backup. Cleanup operator memerlukan ID/key/hash
catatan lokal dan kind probe tervalidasi, bukan izin delete objek arbitrer.

Probe membuktikan private PUT, authenticated readback/hash, lalu akses anonim
ditolak pada origin dan jalur CDN relevan. Error koneksi/timeout tidak sama
dengan bukti penolakan akses. AccessDenied pembacaan bucket policy tidak boleh
dianggap privat. Jangan mengambil policy global bila tidak diperlukan untuk
probe atau menyimpulkan key hanya bisa public upload. Simpan hasil penerimaan
operator/config terkait exact key uji, pola key, endpoint/bucket/prefix/recipient
tanpa secret; receipt subfolder lama wajib ditolak. Dummy hanya membuktikan
akses pada objek/jalur yang diperiksa saat itu; pengelola perlu memeriksa aturan
lain dan custom domain. Jangan aktifkan jika akses belum terbukti. Ikuti
[runbook kandidat](database-backup-offsite.md) untuk invalidasi dan cleanup.
Database nyata baru boleh
diunggah sesudah gate dummy direview dan aktivasi dibahas terpisah.

Installer harus mendukung update existing secara terkontrol: source exact SHA
beserta semua dependency tersedia sebagai blob/artifact yang diverifikasi,
root file/mode/symlink/hardlink guard, mutex, snapshot dan petunjuk pemulihan.
Tidak menimpa recipient/credential/policy existing diam-diam, mengaktifkan
timer/job, melakukan dump/probe/upload/restore atau deploy aplikasi. Existing
installer menolak timer enabled/active: dokumentasikan fase disable timer,
tunggu service selesai, update/verifikasi, backup manual, enable kembali secara
terpisah. Jangan menjalankannya dalam tugas repository ini.

## Tes dan laporan wajib

Gunakan fixture synthetic dan storage fake lokal, tanpa credential, key nyata,
data/DB/container project, network bucket atau kuota provider. Untuk crypto
integrasi buat identity disposable baru di lingkungan tes, bukan kunci Mac.

- Regresi dump/policy/metadata/schema lama, lock/retry/status dan installer.
- age recipient baru, enkripsi gagal/timeout/binary atau recipient tidak aman,
  dump gagal/terlalu besar, partial/capacity, ciphertext hash dan dekripsi dummy.
- PUT gagal/ambigu, authenticated GET gagal/berbeda ukuran/hash, jaringan
  timeout, akses anonim berhasil/ditolak/error. Gate belum valid menolak mode
  remote database; tidak menandai sukses palsu.
- Retensi umur/pagination/clock skew, kegagalan delete, prefix escape/objek
  asing, titik terakhir, spool retry dan metadata tidak valid. Media/pradeploy
  tidak dihapus. Bedakan expiry target dan pengecualian pelindung salinan.
- Installer awal/update/gagal/restore, existing policy/recipient/credential
  terjaga, seluruh dependency pinned, tanpa efek timer/dump/upload. Bedakan
  stub systemd dari bukti nyata.
- Jadwal 6 jam WIB dan budget unit valid, secret tidak muncul pada stdout/
  stderr/status/args. Jalankan suite relevan sekali setelah kode stabil.

Perbarui runbook/rancangan/indeks dengan membedakan implementasi lokal vs VM.
Riwayat bukti jangan diubah seolah fitur baru sudah aktif. Laporan akhir:
branch/HEAD/status, daftar tiap file dan alasan, dependency/runtime baru,
perintah tes serta hasil aktual/skip, batas verifikasi, rencana instalasi dan
penerimaan operator. Jangan commit/push atau memasang ke VM pada tugas ini.
