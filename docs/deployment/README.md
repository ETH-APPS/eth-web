# Panduan teknis deployment

**Checkpoint 19 Desember 2026:** scope audit yang disepakati sudah ditutup.
Production `5dbfcc7…` healthy, artifact API/CMS/CRM cocok dengan staging,
metadata recovery accepted dan ledger migration sesuai. Timer storage baru
selesai sukses; backup setelah rilis sukses lokal/remote dan Healthchecks ACK.
Lihat [laporan akhir dan backlog](../audit/closure-2026-12-19.md),
[kontrak recovery](configuration-recovery-plan.md) dan [status storage](storage-lifecycle.md).
Checkpoint bertanggal di bawah dipertahankan sebagai riwayat.

**29 Desember 2026, 08:53 WIB:** mitigasi QUIC pada Named Tunnel telah diterima
operator; konektor utama memiliki empat koneksi dan enam health HTTPS 200.
Log semalam tetap mencatat empat reconnect terpisah. Transport source juga
diselaraskan ke QUIC; merge aplikasi tidak memasang template tunnel.
Lihat [runbook transport dan rollback](tunnel-transport.md).

## Pilih alur yang ingin dipelajari

| Alur visual | Detail operasional |
| --- | --- |
| [PR dan CI](../deployment-map.md#ikuti-satu-perubahan-ke-staging) | [Workflow ke runner VM](../deployment-map.md#siapa-menjalankan-apa) |
| [Promosi artifact](../deployment-map.md#saat-kandidat-masuk-production-bedakan-tiga-identitas) | [Alur rilis teknis](release-flow.md) |
| [Kegagalan dan recovery](../deployment-map.md#alur-kegagalan-dan-recovery) | [Kontrak konfigurasi](configuration-recovery-plan.md) |
| Nama container | [Tabel nama dan transisi staging → production](container-names.md) |
| Koneksi tunnel dan error 1033 | [Transport QUIC, diagnosis, dan kontrak rollback](tunnel-transport.md) |
| [Backup](../deployment-map.md#alur-backup-database) dan [restore latihan](../deployment-map.md#alur-restore-latihan) | [Runbook backup](database-backup-offsite.md) |
| [Maintenance storage](../deployment-map.md#alur-maintenance-storage) | [Policy, dry-run dan penerimaan](storage-lifecycle.md) |
| Profil CMS dan upload avatar | [Persiapan env staging sebelum merge](cms-production.md#persiapan-env-avatar-sebelum-merge-staging) |

## Runbook dan bukti bertanggal

**15 Desember 2026, 09:47:04 WIB:** backup production terenkripsi lokal dan
Spaces aktif. Satu backup nyata lolos readback/hash/ownership serta anonymous
origin/CDN 403/403. Restore dasar ke Mac PG18.4 kemudian selesai 10:26:45 WIB;
metadata berikutnya menunjukkan 21 tabel dan 16 catatan migration. Journal
berikutnya membuktikan job remote jadwal 12 WIB sukses 12:10:25 WIB setelah
dua retry lock. Expiry 7 hari nyata, aplikasi dan restore PG17 masih
perlu dibuktikan. Lihat [runbook dan bukti operator](database-backup-offsite.md).

**14 Desember 2026, 14:31:50 WIB:** pemeriksaan dasar mekanisme staging v2
selesai untuk SHA `c78baaea…`: workflow, image, health, mount volume,
network/port, 16 migration, bundle dan marker sukses cocok. Lihat
[bukti operator dan batas verifikasi](../audit/README.md). Checkpoint staging
ini mendahului aktivasi backup bucket di atas. Pengguna kemudian melaporkan
promosi berjalan baik pada 15 Desember; runtime production sesudahnya belum
diperiksa ulang pada tahap backup ini. Audit keamanan menyeluruh tetap terpisah.

- [Alur rilis, bootstrap v2, dan pemulihan](release-flow.md#bootstrap-v2-dan-pemulihan) — mulai di sini sebelum promosi workflow baru.
- [Paket pemulihan konfigurasi](configuration-recovery-plan.md) — snapshot runtime dan aturan secret/rollback per komponen; jalur sukses staging/production diterima, rollback live belum diuji.
- [CMS/API production](cms-production.md) dan [CRM](crm.md) — panduan komponen dan bukti historis.
- [Backup PostgreSQL lokal](database-backup.md), [rencana backup](database-backup-plan.md), dan [lifecycle storage](storage-lifecycle.md) — dipasang terpisah dari rilis aplikasi.
- [Runbook backup terenkripsi 6 jam/7 hari](database-backup-offsite.md), [handoff](database-backup-offsite-handoff.md), dan [review ulang](../audit/backup-offsite-rereview-2026-12-14.md) — 78 tes lulus; remote aktif, backup nyata pertama terverifikasi dan restore dasar ke Mac PG18.4 lolos. Pemulihan PG17/aplikasi masih terbuka.
- [Cutover Named Tunnel](direct-tunnel-cutover-plan.md) dan [arsip](history.md) — bukan instruksi deploy ulang.
- [Peta belajar](../deployment-map.md) dan [catatan audit](../audit/README.md) — bedakan rancangan, hasil fixture, dan bukti VM.
