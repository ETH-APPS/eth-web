# Panduan teknis deployment

**14 Desember 2026, 14:31:50 WIB:** pemeriksaan dasar mekanisme staging v2
selesai untuk SHA `c78baaea…`: workflow, image, health, mount volume,
network/port, 16 migration, bundle dan marker sukses cocok. Lihat
[bukti operator dan batas verifikasi](../audit/README.md). Ini belum promosi
production, audit keamanan menyeluruh atau aktivasi backup bucket. Review diff
staging → main sebelum keputusan promosi oleh pengguna.

- [Alur rilis, bootstrap v2, dan pemulihan](release-flow.md#bootstrap-v2-dan-pemulihan) — mulai di sini sebelum promosi workflow baru.
- [Rancangan paket pemulihan konfigurasi](configuration-recovery-plan.md) — snapshot runtime dan aturan secret/rollback per komponen; implementasi serta tes lokal dahulu, belum aktif di VM.
- [CMS/API production](cms-production.md) dan [CRM](crm.md) — panduan komponen dan bukti historis.
- [Backup PostgreSQL lokal](database-backup.md), [rencana backup](database-backup-plan.md), dan [lifecycle storage](storage-lifecycle.md) — dipasang terpisah dari rilis aplikasi.
- [Runbook backup terenkripsi 6 jam/7 hari](database-backup-offsite.md), [handoff](database-backup-offsite-handoff.md), dan [review ulang](../audit/backup-offsite-rereview-2026-12-14.md) — revisi kode/fixture diterima, 78 tes lulus; commit dan penerimaan VM/bucket terpisah.
- [Cutover Named Tunnel](direct-tunnel-cutover-plan.md) dan [arsip](history.md) — bukan instruksi deploy ulang.
- [Peta belajar](../deployment-map.md) dan [catatan audit](../audit/README.md) — bedakan rancangan, hasil fixture, dan bukti VM.
