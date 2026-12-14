# Named Tunnel langsung ke aplikasi — hasil cutover

**6 Desember 2026 (WIB):** tujuh route aktif sudah menuju container aplikasi
langsung. Operator menghentikan lalu menghapus `eth-web-gateway-1`. Seluruh
37 pemeriksaan HTTPS setelah penghentian lulus. Dry-run storage sebelum dan
sesudah stop lulus tanpa kandidat cleanup. Operator mengarsipkan konfigurasi
lama, memperbarui root Compose, dan menghapus file Caddy aktif. Output Docker
setelah cleanup menunjukkan seluruh aplikasi/database healthy; Named Tunnel running.

## Route aktif

Semua service URL berikut memakai HTTP internal pada network Docker
`eth-web_default`. HTTPS publik ditangani Cloudflare. Nama key network
`gateway` pada Compose aplikasi tetap menjadi nama konfigurasi jaringan,
bukan dependensi container Caddy; tidak perlu rename atau recreate network.

| Published application | Service URL | Header / perilaku |
| --- | --- | --- |
| `crm-staging.ethcargoindo.com` | `http://crm-staging:3000` | Noindex aplikasi |
| `staging.ethcargoindo.com` | `http://web-staging:3000` | Noindex build; canonical staging |
| `cms-staging.ethcargoindo.com` | `http://cms-staging:3000` | Noindex aplikasi; sesi CMS |
| `crm.ethcargoindo.com` | `http://crm-production:3000` | Noindex aplikasi |
| `ethcargoindo.com` | `http://web:3000` | Tanpa noindex; canonical production |
| `cms.ethcargoindo.com` | `http://cms-production:3000` | Noindex aplikasi; sesi CMS |
| `www.ethcargoindo.com` | `http://web:3000` | 301 ke apex; path/query tetap |

Route `revamp-preview.ethcargoindo.com` dihapus oleh pengguna sebagai pengganti
rencana memindahkannya. Penghapusan DNS record preview tidak diinspeksi langsung
oleh agent. Hostname `api`, `member`, dan `cdn` tidak termasuk perubahan ini.
Tunnel, DNS hostname aktif, origin settings, serta token existing dipertahankan.
Tidak ada Cloudflare Transform Rule baru.

## Rilis dan artifact

