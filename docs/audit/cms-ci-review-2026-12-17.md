# Review CI CMS — 17 Desember 2026

## Penerimaan GitHub — diperiksa 17 Desember 10:02 WIB

[PR #93](https://github.com/ETH-APPS/eth-web/pull/93) merged dev ke staging
09:51:19 WIB, head `36a457f7eece5489e9a43dfb0fa9b21b7e5a8a08`, merge SHA
`c3d32e51e876a3b75e9a108e819bcf5194f8a30c`. PR memuat commit CI CMS
`a24cbca…` dan commit badge web `36a457f…`; jangan menyebut PR ini hanya
perubahan CI CMS. Source commit badge menambah CSS visibility hidden di Home.

[Check CMS run 49962553580](https://github.com/ETH-APPS/eth-web/actions/runs/49962553580)
event pull_request pada head tersebut success di ubuntu-latest, job
09:50:02–09:51:00 WIB. Install, typecheck, build dan HTTP tests seluruhnya
success, tidak skipped. Metadata job tidak menghitung assertion atau skip
di dalam suite; angka 30 pass/1 skip di bawah berasal dari pengulangan lokal.
[Check Web run 49962553498](https://github.com/ETH-APPS/eth-web/actions/runs/49962553498)
juga success pada head yang sama. Kedua run selesai sebelum merge ini;
required checks/rules tetap belum diperiksa.

[Rilis staging run 49962747138](https://github.com/ETH-APPS/eth-web/actions/runs/49962747138)
push merge SHA tersebut completed/success, pembaruan akhir 09:58:57 WIB.
Ini metadata workflow, bukan inspeksi runtime VM independen. Bukti dibaca
dari API publik GitHub: commit-associated PR, runs pada head/merge SHA, dan
jobs Check CMS. Tidak menjalankan ulang workflow atau mengakses VM.

Checkpoint lokal berikut dipertahankan sebagai riwayat.

Pemeriksaan pendamping selesai sekitar **09:16 WIB** pada `dev`, HEAD
`0dc45ab931104437e43909572ba7323ffb95b1b0`. Tidak ditemukan penghalang untuk
penyiapan commit khusus tiga file kandidat. Workflow masih lokal; belum ada
run GitHub Check CMS yang diperiksa. Tidak ada stage, commit, push atau deploy
dalam review ini.

## Scope source

- [Workflow](../../.github/workflows/ci-cms.yml): PR ke dev/staging/main,
  filter CMS, @eth/ui dan dependency/config root terkait, serta dispatch
  manual. GitHub-hosted ubuntu-latest, contents read, checkout tanpa credential
  persisten, timeout 30 menit, pembatalan run lama per PR/ref. Pin action dan
  konfigurasi cache sama dengan CI web/API existing. Tidak memakai runner VM,
  service database, secret aplikasi atau langkah deployment.
- [Package](../../apps/cms/package.json): perubahan JSON hanya penambahan
  `test:http` yang menyebut kelima file HTTP secara eksplisit. Tidak mengganti
  script existing, dependency atau lockfile. Build mendahului tes.
- [README](../../apps/cms/README.md): command, kebutuhan @eth/ui dan batas
  browser/integrasi/required checks sesuai source. Pembuka fitur lama dirapikan.

## Pengulangan independen

Salinan dibuat dari `git archive HEAD`, ditimpa hanya tiga file kandidat di
`/var/folders/2_/d4tmxh4148ndbhm577p2sndr0000gn/T/eth-cms-review-ah5nzk2i`.
Tidak membawa dotenv atau pekerjaan lokal lain. Subprocess mewarisi hanya
PATH/TMPDIR dan menggunakan HOME fixture `/tmp/eth-cms-ci.QunOns/home`, CI=true,
CHROME_BIN kosong, Node 24.18.1 dan native pnpm 12.14.0.

Seluruh urutan exit 0:

1. `pnpm --filter 'cms...' install --frozen-lockfile --offline`: memakai
   cache fixture agent yang sudah diisi, bukan bukti unduhan pada runner baru.
2. `pnpm --filter cms typecheck`.
3. `pnpm --filter cms build`.
4. `pnpm --filter cms test:http`: **30 pass, 0 fail, 0 cancelled, 1 skip**,
   total 31 kasus, sekitar 26,6 detik.

Skip adalah kasus browser tarif kargo existing karena CHROME_BIN kosong.
Kedua kasus HTTP tarif tetap lulus; auth, glosarium, RMB dan import-guide juga
berjalan. Tidak menjalankan glossary-integration atau browser smoke terpisah.
Fixture memakai CMS hasil build dan upstream simulasi loopback, bukan API/DB
operasional. Ini tidak membuktikan integrasi provider atau seluruh UI.

Log pendamping: `/tmp/eth-cms-independent-review.log`. Setelah selesai, `lsof`
tidak menemukan proses dengan cwd di salinan review dan pemeriksaan `ps` tidak
menemukan command fixture pada path salinan tersebut. Tidak menghentikan
proses pengguna. Bukti agent terpisah ada di `/tmp/eth-cms-ci.QunOns/`.

Actionlint **1.7.12** dipasang di direktori sementara dan lulus pada workflow
kandidat. Whitespace ketiga file, tujuh target tautan README, checksum source,
dan scope perubahan package diperiksa; index tetap kosong. Tes/code aplikasi,
workflow rilis dan pekerjaan lokal lain tidak diubah oleh pendamping.

## Checksum kandidat

| File | SHA-256 |
| --- | --- |
| `.github/workflows/ci-cms.yml` | `ebe52f1e1427c9dad8178e5608ecce58adb2787e34ce29a3cd2500390e206db8` |
| `apps/cms/package.json` | `f9329309b7a1154deea6410829b6f22b27f22d5d457bc6b16f6baf86ad624251` |
| `apps/cms/README.md` | `ba69a86d30eea7b625435b7a25c4c7bc871c4b29153392e9f9cf3a315e221edc` |

## Batas dan langkah berikut

Hasil macOS/cache fixture belum membuktikan setup action atau eksekusi Ubuntu
GitHub-hosted. Fixture mewariskan environment proses sehingga salinan bersih
dan environment terisolasi diperlukan saat mengulang lokal; bukan sandbox
jaringan umum. Tidak ada pemeriksaan GitHub Settings, runtime VM, browser atau
database nyata dalam review ini. Stage/commit/push selektif menunggu instruksi
pengguna. Setelah PR, tunggu Check CMS selesai hijau sebelum merge; check
yang tersedia belum otomatis menjadi gerbang merge wajib.
