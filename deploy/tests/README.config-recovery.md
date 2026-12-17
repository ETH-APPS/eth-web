# Verifikasi lokal configuration recovery

Lihat [kontrak pemulihan](../../docs/deployment/configuration-recovery-plan.md)
dan [alur rilis](../../docs/deployment/release-flow.md). Paket ini tidak memasang
atau mengaktifkan recovery di VM.

Dari root repository, dengan image lokal `node:24-slim` dan `python:3.12-slim`,
jalankan `bash deploy/tests/test-config-recovery.sh`. Skenario launcher dan
validasi paket berjalan di Linux dengan `--network none`, tanpa Docker socket
host. Docker/Git operasional diganti stub. Tes Compose terakhir menggunakan
daemon Unix lokal dengan project khusus run, image lokal, dan network `none`;
tes itu memeriksa nilai literal dari proses dan inspect sebelum cleanup. Ia
bukan simulasi database, traffic publik, atau penerimaan VM.

Kasus sukses staging dan production memeriksa marker, paket accepted, serta
retry setelah replay exact image ID. Bootstrap API/CMS dan CRM tidak mengisi
predecessor palsu; CMS hanya menulis manifest rilis di production. Jika image
API/CMS lama tidak lagi punya release tag, `previousImageTag` memakai SHA penuh
dari snapshot. Jalankan fixture retensi dengan
`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests -p test_storage_lifecycle.py -v`.
Kontrol tanpa metadata menunjukkan image lama masuk daftar kandidat hapus,
sedangkan metadata predecessor melindunginya tanpa manifest historis.

Recovery tetap default off. Sebelum aktivasi terpisah, operator perlu memeriksa
Python 3.9+ di `/usr/bin/python3`, perilaku resolved JSON pada versi Compose
terpasang, kecocokan model lama dengan runtime setiap komponen, ketersediaan
image lama, status rotasi credential, kapasitas dan penanganan berkas rahasia.
Tool storage VM juga harus diperbarui dan diverifikasi mendukung SHA penuh
di `previousImageTag` sebelum recovery diaktifkan. Pembaca lama hanya mencari
tag persis dan dapat kehilangan perlindungan predecessor tanpa tag. Merge
helper tidak otomatis memperbarui tool storage yang dipasang terpisah;
siapkan pembaruan tool serta dry-run retensi sebagai tahap operator tersendiri.
Paket disimpan privat di `/var/lib/eth-release/config-recovery/`; jangan
mengekspor paket atau log debug yang memuat resolved Compose. Journal swap yang
tertinggal memerlukan pemeriksaan operator, bukan retry atau replay otomatis.
Jangan mengubah credential eksternal atau mengembalikan database lewat recovery.
