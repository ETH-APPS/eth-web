# Web staging dan alur branch

**Routing 6 Desember 2026:** published application `staging.ethcargoindo.com`
langsung ke `http://web-staging:3000`. Caddy sudah dihentikan; halaman, artikel,
API, aset, sitemap, canonical staging, dan noindex tetap lulus. Header noindex
berasal dari build `NUXT_NOINDEX=true`. Lihat
[catatan cutover](deployment/direct-tunnel-cutover-plan.md).

**Diperbarui 1 Desember 2026.** Operator mengonfirmasi rilis terpadu
`dev` → `staging` → `main` semalam berhasil tanpa masalah. Web staging berada di
`https://staging.ethcargoindo.com`. Status seluruh layanan, source rilis, dan
snapshot runtime ada di
[ringkasan deployment](../deploy/README.md).

Alur rilis memakai [launcher dan workflow terpadu](deployment/release-flow.md).
Bootstrap launcher sudah selesai pada VM existing. Payload helper dan Compose
otomatis mengikuti exact SHA rilis; pemasangan manual per PR tidak diperlukan.

**Riwayat pemulihan artikel, 30 November sebelum migrasi launcher:** image web
staging `6dac0ca92e51` tetap dipakai saat pemulihan 502 akibat URL API dan
koneksi network yang belum dipasang. Compose dari `b035bca` sudah dipasang
operator, menetapkan `NUXT_API_BASE_URL=http://api:3001` dan
menambahkan external network `eth-cms-staging_egress` dengan key `article-api`.
Alias `web-staging` pada `eth-web_default` tetap dipertahankan tanpa alias `web`.
Web tidak bergabung ke network database dan API tidak bergabung ke gateway.
Operator mengonfirmasi `/api/article-homepage` dan `/artikel` melalui gateway
staging HTTP 200 pada 08:13 UTC. Status setelah migrasi sudah diperbarui melalui
konfirmasi keberhasilan rilis kedua environment pada 1 Desember.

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
| `staging` | Pengujian kandidat rilis yang disetujui | Satu workflow: CMS/API dahulu, kemudian web, setiap push. |
| `main` | Sumber rilis production | Satu workflow: promosi CMS/API dahulu, kemudian web, setiap push. |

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
staging dahulu. Workflow terpadu membangun kandidat CMS setiap push, termasuk
perubahan yang hanya menyentuh web/dokumentasi.
Sesudah bootstrap, launcher menyinkronkan payload helper dan Compose dari SHA
pemicu secara otomatis. Pemasangan helper legacy dijelaskan sebagai riwayat di
[runbook CMS](deployment/cms-production.md#aktivasi-perbaikan-promosi-merge-pr).
Deployment web membangun image dari source branch tujuan.

## Konfigurasi web staging

| Bagian | Konfigurasi / snapshot |
| --- | --- |
| Project / service Compose | `eth-web-staging` / `staging-web` |
| Container | `eth-web-staging-staging-web-1` |
| Image sebelum migrasi launcher | `eth-web-staging:6dac0ca92e51`; bukan snapshot rilis terakhir. |
| Exact SHA runtime sebelum migrasi | `6dac0ca92e51eb700213d529ecb43d1eb6ae7047` |
| Network tunnel | `eth-web_default` (key Compose `gateway` tetap dipakai sebagai nama network) |
| Alias | Nama container, `staging-web`, `web-staging`; tanpa `web`. |
| Published application route | `staging.ethcargoindo.com` → `http://web-staging:3000` |
| Origin aplikasi | `NUXT_PUBLIC_SITE_URL=https://staging.ethcargoindo.com` |
| Glosarium | Compose staging meneruskan `NUXT_PUBLIC_GLOSSARY_ENABLED=true`. Compose production mengaktifkan flag yang sama secara terpisah setelah rilis production; default aplikasi di luar konfigurasi tersebut tetap `false`. |
| API artikel | `NUXT_API_BASE_URL=http://api:3001` melalui `eth-cms-staging_egress`. |
| Indeks mesin pencari | `X-Robots-Tag: noindex, nofollow` |
| Sumber artikel | API staging; endpoint homepage artikel dan halaman `/artikel` HTTP 200. |
| Secret Ducking | Sebelum rilis yang mengaktifkan produk, pasang `/etc/eth-web/staging/ducking.env` sebagai `root:root 0600`. Compose staging meneruskan `NUXT_DUCKING_SIGNING_SECRET` dari file tersebut ke container. |

### Aktivasi produk Ducking di staging

Sebelum merge PR yang mengaktifkan `env_file` staging, operator memasang secret
baru yang sudah diverifikasi dengan Ducking. Jalankan di VM; prompt tidak
menampilkan nilai yang diketik dan nilai tidak masuk shell history:

```bash
read -r -s -p 'Ducking signing secret: ' ducking_secret; printf '\n'
printf 'NUXT_DUCKING_SIGNING_SECRET=%s\n' "$ducking_secret" \
  | sudo install -o root -g root -m 0600 /dev/stdin /etc/eth-web/staging/ducking.env
unset ducking_secret
sudo stat -c '%U:%G %a' /etc/eth-web/staging/ducking.env
```

Output `stat` harus `root:root 600`. Jangan menjalankan `cat`, `docker compose
config` tanpa `--quiet`, atau `docker inspect` untuk menampilkan environment
container. Setelah merge dan deploy berhasil, uji satu request produk staging
serta tampilan Home. Domain staging masih publik; request produk yang melewati
cache dapat dikenakan biaya Ducking.

Nama service `staging-web` mencegah Docker membuat alias implisit `web` yang
juga dipakai production. Container legacy service `web` sudah dihapus setelah
dipastikan terputus dari seluruh network. Konfigurasi Caddy production dan
resource production tidak diubah dalam pemulihan ini.

## Helper deployment

| File | Lokasi VM | Owner/mode |
| --- | --- | --- |
| `deploy/release/launcher.sh` | `/usr/local/sbin/deploy-eth-staging` (stack) dan `/usr/local/sbin/deploy-eth-web-staging` (legacy) | `root:root 0755` |
| `deploy/release/deploy-stack.sh` | `/var/lib/eth-release/stack-staging/v2-<sha>/helper.sh` | `root:root 0755` |
| `deploy/compose/apps.compose.yaml` | `/etc/eth-web/staging/web.compose.yaml`, profil `web-staging` | `root:root 0644` |
| Secret Ducking staging | `/etc/eth-web/staging/ducking.env` | `root:root 0600`; tidak masuk Git |
| `deploy/sudoers/github-runner-web-staging.sudoers` | `/etc/sudoers.d/github-runner-deploy-eth-web-staging` (legacy) | `root:root 0440` |

Launcher menerima exact SHA melalui stdin, memeriksa head `staging`, mengambil
payload dan Compose dari SHA itu, lalu memvalidasi/sinkronisasi sebelum eksekusi.
Pada v2 launcher memverifikasi seluruh bundle; helper membuat worktree build bersih.
Sesudah bootstrap v2, perubahan rutin payload ikut
rilis tanpa pemasangan manual; launcher stabil tetap menjadi file infrastruktur.

Deploy memakai service `staging-web` di seluruh jalur, termasuk rollback dan
cleanup bootstrap gagal. Container legacy running maupun stopped ditolak.
Container baru wajib memiliki alias `web-staging` tanpa `web` pada network
gateway. Rollback memakai image sebelumnya dengan Compose baru; jangan
menghidupkan kembali service `web` atau memasang Compose lama.

Helper di repository kini memeriksa URL/network API runtime dan menolak koneksi
ke API production. Sebelum dianggap sukses, `/api/article-homepage` dan `/artikel`
harus merespons HTTP 200 langsung dari container target. Probe helper tidak lagi
memerlukan gateway; uji HTTPS publik dilakukan terpisah setelah rilis/cutover.
Kegagalan setelah swap memicu rollback/cleanup existing, meskipun container
berstatus healthy.

## Riwayat verifikasi pemulihan alias Docker

[Workflow pemulihan](https://github.com/ETH-APPS/eth-web/actions/runs/46351350470)
untuk SHA `cf98975b8b3082be2caf6a175d624b6dedf7794d` selesai sukses.
Snapshot ini mendahului integrasi artikel dan migrasi launcher. Container baru
healthy dan revision image sesuai exact SHA. File VM cocok byte per byte dengan source, Bash/Compose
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
belum lengkap. Artikel publik sudah membaca API dan rilis pipeline kedua
environment sudah dikonfirmasi berhasil; lanjutkan penerimaan konten/metadata
berdasarkan
[rencana frontend artikel](article-cms/02-frontend-plan.md). Pekerjaan berikutnya
dimulai di `dev` dan dipromosikan melalui PR yang disetujui pengguna.
