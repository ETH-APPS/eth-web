# Pemeriksaan kegagalan deployment dan rollback — 17 Desember 2026

## Penutupan pemeriksaan dasar rilis — 17 Desember 11:22:59 WIB

Output operator `date -Is` dan pembacaan SHA dengan `sudo awk` pada
`/var/lib/eth-release/{cms,web,crm,stack}-production/last-successful-sha`
menunjukkan **4/4 marker sama**:
`d8005331fbdec3e2642b83265c035418231c294e`. Timestamp asli
`2026-12-17T04:22:59+00:00`. Ini marker source rilis main, berbeda peran
dari label artifact staging API/CMS/CRM `c3d32e5…`.

Bukti GitHub dan snapshot operator di bawah kini konsisten untuk rilis ini:
workflow berhasil, aplikasi/database healthy pada snapshot awal, image API/CMS/
CRM sama dengan staging, label web sesuai main, manifest CMS/API cocok, backup
pramigration ada, image API/CMS sebelumnya tersedia, 16 migration tercatat
selesai dan cocok dengan source, bundle 7/7 cocok, serta empat marker sukses.
Pemeriksaan dasar identitas rilis ditutup; tidak menambah command VM hanya
untuk mengulang bukti yang sudah cocok.

Ini bukan penerimaan seluruh fungsi, audit keamanan selesai, atau uji rollback
nyata. Batas yang masih terbuka mencakup manifest CRM, image rollback web/CRM,
snapshot/pemulihan konfigurasi, launcher/Compose aktif beserta permission saat
ini, schema drift/checksum DB, dan restore dump pramigration spesifik ini.
Tahap berikut adalah pembahasan serta rancangan revisi atas temuan di bawah;
jangan menjalankan rollback atau restore production untuk mengujinya.

## Awal pemeriksaan source

Pemeriksaan read-only sekitar **10:11–10:12 WIB**. Tidak menjalankan deploy,
restart, migration, restore, cleanup, test failure atau perintah VM. Source
lokal `dev` pada `36a457f7eece5489e9a43dfb0fa9b21b7e5a8a08`; pekerjaan lokal
lain dipertahankan. Perubahan pendamping hanya dokumen audit/runbook.

## Bukti rilis production sekarang

GET API publik GitHub `branches/main`, `commits/{sha}/pulls`,
`actions/runs?head_sha={sha}` dan `actions/runs/49965088181/jobs`:

