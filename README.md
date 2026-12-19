# ETH Cargo

Repository website publik, CMS, API, dan fondasi CRM. Panduan teknis lengkap ada
di [peta dokumentasi](docs/README.md).

## Status audit — 19 Desember 2026

**Scope audit deployment/backup yang disepakati sudah ditutup.** Production
`5dbfcc7…` diterima pada pemeriksaan dasar: aplikasi/database healthy, artifact
API/CMS/CRM cocok dengan staging, metadata recovery accepted dan ledger migration
sesuai. Maintenance storage terjadwal serta backup lokal/remote dan Healthchecks
setelah rilis juga sukses. [Laporan akhir dan bukti](docs/audit/closure-2026-12-19.md)
menjelaskan batas verifikasi dan backlog untuk pekerjaan/PR berikutnya.

Audit akses/aturan rilis dan monitoring aplikasi eksternal tetap ditunda;
penutupan ini bukan sertifikasi keamanan menyeluruh. Development dapat
dilanjutkan melalui review dan penerimaan rilis biasa. Bagian bertanggal
18/15 Desember di bawah dipertahankan sebagai riwayat keputusan dan pekerjaan.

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

## Peta sederhana

Bayangkan sebuah kantor: web adalah loket pengunjung, CMS meja editor, API
petugas yang memeriksa dan memproses permintaan, database lemari arsip, dan
object storage gudang gambar. CRM disiapkan sebagai ruang kerja operasional;
saat ini masih fondasi placeholder.

```text
Pengunjung → Cloudflare/Tunnel → web atau CMS → API → PostgreSQL
                                             └──→ storage / provider
                              → CRM (placeholder)
```

Ini peta dari source/dokumentasi; identitas image dan konfigurasi aktif perlu
dicocokkan dengan VM.

| Bagian | Lokasi | Teknologi / fungsi |
| --- | --- | --- |
| Web | `apps/web` | Nuxt; halaman publik, artikel, kalkulator |
| CMS | `apps/cms` | Nuxt; pengelolaan konten melalui API |
| API | `apps/api` | NestJS + Prisma; aturan bisnis, PostgreSQL, provider |
| CRM | `apps/crm` | Nuxt; fondasi dashboard |
| UI bersama | `packages/ui` | Komponen dan fondasi visual bersama |

## Development dan rilis

Workspace memakai pnpm `12.14.0` dan Turborepo. Ikuti
[panduan development](docs/development.md) untuk konfigurasi database,
environment, instalasi, dan menjalankan aplikasi.

```text
dev → PR dan review pengguna → staging → PR dan review pengguna → main
```

Push ke `dev` tidak merilis VM. Push ke branch rilis memicu workflow deployment.
CMS/API production dirancang memakai artifact staging, sedangkan web production
dibangun dari source main. Source yang sama belum membuktikan image runtime
sama. Detail ada di [alur rilis](docs/deployment/release-flow.md).

## Bacaan berikutnya

- [Rencana penyederhanaan deployment dan daftar revisi](docs/deployment-restructure-plan.md)
- [Inventaris repository, CI/CD dan VM — 13 Desember 2026](docs/audit/inventory-2026-12-13.md)
- [Peta deployment dari PR ke container](docs/deployment-map.md)
- [Audit bertahap dan catatan belajar](docs/audit/README.md)
- [Indeks dokumentasi dan fitur](docs/README.md)
- [Deployment dan catatan operasional](deploy/README.md)
- [Aturan repository](AGENTS.md)

Dokumen menyimpan bukti bertanggal. Checklist lama dan workflow hijau belum
menjamin keadaan VM sekarang; kesimpulan audit perlu sumber dan waktu.
