# Rencana aman: Cloudflare Tunnel langsung ke container

**Diperbarui 6 Desember 2026 (WIB). Belum ada route atau container VM yang
diubah.** Rencana ini memindahkan semua *published application route* pada
Named Tunnel `ethcargo` langsung ke aplikasi, lalu mematikan Caddy. Pengguna
memilih mempertahankan `noindex` lewat aplikasi, tanpa Cloudflare Transform
Rule. Kode kandidat di repository belum dirilis ke VM.

## Keputusan untuk sesi pertama

Uji **satu hostname staging** melalui jalur
`Browser → Cloudflare HTTPS → Named Tunnel → cloudflared → container aplikasi`.
Biarkan Caddy `gateway` tetap berjalan sebagai tujuan rollback selama seluruh
route diuji. Rilis dulu perubahan helper dan aplikasi lewat alur PR yang biasa;
jangan mematikan gateway sebelum semua route dipindah dan lifecycle storage
terpasang dari SHA baru. Jangan menjalankan `docker compose down`.

Pemilihan hostname pertama mengikuti hasil inventaris, bukan asumsi dari dokumen.
`crm-staging.ethcargoindo.com` adalah kandidat awal karena aplikasi CRM masih
halaman *Segera hadir*; bila pemakaiannya ternyata penting malam itu, pilih
`staging.ethcargoindo.com`. Selesaikan dan amati satu hostname sebelum berpindah
ke hostname berikutnya. Production adalah tahap terpisah setelah staging lulus.

## Peta target yang perlu dicocokkan dengan keadaan live

Semua URL di bawah adalah **calon service URL HTTP di dashboard tunnel**,
bukan URL publik. `cloudflared` dan container ini harus sama-sama berada di
network Docker `eth-web_default`; alias dan port harus dibuktikan di VM.

| Hostname | Calon service URL | Perilaku yang harus tetap ada |
| --- | --- | --- |
| `crm-staging.ethcargoindo.com` | `http://crm-staging:3000` | `X-Robots-Tag: noindex, nofollow`; halaman dan health |
| `staging.ethcargoindo.com` | `http://web-staging:3000` | `X-Robots-Tag: noindex, nofollow`; artikel, canonical staging |
| `cms-staging.ethcargoindo.com` | `http://cms-staging:3000` | `X-Robots-Tag: noindex, nofollow`; login dan sesi |
| `crm.ethcargoindo.com` | `http://crm-production:3000` | `X-Robots-Tag: noindex, nofollow` |
| `ethcargoindo.com` | `http://web:3000` | Tidak diberi `noindex`; artikel dan canonical production |
| `cms.ethcargoindo.com` | `http://cms-production:3000` | `X-Robots-Tag: noindex, nofollow`; login dan sesi |
| `www.ethcargoindo.com` | `http://web:3000` | Redirect 301 ke apex dengan path/query tetap utuh |
| `revamp-preview.ethcargoindo.com` | `http://web:3000` | Fallback web existing; verifikasi akses dan SEO sebelum pindah |

Hostname `api`, `member`, `cdn` berada di luar cutover ini. Jangan mengubah
DNS atau route mereka. Caddyfile repository hanya berisi
fallback `web:3000`; sumber route aktif adalah `/opt/eth-web/deploy/Caddyfile`
di VM. Peta ini harus dibandingkan dengan file aktif serta daftar seluruh route
di dashboard Cloudflare sebelum perubahan apa pun.

Inventaris 6 Desember: delapan route di dashboard semuanya memakai
`http://gateway:80`, path CRM staging kosong, pengaturan origin CRM staging
default. CRM staging dan `cloudflared` berada di `eth-web_default`, origin
`crm-staging:3000/api/health` mengembalikan 200. Caddy aktif menambahkan
`X-Robots-Tag` pada CRM staging. Request publik `www` mendapat 301 ke apex
dengan path/query utuh, sedangkan request dengan Host sama melalui Caddy lokal
mendapat 200; redirect `www` terjadi sebelum Caddy. Ini bukti bertanggal,
bukan jaminan kondisi saat cutover.

## Gerbang sebelum mengubah route

1. Di dashboard Cloudflare, buka **Networking → Tunnels → `ethcargo` → Routes**.
   Catat setiap hostname, path, service type/URL, dan origin settings. Simpan
   screenshot atau ekspor catatan nilai lama. Jika ada override `HTTP Host Header`
   atau pengaturan origin lain yang hanya cocok untuk gateway, pastikan nilai
   yang benar untuk container target sebelum cutover. Jangan membuat tunnel
   atau DNS baru.
2. Di VM, baca Caddyfile aktif dan catat seluruh blok host, redirect, header,
   serta upstream. Periksa bahwa `cloudflared`, `gateway`, dan container target
   berjalan serta sehat; cek alias target dan `cloudflared` pada
   `eth-web_default`. Pastikan tidak ada release workflow yang sedang berjalan.
