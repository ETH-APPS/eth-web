# Review pertama refactor deployment v2

**14 Desember 2026, sekitar 11:30 WIB. Status: perlu revisi, belum diterima
untuk pemasangan VM.** Review terhadap worktree `dev`, HEAD tetap
`ca986495bacf9709ac8afc24260f84301a9c8223`. Implementasi v2 masih berupa diff
dan file untracked, bukan isi commit HEAD tersebut.

Pendamping membaca laporan agent dan source launcher/helper/modul/Compose/
installer/workflow/tes. Pendamping hanya menambah catatan Markdown; tidak
mengubah kode implementasi, melakukan stage/commit/push, memasang launcher,
mengakses VM/bucket atau menjalankan layanan project. Pekerjaan staged
`README.md` yang sudah ada tetap dipertahankan.

## P1 — marker source asli ditolak launcher

File [protocol](../../deploy/release/protocol) saat review berisi byte tepat
`b'eth-release-v2'`, **tanpa newline terakhir**. Pada
[launcher](../../deploy/release/launcher.sh), baris 137 saat diperiksa,
candidate dibandingkan secara byte dengan `printf 'eth-release-v2\n'`.
Keduanya berbeda sehingga rilis v2 berhenti dengan:

```text
[eth-release] ERROR: invalid protocol marker bytes
```

Dampak: entry stack v2 staging/production, maupun entry legacy yang menerima
SHA v2, gagal sebelum helper berjalan. Ini kegagalan saat runtime launcher,
bukan sekadar aturan format/whitespace. Tidak ada bukti kehilangan data dari
temuan ini; yang terhambat adalah rilis versi baru.

Mengapa tes bawaan tetap hijau: boundary Git pada
[sandbox launcher](../../deploy/tests/release-launcher-sandbox.mjs), baris
105 saat diperiksa, menghasilkan marker sendiri dengan `console.log`.
Fungsi itu menambahkan newline dan tidak membaca byte marker source asli.
Sementara helper v2 dalam tes launcher juga diganti fixture sederhana.

**Reproduksi independen:** pendamping membuat salinan harness di directory
sementara `/private/tmp`, mengganti hanya boundary marker menjadi pembacaan
`/work/deploy/release/protocol`, lalu menjalankan scenario `v2_staging` di
`node:24-slim`, `--network none`, source repository read-only, tanpa socket
Docker host. Result sandbox exit 1 dan pesan `invalid protocol marker bytes`
terdeteksi. Temporary harness dihapus sesudahnya; source repository tidak
diubah. Assertion bahwa skenario normal berhasil justru gagal, sebagaimana
diharapkan dalam reproduksi masalah.

Perbaikan yang diminta: samakan byte marker source dengan kontrak launcher,
pertahankan penolakan protocol tidak dikenal/byte tidak valid, dan ubah tes
normal agar memakai marker source asli. Tambahkan regresi untuk kasus invalid
marker; jangan menormalisasi semua input dengan trim agar tes sekadar lolos.

## P2 — jalur stack staging v2 belum diuji penuh

[Suite CMS/stack](../../deploy/tests/test-cms-production.sh), baris 23–30
saat review, menjalankan skenario v2 terutama production.
`mixed_staging_v2` hanya memanggil target **cms**, bukan stack staging sampai
web dan CRM. [Harness](../../deploy/tests/cms-production-sandbox.mjs), baris
248 saat diperiksa, mengatur target tersebut secara eksplisit.

Suite [web staging](../../deploy/tests/test-web-staging.sh),
[web production](../../deploy/tests/test-web-production.sh) dan
[CRM](../../deploy/tests/test-crm.sh) sekarang mengekstrak helper baseline
`ca986495…`. Itu bermanfaat untuk regresi kompatibilitas legacy, tetapi tidak
menjalankan semua logic modul baru pada v2. Laporan agent memang menyatakan
batas tersebut; jangan mengubah makna hasil green legacy menjadi coverage v2.

