# Panduan teknis deployment

**Checkpoint 18 Desember 2026:** recovery aktif dan jalur sukses staging
diterima; promosi serta penerimaan helper recovery production masih terpisah.
Planner storage baru sudah dipasang dan cleanup manual diterima; hasil timer
versi baru belum tersedia. Lihat [kontrak recovery](configuration-recovery-plan.md),
[status storage](storage-lifecycle.md) dan [scope audit saat ini](../audit/README.md#scope-aktif-dan-backlog--keputusan-18-desember-2026).
Checkpoint bertanggal di bawah dipertahankan sebagai riwayat.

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
- [Paket pemulihan konfigurasi](configuration-recovery-plan.md) — snapshot runtime dan aturan secret/rollback per komponen; aktif dan jalur sukses staging diterima, rollback live belum diuji.
- [CMS/API production](cms-production.md) dan [CRM](crm.md) — panduan komponen dan bukti historis.
- [Backup PostgreSQL lokal](database-backup.md), [rencana backup](database-backup-plan.md), dan [lifecycle storage](storage-lifecycle.md) — dipasang terpisah dari rilis aplikasi.
- [Runbook backup terenkripsi 6 jam/7 hari](database-backup-offsite.md), [handoff](database-backup-offsite-handoff.md), dan [review ulang](../audit/backup-offsite-rereview-2026-12-14.md) — 78 tes lulus; remote aktif, backup nyata pertama terverifikasi dan restore dasar ke Mac PG18.4 lolos. Pemulihan PG17/aplikasi masih terbuka.
- [Cutover Named Tunnel](direct-tunnel-cutover-plan.md) dan [arsip](history.md) — bukan instruksi deploy ulang.
- [Peta belajar](../deployment-map.md) dan [catatan audit](../audit/README.md) — bedakan rancangan, hasil fixture, dan bukti VM.
