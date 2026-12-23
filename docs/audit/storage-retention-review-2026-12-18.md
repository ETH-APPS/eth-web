# Audit retensi storage — 18 Desember 2026

## Bukti timer baru — 19 Desember 03:15 WIB

Lampiran journal dari operator untuk 18 Desember 20:10–20:45 UTC dibaca
pendamping. Cuplikan menunjukkan KEEP untuk container aktif, predecessor dan
paket configuration recovery, lalu kandidat images=4/worktrees=0/manifests=2.
Empat image dengan tag `1aa9edf01e54` tercatat DELETED: API migration, CMS,
API dan web staging. Dua manifest tercatat sebagai kandidat ARCHIVE; tujuan
arsip per file tidak dikonfirmasi ulang dari filesystem pada penutupan ini.

Service selesai sukses pada **19 Desember 03:15:26 WIB**, dengan pemeriksaan
kapasitas **52.44 GiB dan 5.264.604 inode bebas**. Ini membuktikan run terjadwal
planner baru selesai; tidak memicu cleanup tambahan saat membaca journal.
Image aktif dan PostgreSQL tetap healthy pada output container berikutnya
19 Desember 13:06:29 WIB. [Laporan akhir](closure-2026-12-19.md) mencatat
identitas production terbaru, backup sesudah rilis dan batas penerimaan.
Checkpoint instalasi/manual di bawah dipertahankan sebagai riwayat.

## Penerimaan planner baru di VM — 18 Desember 11:01:43 WIB

Revisi tiga file dikomit sebagai df8cf516c6e8059542c0edab9c6b076251c62eac;
operator melaporkan push/merge staging dan run sukses. Sebelum pemasangan,
tool VM masih hash 625db2d1…, policy enabled=true, timer enabled/waiting,
service inactive. Operator menyimpan policy asli di
`/root/eth-storage-policy-before.64imxs9g/storage-policy.json`, mengubah
enabled=false, menyiapkan candidate/previous pada
`/root/eth-storage-retention.cqjjq57d/`, memverifikasi checksum/sintaks,
lalu menghentikan timer (tetap unit enabled). File aktif diganti atomik
di bawah global lock, root:root 0644, hash baru
17d38f23a52f1bcfc729356a838ab786a7030a4bf99c54dc8562b3605a8266a7.
Tidak menjalankan cleanup pada langkah pemasangan.

Lampiran operator dry-run `2026-12-18T04:01:43+00:00` mengonfirmasi
mode DRY-RUN, keep_previous=2/min_age_hours=24, **DRY_RUN_EXIT=0**,
ruang 49.71 GiB dan inode bebas 5174255 sebelum/sesudah. Kandidat:
**20 image, 12 worktree, 4 manifest untuk arsip**. Ini rencana saja;
belum ada penghapusan atau arsip baru berdasarkan output ini.

Inventaris staging kini artifact/source 6bbebe4aa731… (sesudah merge planner),
production tetap artifact d6faa6192a90 dan web b9f6d8a2b2f2 menurut alasan
container/branch/manifest. Image aktif serta migration keduanya KEEP.
Paket recovery current accepted dan baseline snapshot fcdb3b57688d juga
KEEP untuk CMS/API/migration, web dan CRM. Tidak ada STOP/NOTICE kegagalan
metadata atau journal incomplete. Source worktree kandidat semuanya di root
managed dan dinilai expired/clean; manifest kandidat hanya diarsipkan untuk
audit. Backup/DB/volume/container bukan target cleanup ini.

Persetujuan cleanup belum diberikan: pengguna sebelumnya meminta jangan
menghapus apa pun dulu. Berikutnya minta persetujuan untuk rencana konkret
20 image/12 worktree/4 arsip, lalu gunakan dry-run ulang jika state berubah
sebelum apply. Policy tetap false dan timer tetap dihentikan sampai tahap
penerimaan berikutnya. Kapasitas yang pulih tidak diprediksi dari jumlah image
karena layer dapat berbagi.

## Cleanup manual setelah persetujuan operator

