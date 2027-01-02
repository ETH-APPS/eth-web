# Rancangan paket pemulihan konfigurasi rilis

**Kontrak 17 Desember 2026; status operasional diperbarui 19 Desember.**
Recovery kini aktif melalui flag global VM berdasarkan output operator.
Staging `fcdb3b57688db18f8d6054965a723ac3db5597a4` sudah melewati preflight,
round-trip snapshot dengan Compose v5.6.1, rilis ulang dengan flag aktif,
metadata `accepted` ketiga komponen, health container dan smoke browser.
Production kemudian dipromosikan ke `5dbfcc7c4deff72c8de72fef1c0c925bb4db0e79`.
Preflight tiga komponen lulus sebelum rilis; sesudahnya checker metadata
mengonfirmasi paket `accepted`, checksum, source yang sama dan tidak ada journal
swap tertinggal. Aplikasi production healthy. Snapshot helper lama b9f6d8a…
di catatan audit tetap bukti historis. Belum memicu kegagalan atau mencoba replay
pada layanan VM; penerimaan ini adalah jalur sukses. [Bukti dan batas pemeriksaan](../audit/closure-2026-12-19.md#penerimaan-production).

**Penerimaan lokal 17 Desember:** implementasi dan perbaikan metadata predecessor
diterima pada scope source/fixture; pendamping mengulang 35 pemeriksaan recovery
dan 37 tes storage, semuanya lulus. Default source tetap off; aktivasi operator
di atas terpisah dari default itu. Pembaca storage yang mendukung predecessor
SHA penuh sudah diperbarui dan dry-run diverifikasi operator sebelum aktivasi;
merge source tidak memperbarui tool storage VM otomatis.
Lihat [command tes dan prasyarat operator](../../deploy/tests/README.config-recovery.md).

## Perilaku otomatis dan tindak lanjut operator

Setelah merge memicu rilis, helper menyiapkan snapshot sebelum mutasi. Jika
build atau preflight gagal sebelum swap, aplikasi lama dipertahankan; tidak
perlu melakukan replay. Sesudah swap dimulai, kegagalan healthcheck, probe
route atau pemeriksaan identitas/configuration yang ditangani trap helper
memicu upaya rollback komponen itu dari snapshot. Ini bukan detektor seluruh
bug bisnis: respons sukses dengan hasil perhitungan yang salah, misalnya,
tidak otomatis dianggap gagal jika pemeriksaan yang tersedia tetap lulus.

| Kondisi | Hasil yang diharapkan | Tindak lanjut |
| --- | --- | --- |
| Rilis lolos | Paket `accepted`, marker komponen maju, journal swap hilang | Cek akses dan hasil workflow/storage |
| Aplikasi kandidat gagal dan pemulihan lolos | Image/config sebelumnya dipakai, pointer `snapshot`, marker komponen gagal tidak maju; exit rilis tetap nonzero | Periksa layanan pulih, perbaiki kandidat melalui dev → staging; jangan menganggap Actions merah berarti pemulihan gagal |
| Pemulihan gagal atau swap terinterupsi | Pesan URGENT atau journal incomplete; tidak mengklaim pulih | Hentikan rerun otomatis dan periksa state dengan operator; jangan hapus journal/snapshot atau memaksakan flag |
| Maintenance storage gagal sesudah rilis | Aplikasi yang sudah lolos tetap berjalan | Tangani kapasitas/retensi terpisah; tidak membatalkan aplikasi karena kegagalan cleanup |

Rollback tidak membuat revert commit/PR, tidak mengubah branch GitHub, tidak
mengembalikan komponen lain yang sudah sukses, dan tidak restore database.
Kompatibilitas migration tetap prasyarat rilis. Semua langkah gagal dan sukses
di atas memiliki fixture lokal; hasil rollback nyata pada layanan VM belum
diterima hanya berdasarkan rilis sukses staging/production.

## Tujuan dan batas

Saat penggantian aplikasi gagal, jalankan kembali image sebelumnya dengan
konfigurasi runtime yang memang dipakainya. Jangan menganggap OLD_TAG saja
mengembalikan network, healthcheck, environment atau secret lama.

Scope: pasangan API/CMS sebagai satu komponen, web dan CRM, staging/production.
Tetap rollback per komponen; komponen yang sudah berhasil tidak dibatalkan
otomatis. Database/schema/data, PostgreSQL container/volume, tunnel, firewall,
launcher dan instalasi backup bukan objek pemulihan paket ini. Tidak menjanjikan
tanpa downtime atau kompatibilitas database; ikuti
[checklist migration](release-flow.md#checklist-migration-sebelum-rilis).

## Kondisi source saat rancangan

Pada lokal `dev` HEAD `9a31eb91d1ab864ec18659d518c5e95742459d53`,
[common.sh](../../deploy/release/lib/common.sh) menyimpan Compose sebelum
sinkronisasi tetapi rollback [CMS](../../deploy/release/lib/cms.sh),
[web](../../deploy/release/lib/web.sh) dan [CRM](../../deploy/release/lib/crm.sh)
masih menggunakan Compose/env aktif. Web mempertahankan signing secret lama,
tetapi tidak seluruh konfigurasi lama. Rancangan berikut bukan kondisi yang
sudah berjalan pada baseline tersebut. Kontrak existing juga dirangkum dalam
[batas kegagalan dan penerimaan](release-flow.md#kegagalan-dan-penerimaan).

## Keputusan implementasi

1. **Aktivasi terpisah, default off.** Usulan flag tetap
   `/etc/eth-release/config-recovery-enabled`, regular root:root 0600,
   single-link, parent aman, isi tepat `enabled` dan LF. Tanpa flag, jalur
   existing tetap berlaku dan tidak membuat snapshot secret. Flag tidak boleh
   dibuat oleh workflow, helper atau installer sebagai efek samping. Saat flag
   ada tetapi tidak valid, gagal sebelum perubahan layanan; jangan fallback diam.
2. **Snapshot seluruh komponen target sebelum mutasi rilis.** Ambil di bawah
   global lock existing, sebelum sync_compose komponen pertama, migration atau
   swap. Verifikasi ulang identitas container sebelum swap agar snapshot tidak
   dipakai sesudah container/config berubah di luar rilis. File baru snapshot
   privat boleh ditulis; belum ada perubahan container atau /etc pada preflight.
3. **Snapshot harus sesuai runtime lama.** Utamakan paket sukses sebelumnya
   yang terverifikasi; bootstrap dapat menggunakan Compose dari bundle lama atau
   Compose existing hanya bila resolved model-nya cocok dengan container aktif.
   Rekonsiliasi field yang didukung dengan Docker inspect: image ID, effective
   environment (termasuk default image), command/entrypoint/user, healthcheck,
   restart/logging, network/alias, port dan mount. Normalisasi alias/ID yang
   dibuat Docker; jangan menganggap urutan array yang berbeda sebagai drift.
   Inspect hanya metadata, bukan membaca filesystem/data pelanggan.
4. **Jangan menebak konfigurasi yang hilang.** File /etc yang sudah berubah
   bukan bukti setelan container lama. Bila model lama tidak bisa direproduksi
   dan diverifikasi, ada mount/field berbahaya/tidak didukung, atau pasangan
   API/CMS tidak konsisten, hentikan preflight. Jangan merekonstruksi container
   arbitrer dari raw inspect atau memulihkan paket environment lain.
5. **Bekukan input pemulihan.** Simpan Compose khusus service aplikasi target,
   effective environment privat, dan manifest versi. Paket tidak boleh memakai
   interpolasi shell atau menunjuk env_file mutable /etc saat replay. Gunakan
   serialisasi yang menjaga nilai literal `$`, kutip, spasi, `#`, `=` dan newline;
   jangan menulis dotenv naif atau mengeksekusi isinya sebagai shell.
6. **Jangan timpa niat konfigurasi operator.** Rollback merecreate aplikasi dari
   paket privat, bukan menyalin secret/env lama ke /etc. File kandidat di /etc
   dipertahankan; catat bahwa runtime dipulihkan dari snapshot sementara input
   kandidat masih ada. Rilis berikutnya harus memverifikasi runtime/paket ini,
   bukan menyimpulkan /etc pasti sama dengan runtime.

Pilihan teknis sederhana di dalam modul/helper existing diutamakan. File baru
yang dijalankan root harus mengikuti allowlist bundle, checksum dan installer;
menambah file source saja tidak membuat launcher terpasang dapat mengekstraknya.
Jangan mengubah protocol/launcher/sudoers untuk mempermudah implementasi tanpa
alasan dan tes transisi yang jelas. Jika tidak perlu, hindari perubahan itu.

## Format dan keamanan paket

Usulan root: `/var/lib/eth-release/config-recovery/<scope>/<component>/<id>/`.
ID dibuat internal per attempt, bukan hanya SHA: rerun SHA yang sama dapat
mempunyai runtime/config sebelumnya yang berbeda. Directory dan seluruh
parent privat root-owned 0700; file regular root-owned 0600, satu link.

Manifest versi mencatat scope, component/service/project tetap, attempt ID,
source SHA rilis kandidat, image ID/revision sebelumnya, container ID baseline,
daftar file/checksum, dan status capture/rollback. Tidak memasukkan secret ke
manifest publik, log atau marker. Semua file paket, termasuk model resolved
yang mungkin berisi secret, diperlakukan sebagai rahasia.

Validasi path tetap/allowlist, tipe file, owner/mode/link count, checksum,
scope/service/project dan image ID sebelum replay. Tolak symlink/hardlink,
path traversal, paket incomplete/rusak atau image lama hilang. Checksum lokal
tidak menjadi attestation terhadap root yang sudah dikuasai penyerang.
Simpan lewat staging directory lalu rename agar paket parsial tidak dianggap
siap. Tidak menyimpan dump database atau isi data pelanggan dalam paket.

Jangan mengirim resolved Compose/inspect env ke stdout, argv command, Git,
artifact CI, atau backup bucket media. Log hanya ID/status/nama key bermasalah,
bukan nilainya atau fingerprint secret untuk konsumsi publik. Rahasia masuk
tool melalui file privat atau stdin. Jangan menyalakan shell tracing.

Tidak menambah cleanup otomatis pada paket ini. Pertahankan paket baseline
yang dirujuk dan bukti kegagalan; jangan mengubah policy storage/backup existing
atau menghapus paket yang masih dipakai runtime. Integrasi retensi snapshot
privat menjadi pekerjaan berikutnya sebelum pemakaian jangka panjang.

## Credential dan rotasi

**Transisi CRM placeholder → login (perubahan source, belum diterapkan):**
tidak ada approval generik untuk rotasi credential. Helper hanya menerima
penambahan pertama `NUXT_APP_SECRET` dari baseline legacy terverifikasi (satu
jaringan gateway, tidak ada tiga key login) ke model login yang tervalidasi,
jika recovery aktif dan file privat `/etc/eth-crm/<scope>/login-transition.approved`
cocok persis dengan `<release-source-sha> <exact-legacy-image-id>` diikuti newline.
Approval dibaca dari direktori root-owned dan diperiksa lagi sebelum swap. Ini
bukan flag yang menonaktifkan guard: marker tidak berlaku pada login → login,
tidak berlaku pada scope/SHA/image berbeda, dan tidak mengizinkan key tambahan
atau perubahan credential CMS/API/web. Rotasi secret membutuhkan rencana
maintenance tersendiri. Untuk rilis CRM tanpa recovery, upgrade hanya boleh
dari model efektif login yang sama; transisi legacy ditolak.

Snapshot legacy mempertahankan image ID, gateway, alias, env efektif dan nama
container yang lama. Snapshot login mempertahankan juga jaringan egress scope
dan secret efektif di berkas privat; replay tidak membuka ulang `crm.env` dan
tidak mengganti file operator. Sesudah replay, probe legacy tidak meminta API;
probe login memeriksa halaman, penolakan identitas anonim, dan `GET /health`
pada API yang alamatnya cocok dengan endpoint project CMS environment tersebut.
Lihat [langkah operator CRM](crm.md#operator-sebelum-staging).

Image rollback tidak menjamin credential lama masih berlaku. Implementasi
pertama tidak merotasi, mencabut atau memulihkan credential otomatis.

- Buat klasifikasi eksplisit konfigurasi non-secret dan credential penting
  dari source; key tidak dikenal diperlakukan konservatif dan dilaporkan
  tanpa nilai. Perubahan nama key juga harus diperiksa, bukan hanya nilai.
- Allowlist khusus API: `SPACES_AVATAR_PREFIX=avatars/<scope>`,
  `SPACES_REMITTANCE_PREFIX=remittance/<scope>`,
  `SPACES_REMITTANCE_LOGO_PREFIX=remittance-provider-logos/<scope>`, dan
  `GOOGLE_WEB_CLIENT_ID` berupa satu ID Web OAuth Google (`[A-Za-z0-9_-]+`
  diikuti `.apps.googleusercontent.com`). Ini namespace dan audience publik,
  bukan credential dan bukan pengecualian untuk seluruh `SPACES_*`. Job
  migration tetap memakai model env API yang identik. Nilai yang hadir pada
  baseline atau kandidat harus valid, tanpa normalisasi. Key yang belum ada
  pada versi lama didukung; snapshot mempertahankan nilai asli atau absennya
  key, dan replay tidak membaca ulang `api.env`. Nilai kosong/salah scope,
  credential Spaces/JWT, dan perubahan key tak dikenal tetap ditolak. Log tidak
  mencetak nilai. Lihat [runbook operator API](cms-production.md#konfigurasi-api-remittance-dan-google-sebelum-rilis).
- Jika credential kandidat berbeda dari runtime lama atau status rotasi tidak
  diketahui, tolak rilis dengan recovery aktif sebelum migration/swap. Jalankan
  rotasi melalui rencana maintenance tersendiri yang mendefinisikan credential
  valid dan cara pemulihan; jangan membuat bypass otomatis di paket ini.
- PostgreSQL credentials bukan target restore. Jangan recreate Postgres untuk
  menyamakan env lama; password DB/provider bisa berubah di sistem eksternal
  tanpa perubahan file. Membandingkan konfigurasi tidak membuktikan validitas
  credential eksternal atau mendeteksi pencabutan.
- Tanpa perubahan credential yang diketahui, paket boleh memakai credential
  runtime sebelumnya dalam file privat untuk recreate aplikasi. Bila tidak
  berlaku dan probe gagal, catat rollback gagal; jangan mencoba credential lain
  atau memulihkan yang dicabut. Tidak menjanjikan pemulihan sesi setelah rotasi.

## Jalur gagal dan penerimaan

Sebelum swap, validasi paket dan ketersediaan exact image ID, bukan tag saja.
Saat swap/probe gagal, gunakan snapshot lama untuk komponen gagal saja, tanpa
build/pull, tanpa depends_on yang menjalankan migrate/Postgres dan tanpa down
atau penghapusan volume. First deployment yang belum punya aplikasi lama tetap
bootstrap: catat tidak ada target rollback dan bersihkan hanya aplikasi baru
yang gagal sesuai kontrak existing, bukan menciptakan snapshot palsu.

Sesudah recreate, cek image ID, effective configuration, network/alias, health
dan probe komponen. API/CMS dipulihkan sebagai pasangan. Compose target lama
boleh berbeda dari template kandidat, tetapi tetap wajib memenuhi pembatasan
aplikasi/environment, port/mount/privilege yang diizinkan. Jangan menambah port
publik, socket host atau akses volume DB ke aplikasi sebagai efek replay.

Exit rilis tetap nonzero setelah rollback berhasil. Gagal replay/probe dicatat
URGENT tanpa mengklaim layanan pulih. Marker sukses komponen/stack tidak boleh
dimajukan karena rollback; snapshot dan hasil pemulihan dicatat terpisah.
Gagal maintenance sesudah rilis tidak memicu rollback aplikasi. Jangan mulai
rollback berulang; bila SIGKILL/power loss menginterupsi pemulihan, simpan state
incomplete untuk pemeriksaan operator tanpa auto-replay saat boot.

## Tes lokal yang diwajibkan

Gunakan sandbox Linux disposable seperti tes deployment existing: tanpa Docker
socket host, tanpa jaringan keluar atau konfigurasi/data VM nyata. Fixture
credential sintetis. Stub Docker untuk urutan perintah dilengkapi pembuktian
roundtrip Compose dengan versi yang sesuai; fake Compose saja tidak membuktikan
preservasi environment literal. Pengujian Docker nyata bila perlu hanya pada
resource disposable lokal yang terisolasi dan bernama milik run.

- Flag absent/invalid/valid; scope/env berbeda; jalur v1/legacy tetap kompatibel.
- File /etc berubah sementara container masih memakai setelan lama: pulihkan
  snapshot terverifikasi atau berhenti sebelum migration/sync/swap jika tidak
  bisa dibuktikan. Jangan memakai file baru sebagai snapshot lama.
- Berubah API URL, site URL, network/alias dan healthcheck: setelah gagal,
  runtime hasil rollback cocok dengan baseline image serta konfigurasinya.
- Penambahan prefix avatar API sesuai environment melewati capture dan
  pemeriksaan image kandidat/migration; rilis sukses menyimpan paket accepted.
  Kegagalan API/CMS mengembalikan baseline yang belum punya key tersebut.
  Penghapusan key juga diuji dengan rollback yang mengembalikan prefix lama.
  Prefix salah scope/path, penambahan di CMS, perubahan secret Spaces dan key
  Spaces tak dikenal ditolak sebelum migration/swap, tanpa mencetak nilainya.
- Penambahan dua prefix remittance dan audience Google lulus untuk baseline
  tanpa key. Replay diuji untuk baseline tanpa key dan untuk baseline dengan
  audience lama yang berbeda dari kandidat. Prefix remittance lintas scope
  atau salah bentuk, audience kosong atau berupa URL, dan audience di CMS
  ditolak tanpa mutasi. Allowlist baru tidak mengizinkan perubahan JWT atau
  credential Spaces.
- API gagal, CMS gagal sesudah API baru hidup, web gagal sesudah CMS sukses,
  CRM gagal, bootstrap pertama, rerun SHA sama, dan kegagalan rollback sendiri.
- Rotasi secret ditolak sebelum mutasi; password DB/provider tidak diubah.
  Nilai sintetis mengandung dolar/kutip/newline/unicode tetap utuh; tidak bocor
  ke output/argv/errors atau metadata publik.
- Snapshot gagal dibuat/rusak/symlink/hardlink/path berbahaya, image lama hilang,
  config/container drift setelah capture, interupsi dan state incomplete.
- Tidak ada migrate/restore/down/volume removal pada rollback. Container/data
  DB, tunnel, environment lain dan komponen yang sudah sukses tetap utuh.
- Marker sukses tidak maju pada gagal, failure exit dipertahankan, konfigurasi
  /etc tidak ditimpa rollback, serta rilis berikutnya mengenali runtime restored.

Laporkan scope, jumlah tes/pass/fail/skip, command dan log fixture privat,
cleanup, perbedaan stub/Compose nyata serta batas macOS/Linux. Tidak menganggap
hasil lokal sebagai penerimaan VM atau bukti seluruh fitur/DB kompatibel.

## Handoff dan aktivasi nanti

Agent pelaksana berhenti pada siap direview lokal, tanpa stage/commit/push atau
perubahan CI/VM. Setelah review source/tes, paket commit harus dipilih terpisah
dari pekerjaan lokal lainnya. Jangan membuat flag di VM atau mengaktifkan
fitur sebagai bagian dari merge biasa. Penerimaan staging, persiapan snapshot
runtime dan rencana operator sebelum production adalah tahap terpisah.