Dampak: belum ada bukti fixture bahwa jalur pertama yang akan dipromosikan,
stack staging baru, menjalankan build/reuse API/migration/CMS/web/CRM, memakai
alias dan network staging, melindungi production/tunnel/volume, dan menangani
kegagalan web/CRM melalui modul baru. Ini gap penerimaan terhadap kontrak
refactor, bukan klaim bahwa jalur staging pasti gagal setelah P1 diperbaiki.

Perbaikan yang diminta: jalankan launcher dengan marker dan helper/module asli
untuk stack staging dan production (boundary Git/Docker tetap fake). Tambahkan
kasus sukses serta kegagalan penting dari suite legacy ke jalur v2 yang
berubah: alias/API URL/network salah, gagal build/health/probe, readiness CRM
hilang, rollback component, tidak lanjut ke tahap berikutnya dan tidak menulis
marker sukses palsu. Tetap pertahankan legacy suite untuk kompatibilitas.

## Verifikasi yang benar-benar dijalankan pendamping

| Pemeriksaan | Hasil |
| --- | --- |
| `bash deploy/tests/test-release-launcher.sh` | 36 skenario bawaan lulus; boundary marker sintetis masih menutupi P1 |
| `PYTHONDONTWRITEBYTECODE=1 RUN_BACKUP_INSTALL_INTEGRATION=1 RUN_POSTGRES_BACKUP_INTEGRATION=1 python3 -m unittest discover -s deploy/tests -v` | 58 tes lulus, 0 skipped; termasuk resolved Compose parity dan fixture dump/restore/installer |
| `bash deploy/tests/test-cms-production.sh` | 51 skenario legacy/v2 lulus + satu integrasi dump/restore PostgreSQL 17 dummy |
| `bash -n` release, modul, installer dan wrapper storage | Lulus |
| `git diff --check`, `git diff --cached --check` | Lulus; tidak mencakup seluruh masalah byte pada file untracked seperti marker |
| Perbandingan blob baseline dengan source hasil pindah | 9 file job/policy/wrapper/unit backup/storage identik byte demi byte |
| Probe marker asli melalui harness sementara | Mereproduksi kegagalan normal v2 sebelum helper, exit sandbox 1 |

Integrasi PostgreSQL hanya dummy, terisolasi dari database project. Compose
parity membaca config dengan placeholder fixture, bukan mengubah container
atau volume VM. Tidak menjalankan ulang semua suite web/CRM legacy yang
dilaporkan agent; daftar di atas membedakan hasil pendamping dari laporan
agent. Systemd nyata dan rilis v2 di VM belum diverifikasi.

SHA-256 diff staged yang dipertahankan selama review:
`f109b509ecef199c93a0ab4eb57358c3fc7db7bc90619228211ce9f190493e23`.
Ini identitas diff staging lokal, bukan source/image SHA atau bukti keamanan.

## Tindak lanjut

Kirim kedua temuan ke agent pelaksana, kerjakan perbaikan kode/tes lokal saja,
laporkan diff dan hasil tes baru, lalu review ulang sebelum commit/promosi/VM.
Jangan memasang v2 dari baseline `ca986495…`, yang belum memuat refactor.
Launcher/maintenance/backup v1 yang dipasang pengguna tetap baseline runtime;
belum ada perubahan VM dari review ini. Bukti pemicu otomatis backup pertama
tetap menunggu output pengguna, terpisah dari review refactor v2.

## Hasil revisi lokal

