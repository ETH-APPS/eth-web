# Web staging dan alur branch

**Kondisi per 30 November 2026.** Web staging aktif di
`https://staging.ethcargoindo.com` dan sudah pulih dari tabrakan alias Docker.
Status seluruh layanan dan SHA runtime ada di
[ringkasan deployment](../deploy/README.md).

**Checkpoint integrasi artikel:** image web staging `6dac0ca92e51` healthy,
tetapi artikel merespons 502 karena URL API dan koneksi network belum dipasang.
Compose baru di repository menetapkan `NUXT_API_BASE_URL=http://api:3001` dan
menambahkan external network `eth-cms-staging_egress` dengan key `article-api`.
Alias `web-staging` pada `eth-web_default` tetap dipertahankan tanpa alias `web`.
Web tidak bergabung ke network database dan API tidak bergabung ke gateway.
Pemasangan/pemulihan VM masih menunggu hasil operator; tabel snapshot di bawah
mendahului rilis integrasi artikel.

## Branch kerja dan promosi

Pengembangan fitur dan perbaikan rutin dilakukan langsung di `dev`. Tidak perlu
membuat branch baru kecuali ada kebutuhan isolasi atau permintaan pengguna.

Perubahan diajukan melalui PR `dev` → `staging`, lalu `staging` → `main`.
Pengguna melakukan review, approval, dan merge langsung di GitHub. Agent hanya
push pekerjaan ke `dev` dan menyiapkan PR; agent tidak push langsung atau merge
sendiri ke kedua branch rilis tersebut.

| Branch | Fungsi | Deployment |
| --- | --- | --- |
| `dev` | Pengembangan sehari-hari | Tidak ada deploy otomatis. |
| `staging` | Pengujian kandidat rilis yang disetujui | Web dan CMS/API staging sesuai filter workflow. |
| `main` | Sumber rilis production | Web pada setiap push; CMS/API sesuai filter workflow. |

Bandingkan isi file untuk memastikan branch memakai kode yang sama. Merge PR
bisa menghasilkan SHA berbeda tanpa perbedaan source tree. Environment tetap
memakai domain, database, dan secret masing-masing. SHA image live dicatat
terpisah dari head branch agar commit dokumentasi tidak dianggap sebagai rilis.

Saat promosi CMS/API, exact SHA dan image yang dipersyaratkan helper harus sudah
diuji dan masih aktif di staging. Branch `prod` serta branch tugas lama hanya
menyimpan riwayat dan tidak digunakan untuk rilis baru.

Helper CMS/API di repository mendukung SHA baru hasil merge PR ke `main` dengan
memetakan source ke artifact yang sedang healthy di staging. SHA artifact wajib
ada di riwayat kedua branch dan seluruh source tree harus identik dengan `main`.
Image/tag tetap milik SHA staging; manifest mencatat SHA production dan artifact
secara terpisah. Bila source berbeda, deploy dan uji kandidat yang cocok di
staging dahulu, termasuk dispatch staging bila filter path melewati perubahannya.
Aktivasi helper baru pada VM masih perlu diverifikasi; push tidak memasangnya.
Ikuti [runbook aktivasi](../deploy/cms-production.md#aktivasi-perbaikan-promosi-merge-pr).
Deployment web membangun image dari source branch tujuan.

## Konfigurasi web staging

| Bagian | Konfigurasi aktif |
| --- | --- |
| Project / service Compose | `eth-web-staging` / `staging-web` |
| Container | `eth-web-staging-staging-web-1` |
| Image | `eth-web-staging:cf98975b8b30` |
| Exact SHA runtime | `cf98975b8b3082be2caf6a175d624b6dedf7794d` |
| Network gateway | `eth-web_default` |
| Alias | Nama container, `staging-web`, `web-staging`; tanpa `web`. |
| Route Caddy | `staging.ethcargoindo.com` → `web-staging:3000` |
| Origin aplikasi | `NUXT_PUBLIC_SITE_URL=https://staging.ethcargoindo.com` |
| Indeks mesin pencari | `X-Robots-Tag: noindex, nofollow` |
| Sumber artikel | Katalog lokal; belum terhubung API artikel. |
| Secret Ducking | Tidak dipasang; endpoint produk mengembalikan 503 sebelum upstream. |

Nama service `staging-web` mencegah Docker membuat alias implisit `web` yang
juga dipakai production. Container legacy service `web` sudah dihapus setelah
dipastikan terputus dari seluruh network. Konfigurasi Caddy production dan
resource production tidak diubah dalam pemulihan ini.

## Helper deployment

| File | Lokasi VM | Owner/mode |
| --- | --- | --- |
| `deploy/deploy-web-staging.sh` | `/usr/local/sbin/deploy-eth-web-staging` | `root:root 0755` |
| `deploy/web-staging.compose.yaml` | `/etc/eth-web/staging/web.compose.yaml` | `root:root 0644` |
| `deploy/github-runner-web-staging.sudoers` | `/etc/sudoers.d/github-runner-deploy-eth-web-staging` | `root:root 0440` |

Helper menerima exact SHA melalui stdin, memeriksa head `staging`, membuat
worktree bersih, dan membandingkan helper/Compose terpasang dengan source.
Perubahan kedua file itu harus dipasang dan divalidasi di VM sebelum PR yang
memakainya digabungkan ke `staging`. Push tidak mengganti salinan root-owned.

Deploy memakai service `staging-web` di seluruh jalur, termasuk rollback dan
cleanup bootstrap gagal. Container legacy running maupun stopped ditolak.
Container baru wajib memiliki alias `web-staging` tanpa `web` pada network
gateway. Rollback memakai image sebelumnya dengan Compose baru; jangan
menghidupkan kembali service `web` atau memasang Compose lama.

## Verifikasi pemulihan

[Workflow pemulihan](https://github.com/ETH-APPS/eth-web/actions/runs/46351350470)
untuk SHA runtime di atas selesai sukses. Container baru healthy dan revision
image sesuai exact SHA. File VM cocok byte per byte dengan source, Bash/Compose
valid, dan seluruh pengujian helper lokal lulus.

HTTPS staging untuk health, Home, artikel `airwaybill-adalah`, dan sitemap
merespons 200 dengan header `noindex, nofollow`. Artikel dirender di HTML server;
canonical Home/artikel memakai domain staging. Sitemap berisi 26 URL dan semua
memakai origin staging.

Web production tetap memakai canonical `https://ethcargoindo.com`, sitemap
26 URL dengan origin production, dan health `status=ok`. CMS kedua environment
merespons health publik `status=ok`; readiness API/database masing-masing
mengembalikan `data.status=ok`. ID container production, gateway, Named Tunnel,
serta CMS/API/PostgreSQL staging tetap sama dengan baseline.

## Pengembangan berikutnya

Cloudflare Access belum aktif; staging sementara dapat diakses publik dengan
`noindex`. Backup berkelanjutan dan penerimaan browser/konten CMS production
belum lengkap. Integrasi artikel publik ke API mengikuti
[rencana frontend artikel](article-cms/02-frontend-plan.md) setelah kebutuhan CMS
production dipenuhi. Pekerjaan tersebut dimulai di `dev` dan dipromosikan melalui
PR yang disetujui pengguna.