| Tahap | Source SHA | Bukti |
| --- | --- | --- |
| Implementasi `dev` | `8cfeb25e4b1bf1fe54b87fdbf26dcc79303fbbfd` | Header aplikasi, probe langsung, gateway opsional pada storage, root Compose tanpa Caddy |
| Staging | `a3a06f7d89c673405259152a6d60dcfd1a822977` | [PR #50](https://github.com/ETH-APPS/eth-web/pull/50), [workflow sukses](https://github.com/ETH-APPS/eth-web/actions/runs/47634033257) |
| Production | `d063b1d0884d380e01fea8972ed1cfe2e555757b` | [PR #51](https://github.com/ETH-APPS/eth-web/pull/51), [workflow sukses](https://github.com/ETH-APPS/eth-web/actions/runs/47635604271) |

Output storage operator membuktikan web production `eth-web-web:d063b1d0884d`,
web staging `eth-web-staging:a3a06f7d89c6`, serta API/CMS/CRM kedua environment
memakai artifact `a3a06f7d89c6`. SHA source production berbeda dari SHA artifact
promosi meskipun tree source sama. Migration staging tetap dilindungi storage.

Helper [web production](../../deploy/release/deploy-stack.sh), [web staging](../../deploy/release/deploy-stack.sh),
[CMS production](../../deploy/release/deploy-stack.sh), [CMS staging](../../deploy/release/deploy-stack.sh),
dan [CRM](../../deploy/release/deploy-stack.sh) tidak lagi mensyaratkan gateway. Probe container tidak
membuktikan jalur Cloudflare, sehingga pemeriksaan HTTPS publik tetap diperlukan
setelah rilis berikutnya.

## Noindex dan jaringan

CMS/CRM mengirim `X-Robots-Tag: noindex, nofollow` melalui Nitro route rules,
termasuk halaman, API, aset, dan penolakan sesi. Web staging memakai build arg
`NUXT_NOINDEX=true`; web production memakai default `false`. Mengubah runtime
env saja tidak mengubah route rules yang sudah dibangun ke image.

Operator membuktikan `cloudflared`, web, CMS, dan CRM berada pada
`eth-web_default`, dan probe dari container web menjangkau seluruh alias target.
Web tetap tersambung ke API environment masing-masing; PostgreSQL tetap pada
network internal CMS. Tidak ada port host atau proxy pengganti yang ditambahkan.
Redirect `www` sudah terjadi sebelum origin: request publik 301, sedangkan
probe lokal Caddy lama dengan Host sama 200. Sesudah cutover redirect publik
teruji lagi dengan `/about-us?probe=1`.

## Tool storage dan penghentian

Tool terpasang `/usr/local/lib/eth-release/storage-lifecycle.py` diperbarui
melalui [installer](../../deploy/install/storage.sh) dari SHA production di atas.
Launcher tidak menyinkronkan tool ini. Installer mempertahankan policy existing.
Dry-run sebelum stop: `images=0 worktrees=0 manifests=0`, 22,77 GiB dan
4.283.474 inode bebas. Sesudah stop: kandidat tetap nol, 22,77 GiB dan
4.283.476 inode bebas. Angka per path merujuk filesystem yang sama.

Operator mengonfirmasi `docker stop eth-web-gateway-1`, kemudian
`docker rm eth-web-gateway-1`. Tidak ada `compose down`, penghapusan volume,
atau recreate aplikasi/tunnel. Image `caddy:2` tidak menjadi target cleanup
lifecycle karena bukan keluarga artifact ETH yang dikelola.

Root Compose VM lama juga memuat Quick Tunnel `cloudflared --url gateway:80`.
Itu berbeda dari Named Tunnel aktif project `eth-web-named-tunnel`. Sinkronisasi
file Compose dari SHA production dilakukan tanpa `up`, `down`, atau
`--remove-orphans`. Konfigurasi lama disimpan di luar checkout sebelum file
Caddy aktif dan backup lokalnya dihapus. Operator mengonfirmasi arsip di
`/var/backups/eth-caddy-retired/20261206.O2fyhz/`, berisi:

- `compose.before.yaml`: root Compose lama, termasuk gateway dan Quick Tunnel.
- `Caddyfile`: konfigurasi host aktif sebelum penghentian.
- `Caddyfile.before-cms-staging`: backup lokal lama yang ikut dipertahankan.
- `compose.after.yaml`: root Compose dari source production.

Validasi Compose hanya menghasilkan service `web`. Source konfigurasi web untuk
rilis tetap `/etc/eth-web/web.compose.yaml` dari launcher; root Compose tidak
perlu dijalankan untuk menerapkan cleanup ini. Dua file Caddy di checkout sudah
dihapus dan source `deploy/Caddyfile` di repository juga dihapus. Arsip tersebut
mempertahankan konfigurasi operator yang tidak sama dengan baseline repository.

## Verifikasi

- 148 skenario sandbox deployment/installer/kapasitas, 32 tes lifecycle,
  dump/restore PostgreSQL 17 terisolasi, typecheck web/CMS/CRM, validasi
  Bash/Compose, dan HTTP header build lokal lulus sebelum rilis.
- Operator memeriksa halaman/health langsung pada alias origin; CMS tanpa sesi
  mengembalikan 401. Web production tanpa noindex, sedangkan staging/CMS/CRM
  membawa noindex sebelum perubahan route.
- Setiap route dipindah satu per satu dan diperiksa lewat HTTPS publik.
- Sesudah Caddy berhenti, 37 request HTTPS lulus: kedua web, API artikel,
  halaman artikel, CSS, index/child sitemap, canonical environment, redirect
  legacy, CMS login/health/401 tanpa sesi, CRM halaman/login/health/CSS, dan
  redirect `www` dengan path/query utuh.
- Setelah penghapusan container/file dan sinkronisasi Compose, health publik keenam
  aplikasi dan redirect `www` diperiksa ulang. Output Docker operator menunjukkan
  sepuluh container aplikasi/database healthy dan Named Tunnel running.

Pengguna menerima langkah login/refresh/logout CMS, tetapi agent tidak merekam
sesi browser atau menilai seluruh fungsi editor/upload sebagai bagian cutover.
Keberhasilan ini tidak membuktikan penyebab error Cloudflare sesekali yang
pernah dilaporkan pada 4 Desember; sampel saat cutover sehat dan log 15 menit
yang dikirim operator kosong, dashboard tunnel Healthy.

## Pemulihan

Gangguan satu hostname diperiksa mulai dari service URL, alias Docker, health
origin, header Host, serta log cloudflared/aplikasi. Menyalakan Caddy bukan
syarat rilis atau maintenance berikutnya. Setelah container dan file aktif
Caddy dihapus, `docker start eth-web-gateway-1` tidak lagi menjadi rollback yang
valid; pemulihan arsitektur lama memerlukan konfigurasi yang diarsipkan dan
pembuatan ulang gateway sebelum route diarahkan kembali. Jangan menjalankan
root Compose untuk mengganti web, tunnel, atau database saat investigasi.
