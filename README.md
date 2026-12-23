# ETH Cargo

Monorepo website publik, CMS, API dan fondasi CRM. Mulai dari diagram di bawah,
lalu buka [peta deployment lengkap](docs/deployment-map.md) untuk mengikuti
satu perubahan dari PR sampai container di VM.

## Alur pengembangan dan rilis

```mermaid
flowchart LR
    DEV["Kode di dev"] --> PRS["PR + CI + review<br/>Merge oleh pengguna"]
    PRS --> STG["Staging<br/>Rilis dan uji fitur"]
    STG --> PRP["PR + CI + review<br/>Merge oleh pengguna"]
    PRP --> PROD["Main / production<br/>Rilis dan penerimaan"]
```

CI memeriksa kode di runner GitHub-hosted; deployment berjalan di runner VM.
Check yang terpicu mengikuti filter file setiap workflow. Pengguna menunggu
check terkait selesai, mereview seluruh diff dan melakukan merge; kewajiban
required checks di Settings GitHub belum diverifikasi. Push ke `dev` tidak
merilis VM. Merge ke `staging` atau `main` memicu rilis, termasuk perubahan
dokumentasi karena workflow release tidak memakai filter path.

## Alur aplikasi

```mermaid
flowchart TD
    USER["Pengunjung / editor"] --> CF["Cloudflare HTTPS"]
    CF --> TUNNEL["Named Tunnel / cloudflared di VM"]
    TUNNEL --> WEB["Web publik"]
    TUNNEL --> CMS["CMS"]
    TUNNEL --> CRM["CRM placeholder"]
    WEB --> API["API sesuai environment"]
    CMS --> API
    API --> DB[("PostgreSQL sesuai environment")]
    API --> MEDIA["Spaces / provider terkait"]
```

Diagram merangkum jalur utama konten/API; integrasi produk Ducking punya
[alur tersendiri](docs/ducking-product-flow.md). Staging dan production berada
pada VM yang sama dengan database dan konfigurasi terpisah. CRM belum
terhubung ke API/database untuk fitur bisnis.

| Bagian | Lokasi | Peran |
| --- | --- | --- |
| Web | [apps/web](apps/web/README.md) | Nuxt: landing page, artikel, glosarium dan kalkulator |
| CMS | [apps/cms](apps/cms/README.md) | Nuxt: editor dan pengaturan konten melalui API |
| API | [apps/api](apps/api/README.md) | NestJS + Prisma: aturan bisnis, database dan provider |
| CRM | [apps/crm](apps/crm/README.md) | Nuxt: fondasi dashboard dengan halaman Segera hadir |
| UI bersama | `packages/ui` | Nuxt Layer, komponen dan fondasi visual bersama |

## Mulai dari mana?

