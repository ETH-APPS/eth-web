# Review ulang revisi backup terenkripsi/off-VM

**14 Desember 2026, sekitar 16:30 WIB. Status: P1 ditutup pada lingkup kode
dan fixture lokal; siap penyiapan commit, belum pemasangan/aktivasi.**
Review terhadap dev, HEAD/ref lokal origin/dev
`4ededa34e6bf44a024ebc15a47e5f418f7e7bb3d`. Paket masih unstaged/untracked,
index kosong. Tidak ada perubahan kode oleh pendamping pada review ini;
hanya dokumentasi. Bukti [review pertama](backup-offsite-review-2026-12-14.md)
dipertahankan sebagai riwayat.

## Cakupan revisi yang diterima

- [offsite.py](../../deploy/ops/backup/offsite.py) memakai new_id/object_key
  yang sama untuk dummy dan backup: prefix serta pola age-v1 yang sama,
  tanpa subfolder probe khusus. Private PUT, authenticated GET ukuran/hash
  dan pemeriksaan anonim origin/CDN memakai exact key dummy yang diunggah.
- Receipt schema 2 mengikat key dummy, scope endpoint/region/prefix/pola,
  recipient dan konfigurasi credential. Schema 1, scope/key berubah,
  binding berubah dan waktu masa depan ditolak sebelum traffic backup remote.
- HMAC ownership mencakup kind, object key dan hash. Probe kind tidak dapat
  diubah menjadi backup yang sah hanya dengan mengganti label metadata.
  Retensi hanya menghapus kind backup yang tervalidasi.
- Cleanup --delete-probe memakai ID pola age-v1 dan record lokal per ID.
  ID/key/hash/kind probe dan HMAC harus sesuai; backup nyata dan objek asing
  ditolak. Record disimpan sebelum PUT agar kegagalan tetap dapat diinvestigasi;
  dihapus hanya sesudah DELETE sukses. Receipt pemeriksaan sebelumnya tetap
  terpisah dari record cleanup. Tidak menambah aktivasi otomatis.

Tidak ada penghambat baru ditemukan pada scope revisi yang diperiksa. Itu
bukan klaim seluruh implementasi sudah diaudit menyeluruh atau bucket privat.

## Verifikasi aktual pendamping

Perintah suite:

```bash
PYTHONDONTWRITEBYTECODE=1 RUN_BACKUP_INSTALL_INTEGRATION=1 \
  RUN_POSTGRES_BACKUP_INTEGRATION=1 \
  python3 -m unittest discover -s deploy/tests -v
```

**78 tes lulus, 0 skipped**, exit 0, 7.070 detik. Log pendamping
`/tmp/eth-offsite-rereview-tests.log`, terpisah dari log agent. Termasuk
crypto age identity disposable, fake Spaces, PostgreSQL 17 dummy dan installer
sandbox dengan stub systemd; tidak memakai key/data project atau bucket nyata.
`bash -n deploy/install/backup.sh`, whitespace staged/unstaged juga lulus.

Pendamping mengulang reproduksi P1 secara terpisah memakai fixture: anonim
subfolder probe lama=403, lokasi representatif backup=206. Hasil:

```text
probe_reason: ANONYMOUS_ACCESS_NOT_DENIED
receipt_created: false
same_uploaded_key_checked: true
job_reason: REMOTE_GATE_REQUIRED
remote_calls_after_gate_failure: 0
local_status: success
remote_status: failed
```

Skenario sukses/receipt schema lama/config berubah, invalidasi gate,
cleanup backup/foreign/kind/hash salah dan retensi yang menjaga probe juga
lulus suite. Hash installer tetap identik review pertama, dan launcher
untracked tetap SHA-256
`b9b6d632a1b463f7f2edc389cfb7e89141204cd16001b46612ba6d8cf9eda56a`.
Tidak menjalankan tes aplikasi/deployment lain yang tidak berubah.

## Identitas source dan tahap berikutnya

| Source | SHA-256 |
| --- | --- |
| deploy/ops/backup/offsite.py | c55846fcf20fdc3aadd1d30a73a656d0da76792fdb887cae18d2999f446ea70c |
| deploy/tests/test_database_backup_offsite.py | 220bc1d8bce1cbb410e1aff4029f1520db335ffa33f263039e25105d33d1d03c |
| deploy/install/backup.sh | 31830283b449e7525d3ad1f3c32d53162d407618d3ece377e28cbc319566d62f |

Siap menyusun commit paket dengan dependency lengkap. HEAD 4ededa34 bukan
SHA kandidat pemasangan backup baru. Setelah commit diterima, source diambil
ke VM dan perubahan operator dibahas terpisah: update local-only lebih dahulu,
penerimaan ciphertext lokal/jadwal, credential job, dummy privacy gate nyata,
baru keputusan aktivasi remote. Tidak perlu mempromosikan fitur staging ke main.

Belum terverifikasi: transport/SigV4 dan operasi Spaces nyata, izin key dan
policy/CDN/custom domain, systemd VM, performa/capacity, rotasi umur nyata,
backup production terenkripsi pertama serta restore. Dummy hanya membuktikan
objek/jalur pada saat pengujian; perubahan policy eksternal tidak terdeteksi
otomatis. Enkripsi tidak menggantikan kontrol akses. VM masih memakai job
lokal per jam, sedangkan age/recipient saja sudah dipersiapkan. Tidak ada
commit/push, instalasi, probe/upload bucket atau operasi VM pada review ini.