3. Baca log `cloudflared` terbaru. Laporan error Cloudflare sesekali pada
   4 Desember belum punya akar masalah yang terkonfirmasi. Bila konektor masih
   reconnect, tunnel tidak sehat, atau akses HTTPS baseline gagal, **tunda
   cutover** dan selesaikan gangguan itu dulu.
4. Ambil baseline dari luar VM untuk hostname yang akan diuji: status, body,
   `Location`, `X-Robots-Tag`, canonical, dan login bila CMS. Pastikan URL
   rollback `http://gateway:80` memang nilai route lama yang tercatat.
5. Rilis kode aplikasi dan helper yang tidak lagi bergantung pada gateway.
   Build web staging harus membawa `NUXT_NOINDEX=true`; build web production
   tidak. CMS dan CRM memakai route rule `noindex` pada kedua environment.
   Sebelum route dipindah, uji dari container langsung: health, halaman,
   asset, dan `X-Robots-Tag` pada staging/CMS/CRM. Pastikan apex web tidak
   menerima `noindex`. Jangan menganggap tes lokal sebagai bukti image VM.
6. Sebelum setiap perubahan, periksa ulang status tunnel, koneksi HTTP/2,
   log `cloudflared`, HTTPS baseline, dan antrean rilis. Log 5–6 Desember
   memperlihatkan beberapa reconnect edge; tiga koneksi terputus berdekatan
   sekitar 00.16 WIB lalu pulih. Dashboard kemudian menunjukkan Healthy,
   tetapi penyebab gangguan sesekali belum terkonfirmasi. Jika reconnect
   berlanjut atau baseline gagal, hentikan cutover dan tangani konektor dulu.

Jika inventaris live berbeda, image baru belum sehat, header/redirect belum
bisa dipertahankan, izin dashboard kurang, atau rollback belum jelas, hasil
gerbang adalah **NO-GO**.
Tidak ada perubahan route pada kondisi itu.

## Urutan cutover trafik

1. Setelah rilis staging melalui PR `dev` → `staging` diterima, pilih satu
   hostname staging. Di *published application route* yang sudah
   ada, ubah **hanya service URL** dari `http://gateway:80` ke calon URL pada
   tabel. Pertahankan hostname, path, DNS, tunnel, dan origin settings lain.
   Jika nilai lama ternyata berbeda, berhenti dan sesuaikan rencana dari
   inventaris live terlebih dahulu.
2. Segera uji dari luar VM melalui HTTPS. Untuk CRM: `/` dan `/api/health`
   harus sesuai baseline. Untuk web: `/`, `/api/health`, `/artikel`,
   `/api/article-homepage`, satu halaman artikel, sitemap, canonical, dan
   `X-Robots-Tag`. Untuk CMS: `/api/health`, `/login`, respons 401 endpoint
   terproteksi tanpa sesi, lalu login/refresh/logout di browser dengan akun
   berwenang. Cek asset, cookie, redirect, dan origin/Host yang diterima app.
3. Lihat log `cloudflared` dan log container target selama pengujian. Satu
   health 200 belum cukup: tunnel dapat sehat meski origin atau fitur aplikasi
   bermasalah. Bila seluruh pemeriksaan sesuai baseline dan tidak ada error
   baru, catat hasil dan lanjutkan hostname staging berikutnya **satu per satu**.
4. Setelah staging stabil dan alur browser diterima, rilis production melalui
   PR `staging` → `main`, lalu pindahkan CRM, web apex, dan CMS satu per satu.
   Pindahkan `www` ke `web:3000` hanya setelah redirect 301 dengan path/query
   sama teruji lagi. Pindahkan `revamp-preview` ke `web:3000` setelah baseline
   publiknya dicatat. Semua delapan route harus sudah bebas `gateway:80`
   sebelum Caddy dihentikan. Setelah rilis aplikasi berikutnya, uji HTTPS
   publik lagi karena helper hanya memeriksa container secara langsung.

### Rollback tiap hostname

Pada 502/503, loop redirect, header hilang, sesi gagal, konten salah, atau
error baru yang tidak dapat segera dijelaskan, kembalikan **service URL route
hostname yang baru diubah** ke nilai lama yang disimpan (diharapkan
`http://gateway:80`). Uji ulang HTTPS beserta header/redirect dan log.
Biarkan Caddy tetap sehat; jangan mengganti DNS, token tunnel, image, atau
database untuk rollback trafik ini. Jika rollback route tidak memulihkan
layanan, investigasi tunnel/Cloudflare dan origin berdasarkan baseline tadi.

## Mematikan Caddy setelah delapan route pindah

Perubahan repository kandidat mengganti probe Caddy pada helper
[web production](deploy-web.sh), [web staging](deploy-web-staging.sh),
[CMS production](deploy-cms-production.sh), [CMS staging](deploy-cms-staging.sh),
dan [CRM](deploy-crm.sh). Probe web/CRM baru menguji container target; probe
ini tidak membuktikan route Cloudflare, sehingga uji HTTPS publik tetap wajib.
Root [Compose](../compose.yaml) kandidat tidak lagi mendefinisikan gateway.
Jangan mengira perubahan file di repository otomatis menghentikan container VM.

