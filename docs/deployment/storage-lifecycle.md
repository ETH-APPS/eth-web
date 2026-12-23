# Lifecycle storage VM

## Retensi snapshot recovery — revisi lokal, belum dipasang

Source maintenance kini dapat memasukkan attempt configuration recovery historis
ke planner/report/apply yang sama. **Penghapusan snapshot default nonaktif**
melalui `snapshot_cleanup_enabled=false`. Policy VM belum diubah dan bukti
maintenance 19 Desember di bawah mendahului fitur ini. Merge aplikasi tidak
memasang tool storage atau mengaktifkan setting tersebut di VM.

| Kondisi | Keputusan snapshot |
| --- | --- |
| Attempt yang dirujuk `current.json`, role accepted | KEEP seluruh attempt, termasuk accepted dan snapshot baseline sebelumnya |
| Attempt yang dirujuk `current.json`, role snapshot setelah rollback | KEEP seluruh attempt yang dirujuk |
| `in-flight.json` pada salah satu scope/komponen | STOP seluruh cleanup sebelum mutasi, termasuk image/worktree/manifest |
| Terminal historis accept/restored/cleaned, struktur dan checksum valid, tidak dirujuk, umur minimal tujuh hari | Kandidat REMOVE jika switch snapshot aktif |
| Bootstrap accepted atau cleaned yang valid | Dapat menjadi kandidat historis dengan syarat yang sama; tidak menciptakan predecessor palsu |
| Capture-only, interrupted tanpa result, bentuk incomplete/tidak dikenal, file asing atau metadata historis tidak valid | KEEP dan catat kebutuhan pemeriksaan operator; tidak ditebak sebagai kandidat |
| Pointer atau paket aktif rusak, tidak aman atau image exact ID aktif hilang | STOP sebelum cleanup |
| current.json tidak ada | KEEP histori scope/komponen tersebut untuk review operator; ketiadaan pointer tidak dianggap izin membuang snapshot |

```mermaid
flowchart TD
    INV["Inventaris recovery di bawah lock"] --> JOURNAL{"Journal incomplete?"}
    JOURNAL -->|Ya| STOP["STOP seluruh cleanup"]
    JOURNAL -->|Tidak| POINTER{"Current tersedia?"}
    POINTER -->|Tidak| REVIEW["KEEP histori<br/>Review operator"]
    POINTER -->|Ya| CURRENT{"Dirujuk current?"}
    CURRENT -->|Ya| KEEP["KEEP seluruh attempt<br/>Lindungi image dan baseline"]
    CURRENT -->|Tidak| ENABLE{"Switch snapshot aktif?"}
    ENABLE -->|Tidak| OFF["KEEP: cleanup nonaktif"]
    ENABLE -->|Ya| VALID{"Terminal valid dan<br/>umur minimal 7 hari?"}
    VALID -->|Tidak| HOLD["KEEP: baru atau perlu review"]
    VALID -->|Ya| PLAN["Kandidat REMOVE snapshot"]
    PLAN --> CHECK["Periksa ulang referensi,<br/>identitas, checksum dan isi"]
    CHECK --> MODE{"Apply?"}
    MODE -->|Tidak| DRY["Dry-run tanpa mutasi"]
    MODE -->|Ya| REMOVE["Hapus hanya file allowlist<br/>dan direktori kandidat tervalidasi"]
```

Tujuh hari adalah minimum tetap untuk snapshot, terpisah dari `min_age_hours`
image/worktree dan retensi backup database. Umur dihitung dari **mtime dan ctime
terbaru seluruh file/direktori dalam attempt tervalidasi**, bukan mtime folder
saja. Penulisan ulang, chmod atau backdating mtime tidak membuat file yang baru
berubah langsung memenuhi retensi. Jam VM yang mundur menahan cleanup lebih lama.

Policy lama tanpa field baru tetap diterima dan snapshot cleanup tetap off.
`enabled=true` mengaktifkan apply otomatis secara umum, tetapi tidak melewati
switch snapshot. `--apply` juga tidak melewati switch snapshot. `--dry-run`
selalu tidak memutasi apa pun. Dengan switch snapshot true, `--dry-run` sudah
menampilkan calon REMOVE snapshot untuk direview; tidak langsung menghapusnya.

