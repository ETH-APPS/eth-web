# Review kandidat backup terenkripsi/off-VM

**Pembaruan:** temuan P1 ditutup pada review ulang kode/fixture sekitar
16:30 WIB; lihat [bukti review ulang](backup-offsite-rereview-2026-12-14.md).
Isi review pertama di bawah dipertahankan, bukan status kandidat terkini.

**14 Desember 2026, sekitar 16:18 WIB. Status: perlu revisi sebelum pemasangan.**
Branch dev, HEAD `4ededa34e6bf44a024ebc15a47e5f418f7e7bb3d`; paket masih
unstaged/untracked. Review source/harness/runbook dan laporan agent. Tidak
melakukan stage, commit, push, akses VM/bucket atau membaca kunci/credential
pengguna. Pendamping hanya mengubah Markdown review.

## P1 — receipt probe tidak mewakili lokasi objek backup

[offsite.py](../../deploy/ops/backup/offsite.py:34) menetapkan probe pada
`backups/postgres/production/probe/probe-<id>.age`. Sementara
[object_key](../../deploy/ops/backup/offsite.py:381) meletakkan backup pada
`backups/postgres/production/age-v1-<timestamp>-<id>.age`. Pemeriksaan akses
anonim di [probe](../../deploy/ops/backup/offsite.py:582) hanya menyasar objek
di subfolder probe. Receipt lalu dipakai untuk mengizinkan upload database
pada lokasi yang berbeda, tanpa pembuktian dummy di lokasi/nama yang mewakilinya.

Aturan akses dapat berbeda untuk objek/path yang berbeda. Private PUT ACL
adalah kontrol yang diperlukan, tetapi receipt dari subfolder lain saja belum
membuktikan akses efektif pada objek backup. DigitalOcean mendukung
[bucket policy dengan aturan objek](https://docs.digitalocean.com/products/spaces/how-to/configure-bucket-policies/)
serta [ACL private/public-read](https://docs.digitalocean.com/products/spaces/reference/s3-compatibility/).
Kondisi bucket pengguna belum diperiksa; tidak menyatakan bahwa ia publik.

**Reproduksi lokal independen:** gunakan Fixture/FakeSpaces bawaan test baru.
Ganti hanya respons anonim fixture: key pada PROBES mengembalikan 403, key
lain 206; operasi authenticated tetap memakai fake yang sama. Jalankan gate,
enable fixture, lalu job synthetic. Hasil:

```text
probe_receipt_created: True
job_remote_outcome: success
anonymous_paths_checked_by_job: 2
all_anonymous_checks_on_probe_subprefix: True
dummy_backup_object_anonymous_http: 206
```

Tidak ada data/database/credential nyata atau network bucket dalam reproduksi.
Ini membuktikan gap cakupan gate, bukan insiden paparan data. Ciphertext tetap
terenkripsi, tetapi tujuan pengguna juga membatasi siapa yang dapat mengambil
file. Jangan memakai enkripsi sebagai pengganti penerimaan akses privat.

**Tanggung jawab desain:** subfolder probe juga tertulis pada handoff awal
pendamping. Temuan ini mengoreksi kontrak desain tersebut bersama implementasi,
bukan semata ketidakpatuhan agent pelaksana.

## Revisi yang diminta untuk agent pelaksana

Baca AGENTS, docs/README, handoff backup dan review ini. Pertahankan seluruh
diff lokal/worktree, termasuk launcher untracked dan Markdown pendamping.
Kerjakan revisi kode/fixture/runbook lokal saja; jangan commit/push/VM/bucket.

1. Probe hanya memakai data dummy terenkripsi, tetapi objeknya harus berada
   pada direktori dan pola object key yang mewakili backup sebenarnya, memakai
   builder lokasi yang sama. Jangan memakai pengecualian folder/nama probe
   yang dapat mendapat aturan akses berbeda sebagai satu-satunya gate.
   Tetap bedakan jenis probe lewat metadata ownership yang tervalidasi dan
   state lokal, sehingga rotasi backup tidak menyamaratakan atau menghapusnya.
2. Receipt terikat pada lokasi/pola target yang diuji dan konfigurasi relevant.
   Receipt schema/desain lama ditolak, tidak diam-diam diwarisi sesudah perubahan.
   Pemeriksaan dummy harus lengkap sebelum upload database pertama diizinkan.
   Jangan membuat probe dengan database nyata atau menunggu setelah dump
   production diunggah untuk menemukan bahwa target dapat diakses publik.
3. Perbarui cleanup operator probe agar memvalidasi exact object ID/key,
   ownership dan kind probe. Jangan memperluas menjadi delete arbitrer atau
   menghapus backup sungguhan lewat entry delete-probe. Pertahankan batas
   prefix, no public-read, authenticated readback/hash dan kegagalan terlihat.
4. Tambahkan regresi yang memisahkan izin subfolder lama dari target backup:
   subfolder lama private, target backup public harus gagal saat probe dan
   tidak menerbitkan receipt/izin remote. Tambahkan sukses lokasi representatif,
   receipt lama ditolak, invalidasi config, dan cleanup yang menolak backup
   nyata/foreign object. Authenticated fake berbeda dari anonymous fake.
5. Selaraskan runbook/handoff dengan batas bukti: dummy di target representatif
   tidak menjamin seluruh policy/objek/custom domain/masa depan; review pengelola
   dan larangan aktivasi saat akses tidak terbukti tetap berlaku. Jangan klaim
   prefix sendirian adalah pembatas keamanan atau perubahan policy terdeteksi
   otomatis bila implementasi tidak melakukannya.

Kirim daftar file/alasan, tes aktual, perubahan schema/CLI/receipt/cleanup dan
batas verifikasi. Review ulang sebelum menyiapkan commit atau memasang paket.

## Verifikasi pendamping

- `PYTHONDONTWRITEBYTECODE=1 RUN_BACKUP_INSTALL_INTEGRATION=1
  RUN_POSTGRES_BACKUP_INTEGRATION=1 python3 -m unittest discover -s deploy/tests -v`:
  **73 tes lulus, 0 skipped**, exit 0, 9.684 detik. Termasuk fixture crypto
  disposable, PostgreSQL 17 dummy dan installer stub. Log lokal
  `/tmp/eth-offsite-review-tests.log`. Ini terpisah dari log tes agent.
- `bash -n deploy/install/backup.sh`, `git diff --check` dan
  `git diff --cached --check` lulus. Index kosong dan source aplikasi tidak
  disentuh oleh review. Tes bawaan lulus tidak menutup temuan di atas.
- Reproduksi scope probe tambahan di atas berhasil menunjukkan false acceptance.
- Mencoba pemeriksaan systemctl asli pada image Ubuntu tidak dapat dilakukan
  karena image itu tidak tersedia lokal; image fixture Python tidak menyediakan
  systemctl. Tidak mengunduh image baru. Systemd nyata tetap belum diverifikasi
  pada review ini; tidak mengubah hasil fixture menjadi bukti VM.

Source reviewed saat ini: offsite.py SHA-256
`a56aebd1557961bde0fa2d015634ae808a3bdf11fcc2970a5ea952acafde1f21`, installer
`31830283b449e7525d3ad1f3c32d53162d407618d3ece377e28cbc319566d62f`.
Validasi transport/SigV4/provider sungguhan, privasi bucket, performa produksi,
restore production dan instalasi nyata masih terpisah. Backup VM saat ini tetap
paket lokal per jam; recipient/age sudah disiapkan, job baru belum dipasang.
