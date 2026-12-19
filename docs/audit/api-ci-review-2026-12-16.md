# Review CI API — 16 Desember 2026

## Penerimaan GitHub — diperiksa 17 Desember 2026, 08:52 WIB

Metadata API publik GitHub, dibaca melalui GET read-only pada endpoint
`commits/0dc45ab…/pulls`, `pulls/92`, `pulls/92/files`, serta `actions/runs`
dan `actions/runs/{id}/jobs`, mengonfirmasi:

- [PR #92](https://github.com/ETH-APPS/eth-web/pull/92) dari dev ke staging
  sudah merged **16 Desember 17:21:34 WIB**. Scope tepat 1 commit/3 file:
  workflow API, helper dan README API. Head
  `0dc45ab931104437e43909572ba7323ffb95b1b0`, merge SHA
  `8de816d8c393a1ee010897f85786d1c5962bf106`.
- [Check API run 49773944299](https://github.com/ETH-APPS/eth-web/actions/runs/49773944299)
  event pull_request, attempt 1, completed/success. Job ubuntu-latest
  **17:21:30–17:22:50 WIB**: inisialisasi PostgreSQL, setup/install,
  pemilihan fixture, validate/generate, lint, full typecheck, migration,
  spec, HTTP/integration, build dan cleanup container semuanya success.
  Tidak ada langkah inti skipped. Log assertion tidak diunduh; jumlah 236
  tetap bukti pengulangan lokal di bawah, bukan hitungan ulang di runner.
- [Rilis staging run 49773971112](https://github.com/ETH-APPS/eth-web/actions/runs/49773971112)
  event push pada merge SHA tersebut, completed/success. Job pada runner
  `eth-apps-production` **17:21:40–17:29:27 WIB**; release stack dan storage
  capacity/maintenance step sama-sama success.

**Catatan gerbang merge:** PR merged sebelum Check API selesai, bahkan
sebelum langkah checkout pada job tersebut. Ini membuktikan run ini tidak
ditunggu sampai success sebelum merge. Tidak membuktikan semua rules kosong
atau tidak ada bypass; konfigurasi Settings belum diperiksa. Risiko berikutnya
adalah perubahan dapat mulai dirilis ketika tes PR belum memberikan hasil.
Required checks tetap backlog yang memerlukan akses pengelola; sementara itu
operator menunggu semua check terkait selesai hijau sebelum merge.

Keberhasilan CI API kini terbukti pada runner GitHub-hosted. Keberhasilan
workflow rilis belum merupakan pembandingan independen image ID, source label,
container atau health aplikasi VM sesudah merge. Tidak ada akses/perubahan VM,
rerun workflow, commit/push atau merge oleh pendamping pada pemeriksaan ini.
Checkpoint lokal di bawah adalah riwayat sebelum penerimaan GitHub.

## Checkpoint review lokal

Pemeriksaan pendamping selesai **17:12 WIB** pada `dev`, HEAD
`edcd98180e81e8ae718084fa5a72997e32aad294`. Tidak ditemukan temuan yang
menghalangi penyiapan commit pada tiga file kandidat. Ini penerimaan lokal;
belum ada run GitHub Check API yang diperiksa. Tidak ada stage, commit, push,
deployment, akses VM, atau perubahan database pengguna dari review ini.

## Source yang diperiksa

- [Workflow](../../.github/workflows/ci-api.yml): PR ke dev/staging/main
  dengan filter API/dependency/workflow, serta dispatch manual. Runner
  GitHub-hosted ubuntu-latest, timeout 30 menit, contents read, checkout
  tanpa kredensial persisten, dan pembatalan run lama per PR/ref. PostgreSQL
  17 memiliki credential sintetis, host port acak, healthcheck terbatas dan
  tmpfs data. Tidak merujuk VM atau secret aplikasi.
- [Helper](../../apps/api/ci/run.sh): memastikan container ID, label, image,
  health, tmpfs dan pemetaan port fixture sebelum membuat URL localhost.
  Menolak dotenv aplikasi; command berjalan dengan environment terbatas,
  dotenv kosong, JWT sintetis dan scheduler live nonaktif. Ini guard
  operasional, bukan sandbox jaringan umum atau pertahanan terhadap kode
  PR yang sengaja mengabaikan helper.
- [README API](../../apps/api/README.md): command dan batas cakupan sesuai
  source. Tidak ada perubahan aplikasi, migration, dependency atau lockfile
  dalam tiga file kandidat.

## Pengulangan independen

Salinan `/private/tmp/eth-api-ci-review.cd7axlwv` dibuat dari git archive HEAD
dan ditimpa hanya tiga file kandidat, tanpa dotenv aplikasi. Node 24.18.1
dan pnpm 12.14.0. Frozen install offline memakai cache fixture agent di
`/tmp/eth-api-ci.SpXzeo/home`; upaya awal dengan HOME kosong terhenti karena
metadata cache tidak lengkap. Pengulangan ini tidak membuktikan unduhan atau
cache pada runner GitHub baru. Agent pelaksana melaporkan frozen install
biasa berhasil secara terpisah.

Container review `eth-api-review-a8c9c74b1c` memakai PostgreSQL 17 disposable,
tmpfs dan port acak yang hanya dipublish ke loopback Mac. Docker shim dalam
fixture menunjuk socket OrbStack lokal; workflow asli tidak diubah. Command
berikut semuanya exit 0:

1. `pnpm --filter api install --frozen-lockfile --offline`.
2. `bash apps/api/ci/run.sh db:validate`, lalu `db:generate`.
3. `bash apps/api/ci/run.sh lint`: 0 warning, 0 error.
4. `bash apps/api/ci/run.sh exec tsc --noEmit -p tsconfig.json`.
5. `bash apps/api/ci/run.sh db:migrate:deploy`: 16 migration diterapkan.
6. `bash apps/api/ci/run.sh test`: 14 tes dalam 2 file lulus.
7. `bash apps/api/ci/run.sh test:e2e`: 222 tes dalam 12 file lulus.
8. `bash apps/api/ci/run.sh build`.

Total **236 tes lulus, 0 gagal, 0 skip**. Dua pemeriksaan negatif menolak
port yang salah dan salinan yang berisi dotenv sintetis sebelum migration.
Container review sudah dihapus. ID dan waktu mulai `postgres-local` sama
sebelum dan sesudah pengulangan. Tidak menggunakan database existing.
Log fixture: `/tmp/eth-api-ci-independent-review.log`.

Actionlint 1.7.12, `bash -n` dan whitespace tiga file kandidat lulus.
Index tetap kosong. Pekerjaan lokal lain dipertahankan; trailing whitespace
existing di tes browser web tidak disentuh dan bukan bagian kandidat API.

## Checksum kandidat

| File | SHA-256 |
| --- | --- |
| `.github/workflows/ci-api.yml` | `c5f09506da8fb272fd4fd8a5780090a7a4f7ec8276e1821b860fed6472d125fd` |
| `apps/api/ci/run.sh` | `9eafa41902277a732da91a5122b010df5d0967e6c09006324d9013a19bc33974` |
| `apps/api/README.md` | `044d3a18a98208ab2e5b17183c7ef5cc456bc5f995760ecf53eaf562514e430f` |

## Batas dan langkah berikut

Belum membuktikan setup service, port mapping, cache atau job lengkap pada
Ubuntu GitHub-hosted. Suite ini juga tidak membuktikan provider nyata,
browser, semua jalur aplikasi atau upgrade database lama. Required checks,
approval dan bypass GitHub belum diverifikasi. Filter paths perlu ditinjau
bersama aturan required checks agar PR yang dilewati tidak tertahan pending.

Langkah berikut adalah commit selektif tiga file kandidat, lalu push ke dev
dan pemeriksaan run PR oleh pengguna. Workflow CI tidak melakukan deploy;
merge ke staging tetap dapat memicu workflow rilis yang terpisah.