- [PR #94](https://github.com/ETH-APPS/eth-web/pull/94) merged staging ke main
  **10:08:22 WIB**, source rilis
  `d8005331fbdec3e2642b83265c035418231c294e`; head staging
  `c3d32e51e876a3b75e9a108e819bcf5194f8a30c`.
- [Workflow production 49965088181](https://github.com/ETH-APPS/eth-web/actions/runs/49965088181)
  initially in_progress pada 10:11:01 WIB. Pembacaan ulang 10:11:58 WIB
  menunjukkan completed/success; release stack dan review storage/capacity
  seluruhnya success. Timestamp updated run 10:11:23 WIB.
- Tidak mengunduh log deployment atau membaca data pelanggan. Ini bukti
  hasil workflow, belum pembandingan container/image/health langsung dari VM.

GET `contents/{path}?ref=d800533…` pada 10:11:35 WIB membuktikan delapan file
berikut identik byte dengan file lokal yang dibaca. Catatan hash sementara
`/tmp/eth-rollback-source-proof.json`; ini hash source GitHub, bukan hash file
yang sudah terpasang di VM.

| Source | SHA-256 |
| --- | --- |
| `deploy/release/deploy-stack.sh` | `c5daaf3017a342f9e03eacad6db508727aa9924ed91a02bf97145f29e10cc732` |
| `deploy/release/lib/common.sh` | `3fdf18b0d492e86073e19183214ff4df3b1f349652fb9fee6e8ebf10fc430bd5` |
| `deploy/release/lib/cms.sh` | `acaea19ea8d08e24e49a1ab62327f838864cc28e6c1fb312b07bbcd204e36d0d` |
| `deploy/release/lib/web.sh` | `90e5b5878f79145597feb737972c1a9fff1b964b4e33bb9c34aed34f9122d490` |
| `deploy/release/lib/crm.sh` | `fb8cf347bfbaf4e722991f0b3931d1a3260931e720ff51c57f2b94051b826e8e` |
| `deploy/release/launcher.sh` | `95f928b717133d7ab7936deb5e27a992a7748fc6d3094bb9bf99e91710723d01` |
| `deploy/compose/apps.compose.yaml` | `977d2fa86b9264a36da118a5ee62c8f86221784b5716ee9306a2d445abdb5a3e` |
| `.github/workflows/deploy.yml` | `1e384a67bf73157863200e8ebf9b31d7c678bf0546ddd4be00a80fd142f8015f` |

## Alur dan akibat gagal, berdasarkan source

### Snapshot operator setelah rilis

Operator mengirim output `docker ps` sesudah pemeriksaan workflow pada
17 Desember. Output yang ditempel tidak memuat hasil `date`, sehingga waktu
snapshot tepat belum tercatat. Production web `eth-web-web:d8005331fbde`
healthy (up 11 menit); API/CMS `eth-cms-{api,web}:c3d32e51e876` healthy
(up 13 menit), CRM `eth-crm:c3d32e51e876` healthy (up 11 menit). Empat aplikasi
staging bertag `c3d32e51e876` semuanya healthy (up 23–25 menit). Kedua
PostgreSQL `postgres:17-bookworm` healthy (up 2 minggu), cloudflared up 13 hari
tanpa label health pada output tersebut.

Tag tersebut sesuai pola promosi artifact staging dan build web dari main.
Ini bukti laporan runtime operator, belum pembandingan image ID, OCI revision,
manifest, bundle atau isi volume; kesamaan tag API/CMS/CRM antar-environment
belum membuktikan image ID sama. Uptime PostgreSQL menunjukkan container lama
masih berjalan, bukan bukti isi data/migration tidak berubah. Tindak lanjut:
inspect image ID dan source label production lebih dahulu, tanpa membaca env.

### Image production — bukti operator 17 Desember 10:23:40 WIB

Output operator `date -Is`, container inspect `.Image`, lalu image inspect
`.Id` dan OCI label `org.opencontainers.image.revision` pada image ID tersebut:

| Container | Image ID SHA-256 | OCI revision |
| --- | --- | --- |
| `eth-web-web-1` | `0c1c1a991044880e3b48680472123a6f0168ad587314f5fd5ae824fa377fb517` | `d8005331fbdec3e2642b83265c035418231c294e` |
| `eth-cms-production-api-1` | `57dfed3298ad9d436051defb5e3815b61368f0b5adb2acc26abfcb469b85aa96` | `c3d32e51e876a3b75e9a108e819bcf5194f8a30c` |
| `eth-cms-production-cms-1` | `9693ee9a6d89532da37e32fa5c4267f096a7234836f49c01eda7eb0c10576436` | `c3d32e51e876a3b75e9a108e819bcf5194f8a30c` |
| `eth-crm-production-crm-production-1` | `c0591066ff340adcedebd7ae734d42f9ad654e233f1bfb5ad6596f79caf5e3a3` | `c3d32e51e876a3b75e9a108e819bcf5194f8a30c` |

Timestamp asli `2026-12-17T03:23:40+00:00`. Label web menunjuk merge main PR
#94; label API/CMS/CRM menunjuk merge staging PR #93. Rantai container → image
ID → label sesuai pola source rilis. Label merupakan metadata build, bukan
attestation independen. Kesamaan artifact production terhadap container staging
masih perlu membandingkan image ID staging; manifest dan bundle belum diperiksa
untuk rilis ini. Tidak menyimpulkan fungsi aplikasi atau rollback nyata lulus.

### Kesamaan artifact staging/production — 17 Desember 10:24:25 WIB

Operator menjalankan `date -Is` dan `docker inspect --format
'{{.Name}} | image_id={{.Image}}'` pada API/CMS/CRM staging. Ketiga image ID
identik dengan snapshot production 45 detik sebelumnya:

- API: `sha256:57dfed3298ad9d436051defb5e3815b61368f0b5adb2acc26abfcb469b85aa96`.
- CMS: `sha256:9693ee9a6d89532da37e32fa5c4267f096a7234836f49c01eda7eb0c10576436`.
- CRM: `sha256:c0591066ff340adcedebd7ae734d42f9ad654e233f1bfb5ad6596f79caf5e3a3`.

Timestamp asli `2026-12-17T03:24:25+00:00`. Kesamaan artifact image ketiga
aplikasi antar-environment terverifikasi pada dua snapshot operator tersebut,
bukan sekadar tag/branch yang sama. Web tetap dibangun terpisah dari main;
tidak mensyaratkan image ID sama dengan web staging. Manifest rilis, metadata
backup pramigration dan bundle terpasang masih perlu dicocokkan. Bukti ini
tidak membuktikan kesamaan env/data antar-environment atau uji rollback nyata.

### Manifest CMS/API production — 17 Desember 10:25:16 WIB

Output operator pembacaan JSON terpilih, timestamp
`2026-12-17T03:25:16.489554+00:00`, menunjukkan manifest
`20261217T030839Z-1360910-d8005331fbdec3e2642b83265c035418231c294e.json`
di `/var/lib/eth-cms-deploy/production/manifests/`:

- `sourceSha`: `d8005331fbdec3e2642b83265c035418231c294e`.
- `artifactSourceSha`: `c3d32e51e876a3b75e9a108e819bcf5194f8a30c`.
- `apiImageId`: `sha256:57dfed3298ad9d436051defb5e3815b61368f0b5adb2acc26abfcb469b85aa96`.
- `cmsImageId`: `sha256:9693ee9a6d89532da37e32fa5c4267f096a7234836f49c01eda7eb0c10576436`.
- `previousImageTag`: `d0f8165e9a92`.
- `databaseBackup`: `/var/backups/eth-cms/production/20261217T030839Z-1360910-c3d32e51e876.dump`.

Source/artifact SHA sesuai GitHub, kedua image ID cocok dengan container
production dan staging yang diperiksa. Ini menghubungkan catatan rilis dengan
artifact runtime CMS/API. Tag sebelumnya tercatat, tetapi ketersediaan image
lama sekarang belum diperiksa. Path backup dalam manifest belum membuktikan
file masih ada atau restore berhasil; lanjut dengan metadata filesystem saja.
Manifest CRM dan bundle production belum dibaca untuk checkpoint ini.

### Metadata backup pramigration — 17 Desember 10:26:47 WIB

Operator menjalankan `date -Is` dan `sudo stat -c` pada exact path backup di
manifest. Timestamp asli `2026-12-17T03:26:47+00:00`: regular file,
`root:root`, mode `600`, **280605 byte**, modified
`2026-12-17 03:08:39.574907501 +0000`. Path:
`/var/backups/eth-cms/production/20261217T030839Z-1360910-c3d32e51e876.dump`.
File masih tersedia dan ukuran tidak nol. Tidak membuka dump, menghitung
kelengkapan data, menjalankan archive-list atau restore pada checkpoint ini.
Kesiapan pemulihan dari dump spesifik ini belum dibuktikan.

### Ketersediaan image API/CMS sebelumnya — output operator 17 Desember

Operator menjalankan `docker image inspect` pada dua tag `d0f8165e9a92`
dari manifest. Output yang ditempel tidak memuat `date`, sehingga waktu tepat
belum tercatat:

| Image | Image ID SHA-256 | OCI revision |
| --- | --- | --- |
| `eth-cms-api:d0f8165e9a92` | `3db480219e82f8ef2d2b75bb76a207a0776cf290dfa936b63338b191c9d2eb27` | `d0f8165e9a929f627debeaaee6c3f476d4b94c57` |
| `eth-cms-web:d0f8165e9a92` | `9df62922fdb14e5338a6bfdb86d5f46e497f05e7057f7ed5a5578d4b7be5492d` | `d0f8165e9a929f627debeaaee6c3f476d4b94c57` |

Artifact lama untuk pasangan API/CMS tersedia pada waktu snapshot dan revision
label konsisten dengan tag sebelumnya. Ini salah satu prasyarat rollback,
bukan uji startup/probe dengan schema database sekarang atau bukti konfigurasi
lama sudah dapat dipulihkan. Tidak melakukan pull, menjalankan image lama,
rollback atau cleanup. Image lama web/CRM belum diperiksa pada tahap ini.

### Migration production — 17 Desember 11:15:49 WIB

Operator menjalankan query read-only `public._prisma_migrations` dengan
PGOPTIONS default_transaction_read_only=on. Timestamp
`2026-12-17T04:15:49+00:00`: **16 row**, semuanya `finished=t`,
`rolled_back=f`; terakhir `20261210140300_cargo_shipping_rates`.
Tidak ada catatan migration belum selesai pada hasil ini.

Pada **11:16:24 WIB**, pendamping membaca GET GitHub contents
`apps/api/prisma/migrations` dan `apps/api/prisma/schema.prisma` pada artifact
`c3d32e51e876a3b75e9a108e819bcf5194f8a30c` serta artifact sebelumnya
`d0f8165e9a929f627debeaaee6c3f476d4b94c57`:

- Ke-16 nama migration source cocok persis dengan daftar operator. Tidak ada
  migration source yang belum tercatat selesai pada snapshot ini.
- Entri tree ke-16 direktori migration identik antar-artifact; blob
  schema.prisma juga identik. Rilis ini tidak menambahkan/mengubah source
  migration atau schema Prisma dibanding artifact sebelumnya.

Risiko umum rollback dengan migration tidak kompatibel tetap backlog, tetapi
tidak ada perubahan source migration/schema baru pada rilis yang diperiksa.
Query ini tidak memeriksa checksum DB, schema drift/manual DDL, integritas data,
atau menjalankan API lama pada database saat ini. Tidak menyimpulkan semuanya
kompatibel hanya dari daftar migration. Bundle helper production masih perlu
dicocokkan untuk melengkapi rantai source → payload terpasang.

### Bundle production — 17 Desember 11:18:10 WIB

Operator menjalankan `date -Is` dan `sudo sha256sum` pada tujuh file di
`/var/lib/eth-release/stack-production/v2-d8005331fbdec3e2642b83265c035418231c294e/`.
Timestamp asli `2026-12-17T04:18:10+00:00`. **7/7 checksum cocok** dengan
source exact SHA d800533… yang diperiksa: helper.sh, compose.yaml, common.sh,
cms.sh, web.sh dan crm.sh sesuai tabel source di atas; protocol cocok dengan
source `deploy/release/protocol`:
`e00082a9ca6680b14422fdb632edae88b25bdf29508f83ef2890f280e61d2cfe`.

Ini memverifikasi byte bundle tersimpan di VM sesuai source yang diaudit,
bukan sekadar memakai branch/path yang sama. Tidak menjalankan bundle atau
mensimulasikan rollback. Permission/owner bundle, launcher terpasang saat ini,
Compose aktif di /etc dan marker sukses belum diukur ulang pada langkah ini.
Pemeriksaan penutup dasar berikutnya: empat marker sukses production harus
menunjuk SHA rilis d800533…, berbeda secara peran dari label artifact c3d32e5….

```text
launcher exact SHA + lock + bundle tervalidasi
  → preflight semua komponen
  → CMS/API: pilih artifact → backup production → migration → API → CMS
  → web: build/pilih image → recreate → probe
  → CRM: pilih artifact → recreate → probe
  → marker stack sukses → lock dilepas
  → langkah maintenance storage
```

| Titik gagal | Perilaku yang tersedia | Batasnya |
| --- | --- | --- |
| SHA/head, protocol, bundle atau preflight awal | Berhenti sebelum loop penggantian komponen. | Ini guard mekanisme, bukan bukti credential/provider atau seluruh aplikasi bekerja. |
| Build/cache/capacity | Build dibatasi guard disk; gagal menghentikan komponen sebelum swap-nya. | Build web dilakukan sesudah CMS sukses; kegagalan ini tidak membatalkan CMS. |
| Backup production sebelum migration | Dump nonkosong dan archive-list diwajibkan; gagal menghentikan migration. | Archive-list bukan uji restore; lihat perbedaan backup di bawah. |
| Migration | Gagal sebelum swap API/CMS; container aplikasi lama belum sengaja diganti. | Database mungkin sudah berubah oleh migration yang selesai sebelumnya. Tidak ada rollback/restore DB otomatis. |
| API baru atau CMS baru gagal health/identity | Mencoba recreate API dan CMS dengan OLD_TAG, cek image ID dan health; workflow tetap gagal. | Menggunakan schema DB dan Compose/env saat ini; bukan pemulihan seluruh keadaan lama. |
| Web gagal sesudah CMS sukses | Mencoba image web sebelumnya; CMS/API tetap hasil baru, CRM tidak dijalankan. | Stack dapat berisi versi campuran. |
| CRM gagal sesudah CMS/web sukses | Mencoba image CRM sebelumnya; CMS/web tetap baru. | Stack tidak kembali sekaligus ke versi sebelumnya. |
| Marker/manifest gagal ditulis | Status rilis gagal meskipun sebagian aplikasi mungkin sudah sehat/berubah. | Marker komponen ditulis per tahap; bukan transaksi dengan container/DB. |
| Maintenance gagal setelah release sukses | Workflow dapat gagal pada storage step setelah semua aplikasi selesai. | Tidak memicu rollback aplikasi; diagnosis harus melihat langkah yang gagal. |

Sumber: [stack](../../deploy/release/deploy-stack.sh) baris 47–74,
[CMS](../../deploy/release/lib/cms.sh) baris 110–271,
[web](../../deploy/release/lib/web.sh) baris 64–158,
[CRM](../../deploy/release/lib/crm.sh),
[common](../../deploy/release/lib/common.sh), dan
[workflow](../../.github/workflows/deploy.yml) baris 27–33.

## Temuan yang perlu ditindaklanjuti

1. **Prioritas sebelum migration yang tidak kompatibel: rollback image bukan
   rollback database.** Migration berjalan sebelum trap swap dipasang
   (`cms.sh:203` versus `:243`). API lama bisa tetap berjalan di schema baru;
   mengembalikan image tidak mengembalikan kolom/data. Butuh kebijakan migration
   bertahap yang tetap kompatibel, pemeriksaan versi lama terhadap schema baru,
   serta prosedur pemulihan manual yang mempertimbangkan data setelah backup.
   Tidak menyimpulkan migration yang sekarang telah menyebabkan kerusakan.
2. **Prioritas rollback konfigurasi: hanya image lama yang dipulihkan otomatis.**
   `common.sh:50` menyalin Compose baru dan menyimpan salinan sebelumnya;
   rollback memanggil Compose yang sedang aktif, bukan mengembalikan salinan
   tersebut. Env CMS/API dibaca dari `/etc` saat rollback. Web mempertahankan
   signing secret lama, tetapi memakai site URL terkonfigurasi sekarang;
   OLD_SITE dibaca tetapi tidak dipulihkan. Perubahan port/network/env/Compose
   bisa membuat image lama tetap gagal. Perlu desain snapshot konfigurasi dan
   fixture perubahan konfigurasi; bukan perintah restore otomatis ke VM sekarang.
3. **Tidak ada rollback stack atomik atau jaminan tanpa downtime.** Ini sesuai
   kontrak `release-flow.md`, bukan perilaku tersembunyi. Recreate mengganti satu
   container aktif sebelum penerimaan penuh; tidak ada slot standby yang
   dialihkan sesudah lulus probe. Potensi error singkat dan kompatibilitas versi
   campuran perlu diterima/diuji. Jangan menyatakan layanan pasti tidak berhenti.
4. **Health belum membuktikan fitur dan kompatibilitas DB.** API `/health`
   menjalankan `SELECT 1`; CMS/web/CRM `/api/health` mengembalikan status ok.
   Web menambah probe artikel/aset, CRM menambah halaman/title. CMS rollback
   tidak menguji login/simpan dengan API versi lama pada schema hasil migration.
   Tambahkan acceptance read-only yang representatif dan tes kompatibilitas
   di fixture; tidak mencoba menyimpan konten production sebagai tes audit.
5. **Backup sebelum deploy berbeda dari backup rutin terenkripsi.** CMS helper
   membuat custom dump lokal `.dump`, root 0600/direktori 0700, dan melakukan
   archive-list. Jalur ini tidak memakai age atau upload offsite. Backup rutin
   terenkripsi enam jam tetap jalur lain. Kebijakan enkripsi/retensi/validasi
   dump pramigration perlu ditinjau tersendiri; tidak menganggap file tersebut
   terenkripsi oleh age hanya karena backup rutin sudah terenkripsi. Enkripsi
   disk/hypervisor tidak diperiksa.

## Mekanisme tersedia dibanding bukti eksekusi

Pembacaan [sandbox CMS](../../deploy/tests/cms-production-sandbox.mjs) dan
[entry tes](../../deploy/tests/test-cms-production.sh) menemukan kasus backup/
migration gagal, rollback API/CMS, stack partial dan variasi staging web/CRM.
Assertions staging memeriksa komponen selesai dan marker yang tetap lama;
stack_partial production memeriksa web rollback dan CMS tetap baru. Fixtures
memalsukan Docker/migration, jadi tidak membuktikan kompatibilitas PostgreSQL
atau pemulihan jaringan/session nyata. Tidak menjalankan tes pada pemeriksaan
read-only ini. Bukti pass sandbox historis tetap berada di review v2 bertanggal.

Workflow sukses kali ini membuktikan jalur sukses menurut runner; tidak ada
bukti rollback nyata dipicu pada rilis ini. Bukti operator sebelumnya tentang
restore backup dasar Mac tidak membuktikan rollback aplikasi saat migration
gagal. Tidak menyimpulkan semua jalur pemulihan telah teruji.

## Dokumentasi dan tindak lanjut

[Release flow](../deployment/release-flow.md) sudah menjelaskan no stack
rollback, Compose baru dipertahankan dan DB tidak dipulihkan otomatis. Bagian
historis deploy/README dan runbook CMS masih menyebut status lama/prod branch;
gunakan checkpoint bertanggal, jangan menganggap semuanya kondisi sekarang.
Tambahkan ringkasan terbaru tanpa menimpa riwayat atau pekerjaan lokal lainnya.

Langkah berikut: operator memberikan snapshot read-only container/image ID,
OCI revision, health dan marker/bundle production pada source d800533…;
setelah itu cocokkan manifest artifact staging. Tidak perlu memicu ulang rilis
untuk memperoleh bukti ini. Baru susun paket revisi/fixture per temuan, tanpa
langsung memasang perubahan ke VM. Seluruh audit sistem belum selesai.
