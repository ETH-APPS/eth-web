# Prompt agent pelaksana: struktur deployment

Salin blok berikut ke agent pelaksana. Dokumen rencana adalah acuan teknis;
prompt ini bukan perintah memasang atau menjalankan rilis di VM.

```text
Implementasikan penyederhanaan struktur deployment pada repository:
/Users/_ngrhap/dev/wigatha/eth-cargo/eth-web

Baca AGENTS.md dan docs/README.md terlebih dahulu, lalu baca sampai selesai:
- README.md
- docs/deployment-restructure-plan.md (acuan scope, tree, kontrak dan transisi)
- docs/deployment-map.md
- deploy/README.md
- deploy/release-flow.md
- deploy/cms-production.md
- deploy/crm.md
- deploy/storage-lifecycle.md
- deploy/database-backup.md
- deploy/database-backup-plan.md
- deploy/direct-tunnel-cutover-plan.md
- docs/web-staging-plan.md
- Bagian relevan docs/audit/README.md dan docs/audit/ci-checks-2026-12-14.md
Jika suatu file sudah dipindahkan, cari penggantinya. Cocokkan dokumen dengan
implementasi; dokumen historis bukan bukti runtime terkini.

Pengguna ingin merapikan paket ini dahulu lalu belajar dari hasil final.
Agent pendamping menangani strategi/Markdown/review; kamu mengerjakan kode
dan tes lokal. Pertahankan materi belajar serta catatan audit milik pendamping.

Sebelum mengedit, catat branch/HEAD/upstream, staged/unstaged/untracked serta
worktree. Baseline terakhir dev HEAD ca986495bacf9709ac8afc24260f84301a9c8223;
periksa ulang, jangan reset checkout ke SHA itu. Banyak perubahan Markdown
lokal sudah ada. Simpan baseline agar perubahanmu dapat dibedakan.

Hasil yang diminta:
1. Terapkan tree tujuan pada docs/deployment-restructure-plan.md. Kelompokkan
   release/install/compose/ops/systemd/sudoers/tests dan panduan. Update semua
   referensi source, git show, self-check, test harness serta dokumentasi.
2. Satu helper utama deploy stack untuk API/migration/CMS, web dan CRM.
   Satukan logic berulang secara masuk akal. Modul internal boleh jika semua
   dependency root masuk fixed allowlist bundle exact SHA. Jangan hanya
   membuat wrapper yang masih bergantung pada lima helper duplikatif lama.
3. Satu template Compose aplikasi untuk staging/production, dengan service
   selection dan environment tervalidasi. Pertahankan project/service/network/
   volume/alias/path env/secret existing; jangan satukan project Docker atau
   membuat database memakai volume baru. Bandingkan resolved config fixture.
4. Gabungkan base dan override tunnel menjadi satu source Compose dengan
   konfigurasi efektif HTTP/2 yang sama; tunnel tetap di luar rilis aplikasi.
5. Workflow memanggil satu entry stack per environment, lalu maintenance.
   CRM wajib, provisioning kurang menjadi error jelas tanpa conditional skip.
6. Siapkan kompatibilitas rollout source lama dan baru: launcher/protocol/
   installer/sudoers sempit, enam entry legacy dan dua entry stack sesuai
   rencana, snapshot/rollback installer, serta urutan bootstrap sebelum
   workflow baru boleh dipromosikan. Tidak menjalankan prosedur tersebut.

Pertahankan gate source/artifact SHA dan image ID, tree/history promotion,
perbedaan build web production vs promosi API/CMS/CRM, prebackup production,
migration sebelum API swap, probe, rollback component, manifest/marker,
isolasi environment dan penanganan partial failure. Global lock tidak boleh
diambil ulang oleh helper pewaris atau maintenance. Waiting/retry/exit code
existing tetap terlihat dan terbatas. Tidak mengklaim atomic rollback stack,
zero downtime atau peningkatan performa tanpa bukti.

Kerjakan fase lokal pada rencana, gunakan tes fixture terisolasi yang relevan
dan laporkan bukti tiap fase. Jangan mengganti test substantive dengan test
nama file. Pertahankan skenario regresi existing dan uji legacy SHA/protocol,
bundle dependency, Compose parity, urutan/failure/rollback, antrean serta
installer gagal sebagian. Tidak ada data pelanggan, env runtime, provider
kurs nyata, bucket atau database project dalam tes.

BATAS:
- Kerja di dev; jangan stage, commit, push, merge, reset, stash atau amend.
- Jangan mengakses VM, menjalankan installer host, deploy, restart, migration
  nyata, restore nyata, cleanup VM atau start/enable/disable timer.
- Backup lokal sudah aktif di VM menurut bukti pengguna. Jangan menganggap
  belum dipasang hanya karena dokumen lama; jangan mengaktifkan ulang.
- Jangan mengubah nama/topologi network, policy retensi image/backup, ukuran
  image migration, vendor version, workflow CI baru atau aturan GitHub.
- Jangan mengubah apps/* atau fitur bisnis; tugas ini deployment saja.
- Komentar kode bahasa Inggris, singkat; dokumentasi pengguna bahasa Indonesia.
- Bila target satu template atau transisi bertentangan dengan keamanan data/
  identitas runtime, berikan benturan dan alternatif konkret; jangan mengubah
  project/volume/sudo scope sebagai jalan pintas. Lanjutkan bagian independen.

LAPORAN AKHIR:
1. Branch/HEAD/status sebelum-sesudah dan pekerjaan lokal lain yang dipertahankan.
2. Semua file dibuat/diubah/dipindah/dihapus beserta alasan, tree akhir dan
   pemetaan source baru ke path VM; tandai legacy/transisi jika masih ada.
3. Perilaku yang berubah dan yang dipertahankan, terutama partial failure,
   CRM wajib, artifact promotion dan kompatibilitas rilis lama.
4. Perintah tes yang benar-benar dijalankan, hasil, skipped dan batas bukti.
5. Prosedur pemasangan/rollback VM yang siap direview, TANPA menjalankannya;
   installer tidak boleh deploy atau menyalakan/mematikan timer otomatis.
6. Risiko dan hal belum terverifikasi, keputusan yang perlu review, serta
   pekerjaan backlog di luar scope. Jangan menyatakan audit keamanan selesai.
7. Tegaskan tidak ada stage/commit/push, perubahan VM atau upload bucket.
```