[Storage lifecycle](storage-lifecycle.py) juga diubah agar gateway tidak
wajib. Tool ini **tidak disinkronkan oleh launcher rilis**; instalasi VM
`/usr/local/lib/eth-release/storage-lifecycle.py` harus diperbarui dari exact
SHA yang sudah ditinjau melalui [installer storage](install-storage-lifecycle.sh).
Installer mempertahankan policy existing. Jalankan `--dry-run` dan pastikan
tidak ada layanan wajib yang hilang serta daftar KEEP/REMOVE aman. Lakukan
ini setelah rilis kode dan sebelum gateway dihentikan. Jangan menyalin file
acak dari working tree ke `/usr/local/lib`.

Sesudah semua route memakai target langsung dan HTTPS tetap lulus, hentikan
**hanya** container `eth-web-gateway-1` lewat `docker stop` saat operator siap
rollback. Jangan `docker compose down`. Periksa kedelapan hostname, log,
workflow/maintenance berikutnya, dan `storage-lifecycle.py --dry-run` lagi.
Jika ada gangguan, `docker start eth-web-gateway-1` mengembalikan Caddy sebagai
opsi rollback, lalu route terkait dapat diarahkan kembali ke nilai lama.
Hapus container gateway hanya setelah periode pengamatan dan jalur pemulihan
dari Compose/Caddyfile lama tercatat. Sinkronkan pula root Compose VM dari
SHA yang disetujui tanpa menimpa Caddyfile aktif atau perubahan lokal lain;
jangan menjalankan `up --remove-orphans` sebelum seluruh route bebas gateway.

## Catatan operator

### Verifikasi lanjutan — 6 Desember 2026

Operator mengirim inventaris `sudo docker ps`: seluruh web/CMS/API/CRM dan
PostgreSQL healthy; Named Tunnel running; `eth-web-gateway-1` masih healthy.
Web production memakai `eth-web-web:3a37a5e09246`; web staging, CMS/API kedua
environment, dan CRM kedua environment memakai tag `b8cbdda45eb9`. Kandidat
pelepasan Caddy belum terpasang pada image tersebut. User `ethapps` memerlukan
`sudo` untuk akses socket Docker.

Caddyfile aktif kemudian dibaca dari VM: lima blok host mengarah ke CMS,
CRM, dan web staging sesuai tabel; semuanya menambahkan noindex. Fallback
`:80` mengarah ke `web:3000` tanpa noindex, mencakup apex, `www`, dan
`revamp-preview`. Semua blok memakai `encode zstd gzip`; tidak ada redirect
atau rewrite tambahan. Kondisi koneksi tunnel dan daftar route dashboard
tetap perlu diperiksa ulang sebelum cutover.

Verifikasi lokal lanjutan memakai Docker/OrbStack, tanpa akses ke VM:

- Seluruh 148 skenario sandbox helper web staging/production, CMS production, CRM, launcher,
  installer CRM, dan kapasitas build lulus. Fixture helper yang diubah tidak
  menyediakan container gateway, termasuk saat menguji kegagalan dan rollback.
  Skenario redirect web production hanya menggagalkan kandidat sehingga
  pemulihan ke image lama yang sehat juga diperiksa.
- Seluruh 32 tes lifecycle storage lulus tanpa gateway sebagai layanan wajib.
- Typecheck web, CMS, dan CRM serta validasi Bash/Compose lulus.
- HTTP pada output build lokal membuktikan `X-Robots-Tag: noindex, nofollow`
  untuk halaman, `/api/health`, dan aset CSS CMS/CRM. Build web staging baru
  dengan `NUXT_NOINDEX=true` juga lulus pada ketiga jenis route dan redirect
  legacy `/tentang`. Output web production tidak mengirim header tersebut.
- Dump/restore PostgreSQL 17 lulus pada database uji terisolasi.

Bukti lokal ini tidak menggantikan verifikasi image baru, route, sesi CMS,
dan HTTPS publik setelah rilis. Perubahan halaman artikel serta perapian
dokumentasi lain di working tree tidak termasuk kandidat pelepasan Caddy.

Dokumen ini adalah rencana, **bukan bukti kondisi live**. Jalankan pemeriksaan
VM satu perintah pada satu waktu agar output mudah dibaca; jangan menyalin
secret atau token tunnel ke catatan. Simpan waktu, hostname, nilai route
sebelum/sesudah, hasil tes, serta keputusan lanjut/rollback untuk setiap
perubahan.

Referensi Cloudflare: [routing tunnel](https://developers.cloudflare.com/tunnel/concepts/routing/),
[troubleshooting origin](https://developers.cloudflare.com/tunnel/troubleshooting/https-origins/).
Header aplikasi memakai [Nitro route rules](https://nitro.build/docs/routing#route-rules).
