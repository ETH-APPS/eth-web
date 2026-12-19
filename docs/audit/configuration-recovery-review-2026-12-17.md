# Review lokal configuration recovery — 17 Desember 2026

## Penerimaan lanjutan rollback otomatis — 18 Desember 2026

Pengguna meminta pendamping melanjutkan eksekusi konsep rollback yang sudah
dipahami, bukan meneruskan penjelasan bertahap. Review source menunjukkan
mekanisme sudah diimplementasikan: recovery_start sebelum swap, trap rollback
per komponen, replay exact image/config snapshot, pemeriksaan pemulihan,
exit nonzero dan marker komponen gagal tetap. Tidak perlu mengimplementasikan
sistem kedua atau menambahkan flag pemicu kegagalan pada aplikasi operasional.

Pendamping menjalankan `bash deploy/tests/test-config-recovery.sh` pada source
74fc132…: **39 lulus, exit 0** (26 skenario staging/production, 12 tes paket,
1 round-trip Compose v5.5.0 nyata). Log lokal
`/tmp/eth-rollback-acceptance-recovery.log`. Fixture mencakup gagal API/CMS,
web, CRM, gagal replay, bootstrap, guard credential/image/drift, sukses dan
rerun setelah pemulihan. Assertion memeriksa model/image pulih, komponen
yang sudah sukses tidak dibatalkan, marker gagal tidak maju, exit tetap
nonzero, state DB/volume/tunnel fixture utuh dan journal rollback gagal
menahan retry. Docker/Git alur kegagalan memakai stub dalam Linux tanpa
jaringan/socket Docker host; Compose nyata hanya membuktikan serialisasi
konfigurasi dan recreate fixture, bukan rollback layanan VM.

Cleanup fixture lulus; container tes yang teramati saat run sudah hilang.
Container postgres-local tetap running dengan ID yang sama sepanjang
pemeriksaan during/after. Tidak mengakses VM/provider atau memakai data
production, tidak mengubah kode helper/app/CI, HEAD/index/worktree, dan
checksum pekerjaan lokal lain cocok dengan baseline privat
`/tmp/eth-rollback-acceptance-9ib7et84/baseline.json` (kecuali dokumen scope
tugas). Dokumen konfigurasi dan alur rilis diperbarui agar status staging
aktif tidak tertukar dengan default source off atau penerimaan production.

**Batas hasil:** staging VM sudah diterima pada jalur rilis sukses berdasarkan
output operator sebelumnya; pemicu gagal dan replay layanan VM tidak dilakukan
pendamping. Kesalahan bisnis yang tidak terdeteksi health/probe tidak memicu
rollback otomatis; database dan branch Git tidak dikembalikan. Produksi masih
memerlukan promosi dan penerimaan tersendiri. Tidak ada commit/push dari
penerimaan lanjutan ini.

## Rilis perbaikan crash tertahan kapasitas — laporan operator 18 Desember

Perbaikan boundary engine dikomit terpisah di dev sebagai
`74fc1329e2b5b4915a6db3a52406c7dac069e4e4`; pendamping mengulang 39 pemeriksaan
recovery, 37 storage dan kontrol source lama (5 kegagalan yang diharapkan,
exit 139). Tiga file saja masuk commit; push/merge dilakukan operator.

Lampiran log operator untuk PR #99 memperlihatkan merge staging
`fcdb3b57688db18f8d6054965a723ac3db5597a4`. API/CMS dan web selesai dirilis
ke source tersebut; Prisma melaporkan 16 migration dan tidak ada yang pending.
CRM berhenti pada pemeriksaan kapasitas sebelum docker build/swap, dengan
pesan perlu 20 GiB bebas sesudah cleanup cache. Completed components: cms web;
tidak ada stack rollback. Ini kegagalan ambang headroom, bukan bukti filesystem
benar-benar penuh atau rollback recovery sudah diuji. Angka kapasitas/inode dan
runtime terkini belum dikumpulkan ulang. Jangan rerun atau cleanup image/volume
sebelum inventaris read-only. Aktivasi recovery masih ditahan.

Inventaris operator berikutnya: 62 image, 25.56 GB total/23.57 GB reclaimable;
build cache 44.55 GB dengan 9.21 GB reclaimable menurut docker system df.
Nilai cache/image dapat berbagi layer, sehingga tidak dijumlahkan sebagai
potensi ruang bebas. Seluruh aplikasi/DB yang ditampilkan healthy, dengan
staging API/CMS/web fcdb3b5… dan CRM 1aa9edf…; production tetap memakai artifact
d6faa619… dan web b9f6d8a… pada snapshot tersebut.