Plan menyimpan fingerprint metadata dan identitas direktori. Apply menghitung
ulang plan di bawah maintenance locks; pointer, journal, path atau isi kandidat
yang berubah membatalkan apply sebelum mutasi. Kandidat dibuka dengan directory
descriptor, tanpa mengikuti symlink, dan divalidasi lagi sebelum penghapusan.
Operasi hanya menghapus file yang dikenal dan direktori kosong lewat descriptor;
tidak memakai rmtree atau wildcard. Guard referensi diperiksa lagi selama apply.
Kegagalan dilaporkan nonzero dengan pesan tersanitasi, tanpa resolved Compose
atau environment. Apply bukan transaksi atomik: jika gagal di tengah operasi,
sebagian histori mungkin sudah terhapus; jangan menganggap seluruh perubahan
dibatalkan atau mengulang tanpa memeriksa sisa attempt.

Snapshot historis tidak menambah perlindungan image tanpa batas. Image lama
boleh sudah hilang sebelum folder historis menjadi kandidat; hal tersebut tidak
menghalangi pembersihan histori valid. Sebaliknya image current dan baseline-nya
tetap dilindungi. Keberadaan folder historis bukan jaminan rollback ke versi itu
masih mungkin. Default source tidak menjanjikan menghapus semua orphan:
capture-only/incomplete tetap ditahan untuk pemeriksaan manual.

Pengujian memakai filesystem/metadata dan Docker/Git palsu yang disposable,
termasuk sentinel backup, database/volume, credential dan bundle di luar scope.
Hasil lokal pada paket ini:

| Verifikasi | Hasil |
| --- | --- |
| Suite storage di Mac | 71 lulus, 0 gagal, 0 skip |
| Suite storage sebagai root dalam Linux tanpa jaringan/socket host | 70 lulus, 0 gagal, 1 skip karena Git tidak tersedia di image; tes Git lulus di Mac |
| Regresi recovery | 26 skenario helper, 12 tes paket, 1 round-trip Compose v5.5.0 lulus |
| Metadata hasil helper asli pada 26 skenario tersebut | Seluruhnya diterima classifier sesuai status terminal atau capture-only; bukan hanya fixture metadata buatan |
| Installer storage dan build-capacity sandbox | Preservasi policy/systemd stub lulus; 15 skenario build-capacity lulus |
| Suite Python gabungan | 121 lulus, 0 gagal, 2 integrasi backup opt-in dilewati |
| Percobaan suite gabungan dengan kedua integrasi opt-in | Installer backup lulus; dump/restore PostgreSQL sintetis tertahan LOW_CAPACITY di Mac sekitar 16.7 GiB, di bawah guard 20 GiB; ambang tidak diubah |
| Kontrol terhadap source parsial awal | Tiga regresi terpilih gagal seperti diharapkan, membuktikan planner/apply/signature belum terhubung pada source tersebut |

Tes Linux berjalan sebagai root dalam container disposable. Untuk host Mac
pengujian recovery memakai adapter Docker sementara ke socket OrbStack lokal
karena `/var/run/docker.sock` tidak tersedia; tidak mengubah script produksi,
daemon settings atau VM. Kelulusan fixture tidak menggantikan penerimaan
systemd/tool, kandidat snapshot dan umur metadata nyata di VM.

### Pemasangan dan aktivasi nanti

1. Review/commit source dan hasil tes lebih dahulu. Jangan mengaktifkan setting
   pada tool VM lama; parser lama belum mengenali field baru.
2. Pada sesi operator terpisah, jeda pemanggil otomatis, tunggu proses aktif,
   simpan baseline tool/policy dan buat policy global dry-run di bawah lock.
3. Pasang exact source reviewed. Installer existing mempertahankan policy
   operator; field yang tidak ada memakai default false. Periksa hash/sintaks.
4. Jalankan `--dry-run` dengan snapshot switch masih false untuk menerima
   kompatibilitas state VM. Lalu, hanya setelah review terpisah, set switch true
   dengan global apply tetap off dan jalankan `--dry-run` lagi.
5. Review KEEP current/accepted/baseline, kandidat snapshot lengkap, serta
   image/worktree/manifest. Jangan kirim isi snapshot atau env ke chat/log.
6. Setelah persetujuan daftar konkret, jalankan apply dan periksa paket aktif,
   kesehatan layanan serta image rollback. Kembalikan policy/timer hanya setelah
   penerimaan; source lokal ini belum mengotorisasi langkah VM tersebut.