**14 Desember 2026 — menunggu review ulang, bukan persetujuan pemasangan VM.**
Pengujian `SCENARIO=v2_staging` lewat `release-launcher-sandbox.mjs` kini membaca
blob marker langsung dari source. Dengan tes itu tetapi sebelum byte source
diperbaiki, container keluar `1`: `invalid protocol marker bytes`, dan assertion
sukses gagal. Sesudah tepat satu LF ditambahkan, perintah yang sama mencetak
`PASS launcher v2_staging` dan keluar `0`. Validasi launcher tidak diubah.
Tes juga menolak marker tanpa LF, LF ganda, NUL, CRLF, dan versi tak dikenal;
semuanya berhenti sebelum helper dan tidak menerbitkan bundle.

`test-cms-production.sh` sekarang menjalankan launcher, marker, helper, empat
modul, dan Compose v2 asli tanpa patch PATH, dengan boundary Git/Docker/kapasitas
yang disimulasikan. Fixture memeriksa permintaan blob untuk exact SHA sintetis
dan mencocokkan byte bundle dengan source. Kasus wrong-scope tetap tes langsung
helper; kasus CMS-only mixed rollout menjaga byte Compose staging v1, bukan
uji dua deployment lintas branch berturut-turut. Suite launcher memakai helper
fixture untuk tes dispatch/lock/allowlist; suite web/CRM legacy tetap memakai
helper baseline dan bukan coverage modul v2.

Staging menguji build lima artefak dan reuse tanpa build, urutan
migration → API → CMS → web → CRM, identitas project/service dan parameter
Compose, serta container production, tunnel, dan model volume yang tidak
diganti. Kegagalan mencakup readiness CRM, build (`23`), migration (`24`),
health API/web, API URL dan network/alias salah atau lintas environment,
serta probe web/CRM. Assertion mencakup rollback image komponen, penghentian
tahap berikutnya, laporan partial stack, dan marker lama yang tidak ditimpa
untuk komponen gagal atau stack gagal. Pesan health/rollback CMS v2 kini
menyebut scope yang sebenarnya; perilaku backup/storage tidak diubah.

| Perintah lokal | Lulus | Gagal | Skip |
| --- | ---: | ---: | ---: |
| `bash deploy/tests/test-release-launcher.sh` | 40 | 0 | 0 |
| `bash deploy/tests/test-cms-production.sh` | 66 | 0 | 0 |
| `bash deploy/tests/test-web-staging.sh` (legacy) | 28 | 0 | 0 |
| `bash deploy/tests/test-web-production.sh` (legacy) | 19 | 0 | 0 |
| `bash deploy/tests/test-crm.sh` (legacy) | 23 | 0 | 0 |
| `bash deploy/tests/test-build-storage.sh` | 15 | 0 | 0 |
| `bash deploy/tests/test-crm-install.sh` | 10 | 0 | 0 |
| `bash deploy/tests/test-storage-install.sh` | 1 | 0 | 0 |
| `PYTHONDONTWRITEBYTECODE=1 RUN_BACKUP_INSTALL_INTEGRATION=1 RUN_POSTGRES_BACKUP_INTEGRATION=1 python3 -m unittest discover -s deploy/tests -v` | 58 | 0 | 0 |

Rincian 66 pemeriksaan CMS/stack: 33 CMS legacy, 31 via launcher/payload v2
(14 stack staging, empat stack production, 12 CMS production, satu CMS staging
mixed), satu penolakan wrong-scope langsung pada helper, dan satu dump/restore
PostgreSQL 17 dummy. Suite Python mencakup resolved Compose parity enam
project dan tunnel, lock/retry, serta backup fixture dan installer stub systemd.
Pemeriksaan sintaks Bash/Node dan `git diff --check` / `git diff --cached --check`
juga lulus.

Fixture tidak memverifikasi build aplikasi nyata, routing/health runtime,
persistensi atau efek migrasi nyata, systemd/sudo efektif VM, maupun durasi
rilis. Rollback bukan rollback database atau stack atomik. Belum ada reviewed
SHA untuk bootstrap. Tidak ada stage, commit, push, tindakan VM, atau akses
bucket; staged `README.md` tetap sama dengan checksum pada review pertama.