Dry-run `2026-12-18T02:49:11+00:00` (09:49:11 WIB) melaporkan ruang bebas
**19.99 GiB**, inode bebas **3903166**, dan **0 image/worktree/manifest kandidat**.
df -h membulatkan Avail menjadi 20G; ini tetap di bawah guard 20 GiB.
Banyak image masih dilindungi metadata CRM/production/history. Tidak menjalankan
apply lifecycle karena tidak ada kandidat. Langkah operator berikut yang
disiapkan hanya prune unused build cache di bawah global release lock; belum
ada bukti eksekusi atau jumlah ruang yang berhasil dipulihkan. Tidak menyentuh
image rilis, volume PostgreSQL, backup, credential atau flag recovery.

Output operator untuk prune cache di bawah global lock berakhir dengan
`Total: 44.55GB`, tanpa pesan kegagalan pada lampiran. Angka ini adalah laporan
cache Docker, bukan bukti filesystem bertambah 44.55 GB karena layer dapat
dibagi dengan image. Timestamp dan df sesudah prune belum tersedia; verifikasi
kapasitas aktual sebelum memutuskan rerun CRM/rilis staging.

Verifikasi operator `2026-12-18T02:58:37+00:00` (09:58:37 WIB): statvfs
melaporkan **57.53 GiB** bebas dan memenuhi ambang 20 GiB. df -h: 98G total,
36G used, 58G avail (39%). Docker: build cache 0B/0 record; inventaris tetap
62 image, 12 container, 2 volume menurut system df. Headroom pulih tanpa
prune image/volume. Langkah berikut adalah rerun job staging yang gagal pada
fcdb3b5… oleh operator; belum ada bukti hasil rerun atau aktivasi recovery.

Operator kemudian melaporkan rerun staging berhasil. Ini laporan operator,
belum inspeksi ulang run GitHub atau runtime oleh pendamping. Penerimaan
berikutnya adalah checksum bundle staging fcdb3b5… dengan common.sh dari
commit perbaikan 74fc132…, lalu preflight snapshot sebelum aktivasi flag.
Tidak membuat flag atau memicu rollback live berdasarkan laporan rerun saja.

Checksum operator `2026-12-18T03:06:42+00:00` (10:06:42 WIB) menunjukkan
**7/7 bundle fcdb3b5… cocok**: protocol e00082a9…, helper d21be649…,
Compose 977d2fa8…, common **78db5ac4…** (perbaikan 74fc132…), CMS 5c634d8a…,
web 6eb5fbbf…, CRM a253564c…. Jadi byte perbaikan tersedia pada bundle VM;
belum membuktikan pemanggilan engine/preflight berhasil pada Bash 5.2.21.
Langkah berikut mengulang preflight API/CMS saja pada pinned SHA baru, dengan
guard flag absent, metadata root-owned, checksum dan global/legacy lock.

Output operator berikutnya: common.sh dan compose.yaml checksum OK,
`CMS_RECOVERY_PREFLIGHT_OK | attempt=938b1188d2c0a708a574d116ec59fe3a`.
Snapshot privat API/CMS staging dibuat dan recovery_guard lulus melalui engine
yang sudah diperbaiki pada VM. Ini menutup kegagalan allocate pada jalur ini;
belum membuktikan replay, penerimaan web/CRM, rilis dengan flag aktif atau
kompatibilitas schema lama. Script tidak memanggil migration/sync/swap atau
membuat flag. Timestamp tidak tersedia pada output ini.

Output preflight web operator berikutnya: common.sh dan compose.yaml checksum
OK, `WEB_RECOVERY_PREFLIGHT_OK | attempt=fc3824b24c6c80bb326a8e8a1e85fbe3`.
Prepare/guard snapshot web staging lulus di bawah global dan legacy web locks,
tanpa swap, replay, migration atau flag. Belum memeriksa CRM staging atau
round-trip model snapshot lengkap dengan Compose VM. Timestamp tidak tersedia.

Output CRM operator berikutnya berakhir
`CRM_RECOVERY_PREFLIGHT_OK | attempt=133ffb975a534a415a0b06f442d5b41c`.
Prepare/guard CRM staging lulus berdasarkan marker terminal tersebut. Potongan
output hanya memuat akhir checksum compose.yaml; timestamp tidak tersedia.
Ketiga komponen staging kini memiliki snapshot preflight; berikutnya periksa
round-trip model snapshot dengan `docker compose config` pada versi VM,
tanpa up/replay atau flag. Ini belum bukti rollback live berhasil.

Round-trip read-only operator berikutnya berhenti **`STOP | cms | phase=compare`**.
Artinya validasi permission/snapshot/checksum dan `docker compose config` telah
melewati fase sebelumnya, tetapi salah satu assertion compare gagal. Script
membandingkan model yang diproyeksikan; belum mengisolasi apakah layanan,
field default, network, environment atau normalisasi representasi yang berbeda.
Web/CRM belum diperiksa oleh loop ini. Tidak menjalankan up/replay atau membuat
flag. Diagnosis berikut hanya melaporkan nama field/kategori perbedaan tanpa
nilai secret; jangan menyimpulkan snapshot rusak atau mengaktifkan recovery.