Pengguna mengotorisasi cleanup manual sesuai daftar dry-run, dengan batas
tidak menyentuh DB/backup/image yang masih dipakai. Wrapper operator memverifikasi
checksum tool 17d38f23…, policy enabled=false, mengambil maintenance locks dan
mencocokkan fingerprint kandidat yang disetujui
`c3f9853f5574cf050dd3b6b7484148b3da5a322fcd047ac47fae3597b8419729`.
Fingerprint mengikat kelompok tag image, path worktree dan nama manifest;
planner/apply tetap memeriksa ulang inventaris/referensi container di bawah lock.

Output operator: `APPROVED_PLAN_MATCH | images=20 worktrees=12 manifests=4`,
20 baris DELETED image, 12 DELETED worktree, 4 ARCHIVED manifest, dan
`MANUAL_CLEANUP_COMPLETE — policy tetap dry-run.` Tidak ada kegagalan pada
output. Timestamp eksekusi tidak tersedia. Hasil mengikuti daftar review;
tool tidak memanggil operasi DB/backup/volume/container prune. Pemeriksaan
health/capacity dan dry-run pasca-cleanup belum tersedia pada checkpoint ini.
Policy masih false dan timer storage masih dihentikan berdasarkan langkah
sebelumnya; aktivasi otomatis belum dilakukan lagi.

Pemeriksaan operator `2026-12-18T04:05:44+00:00` (11:05:44 WIB): df -h
98G total/37G used/57G avail (39%); Docker melaporkan 48 image (20.7GB),
12 container (11 aktif), 2 volume (keduanya aktif), cache 6.483GB.
Semua aplikasi dan kedua PostgreSQL healthy. Staging masih tag 6bbebe4aa731,
production artifact d6faa6192a90/web b9f6d8a2b2f2; waktu hidup tidak menunjukkan
recreate akibat cleanup. Tunnel Up 2 weeks. Ini bukti status/tag dan kapasitas,
bukan tes isi database/backup atau fungsi aplikasi menyeluruh. Label reclaimable
18.72GB pada image bukan persetujuan untuk menghapus image rollback yang
dipertahankan. Dry-run pasca-cleanup masih perlu diterima sebelum otomatisasi.

Dry-run pasca-cleanup `2026-12-18T04:06:17+00:00` (11:06:17 WIB) lulus:
mode DRY-RUN, **images=0 worktrees=0 manifests=0**, **DRY_RUN_EXIT=0**,
free **56.82 GiB**, inode bebas **5434219**. Kenaikan free terhadap sebelum
cleanup 49.71 GiB sekitar 7.11 GiB pada snapshot tersebut. Semua active/
recovery/predecessor yang dilaporkan tetap KEEP. Penerimaan manual dan
idempotensi planner VM selesai pada scope ini; berikutnya pemulihan policy
enabled=true dan timer existing dilakukan operator per langkah, belum ada
hasil aktivasi ulang pada checkpoint ini.

Operator kemudian melaporkan `STORAGE_POLICY_ENABLED — policy asli dipulihkan.`
Script mencocokkan policy dry-run dengan backup asli (hanya enabled yang
berbeda), memulihkan byte policy asli secara atomik di bawah global lock,
dan memastikan hasil identik. Timer kemudian di-start; output menunjukkan
enabled, active/waiting, next **2026-12-18 20:15:00 UTC** = **19 Desember
03:15 WIB**. Pemasangan planner dan penerimaan cleanup manual selesai pada
scope ini. Run timer dengan versi planner baru masih menunggu bukti journal
setelah jadwal tersebut; jangan menganggap next-elapse membuktikan eksekusi.
Tidak mengubah retensi backup atau memperkecil image migration pada tahap ini.

Status: pemeriksaan source, bukti VM yang sudah diberikan operator, dan
simulasi planner dengan metadata sintetis. Tidak menjalankan cleanup, apply,
prune, deployment, atau mengubah policy/kode. Tidak mengakses VM langsung.
Pengguna meminta penyebab image lama menumpuk dan rekomendasi sebelum revisi.

## Bukti dan batas pengukuran

Source diperiksa pada dev `74fc1329e2b5b4915a6db3a52406c7dac069e4e4`.
Checksum [lifecycle.py](../../deploy/ops/storage/lifecycle.py)
`625db2d13186adde945fc8bd6c190081690083483eba2a4a40e5869e8f6caaec`
cocok dengan pembaca storage yang sebelumnya dipasang/diverifikasi operator.
Default policy repository enabled=false; itu tidak membuktikan policy VM
nonaktif. Nilai keep_previous=2/min_age_hours=24 terlihat pada dry-run VM.