## Revisi planner 18 Desember — diterima di VM

Operator memasang tool dari commit df8cf516… dengan checksum
`17d38f23a52f1bcfc729356a838ab786a7030a4bf99c54dc8562b3605a8266a7`
setelah policy dibuat dry-run dan timer dijeda. Dry-run disetujui, lalu cleanup
manual terbatas menyelesaikan 20 image, 12 worktree dan 4 arsip manifest.
Aplikasi kedua environment dan PostgreSQL tetap healthy; dry-run ulang
18 Desember 11:06:17 WIB lulus dengan nol kandidat, 56.82 GiB dan 5434219
inode bebas. Policy asli enabled=true dipulihkan dan timer enabled/active/waiting
kembali. Journal berikutnya membuktikan run **19 Desember 03:15 WIB** selesai
sukses pada 03:15:26: empat image expired tercatat DELETED, nol worktree
kandidat dan dua manifest kandidat arsip. Kapasitas saat itu 52.44 GiB dan
5.264.604 inode bebas. Lihat [penerimaan operator](../audit/storage-retention-review-2026-12-18.md)
dan [batas bukti penutupan](../audit/closure-2026-12-19.md#maintenance-storage-terjadwal).

Histori manifest kini dipilih dari referensi tetap per komponen/environment:
runtime, kandidat branch, marker sukses komponen dan paket recovery yang
dirujuk. Referensi dari manifest historis tidak menjadi seed scope lain.
Source SHA mempertahankan worktree; image dipertahankan melalui artifact SHA
yang dibatasi family dan exact image ID. Manifest CRM historis tidak lagi
menahan image API/CMS/migration/web hanya karena label revision-nya sama.
Histori image sebelum versi aktif juga memakai anchor family yang benar;
CRM lama tidak menjadi anchor histori API. Kandidat branch dan referensi
container/sibling aktif tetap dilindungi secara konservatif.

Nilai policy tetap keep_previous=2, min_age_hours=24, minimum 20 GiB dan
500.000 inode. Ini bukan batas maksimal tiga image: predecessor yang masih
dirujuk, container stopped, rilis parsial, kandidat dan grace tetap dapat
membutuhkan image tambahan. Alasan KEEP manifest sekarang menyebut scope,
nama file manifest dan jenis referensi agar daftar kandidat bisa direview.

Paket configuration recovery `current.json` juga dibaca secara privat.
Role accepted mempertahankan image accepted **dan** snapshot baseline dalam
attempt yang sama; role snapshot mempertahankan baseline hasil pemulihan.
Image exact ID tetap dilindungi walaupun release tag lokal hilang. CMS/API
mempertahankan pasangan dan migration yang tersedia dengan revisi sama.
Pointer/package rusak, checksum/scope/permission/link tidak valid atau image
yang dirujuk hilang menghentikan cleanup. `in-flight.json` di salah satu scope
menghentikan cleanup untuk pemeriksaan operator. Tool yang diterima di VM pada
checkpoint ini belum melakukan GC snapshot. Revisi lokal di atas menambah
retensi attempt terminal historis dengan switch terpisah; incomplete/orphan
yang belum dapat dibuktikan tetap KEEP. Bundle v2, backup dan database tetap
bukan target GC recovery.

Simulasi metadata sintetis yang sebelumnya menunjukkan KEEP 28 → 34 → 40
ketika dua scope CRM ditambahkan kini menghasilkan **24 → 25 → 25**. Satu
image CRM tambahan adalah predecessor yang benar-benar dirujuk; image non-CRM
tidak bertambah dan hasil sama ketika urutan scope CRM dibalik. Angka ini
bukan prediksi jumlah kandidat/ruang pada VM nyata.

Tes lokal: **53 tes storage lulus**, suite Python lengkap dengan dua integrasi
backup opt-in **105 lulus tanpa skip**, sandbox installer lulus dengan policy
dipertahankan dan tanpa aktivasi timer (systemd stub). Tambahan **12 tes**
recovery/retensi lulus sebagai root pada Linux container tanpa jaringan atau
Docker socket. Lima kontrol terhadap source lama gagal sesuai dugaan, sehingga
regresi membuktikan masalah lama. Semua penghapusan pada tes menggunakan fake
Docker atau repository/metadata disposable; tidak mengakses VM/data operasional.

**Prosedur update berikutnya:** tool VM dipasang terpisah dari
merge aplikasi. Jika policy VM enabled=true, sebelum memasang
versi baru operator harus menjeda pemanggil otomatis dan mengamankan policy
ke mode dry-run di bawah lock, sambil menyimpan baseline untuk pemulihan.
Sesudah pemasangan exact source yang direview, jalankan `--dry-run` eksplisit
dan review setiap KEEP/REMOVE/ARCHIVE sebelum keputusan apply/aktivasi ulang.
Jangan sekadar mengganti file lalu membiarkan timer/workflow menjalankan
kandidat baru sebelum review. Riwayat status VM di bawah merekam versi
sebelumnya; checkpoint 18 Desember di atas adalah penerimaan revisi ini.

## Pembaruan tanpa Caddy — 6 Desember 2026

Tool VM sudah dipasang dari production SHA
`d063b1d0884d380e01fea8972ed1cfe2e555757b` melalui installer; policy existing
dipertahankan. Gateway tidak lagi menjadi layanan wajib. Dry-run sebelum
penghentian Caddy lulus dengan kandidat `images=0 worktrees=0 manifests=0`,
ruang 22,77 GiB dan 4.283.474 inode bebas. Ini snapshot filesystem yang sama,
bukan kapasitas yang dijumlahkan per path. Sesudah Caddy berhenti, dry-run
juga lulus tanpa kandidat, dengan 22,77 GiB dan 4.283.476 inode bebas.

Tool tidak disinkronkan otomatis oleh launcher. Update infrastruktur berikutnya
tetap memakai installer dari exact SHA yang ditinjau. Bukti penghentian dan
cleanup Caddy dicatat pada [cutover](direct-tunnel-cutover-plan.md).

Tahap pertama mengatur retensi image dan source rilis. Build berdasarkan aplikasi
yang berubah memerlukan pembaruan catatan rilis tersendiri dan belum dikerjakan.

## Hasil timer harian — 3 Desember 2026

Output operator dari `systemctl list-timers` dan journal service membuktikan
maintenance terjadwal sudah berjalan sukses. Journal menggunakan UTC; waktu
mulai `2026-12-02T20:15:01+00:00` adalah **3 Desember 2026 pukul 03.15.01 WIB**.
Service selesai pukul 03.15.04 WIB, sekitar tiga detik kemudian.

| Pemeriksaan | Hasil dari journal |
| --- | --- |
| Mode | `APPLY`, `keep_previous=2`, `min_age_hours=24` |
| Kandidat cleanup | `images=0 worktrees=0 manifests=0`; tidak ada resource yang dihapus atau manifest yang diarsipkan pada run ini. |
| Kapasitas sebelum/sesudah | Tetap 45,46 GiB dan 5.139.481 inode bebas pada seluruh lokasi yang diperiksa; angka per lokasi tidak dijumlahkan. |
| Artifact | Image yang dirujuk container, migration aktif, kandidat branch, dan riwayat rollback tercatat `KEEP`. |
| Penyelesaian | `Deactivated successfully` dan `Finished eth-storage-maintenance.service`; tidak ada error, `WARNING`, `NOTICE`, atau `STOP` di log yang diberikan. |
| Jadwal berikutnya | 4 Desember 2026 pukul 03.15 WIB, sesuai `NEXT` 3 Desember pukul 20.15 UTC. |

Tidak ada kandidat berarti belum ada resource yang memenuhi syarat penghapusan
pada run tersebut; ini hasil maintenance yang normal. Ruang 45,46 GiB adalah
snapshot saat timer berjalan, bukan pengukuran baru setelah semua aktivitas hari
ini. Log ini tidak memverifikasi HTTPS publik, promosi source terbaru ke main,
atau aktivasi CRM. Notifikasi eksternal masih belum disiapkan.

## Status VM — 2 Desember 2026

Tool dipasang dari commit `63cf98908414bd6840d7cc6c2d0be2d79336ae84`, yang
sudah masuk `staging` dari `dev`. Promosi patch ke `main` belum disetujui.
Pemasangan awal memakai `enabled=false`; operator mengaktifkan policy setelah
cleanup manual dan verifikasi pasca-cleanup. Pemasangan tidak perlu diulang.

| Pemeriksaan operator | Hasil |
| --- | --- |
| Dry-run awal | 30 image `KEEP`; kandidat: 115 image, 102 worktree, 5 manifest. Tidak ada `WARNING`, `NOTICE`, atau `STOP`. |
| Apply manual | Log mengonfirmasi 115 image dan 102 worktree dihapus. Lima manifest diproses untuk pengarsipan; apply selesai tanpa error atau peringatan. |
| Kapasitas filesystem | Ruang kosong naik dari 22,68 GiB menjadi 65,09 GiB; setelah apply ada 5.861.989 inode bebas. Semua lokasi yang diperiksa berbagi filesystem, jadi angka per lokasi tidak dijumlahkan. |
| Docker setelah apply | 30 image (14,96 GB), 11 container (10 aktif), 2 volume (keduanya aktif), dan build cache 2,501 GB. Angka `reclaimable` image 12,77 GB bukan target penghapusan. |
| Container setelah apply | Web, CMS, API, PostgreSQL kedua environment dan Caddy `healthy`. Named Tunnel berjalan; Quick Tunnel lama tetap `Exited (0)`. |
| Image migration | `cde2b5de1830` (production), `49deb3cd8792` (staging), serta `b4bd932646d9`, `fedd336e7e94`, dan `2f90740ae4ec` (rollback) masih tersedia. Label revision kelimanya cocok dengan tag. |
| HTTPS publik | Operator mengonfirmasi endpoint health web dan CMS lulus di staging dan production. |
| Dry-run ulang | 30 image `KEEP`; `images=0 worktrees=0 manifests=0`, tanpa `WARNING`, `NOTICE`, atau `STOP`. Ruang kosong 65,08 GiB dan 5.861.988 inode bebas. |

Snapshot runtime dari `docker ps --all` pasca-cleanup:

| Environment | Web | CMS | API |
| --- | --- | --- | --- |
| Production | `eth-web-web:2d0feffd1430` | `eth-cms-web:cde2b5de1830` | `eth-cms-api:cde2b5de1830` |
| Staging | `eth-web-staging:49deb3cd8792` | `eth-cms-web:49deb3cd8792` | `eth-cms-api:49deb3cd8792` |

Policy VM terverifikasi `enabled=true`, dengan `keep_previous=2`,
`min_age_hours=24`, `min_free_gib=20`, dan `min_free_inodes=500000` tidak berubah.
Pada pemeriksaan 2 Desember, timer terverifikasi `enabled` dan `active (waiting)`
setelah edit, menunggu **3 Desember 2026 pukul 03.15 WIB**. Hasil run itu kini
sudah terverifikasi pada [catatan timer harian](#hasil-timer-harian--3-desember-2026).

Log PR #24 sudah membuktikan **cleanup otomatis setelah deploy staging**
`25c9c62cfd6c`: rilis sukses dalam 9m 05s, maintenance mode APPLY selama 14 detik,
5 image dan 4 worktree dihapus, 1 manifest diarsipkan. Image staging aktif,
termasuk migration, tetap KEEP. Ruang kosong saat maintenance naik dari 57,54
ke 60,42 GiB, dengan 5.675.988 inode bebas. Angka ini adalah snapshot sesudah
rilis tersebut; 65,09 GiB pada tabel berasal dari cleanup manual sebelumnya.
Bukti GitHub Actions ini tidak membuktikan eksekusi timer atau health HTTPS
production pada saat yang sama.

## Tambahan CRM — tool VM sudah diupdate 3 Desember

Tool repository kini mengenali keluarga image `eth-crm`, dua scope CRM,
worktree/jurnalnya, dan lock deployment/promosi CRM. Lokasi CRM bersifat opsional
sebelum bootstrap sehingga VM existing tetap bisa diperiksa. Jika container CRM
sudah ada, container tersebut wajib running dan healthy sebelum cleanup.

Operator sudah mengupdate tool dari
`839c53368483589ac66d324628d648d24feeaa32`, sebelum memasang launcher CRM.
Checksum script terpasang cocok dan isi policy dipertahankan. Dry-run setelah
update lulus tanpa warning/error, dengan `images=0 worktrees=0 manifests=0`,
ruang 40,53 GiB, serta 4.950.772 inode bebas. Detail checksum dan progres launcher
ada di [runbook CRM](crm.md). Ini membuktikan tool storage sudah mengenali CRM;
container/domain CRM sendiri belum diaktifkan dan diverifikasi.

Jurnal CRM per environment melindungi image ID baru/sebelumnya serta source dan
artifact SHA. Minimal tiga revisi artifact terbaru, referensi kandidat/aktif,
dan catatan di bawah umur minimum disimpan. Catatan kedaluwarsa diarsipkan;
image/worktree yang sudah tidak dilindungi baru menjadi kandidat cleanup.

## Snapshot awal sebelum pemasangan

Pemeriksaan operator pada 2 Desember 2026 menunjukkan disk root 98 GB terpakai
73 GB (79%), tersisa sekitar 21 GB. Docker melaporkan 136 image, tujuh image
dipakai container, ukuran image 46,9 GB, dan build cache 12,93 GB. Angka Docker
bisa berbagi layer, jadi jangan menjumlahkannya sebagai ukuran disk pasti.

Web production memakai `bed99619a079`; web staging dan CMS/API kedua environment
memakai `b4bd932646d9`. Seluruh layanan ber-healthcheck sehat. Named Tunnel aktif;
Quick Tunnel lama masih berupa container stopped. Image migration
`eth-cms-api-migrate:b4bd932646d9` tersedia dengan revision
`b4bd932646d9dac02d62bb8fb0fb665996d8eeff` dan ID
`sha256:97f3c141810a64b149943dcafd1c8395125386203c77a93bcd7fa1349fbcb720`.
Ini snapshot operator, bukan jaminan kapasitas atau kondisi VM selalu sama.

## Alur sederhana

```text
Rilis CMS/API dan web berhasil, atau jadwal harian tiba
  → pastikan tidak ada deployment/maintenance lain berjalan
  → baca container, image, catatan rilis, dan folder source
  → tentukan apa yang wajib disimpan
  → tampilkan calon cleanup dan alasannya
  → jika penghapusan sudah diaktifkan: arsipkan catatan lama dan hapus kandidat
  → periksa lagi ruang disk dan inode
```

Default-nya **dry-run**: menampilkan rencana tanpa menghapus image, worktree,
atau memindahkan manifest. Tool mengambil lock yang sama dengan deployment agar
inventarisnya konsisten. Seluruh layanan wajib tersedia dan sehat; informasi yang
hilang/tidak valid menghentikan cleanup.

## Yang disimpan dan yang boleh dibersihkan

- Semua image yang dirujuk container, termasuk container stopped dan project lain.
- Artifact API/CMS/migration rilis aktif; image migration tetap dilindungi meskipun
  tidak memiliki container running.
- Source kandidat `main`/`staging` yang diketahui checkout VM dan marker
  `last-successful-sha` komponen. Marker mempertahankan family komponen itu;
  source yang perlu untuk worktree dicatat terpisah. Tool tidak fetch/mengubah branch.
- Minimal dua image sebelum versi aktif per keluarga aplikasi. Tiga image terbaru
  per keluarga juga disimpan sebagai perlindungan tambahan untuk rilis web lama
  yang belum punya manifest. Ini bukan bukti setiap image historis pernah lolos uji.
- Tiga revisi artifact terbaru per scope manifest CMS production/CRM, manifest
  terkait referensi aktif/kandidat komponen itu, serta artifact/predecessor yang
  diperlukan. Source untuk worktree tidak otomatis mempertahankan image komponen
  lain. Referensi `previousImageTag`/previousArtifactSha masih bisa membuat
  jumlah yang disimpan lebih banyak dari tiga.
- Image dalam pointer recovery current beserta baseline sebelumnya jika accepted;
  cleanup berhenti ketika ada journal swap recovery yang belum selesai.
- Image rilis yang belum berumur 24 jam; retensi dan umur minimum dapat diperbesar.

Hanya tag image `eth-cms-api`, `eth-cms-api-migrate`, `eth-cms-web`, `eth-web-web`,
`eth-web-staging`, dan (setelah update tool) `eth-crm` dengan tag SHA serta label revision yang cocok yang dapat
menjadi kandidat hapus. Image untagged, label yang tidak bisa dibuktikan, atau
image yang juga punya tag/digest milik project lain dilewati. Penghapusan memakai
tag tertentu melalui `docker image rm` tanpa `--force`.

Manifest production yang melewati retensi/umur dan tidak melindungi rilis aktif
dipindahkan ke `manifests/archive/`. Catatannya tetap ada untuk audit, tetapi
artifact rilis tersebut tidak lagi dijamin tersedia untuk rollback. Tool membaca
format manifest lama maupun format promosi merge PR; file asli tidak ditulis ulang.
Manifest yang masih dalam retensi melindungi image dan source yang dirujuknya.

Worktree hanya boleh dihapus lewat Git dari lokasi managed berikut (dua lokasi
CRM opsional ditambahkan dalam update tool):

```text
/var/lib/eth-cms-deploy/staging/releases/<sha>
/var/lib/eth-cms-deploy/production/releases/<sha>
/var/lib/eth-web-deploy/releases/<sha>
/var/lib/eth-web-staging-deploy/releases/<sha>
/var/lib/eth-crm-deploy/staging/releases/<sha>
/var/lib/eth-crm-deploy/production/releases/<sha>
```

Nama folder harus cocok dengan HEAD detached, tidak terkunci, tidak berisi
perubahan/untracked/ignored file, melewati umur minimum, dan tidak dibutuhkan
image/source yang dipertahankan. Symlink ditolak. Checkout `/opt/eth-web`, worktree
pengguna di lokasi lain, bundle launcher, backup, database/volume, container,
tunnel, dan secret tetap disimpan. Image Caddy tidak termasuk keluarga image
rilis ETH yang boleh dibersihkan oleh tool ini.

## Pemasangan pertama: satu langkah VM per giliran

**Sudah selesai pada VM ini.** Simpan langkah berikut untuk provisioning VM baru.

Operator memeriksa output setiap langkah sebelum melanjutkan. Tool memerlukan
Python 3, Docker, Git, `runuser`, `visudo`, dan systemd pada Ubuntu VM. Tidak ada
package Python tambahan. Source harus sudah di-commit/push dan exact SHA ditinjau
sebelum installer dijalankan sebagai root.

1. Cek Python dan simpan baseline disk, Docker, serta container. Snapshot awal di
   atas sudah ada; cek ulang bila ada rilis sesudahnya.
2. Fetch `dev` yang berisi tool lewat deploy key SSH 443 existing. Jangan pull/reset
   checkout `/opt/eth-web`; pertahankan perubahan lokal operator dan worktree lain.
3. Ambil `deploy/install/storage.sh` dari exact SHA yang ditinjau ke
   file sementara root-owned. Cocokkan checksum source dan jalankan `bash -n`.
4. Jalankan installer dengan exact SHA itu. Installer memasang file root-owned,
   sudoers terbatas, dan timer. Instalasi baru membuat policy `enabled=false`.
   Policy existing dipertahankan pada instalasi ulang; tidak ada cleanup aplikasi
   atau deployment dari installer.
5. Jalankan **dry-run** dan kirim output untuk pemeriksaan:

   ```bash
   sudo /usr/bin/python3 -I /usr/local/lib/eth-release/storage-lifecycle.py --dry-run
   ```

6. Pastikan image aktif, migration, dan rollback ada di daftar `KEEP`. Periksa
   `REMOVE image`, `REMOVE worktree`, dan `ARCHIVE manifest` satu per satu. Tidak
   ada estimasi penghematan pasti karena layer image dapat berbagi storage.
7. Setelah rencana diperiksa, operator menjalankan `--apply` secara eksplisit,
   lalu memeriksa disk, image migration, health container, dan HTTPS web/CMS.
   `--apply` menghitung ulang rencana saat dijalankan; jika kondisi VM berubah
   sejak dry-run, periksa dry-run terbaru dahulu.
8. Setelah penerimaan VM berhasil, ubah `enabled` menjadi `true` pada policy
   root-owned `/etc/eth-release/storage-policy.json`. Mulai saat itu pemanggilan
   otomatis menghapus kandidat yang memenuhi policy. Ubah ke `false` untuk
   kembali ke dry-run.

Policy bawaan: [storage-policy.json](../../deploy/ops/storage/policy.json). `keep_previous` minimal
dua, umur minimal satu jam, ambang ruang minimal 20 GiB dan 500.000 inode.
Menurunkan ambang build bukan cara memulihkan storage.

## Otomatis dan cara membaca hasilnya

Sesudah installer dipasang, kedua workflow release memanggil entry point
`/usr/local/sbin/maintain-eth-storage` setelah CMS/API dan web berhasil. Jika tool
belum dipasang, langkah mencatat bahwa bootstrap operator masih diperlukan.
Runner hanya boleh memanggil entry point tanpa argumen; hanya operator root
yang dapat mengubah policy atau menjalankan override `--apply`.

Timer systemd memanggil entry point yang sama setiap hari pukul **03.15 WIB**,
termasuk ketika tidak ada rilis. Pemasangan baru default ke dry-run; policy aktif
di VM ini sudah `enabled=true`. Periksa hasil eksekusi melalui
`journalctl -u eth-storage-maintenance.service` dan jadwal melalui
`systemctl status eth-storage-maintenance.timer` di VM.

**Versi antrean disiapkan di repository, belum diterapkan di VM.** Jika backup
mulai setelah aplikasi selesai dirilis tetapi sebelum maintenance, maintenance
mencoba memperoleh semua lock dalam urutan existing (global dulu). Bila satu
sibuk, lock yang sempat diperoleh dilepas dan percobaan diulang tiap sekitar
satu detik, dengan **satu batas 600 detik** untuk seluruh set lock. Tidak ada
inventaris atau cleanup selama menunggu. Tool mencatat saat mulai menunggu,
saat mendapat semua lock, atau gagal timeout (exit code 1). Jika maintenance
lebih dahulu memegang lock, backup mengikuti [retry khusus bentrok
lock](database-backup.md#lock-dan-dampak-operasional).

Tool memeriksa filesystem runner, Docker, repository, dan folder release.
Kapasitas di bawah ambang tetap menghasilkan peringatan dan exit code 2;
inventaris tak terbaca, metadata tidak valid, atau penghapusan gagal tetap
gagal tanpa retry. Maintenance yang gagal setelah aplikasi berhasil dirilis
membuat workflow gagal **tanpa membatalkan rilis aplikasi**.
Belum ada pengiriman notifikasi eksternal; peringatan ada di log Actions/systemd.

Unit timer storage memakai timeout start 25 menit: 10 menit untuk lock dan
anggaran existing 15 menit untuk pekerjaan. Pemanggilan langsung dari workflow
tetap dibatasi oleh timeout job. Update tool dan unit storage di VM terpisah
dari merge aplikasi dan pembaruan launcher. Installer historis menjalankan
`systemctl enable --now` untuk **timer storage**. `deploy/install/storage.sh`
mempertahankan policy, memasang unit dan melakukan `daemon-reload`, tetapi tidak
start/enable/disable timer. Aktivasi pada pemasangan pertama tetap langkah
operator terpisah; pemindahan source tidak mengharuskan aktivasi ulang.

Cleanup bukan transaksi: jika terjadi error di tengah, sebagian kandidat mungkin
sudah dibersihkan. Tool menghentikan operasi, mempertahankan data yang dilindungi,
dan aman diulang setelah penyebabnya diperiksa. Docker juga menolak penghapusan
image yang mendapat referensi container baru; tidak ada penghapusan paksa.

Lifecycle ini melengkapi batas build cache dan preflight kapasitas yang sudah ada
pada helper build. Tool tidak melakukan cache/volume/container prune. Retensi
backup, log, bundle/audit, pertumbuhan database, dan notifikasi eksternal perlu
kebijakan tersendiri. Bila kapasitas setelah cleanup tetap kurang, evaluasi data
yang dipertahankan atau tambah disk; tool tidak menjamin disk tak bisa penuh lagi.

## Verifikasi lokal

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests -p 'test_storage_lifecycle.py' -v
bash -n deploy/install/storage.sh deploy/ops/storage/run.sh
git diff --check
```

Suite menguji Python asli dengan Docker terisolasi lewat fake command boundary,
termasuk entry point, backup yang mulai di antara rilis dan maintenance, timeout
lock, pelepasan lock parsial, kapasitas disk/inode rendah, proteksi aktif/promosi/
rollback, manifest legacy, symlink, kegagalan inventaris/penghapusan, pengulangan,
perubahan inventaris sebelum apply, isolasi histori dua scope CRM, promosi dengan
source berbeda dari artifact, rilis parsial dan pointer configuration recovery.
Pemeriksaan worktree juga memakai Git nyata pada repository sementara.
Bukti VM dicatat terpisah di bagian status VM.
