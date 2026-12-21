# Peta deployment ETH Cargo: dari PR ke container

Panduan visual untuk mekanisme source v2. Bukti penerimaan staging/production,
backup dan storage terakhir dicatat pada **19 Desember 2026** dalam
[laporan penutupan](audit/closure-2026-12-19.md). Diagram ini bukan pembacaan
VM real-time atau perintah menjalankan rilis. Rancangan dan snapshot sebelum
v2 tetap tersimpan sebagai [riwayat audit](audit/README.md).

| Mulai belajar | Alur |
| --- | --- |
| Kapan tes berjalan dan kapan VM berubah? | [PR dan CI](#ikuti-satu-perubahan-ke-staging) |
| Siapa menjalankan workflow, launcher dan helper? | [Runner dan VM](#siapa-menjalankan-apa) |
| Kenapa SHA staging dan production berbeda? | [Promosi artifact](#saat-kandidat-masuk-production-bedakan-tiga-identitas) |
| Apa yang terjadi jika kandidat gagal? | [Recovery](#alur-kegagalan-dan-recovery) |
| Bagaimana database disimpan ke bucket? | [Backup](#alur-backup-database) |
| Bagaimana backup dibuka untuk latihan? | [Restore](#alur-restore-latihan) |
| Kenapa sebagian image lama masih KEEP? | [Maintenance](#alur-maintenance-storage) |

## Ikuti satu perubahan ke staging

```mermaid
flowchart TD
    DEV["Perubahan di dev"] --> PR["PR dev ke staging"]
    PR --> CI["CI sesuai filter<br/>GitHub-hosted"]
    CI --> REVIEW["Checks selesai<br/>Pengguna review + merge"]
    REVIEW --> STG["Deployment staging"]
    STG --> TEST["Uji staging<br/>Health + artifact + fitur"]
    TEST --> PRMAIN["PR staging ke main<br/>CI + review pengguna"]
    PRMAIN --> MAIN["Merge oleh pengguna<br/>Rilis + penerimaan prod"]
    CI -. "Jika gagal: perbaiki di dev" .-> DEV
```

CI (*continuous integration*) adalah pemeriksaan otomatis kode. CD di sini
adalah proses rilis otomatis sesudah push ke branch rilis. PR belum mengganti
container VM. Manual dispatch tersedia pada workflow; job rilis tetap membatasi
branch dan repository tujuannya. Aturan kerja mengikuti [AGENTS.md](../AGENTS.md).

| Check PR | Pemeriksaan pada source | Database / layanan tes |
| --- | --- | --- |
| [Check Web](../.github/workflows/ci-web.yml) | Frozen install, typecheck, tes logika, build | Fixture sesuai suite; tanpa database operasional |
| [Check API](../.github/workflows/ci-api.yml) | Validate/generate Prisma, lint, typecheck, migrate, spec/e2e, build | PostgreSQL 17 disposable milik job, data sintetis |
| [Check CMS](../.github/workflows/ci-cms.yml) | Frozen install, typecheck, build, tes HTTP | CMS dan upstream simulasi di loopback; satu kasus browser dilewati |
| [Check CRM](../.github/workflows/ci-crm.yml) | Docker target check, runtime build, smoke HTTP | Container runtime terisolasi dengan network none |

Tidak semua check berjalan pada setiap PR: masing-masing punya filter path.
Required checks/approval/bypass GitHub belum diverifikasi pada penutupan scope;
workflow tidak dengan sendirinya menjamin merge diblokir jika tes gagal.
Pengguna tetap menunggu check terkait selesai dan menilai cakupan tesnya.

## Siapa menjalankan apa?

```mermaid
flowchart TD
    PUSH["Push staging atau main"] --> QUEUE["Antrean rilis GitHub"]
    QUEUE --> RUNNER["Runner VM<br/>github-runner"]
    RUNNER --> LAUNCH["Launcher sudo<br/>Target tetap"]
    LAUNCH --> BUNDLE["Lock + cek SHA<br/>Bundle tervalidasi"]
    BUNDLE --> PRE["Helper root<br/>Preflight semua target"]
    PRE --> CMS["API / CMS<br/>Migration + swap + health"]
    CMS --> WEB["Web<br/>Build + swap + probe"]
    WEB --> CRM["CRM wajib<br/>Image + swap + health"]
    CRM --> DONE["Marker sukses<br/>Lepas lock stack"]
    DONE --> STORAGE["Maintenance storage<br/>Lock terpisah"]
```

Workflow adalah daftar tugas. Runner mengerjakannya. Launcher adalah pintu
masuk tetap yang diizinkan sudoers; ia tidak menjadi helper baru pada setiap
merge. Helper mengatur rilis dari bundle source tervalidasi. Helper juga yang
menyinkronkan template Compose ke lokasi `/etc` yang sesuai; CMS staging v2
memakai Compose bundle langsung. Dockerfile membuat image, sedangkan Compose
mengatur container, network, volume, environment dan healthcheck.

Antrean workflow dan lock VM berbeda: antrean mengurutkan workflow rilis;
lock juga menyelaraskan rilis dengan backup dan maintenance. Instalasi launcher,
sudoers, tool backup/storage dan unit systemd dilakukan terpisah dari merge
aplikasi. Perubahan source installer tidak otomatis memasang ulang tool di VM.

## Peta file: source repository dan lokasi di VM

| Peran | Source | Lokasi / pelaksana |
| --- | --- | --- |
| CI PR | `.github/workflows/ci-{web,api,cms,crm}.yml` | Runner GitHub-hosted; bukan runner deployment VM |
| Workflow rilis | [Staging](../.github/workflows/deploy-staging.yml), [production](../.github/workflows/deploy.yml) | Runner di `/opt/actions-runner`, akun github-runner |
| Launcher aktif | [release/launcher.sh](../deploy/release/launcher.sh) | `/usr/local/sbin/deploy-eth-staging` dan `deploy-eth-production`; enam entry komponen legacy tetap tersedia |
| Installer launcher | [install/release.sh](../deploy/install/release.sh) | Memasang launcher/sudoers; bukan deployment aplikasi |
| Helper stack | [deploy-stack.sh](../deploy/release/deploy-stack.sh), [common](../deploy/release/lib/common.sh), [CMS](../deploy/release/lib/cms.sh), [web](../deploy/release/lib/web.sh), [CRM](../deploy/release/lib/crm.sh) | `/var/lib/eth-release/stack-<scope>/v2-<sha>/` |
| Template Compose | [apps.compose.yaml](../deploy/compose/apps.compose.yaml) | Compose bundle untuk CMS staging; komponen lain memakai path `/etc` yang dikelola helper |
| Resep build | Dockerfile [API](../apps/api/Dockerfile), [CMS](../apps/cms/Dockerfile), [web](../apps/web/Dockerfile), [CRM](../apps/crm/Dockerfile) | Worktree rilis di `/var/lib/eth-*-deploy/`; checkout sumber VM `/opt/eth-web` |
| Snapshot recovery | Engine dalam [common.sh](../deploy/release/lib/common.sh) | `/var/lib/eth-release/config-recovery/<scope>/<component>/`, privat |
| Backup terjadwal | [offsite.py](../deploy/ops/backup/offsite.py) dan [timer](../deploy/systemd/eth-postgres-backup.timer) | `/usr/local/lib/eth-release/backup-v2/`; konfigurasi privat `/etc/eth-release/` |
| Storage maintenance | [lifecycle.py](../deploy/ops/storage/lifecycle.py) | `/usr/local/lib/eth-release/storage-lifecycle.py`, dipanggil `maintain-eth-storage` |

`deploy/release-launcher.sh` adalah referensi historis v1. Installer aktif
memakai `deploy/release/launcher.sh`. Rename workflow lama telah masuk source;
rujukan bernama `deploy-web*.yml` dalam checkpoint 12 Desember adalah riwayat.

## Saat kandidat masuk production: bedakan tiga identitas

```mermaid
flowchart LR
    STG["Source staging"] --> APPS["Image API + migration + CMS"]
    STG --> CS["Image CRM"]
    STG --> WS["Image web staging"]
    APPS --> PROMOTE["Promosi image ID<br/>API / CMS / migrate / CRM"]
    CS --> PROMOTE
    MAIN["Source main"] --> GUARD["Guard history + tree<br/>Staging sehat"]
    GUARD --> PROMOTE
    MAIN --> WP["Web production<br/>Image untuk SHA main"]
```

Web staging tidak menjadi image web production. Helper production dan bundle
juga berasal dari SHA main. API/migration/CMS dan CRM memakai image staging
yang lolos guard. Image staging yang sudah cocok dapat dipakai ulang; bukan
berarti semua push selalu membangun seluruh image dari nol.

| Identitas | Arti | Contoh penerimaan 19 Desember |
| --- | --- | --- |
| Source SHA rilis | Commit pemicu workflow dan asal bundle helper | Main `5dbfcc7…`, staging `e92da23…` |
| Artifact SHA | Commit asal build yang tercatat pada image | API/CMS/CRM production berasal dari staging `e92da23…` |
| Image ID | Identitas image Docker sebenarnya, berbeda dari tag/SHA Git | Inspect membuktikan setiap pasangan API/CMS/CRM staging dan production memiliki ID yang sama |

Lihat [ID lengkap dan tree source](audit/closure-2026-12-19.md#penerimaan-production).
Kesamaan tag saja tidak membuktikan kesamaan image, dan kesamaan image tidak
berarti database atau konfigurasi kedua environment sama.

## Alur kegagalan dan recovery

Diagram ini berlaku saat flag recovery VM valid dan aktif. Source tetap default
off; aktivasi operator dan penerimaan staging/production dicatat terpisah.

```mermaid
flowchart TD
    PRE["Preflight snapshot<br/>Guard konfigurasi"] --> IMG["Image siap<br/>Backup prod lalu migrate"]
    PRE -. "Gagal sebelum swap" .-> OLD["Container lama tetap<br/>Rilis gagal"]
    IMG -. "Gagal sebelum swap" .-> OLD
    IMG --> SWAP["Swap komponen<br/>Health + probe"]
    SWAP -->|Lulus| OK["Accepted + marker<br/>Lanjut komponen"]
    SWAP -->|Gagal| REPLAY["Replay image ID<br/>+ konfigurasi snapshot"]
    REPLAY --> VERIFY{"Pemulihan terverifikasi?"}
    VERIFY -->|Ya| FAILED["Versi lama pulih<br/>Rilis tetap gagal"]
    VERIFY -->|Tidak| STOP["URGENT / journal<br/>Operator memeriksa"]
```

Pasangan API/CMS adalah satu komponen; web dan CRM masing-masing komponen.
Komponen yang sudah berhasil tidak dikembalikan karena komponen berikutnya
gagal. Bootstrap tanpa aplikasi lama hanya membersihkan aplikasi baru yang
gagal. Recovery tidak mengganti branch Git, tidak menimpa env operator dan
**tidak restore database**. Migration dapat sudah berjalan sebelum swap;
kompatibilitas aplikasi lama dengan schema/data baru tetap prasyarat rilis.

Bug fitur yang tetap lolos health/probe tidak otomatis terdeteksi. Maintenance
yang gagal setelah rilis juga tidak mengembalikan aplikasi. Ketiga paket
production sudah accepted pada penerimaan 19 Desember; **rollback live belum
diuji**. Baca [kontrak recovery](deployment/configuration-recovery-plan.md) dan
[checklist migration](deployment/release-flow.md#checklist-migration-sebelum-rilis).

## Alur backup database

Backup terjadwal ini untuk **PostgreSQL production**, setiap 00/06/12/18 WIB.
Ini berbeda dari backup pramigration yang dibuat helper deployment production.

```mermaid
flowchart TD
    TIMER["Timer tiap 6 jam"] --> LOCK["Mutex + lock<br/>Retry terbatas"]
    LOCK --> DUMP["Dump + cek archive<br/>Lepas lock deployment"]
    DUMP --> AGE["Enkripsi age<br/>Recipient publik"]
    AGE --> LOCAL["Ciphertext lokal privat<br/>Retensi lokal"]
    LOCAL --> REMOTE{"Remote aktif<br/>dan gate valid?"}
    REMOTE -->|Aktif dan valid| UP["Upload ke Spaces<br/>Verifikasi readback"]
    UP --> RET["Retry bila ada<br/>Retensi remote"]
    RET --> SUCCESS["Run lengkap<br/>Heartbeat success"]
    REMOTE -->|Nonaktif| ONLY["Local-only<br/>Tanpa success heartbeat"]
    REMOTE -->|Aktif tetapi invalid| FAIL["Job gagal<br/>Notifikasi fail"]
    UP -. "Jika gagal" .-> FAIL
    RET -. "Jika gagal" .-> FAIL
```

Kegagalan lock, dump, enkripsi, inventory atau retensi juga menggagalkan job;
notifikasi fail hanya dicoba bila monitoring valid dan aktif. Dump sementara
dihapus setelah enkripsi berhasil. Program menggunakan recipient publik di VM
untuk mengenkripsi; identity privat
untuk membuka backup disimpan di luar VM. File dump sementara dan ciphertext
berada di storage privat. Bucket yang digunakan sama dengan media, dengan
cakupan key backup terpisah; yang diupload adalah ciphertext. Credential Spaces
adalah izin mengakses bucket, berbeda dari identity dekripsi age.

Target retensi lokal/remote tujuh hari. Backup lokal tetap tersedia setelah
upload; keduanya punya pengelolaan retensi. Scope cleanup remote terbatas pada
objek backup yang terverifikasi milik program. Bukti expiry nyata tujuh hari
belum tersedia pada penutupan audit. Jika VM hilang, salinan bucket tetap dapat
diambil dengan akses bucket dan dibuka dengan identity privat yang sesuai.

Heartbeat success baru dikirim setelah local+remote ID run yang sama, verifikasi
dan retensi selesai. Backup sukses dengan ping gagal tetap berstatus backup
sukses; kegagalan notifikasi tercatat di journal. Healthchecks backup bukan
monitoring uptime web/CMS/API/CRM. Runbook: [backup terenkripsi](deployment/database-backup-offsite.md).

## Alur restore latihan

```mermaid
flowchart LR
    BUCKET["Ciphertext dari bucket"] --> MAC["Unduh ke Mac<br/>Cek checksum"]
    MAC --> KEY["Dekripsi di Mac<br/>Identity + passphrase"]
    KEY --> DB[("Database latihan<br/>Kosong dan terpisah")]
    DB --> CHECK["Validasi restore<br/>Bersihkan latihan"]
```

Ini jalur latihan yang sudah dicoba, bukan prosedur menimpa database production.
Latihan menggunakan PostgreSQL 18.4 di Mac untuk dump dari PostgreSQL 17;
verifikasi dasar tabel/ledger lulus. Restore PG17 serta validasi aplikasi/data
menyeluruh masih backlog. Instruksi rinci ada di
[runbook restore](deployment/database-backup-offsite.md#uji-restore-di-mac--prosedur-dan-bukti-operator).

## Alur maintenance storage

```mermaid
flowchart TD
    RELEASE["Sesudah stack berhasil"] --> LOCK["Lock maintenance<br/>Tunggu terbatas"]
    TIMER["Timer harian 03.15 WIB"] --> LOCK
    LOCK --> INVENTORY["Inventaris rilis<br/>+ metadata recovery"]
    INVENTORY --> SAFE{"Metadata dan journal aman?"}
    SAFE -->|Tidak| STOP["Berhenti tanpa cleanup<br/>Operator memeriksa"]
    SAFE -->|Ya| PLAN["Planner retensi<br/>KEEP / REMOVE / ARCHIVE"]
    PLAN --> MODE{"Apply diizinkan policy?"}
    MODE -->|Tidak / dry-run| READ["Tampilkan rencana saja"]
    MODE -->|Ya| APPLY["Hapus kandidat valid<br/>Arsipkan manifest lama"]
    APPLY --> CAP["Cek kapasitas akhir"]
```

Image aktif, artifact/predecessor dan snapshot recovery yang masih dirujuk
membentuk perlindungan gabungan. Karena itu `keep_previous=2` bukan batas tepat
dua image lama untuk seluruh VM. Volume PostgreSQL dan backup bukan target
cleanup release-storage. Build cache juga dibatasi pada fase build oleh helper;
itu berbeda dari penghapusan image rilis oleh planner.

Timer planner baru terbukti selesai pada 19 Desember 03:15 WIB. Kapasitas dan
jumlah image dalam [laporan](audit/closure-2026-12-19.md) adalah snapshot waktunya,
bukan angka ruang kosong saat ini. Baca [kebijakan dan dry-run](deployment/storage-lifecycle.md).

## Bacaan berikutnya

- [Alur rilis teknis dan bootstrap launcher](deployment/release-flow.md).
- [Indeks deployment](deployment/README.md) untuk runbook per komponen.
- [Laporan akhir](audit/closure-2026-12-19.md) untuk bukti yang diterima dan backlog.
- [README audit](audit/README.md) untuk kronologi lama; status bertanggal lama
  tidak otomatis menjadi keadaan runtime sekarang.