| Bukti operator | Hasil | Batas |
| --- | --- | --- |
| Dry-run 18 Desember 09:49:11 WIB | 62 baris KEEP, kandidat image/worktree/manifest semuanya 0; free 19.99 GiB | Snapshot sebelum rerun rilis staging terakhir, bukan inventaris baru |
| Docker system df sebelum cache dibersihkan | Image 25.56 GB; build cache 44.55 GB, reclaimable cache 9.21 GB | Layer dapat berbagi; jangan menjumlahkan angka sebagai potensi ruang bebas |
| Sesudah prune cache, 09:58:37 WIB | Free 57.53 GiB; cache 0B; 62 image, 12 container, 2 volume | Cleanup ini dilakukan operator pada tahap sebelumnya, bukan audit ini |
| Penerimaan staging berikutnya | Rerun berhasil; API/CMS/web/CRM fcdb3b5… healthy | Build/release bisa mengubah lagi jumlah/ukuran image/cache |

Analisis 62 baris KEEP: **49** memiliki alasan `retained CRM manifest source`,
termasuk **40 image non-CRM**. Sebanyak **16** baris hanya memiliki alasan
perlindungan CRM (source/image). Alasan lain mencakup image history (28),
container/sibling artifact (15), predecessor production (15), dan unmanaged
(5). Hitungan alasan saling tumpang tindih; bukan jumlah image tambahan dan
bukan estimasi byte yang aman dihapus. Butuh manifest/ukuran image VM terkini
untuk mengaitkan tiap referensi ke nama file asal dan menghitung dampak ruang.

## Temuan 1 — perlindungan manifest meluas lintas komponen/scope

`protect_sha` melindungi **semua image** dengan label revision yang sama.
`crm_manifests` memanggilnya untuk sourceSha, artifactSourceSha, dan
previousArtifactSha. Akibatnya manifest riwayat CRM dapat mempertahankan API,
CMS, migration, dan web walaupun container yang memakainya sudah tidak ada.
Source SHA yang diperlukan untuk worktree/history juga dipakai sebagai alasan
melindungi image; kedua kebutuhan itu belum dibatasi secara terpisah.

Manifest CMS production diproses dahulu dan memperluas protected_revisions.
CRM staging mengambil salinan himpunan hasil itu; CRM production mengambil
salinan setelah CRM staging menambah perlindungan. Referensi predecessor dan
artifact yang berbeda membuat jendela histori bertambah, meskipun angka policy
tetap dua. Ini tidak membuktikan semua manifest akan bertahan selamanya, tetapi
membuktikan perhitungan retensi saling memengaruhi antar scope/komponen.

Simulasi memakai FakeCommands/RetentionTests existing, hanya memanggil plan,
tanpa apply atau Docker socket. Inventaris sama: 46 image sintetis, metadata
berumur 10 hari, keep_previous=2. Tambahkan histori CRM 1–7 pada dua scope:

| Metadata fixture | Image KEEP | Kandidat image | Revisi API tertua yang tetap KEEP |
| --- | ---: | ---: | --- |
| Tanpa manifest CRM | 28 | 18 | 4 |
| Tambah manifest CRM staging | 34 | 12 | 3 |
| Tambah manifest CRM production juga | 40 | 6 | 2 |

Semua cmd.changes tetap kosong. Direktori fixture hanya disposable lokal;
tidak ada image/worktree/manifest operasional yang dipindahkan/dihapus.
Simulasi ini mengisolasi perilaku planner, bukan merekonstruksi 62 image VM.

## Temuan 2 — keep_previous bukan batas jumlah image

Planner menggabungkan semua perlindungan berikut:

- Container running **dan stopped**, termasuk project lain; artifact sibling
  satu revision juga dilindungi.
- Kandidat branch/marker, histori production/CRM dan referensi predecessor.
- Tiga image terbaru per keluarga, ditambah dua sebelum setiap anchor aktif.
- Grace umur 24 jam dan image yang tidak dapat dibuktikan sebagai managed.