| Kebutuhan | Panduan |
| --- | --- |
| Belajar PR, CI, runner, launcher dan helper lewat diagram | [Peta deployment](docs/deployment-map.md) |
| Menjalankan aplikasi lokal | [Development](docs/development.md) — Node 24 dan pnpm dari packageManager root |
| Menyiapkan dan meninjau rilis | [Deployment](deploy/README.md) dan [alur rilis teknis](docs/deployment/release-flow.md) |
| Memahami rollback image dan konfigurasi | [Diagram recovery](docs/deployment-map.md#alur-kegagalan-dan-recovery) dan [kontrak](docs/deployment/configuration-recovery-plan.md) |
| Backup, enkripsi, bucket dan restore latihan | [Diagram backup](docs/deployment-map.md#alur-backup-database) dan [runbook](docs/deployment/database-backup-offsite.md) |
| Retensi image dan kapasitas VM | [Diagram maintenance](docs/deployment-map.md#alur-maintenance-storage) dan [runbook](docs/deployment/storage-lifecycle.md) |
| Aturan kerja agent | [AGENTS.md](AGENTS.md) |
| Mencari dokumen fitur lainnya | [Indeks dokumentasi](docs/README.md) |

## Status dan batas audit

**Scope audit deployment/backup yang disepakati sudah ditutup.** Bukti operator
terakhir pada **19 Desember 2026** menerima production `5dbfcc7…`, artifact
API/CMS/CRM staging `e92da23…`, health aplikasi/database, metadata recovery,
ledger migration, maintenance storage dan backup setelah rilis beserta
Healthchecks. [Laporan akhir](docs/audit/closure-2026-12-19.md) berisi SHA lengkap,
bukti, batas pemeriksaan dan backlog. Ini bukan pemantauan runtime terus-menerus.

| Status | Cakupan |
| --- | --- |
| Diterima dalam scope | CI web/API/CMS dan CRM yang tersedia, mekanisme rilis, jalur sukses recovery staging/production, backup lokal+remote terenkripsi dan Healthchecks backup, planner storage dan run terjadwal |
| Ditunda atas keputusan pengguna | Audit lanjutan akses VM/SSH serta aturan rilis GitHub, monitoring aplikasi dari luar VM, pembatasan RAM |
| Bukti belum lengkap | Rollback live, expiry backup nyata tujuh hari, restore PG17 beserta validasi aplikasi/data menyeluruh, kompatibilitas migration untuk setiap perubahan schema/data baru |

Development berikutnya tetap melalui dev → PR staging → PR main. Penutupan
ini bukan sertifikasi keamanan atau kelulusan seluruh fitur. Rincian scope ada
di [README audit](docs/audit/README.md); diagram menjelaskan mekanisme, sedangkan
bukti bertanggal menjelaskan apa yang benar-benar pernah diperiksa.

<details>
<summary>Riwayat keputusan dan pekerjaan 11–18 Desember 2026</summary>

Bagian berikut dipertahankan sebagai catatan pada waktunya. Status yang berlaku
untuk penutupan scope dicatat pada bagian di atas dan laporan akhir.

## Prioritas sekarang — keputusan 18 Desember 2026

Fokus pengembangan: pengguna menyelesaikan revisi atasan di dev dan mengujinya
di staging, lalu penerimaan production, penutupan bukti operasional dan laporan
akhir audit. Review seluruh diff PR staging → main tetap dilakukan karena
semua perubahan yang belum ada di main ikut dipromosikan. CI, pengujian revisi,
backup dan kesiapan migration/recovery tetap menjadi pemeriksaan rilis.

**Backlog setelah tahap ini:** audit lanjutan akses VM/SSH dan aturan rilis
GitHub, serta monitoring aplikasi dari luar VM. Keduanya dikeluarkan dari
scope aktif atas keputusan pengguna, bukan dinyatakan selesai. Healthchecks
backup existing tetap dipertahankan; monitoring gangguan akses aplikasi belum
dipasang. Tidak perlu menunggu dua backlog itu untuk menutup scope audit ini.
Rincian penerimaan, batas bukti dan tindak lanjut ada di
[README audit](docs/audit/README.md#scope-aktif-dan-backlog--keputusan-18-desember-2026).

## Pekerjaan sekarang — 15 Desember 2026

**Staging v2 lolos pemeriksaan dasar; backup production terenkripsi lokal dan bucket sudah aktif.**
Rancangan dan kontrak pekerjaan ada di
[rencana penyederhanaan deployment](docs/deployment-restructure-plan.md).
Kode dikerjakan agent pelaksana melalui prompt terpisah, lalu direview ulang
oleh pendamping. Pengguna kemudian meminta pendamping menyelesaikan commit
lokal karena agent pelaksana terkena limit. Commit `4ededa34…` tersedia di
GitHub/VM. Operator memasang launcher/sudoers pada 14 Desember 13:52:20 WIB;
izin sudo efektif lolos 14:02:45 WIB dan service runner aktif kembali
14:05:43 WIB. PR #86 merged pada 14:15:09 WIB menjadi `c78baaea…`;
langkah rilis staging dan maintenance sukses. Pada 14:31:50 WIB, pemeriksaan
dasar image/health/volume/network/migration/bundle/marker staging selesai.
Pengujian seluruh fitur dan audit keamanan bukan kesimpulan dari tahap ini.
Prompt siap salin ada di [handoff agent](docs/deployment-restructure-handoff.md).

Isi paket: kelompok folder yang jelas, satu helper utama rilis stack, satu
template Compose aplikasi untuk kedua environment, gabungan Compose tunnel
HTTP/2 dan CRM sebagai langkah rilis wajib. Kontrak volume/data, isolasi
environment, artifact, migration, health dan rollback tetap dipertahankan.
CI baru, aturan merge GitHub, topologi/nama network, retensi image dan optimasi
build dikerjakan sebagai paket terpisah; daftarnya tetap tercatat di rencana.

Urutan kerja:

1. Implementasi dan review ulang lokal selesai; dua temuan awal sudah diperbaiki.
2. Commit, pemasangan launcher/sudoers dan verifikasi izin selesai; service
   runner sudah aktif kembali. Catat kondisi awal sebelum promosi.
3. PR `dev` → `staging` sudah merged dan mekanismenya lolos. Pada 15 Desember,
   pengguna menyatakan akan mempromosikan staging → main, lalu melaporkan
   sejauh ini berjalan baik. Run dan identitas runtime production sesudahnya
   belum diverifikasi ulang pada tahap backup ini.
4. Paket [backup 6 jam/7 hari terenkripsi ke bucket](docs/deployment/database-backup-offsite.md)
   dari commit 3234961… sudah dipasang dan manual job ciphertext lokal lolos.
   Timer 6 jam aktif; journal 15 Desember 09:13 WIB mengonfirmasi tiga job
   otomatis sukses pukul 18/00/06 WIB, pemicu berikutnya 12 WIB.
   Identity terlindungi di Mac/Drive, password di Passwords. Credential job dan
   probe dummy sudah diterima; switch remote aktif 15 Desember 09:45 WIB.
   Backup nyata pertama lolos readback ukuran/hash/ownership dan pemeriksaan
   anonymous origin/CDN (403/403) pada 09:47:04 WIB. Job otomatis jadwal
   12 WIB sukses lokal/remote 12:10:24–25 WIB setelah dua retry lock;
   expiry nyata 7 hari masih menunggu bukti. Restore dasar ke Mac PG18.4
   selesai 10:26:45 WIB; pemeriksaan sesudahnya menunjukkan 21 tabel dan 16
   catatan migration. Uji aplikasi, kesetaraan seluruh data dan restore PG17
   tetap terpisah.

| Bagian | Rancangan | Kode | VM / bukti |
| --- | --- | --- | --- |
| Struktur deployment baru | Diterima pada lingkup review lokal dan mekanisme staging | Commit 4ededa34…; staging c78baaea… | Pemeriksaan dasar selesai 14 Desember 14:31:50 WIB; pengguna melaporkan promosi berjalan baik pada 15 Desember, runtime production sesudahnya belum diperiksa ulang |
| Backup lokal terenkripsi dan antrean | Instalasi/manual dan job terjadwal diterima | Commit 3234961… menggantikan job per jam ca986495… | Manual lolos hash/permission, journal tiga job 18/00/06 WIB sukses; retensi 7 hari nyata belum dibuktikan |
| Backup off-VM | Bucket sama, terenkripsi; retensi target 7 hari | Paket direview, 78 tes lulus; [bukti](docs/audit/backup-offsite-rereview-2026-12-14.md) | Remote aktif; backup pertama lolos readback/403 dan restore dasar ke Mac PG18.4; job remote jadwal 12 WIB sukses setelah retry lock; expiry nyata, aplikasi dan restore PG17 belum dibuktikan |

Kondisi yang belum diperiksa tetap terbuka. Kualitas deployment, keamanan dan
kesiapan pemulihan keseluruhan belum disimpulkan. Bukti bertanggal dan catatan
pemahaman tersimpan di [README audit](docs/audit/README.md); panduan mekanisme
existing di [peta deployment](docs/deployment-map.md). Checklist dan keberhasilan
tes lokal tidak sama dengan bukti pemasangan atau runtime terbaru.

Konteks dari pengguna, 11 Desember 2026:

- Pengguna memiliki akses VM dan dapat menjalankan perintah pemeriksaan.
- Provider kurs RMB sengaja hanya digunakan di production karena kuota API.
  Kurs staging kedaluwarsa tidak menjadi pekerjaan perbaikan sekarang.
- Satu fitur ada di staging, belum production, menunggu pembahasan Senin.
  Nama fitur dan SHA akan dicatat saat diperiksa bersama.
- Akses staging akan diperiksa pada tahap keamanan.

</details>