Diagnosis operator: project/service identity sama, volumes absent; kedua service
image, environment, healthcheck, logging, networks dan restart sama. Tidak ada
field service tidak dikenal; field_names dan top-level networks berbeda.
Pendamping mereproduksi dengan model API/CMS **sintetis** via Compose lokal:
config menambahkan `command: null`, `entrypoint: null`, dan `ipam: {}` pada
network external. Tidak menjalankan container atau membaca secret operasional.
Helper `projection` membentuk ulang network dari name/external dan mengabaikan
command/entrypoint; checker operator sebelumnya membandingkan seluruh map
network tanpa proyeksi itu, sehingga terlalu ketat terhadap default kosong.
Belum menyimpulkan normalisasi VM identik; pemeriksaan berikut menerima hanya
tambahan default kosong yang spesifik, lalu tetap membandingkan seluruh model.
Tidak mengubah source helper atau snapshot untuk mengatasi checker tersebut.

Output operator setelah checker menerima hanya default kosong spesifik:
**ROUNDTRIP_OK | cms**, **web**, **crm**. Ketiga model snapshot sama dengan
hasil Compose VM setelah menghapus field service kosong serta `ipam` kosong;
network name/external, image, environment, healthcheck, logging, alias dan
restart tetap dibandingkan. Tidak membuat flag atau memanggil up/replay.
Ini menutup false positive checker tambahan, bukan perubahan/pelemahan helper.
Belum membuktikan rollback stack live. Sebelum aktivasi, inventaris helper
production diperlukan karena flag bersifat global VM, bukan khusus staging.

Operator mengonfirmasi marker stack-staging fcdb3b5… dan common.sh 78db5ac4…
dengan referensi flag ditemukan; stack-production b9f6d8a… dan common.sh
3fdf18b0… tanpa referensi flag. Keduanya cocok dengan source exact commit
yang dibaca pendamping. Helper production yang berjalan saat ini belum
mendukung recovery; promosi helper baru ke main kelak akan membaca flag global
yang sama. Penerimaan staging tidak berarti production/rollback live diterima.
Langkah aktivasi berikut yang disiapkan hanya membuat flag root:root 0600
single-link berisi enabled LF, di bawah global lock dengan guard marker kedua
scope. Belum ada hasil operator untuk pembuatan flag atau rilis dengan flag.

Output operator berikutnya mengonfirmasi pengambilan global lock berhasil,
`RECOVERY_ENABLED — belum menjalankan deployment.`, serta flag root:root 0600
di `/etc/eth-release/config-recovery-enabled`. Flag global sekarang aktif
berdasarkan output script guarded tersebut; tidak menjalankan rilis/replay
dalam langkah aktivasi. Timestamp tidak tersedia. Penerimaan berikutnya
adalah rerun job staging pada source fcdb3b5… yang sama dengan jalur recovery
aktif, kemudian memeriksa accepted pointers/journal dan runtime. Ini belum
bukti pemulihan setelah kegagalan live atau izin promosi production.

Operator melaporkan rerun setelah flag aktif sudah complete. Belum ada log
atau inspeksi GitHub baru oleh pendamping, sehingga belum disamakan dengan
hasil accepted atau bukti rollback live. Langkah berikut memeriksa marker
staging dan private current.json, accepted manifest/checksum/result, serta
ketiadaan in-flight journal untuk ketiga komponen. Tidak membaca nilai env
ke output atau mengubah aplikasi. Hasil pemeriksaan operator masih ditunggu.

Output operator selanjutnya menunjukkan **RECOVERY_ACCEPTED_OK** untuk ketiga
komponen: CMS `2f6d4738e3c083becc96a35df7e00047`, web
`d542615b03ce2137c0912b60d6d26caf`, CRM
`1884bc47be5626493b09e0cdd9e3fee3`. Script memeriksa flag enabled root:root
0600, empat marker staging fcdb3b5…, pointer accepted, status result accept,
manifest scope/project/source/attempt, checksum model dan permission privat,
serta ketiadaan in-flight journal. Timestamp tidak tersedia.
Jalur sukses dengan flag aktif kini diterima pada scope metadata staging;
belum memverifikasi container terkini terhadap accepted package, mencoba
rollback live atau menerima production. Langkah berikut hanya status container.

Status container operator `2026-12-18T03:22:52+00:00` (10:22:52 WIB): keempat
aplikasi staging memakai tag fcdb3b57688d, Up 2 minutes dan healthy. Aplikasi
production tetap artifact d6faa6192a90/web b9f6d8a2b2f2, Up 19 hours healthy;
kedua PostgreSQL healthy, tunnel tetap Up 2 weeks. Ini snapshot status/image
tag, bukan perbandingan seluruh konfigurasi atau checksum/image ID runtime.
Penerimaan jalur sukses didukung metadata accepted dan health pascarilis;
pemeriksaan akses browser oleh operator berikutnya masih ditunggu. Tidak
memicu kegagalan, rollback live atau rilis production untuk penerimaan ini.

