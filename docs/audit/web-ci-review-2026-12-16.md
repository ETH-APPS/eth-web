# Review CI web tahap pertama — 16 Desember 2026

## Penerimaan GitHub — diperiksa 16 Desember 16:47:25 WIB

API publik GitHub read-only mengonfirmasi [PR #91](https://github.com/ETH-APPS/eth-web/pull/91)
head `edcd98180e81e8ae718084fa5a72997e32aad294`. [Check Web run 49765625142](https://github.com/ETH-APPS/eth-web/actions/runs/49765625142)
event pull_request, attempt 1, completed/success, job runner berlabel
ubuntu-latest. Job berjalan 16:36:14–16:37:08 WIB. Setup Node/pnpm/cache,
install/prepare, typecheck, tes logika dan build seluruhnya success; tidak
ada langkah inti skipped. Pemeriksaan ini membaca metadata steps, bukan
mengunduh log untuk menghitung ulang jumlah assertion di runner.

PR sudah merged **16:37:18 WIB**, merge SHA
`5e66c44ea2a199f93ff60efe81c9587f1ec10e32`. Scope PR adalah **3 commit / 16
file**, bukan hanya tiga file commit CI: paket monitoring `7fbe665…`,
penyesuaian dokumentasi Ducking `97d0f271…`, dan CI `edcd981…` ikut masuk.
Rilis staging [run 49765842414](https://github.com/ETH-APPS/eth-web/actions/runs/49765842414)
push merge SHA tersebut completed/success; release stack dan storage
maintenance masing-masing success, job 16:37:25–16:45:06 WIB pada runner VM.
Pendamping tidak membuat/merge PR, menjalankan ulang job atau deploy.

Fase CI web kini terbukti berjalan pada GitHub-hosted runner. Aturan required
checks/approval/bypass masih tidak diverifikasi; tidak menyimpulkan gagal CI
akan memblokir merge. Keberhasilan rilis bukan pemeriksaan independen image,
container atau aplikasi VM sesudah merge. Checkpoint lokal di bawah riwayat.

Kesimpulan: tidak ditemukan temuan yang menghalangi penyiapan commit pada
scope tiga file yang direview. Source masih lokal di `dev`, HEAD baseline
`97d0f271893df3aa00771821ab00b3ba603d6f31`; HEAD ini belum memuat workflow baru.
Index kosong. Pemeriksaan dimulai sekitar **16:21:43 WIB** berdasarkan waktu
tool. Belum ada commit, push, run GitHub, deployment atau akses VM dari review.

## Cakupan dan bukti source

- `.github/workflows/ci-web.yml`: PR menuju dev/staging/main dengan filter
  web, shared UI dan konfigurasi dependency relevan, serta workflow_dispatch.
  Runner ubuntu-latest, timeout 30 menit, contents read, checkout tanpa
  credential persisten, cancel run lama per PR/ref. Tidak memakai secret
  atau pull_request_target. Manual dispatch baru tersedia setelah workflow
  ada di default branch; run PR tidak perlu menunggu promosi production.
- Setup Node 24, pnpm dari packageManager root, native pnpm store cache.
  Input `cache`/`cache_dependency_path` dikonfirmasi pada action.yml yang
  dipatok. Tiga SHA action cocok dengan tag rilis resmi lewat API publik:
  checkout v6.0.3, setup-node v6.5.0, pnpm/action-setup v6.1.1.
- `apps/web/package.json`: hanya menambah `test:logic` yang memanggil empat
  file eksplisit; script existing tetap. Test artikel memakai HTTP localhost;
  sisanya menguji kalkulator, perhitungan RMB dan normalisasi/signing produk.
- `apps/web/README.md`: menjelaskan command, cakupan tahap awal dan batas
  bukti lokal versus run GitHub versus aturan merge.

Tidak ada perubahan runtime/deployment dalam paket ini. Path filter berarti
workflow dapat dilewati untuk perubahan yang tidak cocok; jika nanti dijadikan
required check, rancang gate/path-filter bersama pengelola agar check pending
tidak menghalangi PR yang seharusnya boleh lewat. Aturan branch tidak diperiksa.

## Verifikasi pendamping

Salinan sementara `/private/tmp/eth-web-ci-review.qcud0qd6` dibuat dari
git archive HEAD dan ditimpa hanya tiga file kandidat. Tanpa `.env` aplikasi,
secret, data pelanggan atau modifikasi tes browser lokal lainnya. Environment
subprocess dibatasi PATH/HOME/TMPDIR dan CI=true. Node 24.18.1, pnpm 12.14.0.

Urutan berikut semuanya exit 0:

1. `pnpm --filter 'web...' install --frozen-lockfile --offline`: dependency
   dari cache lokal, scope 2/6 workspace (web dan @eth/ui); postinstall
   menjalankan nuxt prepare. Ini tidak menguji unduhan dependency runner baru.
2. `pnpm --filter web typecheck`.
3. `pnpm --filter web test:logic`: **26 pass, 0 fail, 0 skip**.
4. `pnpm --filter web build`: output server terbentuk, build selesai 10.2s.

Log: `/tmp/eth-web-ci-review.log`. Sandbox memblokir bind localhost; sequence
fixture dijalankan dengan izin di luar sandbox. Tidak ada provider aplikasi
nyata dipanggil. Actionlint 1.7.12, whitespace tiga file termasuk workflow
untracked dan tautan lokal README diperiksa. Tidak mengulang browser/SSR/DB.
Build menampilkan warning anotasi Rollup dari output Nuxt; build tetap exit 0.

Working tree utama masih memiliki perubahan terpisah pada
`apps/web/tests/ducking-captcha-browser.test.mjs:46`, termasuk teks tambahan
`oke` dan trailing whitespace yang dilaporkan diff --check. Tidak diubah atau
disertakan di salinan kandidat. Bukan kegagalan tiga file CI yang direview,
tetapi paket ini tidak membuktikan file browser tersebut dapat berjalan.

## Checksum source yang direview

| File | SHA-256 |
| --- | --- |
| `.github/workflows/ci-web.yml` | `946bf06eb81ea2abc36db43906c59cb379323f9f8de0f55aa90dacb509b017e3` |
| `apps/web/package.json` | `ca01f27abd39e18a979b20b5212cf3c61611b4816b37bec734776113b224b51f` |
| `apps/web/README.md` | `5220e42e6b104d05ed6b7020c8786dcf276597550add54e787c5a3fcd7a94cd2` |

## Batas penerimaan

Belum membuktikan setup action/cache atau eksekusi pada Ubuntu GitHub-hosted,
keberhasilan run PR, maupun required status checks/approval/bypass. Tahap ini
tidak menguji UI/browser, SSR hasil build, DB, provider dan seluruh fitur web.
Langkah berikutnya commit hanya paket terkait, review PR dan amati run nyata.
Promosi/merge branch rilis tetap oleh pengguna; jangan deploy untuk menguji CI.

Referensi resmi yang diperiksa:
[manifest pnpm action pada SHA kandidat](https://github.com/pnpm/action-setup/blob/73e46992e05b19abd31f2f3c20e0e7370d762115/action.yml),
[checkout v6.0.3](https://github.com/actions/checkout/releases/tag/v6.0.3),
[setup-node v6.5.0](https://github.com/actions/setup-node/releases/tag/v6.5.0),
[pnpm/action-setup v6.1.1](https://github.com/pnpm/action-setup/releases/tag/v6.1.1).
