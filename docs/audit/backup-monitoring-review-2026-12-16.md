# Review lokal monitoring backup — 16 Desember 2026

Kesimpulan **11:07:46 WIB (04:07:46 UTC)**: tidak ditemukan temuan yang
menghalangi penyiapan paket monitoring pada scope source/fixture yang diperiksa.
Review ini menerima implementasi lokal, bukan pemasangan atau aktivasi VM.
Branch `dev`, HEAD `0354cb7cc87928f552cb5f3e5e39d29eb95dfc15`;
perubahan monitoring masih working tree, sehingga HEAD tersebut bukan SHA
kandidat pemasangan yang memuat modul baru. Index kosong. Jangan memasang
dari HEAD ini sebelum paket monitoring masuk commit tersendiri dan ditinjau.

## Bukti source

| Bagian | Bukti dan hasil review |
| --- | --- |
| Success run aktual | `offsite.py`: RemoteBackup.run mengembalikan ID setelah upload/readback/ownership, retry dan retensi; EncryptedBackup.run mencocokkannya dengan ID current. scheduled_backup memakai return value, tidak membaca status historis sesudah mutex dilepas. |
| Failure / local-only / probe | Exception backup memanggil notify failure lalu di-raise kembali. Return None menjadi local-only dan tidak HTTP. CLI probe/delete-probe tidak melewati hook scheduled_backup. |
| Default off dan config | `healthchecks.py`: tanpa flag tidak membaca URL atau melakukan HTTP. Flag/config regular root:root 0600, nlink 1, ukuran dibatasi dan parent diperiksa; JSON duplicate key ditolak. URL hanya base HTTPS hc-ping.com UUID, bukan slug atau endpoint arbitrer. |
| Pengiriman | POST tanpa body; UUID/URL hanya stdin curl, bukan argv/env. TLS aktif, proxy/redirect tidak dipakai, stderr curl dibuang; ACK harus HTTP 200 dengan body OK, bukan OK (not found)/rate limited. |
| Batas waktu dan error | Dua attempt maksimum, 8 detik per attempt, jeda 1 detik untuk error sementara, deadline internal 18 detik. Unit 35 menit 20 detik. Notifikasi gagal dicatat dengan reason tetap dan tidak mengganti outcome/status backup. Tidak menambah file status. |
| Installer dan rollback | Modul ketiga ikut exact-SHA extraction, compile, snapshot, replace dan rollback. Manifest menerima tepat allowlist baru atau legacy, menolak extra file/duplicate key. Restore snapshot legacy menghapus modul baru. Config/flag/key/policy/data tidak ditulis ulang. Timer tetap disabled dan remote switch tetap menjadi guard pemasangan. |

Sumber diperiksa langsung: `git diff` untuk installer/offsite/unit/tes/runbook,
isi lengkap modul dan tes monitoring, serta helper validasi/lock di backup.py.
Kontrak dibandingkan dengan [handoff](../deployment/database-backup-monitoring-handoff.md)
dan [Pinging API Healthchecks](https://healthchecks.io/docs/http_api/).
Endpoint UUID /fail dan respons ACK/ignored sesuai dokumentasi provider.

## Verifikasi yang diulang pendamping

```bash
PYTHONDONTWRITEBYTECODE=1 RUN_BACKUP_INSTALL_INTEGRATION=1 \
  RUN_POSTGRES_BACKUP_INTEGRATION=1 \
  python3 -m unittest discover -s deploy/tests -p 'test_database_backup*.py' -v
```

**51 tes lulus, 0 skip, 5.677 detik, exit 0.** Log lokal:
`/tmp/eth-healthchecks-review-tests.log`. Termasuk PostgreSQL 17 sintetis,
age dengan key disposable, fake Spaces, transport Healthchecks fixture,
keberhasilan/gagal backup, default off, redaksi dan retry, serta installer
di container tanpa jaringan dengan stub systemd. Docker memakai context
lokal `orbstack`; tidak memakai VM/customer data. Akses socket dibatasi
sandbox, sehingga eksekusi integrasi lokal memakai izin di luar sandbox.

`bash -n deploy/install/backup.sh`, parsing sintaks Python untuk source/tes
baru, `git diff --check` dan whitespace file baru juga lulus. Pemeriksaan
tidak mengubah source implementasi, menjalankan ping nyata, membaca config
runtime atau mengaktifkan service/timer. Pendamping menambahkan laporan ini
dan checkpoint review pada dokumentasi audit/runbook.

## Identitas source working tree yang direview

SHA-256, bukan commit/artifact SHA:

| File | SHA-256 |
| --- | --- |
| `deploy/ops/backup/backup.py` | `ee7be2d96e05190684072f6077447e6e1635cec3186574e19a3fb63ff4e06f37` |
| `deploy/ops/backup/offsite.py` | `9f3cd0f08b5db036675ba4143eefb0e92c2f29b517fe940645b60bf59469568e` |
| `deploy/ops/backup/healthchecks.py` | `ded852d656ae76228658a4bada21d27b256fff7fc9fd7c3006c1ca4d0b87c5c9` |
| `deploy/install/backup.sh` | `53f4959c6df88aa24bc29fa78c38a3a8040f1ef2b4a426545b9c0710d65df7f2` |
| `deploy/systemd/eth-postgres-backup.service` | `c146106faeebeee14a49d78424f082d726a0608fa8c101ba66fa9c380163e1cc` |
| `deploy/systemd/eth-postgres-backup.timer` | `60c66534c5675618fa5b7bbe4ebdf02399eab6bb1291dd310341fe92ccdd4f3b` |

## Langkah berikut dan batas bukti

1. Siapkan commit paket monitoring dengan staging file/hunk eksplisit;
   jangan ikutkan CAPTCHA, launcher legacy, atau seluruh riwayat audit yang
   masih lokal. Verifikasi modul baru tersedia sebagai blob exact commit.
2. Setelah paket tersedia di GitHub, operator memeriksa keadaan terbaru VM,
   menerima update program/unit dan rollback snapshot, lalu mengembalikan
   backup lokal+remote aktif. Detail stop/disable/switch memakai sesi operator
   tersendiri; review ini tidak mengizinkan menjalankan rangkaian VM sekarang.
3. Flag monitoring dibuat terpisah setelah penerimaan. Heartbeat pertama harus
   berasal dari backup nyata lokal+remote sukses. Cocokkan journal dan event
   dashboard tanpa menampilkan URL. Jangan mengirim synthetic success ke Check
   production untuk menyamarkan integrasi yang belum ada.
4. Rancang uji failure/missing-ping dan notifikasi sebenarnya secara terpisah,
   dengan Check uji bila perlu, tanpa merusak backup production. Email Test!
   yang diterima baru membuktikan kanal email, belum seluruh rantai alarm.

TLS/provider Healthchecks nyata, URL/root permission VM terbaru, perilaku unit
systemd VM, heartbeat terjadwal dan alert gagal/terlewat belum diverifikasi.
Retensi nyata setelah 7 hari dan pemulihan PG17/aplikasi juga tetap terbuka.
Review source/fixture ini tidak menyatakan audit keamanan selesai.