Karena itu keep_previous=2 tidak berarti maksimal tiga image per aplikasi.
Grace 24 jam bukan penjelasan tunggal pada bukti VM: 62 baris sudah memiliki
alasan KEEP lain, tanpa alasan tunggal younger-than-minimum-age. Menunggu
24 jam atau menurunkan policy saja belum membuktikan image akan menjadi kandidat.
Image dengan tag legacy pendek/tanpa label sesuai sengaja dilewati; source
mengharuskan tag SHA 12–40 karakter yang cocok dengan label revision.

## Temuan 3 — migration image membawa build tree

[Dockerfile API](../../apps/api/Dockerfile) memakai `FROM build AS migration`,
setelah COPY seluruh source, install dependency build, build API, dan pnpm
deploy. Migration image mewarisi seluruh stage itu. `chmod -R a+rX /repo` juga
mengubah metadata file dalam tree besar. Ini target pengurangan ukuran yang
masuk akal; byte unik tiap migration image VM belum diukur pada audit ini.
Image runtime API sendiri sudah memakai stage node terpisah dengan /prod/api.

Jumlah image dan build cache adalah dua hal berbeda. Helper melakukan bounded
cache prune sebelum/sesudah build; lifecycle release mengatur image/worktree/
manifest. Cleanup cache yang berhasil sebelumnya mengatasi headroom langsung,
tetapi tidak mengubah alasan KEEP image rilis. Perilaku GC/batas cache terhadap
layer shared/in-use perlu penerimaan provider Docker tersendiri sebelum
menjanjikan total cache atau disk selalu di bawah satu angka.

## Rekomendasi berurutan, belum implementasi

1. **Rapikan planner retensi dengan scope eksplisit.** Pisahkan perlindungan
   source/worktree dari image ID/family. Manifest CRM historis melindungi
   artifact CRM yang diperlukan; jangan otomatis mempertahankan semua family
   dengan SHA tersebut. Pilih histori per komponen/environment dari seed tetap
   agar penambahan scope tidak memperpanjang histori scope lain tanpa alasan.
2. **Pertahankan current + dua rollback yang terbukti, grace 24 jam dan guard.**
   Image container termasuk stopped, kandidat promosi, pasangan API/CMS dan
   migration yang diperlukan, baseline/current/in-flight recovery serta status
   release parsial tetap harus dilindungi. Jendela rollback boleh melampaui
   angka dasar bila ada referensi aktif yang eksplisit. Jangan memangkas
   predecessor sembarang demi mengejar jumlah tiga image.
3. **Tambahkan bukti sebelum cleanup pertama.** Fixture dua scope CRM dengan
   semua metadata lebih tua dari grace, urutan scope berbeda, promosi source
   berbeda dari artifact, exact-ID predecessor, failed/partial release, dan
   config recovery. Report planner perlu menyebut manifest/scope/family yang
   menahan image. Jalankan dry-run VM baru untuk review daftar kandidat; apply
   dan pemasangan tool tetap tahap terpisah.
4. **Perkecil migration image sebagai paket terpisah.** Runtime migration cukup
   membawa CLI Prisma/dependency runtime yang diperlukan, schema, migration,
   config dan dukungan OpenSSL/user. Buktikan migrasi PostgreSQL disposable
   existing dan clean database tetap lulus, label/promosi tidak berubah, lalu
   bandingkan ukuran image/layer unik. Tidak mengubah SQL/schema demi ukuran.
5. **Lengkapi retensi state privat sebagai pekerjaan berikutnya.** Lifecycle
   belum memiliki GC untuk bundle stack v2 atau snapshot configuration recovery.
   Ukur jumlah/ukuran terlebih dahulu. Paket current/in-flight dan bukti gagal
   perlu dipertahankan; arsip metadata audit tidak harus mempertahankan binary
   image selamanya. Jangan memasukkan dump/volume DB atau secret ke cleanup umum.

Prioritas: revisi alasan retensi terlebih dahulu, lalu pengurangan migration
image. Tetap gunakan ambang build 20 GiB. Penambahan disk VM dapat membantu
kapasitas, tetapi tidak memperbaiki aturan perlindungan lintas komponen.
Tidak mengubah kode, policy, CI, timer, atau resource VM pada audit ini.