Operator selanjutnya melaporkan pemeriksaan browser staging secara overall
tidak menunjukkan perubahan/masalah yang terlihat ("aman sih kayaknya"). Ini
smoke check manual laporan operator, bukan tes menyeluruh seluruh fitur.
**Aktivasi dan penerimaan jalur sukses staging selesai pada scope ini**:
preflight tiga komponen, round-trip model, metadata accepted/no journal,
status container dan smoke browser. Recovery tetap tidak menjamin rollback
schema/data; kegagalan aplikasi dan replay live belum diuji. Helper production
masih versi sebelum recovery pada snapshot terakhir; flag tetap global dan
akan dibaca helper baru saat promosi kelak. Berikutnya rancang penerimaan
rollback staging terkontrol terlebih dahulu, tanpa injeksi kegagalan spontan
atau promosi production berdasarkan kelulusan jalur sukses saja.

## Rilis staging sebelum aktivasi — 17 Desember 21:23 WIB

GET API publik GitHub pada 14:23:01 UTC mengonfirmasi
[PR #98](https://github.com/ETH-APPS/eth-web/pull/98) merged dev ke staging
**21:11:34 WIB**. Head paket `c4d52cfd896d1df426094957a4a2859ef9e9919f`,
merge/current staging SHA `1aa9edf01e54996050569e50156eeef0237442a0`.
Compare menunjukkan paket termasuk riwayat staging.

[Rilis staging run 50072472236](https://github.com/ETH-APPS/eth-web/actions/runs/50072472236)
completed/success pada merge SHA tersebut. Job `Release staging stack` pada
runner `eth-apps-production` berjalan 21:11:40–21:20:13 WIB; release stack dan
review storage/capacity success. Tidak mengunduh log atau memicu ulang workflow.

Hasil ini membuktikan workflow rilis berhasil, bukan recovery aktif atau
rollback konfigurasi nyata lulus. Keberadaan flag VM, Python/Compose terpasang,
checksum tool storage (dipasang terpisah), snapshot/rotasi/kapasitas dan runtime
staging setelah rilis belum diperiksa ulang. Langkah operator berikutnya hanya
inventaris read-only prasyarat tersebut; belum membuat flag atau memperbarui tool.

### Prasyarat VM — output operator sesudah merge staging

Operator melaporkan Compose **v5.6.1**, `RECOVERY_FLAG_ABSENT`, dan checksum
`/usr/local/lib/eth-release/storage-lifecycle.py`:
`4acee86c7e839badef2668e99519b6a2401510138fdae77e0e059a75a4fbc63e`.
Ini masih checksum tool lama; source paket c4d52cf… memiliki checksum
`625db2d13186adde945fc8bd6c190081690083483eba2a4a40e5869e8f6caaec`.
Merge/rilis staging belum memasang pembaca storage baru. Recovery belum
diaktifkan berdasarkan ketiadaan flag pada snapshot ini. Output yang ditempel
tidak memuat waktu `date` atau versi `/usr/bin/python3`; keduanya belum tercatat.
Lengkapi pemeriksaan Python sebelum menyiapkan pembaruan tool terpisah.
Tidak mengubah flag, policy, service/timer atau menjalankan cleanup.

### Persiapan pembaruan storage — laporan operator berikutnya

Operator mengonfirmasi `/usr/bin/python3` versi **3.12.3**. `git show`
source c4d52cf… untuk lifecycle.py menghasilkan checksum source yang diharapkan,
`625db2d13186adde945fc8bd6c190081690083483eba2a4a40e5869e8f6caaec`.
Kemudian operator menyiapkan `/root/eth-storage-recovery.AgYkvF1Z/`:

- `candidate.py`: checksum baru di atas, verifikasi OK.
- `previous.py`: salinan tool lama dengan checksum
  `4acee86c7e839badef2668e99519b6a2401510138fdae77e0e059a75a4fbc63e`, OK.
- Compile tanpa eksekusi melalui Python isolated: `PYTHON_SYNTAX_OK`.

Output yang ditempel tidak memuat timestamp. Ini bukti persiapan dan backup
file tool, bukan pemasangan, dry-run retensi atau aktivasi recovery. File aktif
belum diganti dari langkah ini. Lanjut dengan pemeriksaan proses/lock sebelum
penggantian terjaga; jangan menjalankan cleanup atau membuat flag.

### Pemasangan pembaca storage — 17 Desember 21:32:08 WIB

Snapshot idle operator **21:31:43 WIB**: service storage dan backup
inactive/dead, MainPID 0; pencarian Runner.Worker dan lock eth-* kosong.
Pada `2026-12-17T14:32:08+00:00`, operator menjalankan penggantian satu file
di bawah nonblocking global release flock. Guard target root:root 0644 satu
link dan guard direktori persiapan root:root 0700 lulus; checksum candidate,
previous, target lama dan file sementara semuanya OK. File aktif hasil rename
atomik `/usr/local/lib/eth-release/storage-lifecycle.py` ber-checksum
`625db2d13186adde945fc8bd6c190081690083483eba2a4a40e5869e8f6caaec`,
root:root **644**, output `STORAGE_TOOL_UPDATED`.

Cadangan sebelumnya tetap `/root/eth-storage-recovery.AgYkvF1Z/previous.py`.
Command ini tidak menjalankan lifecycle cleanup atau mengubah wrapper, unit,
timer, policy maupun flag recovery. Efektivitas pembaca baru pada inventaris VM
masih memerlukan dry-run eksplisit. Source `main()` memastikan `--dry-run`
meniadakan apply walaupun policy enabled; jangan memakai wrapper no-arg untuk
penerimaan karena policy existing dapat menjalankan mode APPLY.

### Dry-run storage baru — 17 Desember 21:34:16 WIB

Output operator berasal dari lampiran `Pasted text.txt`, timestamp
`2026-12-17T14:34:16+00:00`. Command Python isolated dengan `--dry-run`
melaporkan **mode=DRY-RUN**, keep_previous=2/min_age_hours=24,
`candidates: images=0 worktrees=0 manifests=0`, dan `DRY_RUN_EXIT=0`.
Kapasitas sebelum/sesudah **22.18 GiB**, inode bebas **3975459** untuk path
yang diperiksa. Angka per path bukan kapasitas terpisah untuk dijumlahkan.
Ambang kapasitas lulus; tidak menjalankan apply atau perubahan policy.

Image API/CMS/CRM staging `1aa9edf01e54` dan artifact migration-nya KEEP
melalui referensi container/branch/marker, sedangkan production API/CMS/CRM
`d6faa6192a90` serta web `b9f6d8a2b2f2` juga KEEP. Kandidat/pasangan image
sebelumnya dilindungi melalui manifest dan histori sesuai output. Dry-run ini
memverifikasi pembaca baru menerima inventaris/manifest existing; belum
membuktikan retensi paket snapshot recovery nyata yang belum dibuat.

Prasyarat yang masih terbuka: status rotasi credential, checksum/permission
bundle staging baru serta validasi konfigurasi runtime dengan Compose v5.6.1.
Recovery flag belum dibuat pada langkah ini. Tidak perlu menjalankan apply
karena tidak ada kandidat cleanup dan aktivasi recovery tetap tahap terpisah.

### Credential dan bundle staging — 17 Desember 21:35:19 WIB

Operator menjawab tidak ada perubahan/pencabutan password DB, token provider,
JWT atau secret sesi yang diketahuinya sejak deployment terakhir. Ini keterangan
operator, bukan verifikasi validitas/revocation pada provider eksternal.

Output `date -Is` dan `sudo sha256sum` pada
`/var/lib/eth-release/stack-staging/v2-1aa9edf01e54996050569e50156eeef0237442a0/`
bertimestamp `2026-12-17T14:35:19+00:00`: **7/7 cocok** dengan source paket
c4d52cf…: protocol e00082a9…, helper d21be649…, Compose 977d2fa8…,
common b48fa001…, CMS 5c634d8a…, web 6eb5fbbf…, CRM a253564c….
Hash source pembanding dibaca pendamping dari exact commit dengan git show,
bukan source working tree yang mungkin berubah.

Byte bundle tersedia sesuai source reviewed; ownership/permission dan validasi
runtime menggunakan Compose VM masih perlu diterima sebelum aktivasi. Tidak
menjalankan helper atau membuat flag dari pemeriksaan checksum ini.

### Permission bundle staging — output operator berikutnya

Metadata operator menunjukkan `/var/lib/eth-release` dan `stack-staging`
root:root 0750, direktori bundle pinned root:root 0700. Ketujuh payload berupa
regular file root:root dengan satu link; helper 0755 dan enam file lain 0644.
Tidak ada symlink pada target yang ditampilkan. Output tidak memuat timestamp.
Jumlah link direktori lebih dari satu adalah normal; guard single-link berlaku
pada file payload. Bukti ini belum memverifikasi resolved Compose terhadap
runtime. Belum menjalankan helper, membuat snapshot atau mengaktifkan flag.

### Parsing Compose API/CMS staging — output operator berikutnya

Compose VM v5.6.1 membaca bundle pinned 1aa9edf… dengan profile `cms`, project
`eth-cms-staging`, env file staging dan image tag `1aa9edf01e54`. Kedua jalur
`config --no-env-resolution --format json` dan `config --format json` lulus
parse JSON serta assertion service api/cms: `CMS_COMPOSE_OK | inputs` dan
`CMS_COMPOSE_OK | resolved`. Model tidak dicetak atau disimpan oleh command.
Ini memverifikasi dukungan format, belum kecocokan model dengan container
runtime, snapshot recovery, replay atau aktivasi flag. Timestamp tidak tersedia.

### Parsing Compose web/CRM staging — output operator berikutnya

Operator melaporkan empat hasil `COMPOSE_OK`: profile web-staging dan crm-staging,
masing-masing inputs/no-env-resolution serta resolved. JSON dan keberadaan service
target lulus; command tidak mencetak model atau mengubah container. Ini belum
pembuktian model cocok dengan runtime. Tidak ada timestamp pada output.

Langkah berikut yang disiapkan pendamping adalah preflight snapshot API/CMS
staging menggunakan fungsi `recovery_prepare` dan `recovery_guard` dari common.sh
pinned, di bawah global/legacy staging lock. Recovery hanya diaktifkan dalam
proses pemeriksaan tersebut, tanpa membuat flag VM; snapshot privat boleh
ditulis, tetapi tidak memanggil sync/release/start/accept/replay atau migration.
Hasil operator berikutnya: checksum common.sh dan compose.yaml OK, kemudian
`STOP: cannot allocate configuration recovery attempt`. Tidak ada output
`CMS_RECOVERY_PREFLIGHT_OK`. Gagal pada allocate sebelum candidate/capture/guard;
belum membuktikan snapshot terbentuk atau kecocokan runtime. Allocate mungkin
sempat membuat direktori privat; keberadaan dan permission perlu diperiksa.
Tidak memanggil jalur migration/sync/swap/replay atau membuat flag. Penyebab
belum ditentukan dari pesan generik; jangan memperbaiki permission atau
mengulang preflight sebelum diagnosis.

Output `sudo namei -l` berikutnya menunjukkan `/`, `/var`, `/var/lib`
root:root 0755 dan `/var/lib/eth-release` root:root 0750; `config-recovery`
belum ada. Tidak ada timestamp. Ketiadaan direktori bukan bukti penyebab:
allocate memang seharusnya membuatnya. Reproduksi allocate di container
Python 3.12 disposable lokal tanpa jaringan berhasil melewati allocate
(runner minimal kemudian berhenti karena fixture tidak mendefinisikan array
RECOVERY_ATTEMPTS). Ini bukan bukti interpreter/filesystem VM sehat.
Diagnosis berikut hanya membaca interpreter, modul dan source engine VM;
belum melakukan mkdir/chmod atau mengulang preflight.

Operator kemudian mengonfirmasi Python 3.12.3, uid 0, seluruh import engine
lulus (`PYTHON_MODULES_OK`), serta compile source inline lulus
(`ENGINE_SYNTAX_OK`). Tidak mengeksekusi engine pada pemeriksaan itu.

Diagnosis lokal lanjutan menggunakan container python:3.12-slim disposable,
tanpa jaringan, mount common.sh read-only dan tanpa Docker socket. Pemanggilan
melalui `bash -s`/environment bersih mereproduksi pesan allocate gagal.
Pemanggilan langsung `recovery_engine allocate` berhasil (exit 0), sedangkan
`attempt=$(recovery_engine allocate)` keluar **139** dengan output kosong,
termasuk tanpa lock maupun dengan stdin /dev/null. Command substitution Python
pendek kontrol berhasil. Ini belum menentukan proses/akar penyebab crash atau
membuktikan exit 139 pada VM. Container disposable dihapus oleh --rm.
Aktivasi tetap ditahan; minta diagnosis exit status pada VM tanpa snapshot,
swap, migration, flag atau shell tracing yang dapat membocorkan konfigurasi.

Diagnosis operator berikutnya mengonfirmasi common.sh checksum OK dan
**`ALLOCATE_EXIT=139`** pada VM, dengan environment bersih, fixed scope staging,
global release lock dan guard flag tetap absent. Output tidak memuat attempt ID
atau timestamp. Exit 139 sesuai konvensi shell biasanya menunjukkan SIGSEGV;
belum diketahui apakah proses yang crash Bash atau Python. Jangan menyimpulkan
folder hilang adalah penyebab atau memperbaikinya dengan mkdir/chmod. Aktivasi
ditahan sambil memeriksa versi Bash dan kernel crash record yang relevan.

### Blocker aktivasi VM — Bash segfault, 18 Desember 09:20:49 WIB

Operator melaporkan GNU Bash **5.2.21(1)-release x86_64-pc-linux-gnu** pada
`2026-12-18T02:20:49+00:00`. Journal kernel menunjukkan **bash** segfault
`2026-12-18T02:14:22+00:00` (PID 2431811) dan
`2026-12-18T02:20:02+00:00` (PID 2436142). Waktu konsisten dengan diagnosis
operator yang menghasilkan exit 139. Ini mengidentifikasi executable Bash
yang crash; belum mengisolasi konstruksi Bash pemicunya ke reproducer minimal
atau membuktikan akar masalah interpreter. Python compile/import sebelumnya lulus.

Status penerimaan berubah menjadi **blocked untuk aktivasi VM**. Tidak
menjalankan deployment atau memicu kegagalan aplikasi untuk tes recovery.
Jalur source perlu diperbaiki dan dites dengan Bash 5.2 serta pemanggilan
`env -i ... bash -s` dan command substitution yang mereproduksi kegagalan,
sebelum commit/merge baru dan penerimaan staging. Kegagalan lokal sebelumnya
tidak membuktikan rollback live lulus. Flag tetap tidak dibuat oleh langkah
pendamping; belum melakukan upgrade Bash/Python atau perubahan permission VM.

## Review ulang — 17 Desember sekitar 20:58 WIB

**Dua temuan di bawah ditutup dalam scope source/fixture lokal.** Recovery
tetap default off. Tidak ada stage, commit, push, perubahan CI atau tindakan VM
oleh pendamping. Checkpoint review awal di bawah dipertahankan sebagai riwayat.

`recovery_predecessor` membaca snapshot yang divalidasi ulang terhadap runtime.
CMS/API mengisi tag predecessor yang cocok dengan image/revision atau SHA penuh
jika tag sudah hilang; CRM mengisi exact image ID dan artifact SHA sebelumnya.
Bootstrap tanpa baseline tetap boleh kosong. Pembaca lifecycle storage kini
mengenali SHA penuh, sementara pencocokan tag existing tetap tersedia.

Pendamping mengulang:

- `bash deploy/tests/test-config-recovery.sh`: **35 lulus, exit 0** — 26 kasus
  staging/production, 8 paket, dan 1 roundtrip Compose v5.5.0 nyata. Jalur sukses,
  bootstrap sukses, accepted pointer/marker/manifest dan retry setelah replay
  exact image ID sekarang ikut diuji. Log `/tmp/eth-config-rereview-independent.log`.
- `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests
  -p 'test_storage_lifecycle.py' -v`: **37 lulus, exit 0**. Fixture negatif
  membuktikan predecessor menjadi kandidat hapus tanpa metadata; metadata
  melindungi API/CMS/migration/CRM dan worktree CRM tanpa riwayat kebetulan.
  Log `/tmp/eth-config-rereview-storage.log`.
- Sintaks Bash/Node/Python, whitespace scope recovery dan target tautan
  README tes lulus. Checksum 11 file scope review disimpan di
  `/tmp/eth-config-rereview-hashes.json` dan tidak berubah sepanjang pengulangan.
  Daftar ini mencakup tambahan kecil dokumentasi oleh pendamping.

Bukti agent di `/tmp/eth-review-fix.s5GkYt/` dibaca terpisah: regresi delapan
suite total 202 lulus; Python default 89 dijalankan dengan 2 skip (87 pass),
opt-in 89 pass/0 skip. Kegagalan LOW_CAPACITY pada checkpoint sebelumnya bukan
hasil run terbaru; agent melaporkan 32–33 GiB saat opt-in terbaru dan log OK.
Pendamping tidak mengulang seluruh 202 regresi/89 integrasi atau melakukan
cleanup disk untuk memenuhi guard.

Tambahan dokumentasi pendamping di `deploy/tests/README.config-recovery.md`:
**tool storage VM harus diperbarui dan diverifikasi mendukung SHA penuh sebelum
recovery diaktifkan**. Merge helper tidak memperbarui tool storage terpasang.
Pembaca lama hanya mencari tag persis sehingga tidak cukup untuk kasus replay
tanpa tag. Pembaruan tool dan dry-run retensi merupakan tahap operator terpisah.

Siap untuk penyiapan commit selektif paket ini. Penerimaan konfigurasi nyata,
permission/kapasitas privat, versi Python/Compose VM, status rotasi credential,
perlindungan snapshot jangka panjang dan aktivasi staging/production tetap
belum dibuktikan. Compose nyata hanya membuktikan serialisasi fixture;
rollback stack aplikasi/database production tidak diuji.

## Review awal

Review source dan fixture pendamping sekitar **15:44–15:48 WIB**, baseline
`dev` pada `9a31eb91d1ab864ec18659d518c5e95742459d53`. Status: **perlu revisi
sebelum commit/aktivasi**. Recovery tetap default off. Tidak mengubah kode,
menjalankan deploy, menyentuh VM, stage, commit atau push.

## Verifikasi yang dilakukan pendamping

- Membaca diff stack, common, CMS/web/CRM serta fixture dan runbook tes recovery.
- `bash deploy/tests/test-config-recovery.sh`: exit 0, 22 kasus staging/production,
  8 kasus paket dan 1 roundtrip Compose nyata, total **31 lulus**. Log
  `/tmp/eth-config-review-independent.log`. Sandbox memakai network none dan
  tidak memuat socket Docker host; roundtrip terpisah memakai fixture Compose
  lokal milik run, versi **v5.5.0**, network none, lalu cleanup.
- Sintaks Bash seluruh `deploy/release/*.sh` beserta lib, entry tes baru,
  `node --check` fixture CMS, dan compile Python fixture lulus.
- Membaca log agent suite Python opt-in: **87 lulus / 1 error LOW_CAPACITY**.
  `test_package_dump_and_restore_synthetic_postgres17` ditolak guard kapasitas;
  `df -h .` pada review menunjukkan sekitar 19 GiB tersedia, di bawah 20 GiB.
  Tidak menurunkan policy, menghapus cache atau mengklaim suite opt-in lulus.
  Regresi 202 kasus dan suite Python lainnya merupakan bukti agent, tidak
  seluruhnya diulang pendamping.

Perubahan lokal tambahan `apps/api/test/migration-compat/run.mjs` dan edit
browser web dipertahankan di luar scope review recovery.

## Temuan 1 — metadata rollback hilang pada recovery aktif

[CMS helper](../../deploy/release/lib/cms.sh): `OLD_TAG` diinisialisasi kosong
pada baris 157; pengisiannya hanya terjadi saat `RECOVERY_ENABLED != true`
(158–173). Manifest produksi tetap menulis `previousImageTag` dari OLD_TAG
(280–281). Pada recovery aktif, keberadaan snapshot tidak mengisi metadata
manifest tersebut.

[CRM helper](../../deploy/release/lib/crm.sh): OLD_IMAGE_ID dan OLD_REVISION
diinisialisasi kosong pada baris 69; hanya diisi pada jalur recovery nonaktif
(70–77). Manifest selalu menulis keduanya (123–124).

Pendamping mereproduksi dengan salinan fixture sementara yang menambah
observasi metadata saja, tanpa mengubah repository. Linux sandbox network none,
Docker operasional tetap stub. Log privat:
`/var/folders/2_/d4tmxh4148ndbhm577p2sndr0000gn/T/eth-recovery-review-metadata-a5xnf2fw/`.

- `stack_recovery_web`: CMS sudah sukses sebelum web gagal; observasi
  `REVIEW_PREVIOUS_TAG=""; EXPECTED=bbbbbbbbbbbb`.
- Tambahan kasus `stack_recovery_success`: exit 0, CRM lama terkonfirmasi ada,
  tetapi `REVIEW_CRM_PREVIOUS_ID=""` dan `REVIEW_CRM_PREVIOUS_REVISION=""`.

**Dampak:** audit trail tidak lagi mencatat predecessor yang sebenarnya.
Storage existing membaca previousImageTag dan previousImageId/previousArtifactSha
untuk perlindungan image. Kehilangan metadata mengurangi sumber perlindungan
tersebut. Tidak menyimpulkan image langsung pasti terhapus: masih ada guard
container, marker, riwayat image dan manifest lain. Storage tidak membaca paket
config-recovery sebagai sumber referensi sendiri.

**Revisi:** isi predecessor dari baseline snapshot yang tervalidasi, termasuk
saat runtime memakai image ID setelah replay, bukan menebak dari mutable tag.
Pertahankan kontrak manifest/retensi existing. Untuk baseline benar-benar kosong
(bootstrap), metadata kosong boleh; bila aplikasi lama ada, identitasnya wajib
tercatat. Buktikan retention plan tetap melindungi predecessor dalam fixture
yang sengaja tidak bergantung pada perlindungan historis kebetulan. Jangan
mengubah policy retention atau mengaktifkan cleanup VM sebagai bagian revisi.

## Temuan 2 — belum ada jalur sukses recovery aktif pada runner tes baru

[Entry tes](../../deploy/tests/test-config-recovery.sh) memilih kasus api, cms,
web, crm, rotate, mismatch, invalid, replay_fail, bootstrap, missing_image,
drift untuk staging dan production. Assertion recovery di fixture mengharapkan
exit 1 untuk seluruh kasus itu. Tidak ada rilis lengkap recovery-on yang sukses
dan memeriksa manifest/accepted pointer/empat marker. Regresi sukses existing
menguji jalur default off, sehingga tidak menutup gap ini.

Tambahkan kasus positif staging dan production recovery aktif: existing runtime
→ rilis sukses → verifikasi manifest predecessor, accepted snapshot, marker dan
tidak ada journal incomplete → rilis berikutnya atau rollback → metadata tetap
benar. Sertakan bootstrap sukses untuk membedakan tanpa baseline dari metadata
yang hilang. Tes harus menjalankan helper sebenarnya melalui stub boundary
existing; jangan hanya menguji pembuatan JSON secara terpisah.

## Batas review dan langkah berikut

Hasil positif 31 tes tidak membuktikan rilis recovery-on sukses secara utuh,
runtime VM atau validitas credential provider. Roundtrip Compose membuktikan
serialisasi literal saja, bukan replay stack nyata. Active snapshot/image
retention jangka panjang, kapasitas paket privat dan versi Compose/Python VM
tetap penerimaan terpisah. Jangan menghapus snapshot rahasia atau mengubah
kebijakan kapasitas demi hasil tes hijau.

Kirim revisi metadata serta coverage positif kepada agent pelaksana. Pertahankan
default off, guard snapshot/credential dan scope lokal; review ulang sebelum
commit. Pemasangan serta aktivasi VM bukan bagian tugas ini.
