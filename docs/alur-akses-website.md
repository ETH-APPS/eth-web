# Alur akses website dari internet ke VM

Dokumen ini menjelaskan jalur yang dilewati pengunjung saat membuka frontend ETH
Cargo. Domain utama dan `www` sekarang memakai Named Cloudflare Tunnel.

## Saat ini: domain sendiri melalui Named Tunnel

```text
Pengunjung
  → ethcargoindo.com atau www.ethcargoindo.com
  → Cloudflare (HTTPS untuk pengunjung)
  → Named Tunnel ethcargo
  → cloudflared di VM kantor (proyek eth-web-named-tunnel)
  → Caddy di jaringan Docker
  → frontend Nuxt di jaringan Docker
```

Respons halaman kembali lewat jalur yang sama, dari Nuxt ke pengunjung. Tunnel
dibuka **dari VM ke Cloudflare**, sehingga pengunjung tidak perlu masuk langsung
melalui router kantor. Hostname domain tetap sama jika proses tunnel mulai ulang.
`www` diarahkan ke domain utama. Record `api`, `member`, dan `cdn` masih menuju
layanan sebelumnya.

Untuk section produk di Home, Nuxt juga menjalankan endpoint server yang
menghubungi gateway Ducking dengan signature privat. Browser tidak mengirim
secret ke Ducking. Detailnya ada di [alur produk Ducking](ducking-product-flow.md).

| Bagian | Tugas sederhana |
| --- | --- |
| Cloudflare | Menerima pengunjung di domain dan menyediakan HTTPS. |
| `cloudflared` | Menjaga sambungan tunnel dari VM ke Cloudflare dan meneruskan request ke Caddy. |
| Caddy | Menerima request dari tunnel lalu meneruskannya ke frontend. |
| Nuxt (`web`) | Membuat dan mengirim halaman website. |
| Docker | Menjalankan `cloudflared`, Caddy, dan Nuxt sebagai container yang saling terhubung. |

Nuxt mendengarkan pada port `3000` **di dalam jaringan Docker**, bukan terbuka
langsung ke internet. Caddy bisa diperiksa dari VM melalui
`http://127.0.0.1:8080/`; alamat `127.0.0.1` hanya berlaku di VM itu sendiri.
Saat ini HTTPS publik ditangani Cloudflare, sedangkan Caddy menerima HTTP di
dalam jaringan Docker.

## CMS staging: status 29 November 2026

Bootstrap staging awal memakai commit `2b85ebe`. API/CMS sekarang terverifikasi
memakai image `e16d74ac27cf`, healthy, dan PostgreSQL juga healthy.
Caddy di VM sudah mempunyai route khusus hostname staging
ke `cms-staging:3000`; permintaan lokal memakai Host staging merespons HTTP 200
dan header `X-Robots-Tag: noindex, nofollow`. Domain web utama dan `www` tetap sehat.

Jalur publik yang sudah terverifikasi untuk health endpoint dan halaman login:

```text
cms-staging.ethcargoindo.com
  → DNS Cloudflare menuju tunnel ethcargo
  → Published application route ke http://gateway:80
  → Caddy memilih cms-staging:3000 berdasarkan hostname
  → CMS → API staging internal → PostgreSQL staging
```

DNS dan route tunnel adalah dua pengaturan berbeda. Screenshot operator sudah
mengonfirmasi route staging tersimpan dan CNAME ke tunnel dibuat otomatis.
Pemeriksaan HTTPS publik agent pada `/api/health` dan `/login` mendapat HTTP 200
dengan header `X-Robots-Tag: noindex, nofollow`; health endpoint mengembalikan
`{"status":"ok"}`. Healthcheck web utama dan `www` tetap berhasil.

Cloudflare Access berfungsi membatasi pengguna sebelum mencapai CMS. Operator
menundanya karena role akun tidak memiliki izin pengaturan Access. Header
`noindex` menginstruksikan crawler untuk tidak mengindeks; URL tetap dapat
dibuka siapa pun yang mengetahuinya. Operator melaporkan akun uji, permission CMS,
profil penulis, dan login API sudah berhasil disiapkan/diverifikasi, lalu
mengonfirmasi login browser, create banner, serta publish artikel uji berhasil.
Banner sempat terhambat DNS Spaces dan pulih setelah API mendapat bridge egress
manual. Compose permanen di VM sudah dipasang dan divalidasi; image kandidat
gabungan `e16d74a` sudah aktif dan healthy. Network `internal`/`egress`, DNS,
HTTPS Spaces, dan upload banner setelah recreate sudah dikonfirmasi operator.
Workflow release berikutnya sudah terkonfirmasi sukses. Kandidat automation
`9b1e789` kemudian aktif/healthy di staging dan dipush ke `prod` setelah file/env production serta
uji backup/restore VM lulus. Setelah registrasi workflow pada default branch dan
dispatch, bootstrap run `46265438329` sukses. Origin production healthy dan
route Caddy production sudah direload; health lokal production/staging/web
masing-masing HTTP 200, kedua CMS dengan `noindex, nofollow`. Operator kemudian
menambahkan route tunnel dan CNAME production. HTTPS health/login production
terverifikasi HTTP 200 dengan `noindex`; auth/banner tanpa sesi HTTP 401, health
staging/apex/www tetap HTTP 200. Provisioning Baariq Ayumi kemudian berhasil:
`CMS_ACCESS`, profil penulis, `loginApi: OK`, dan `cmsAccess: OK`. Ini membuktikan
autentikasi serta pembacaan CMS melalui API internal, bukan sesi browser. Berikutnya
login browser/refresh/logout, backup sesudah provisioning, dan konten production
yang disetujui; prosedurnya ada di
[runbook CMS/API production](../deploy/cms-production.md).
List/detail artikel publik merespons 200 dengan metadata cover/banner pada
prefix `articles/staging`. Refresh/logout dan penolakan akses masih perlu
diverifikasi; detail ada di
[deployment CMS](cms/02-deployment-plan.md#route-caddy-tunnel-dns-dan-access).

## Alternatif masa depan: akses langsung melalui IP publik

Jalur sekarang tidak membutuhkan port website dibuka pada router atau firewall
VM. Jika kelak tunnel diganti dengan jalur langsung, alurnya menjadi:

```text
Pengunjung → ethcargoindo.com → IP publik kantor → router kantor
           → firewall VM → Caddy (HTTPS) → Nuxt
```

Untuk jalur ini, DNS domain harus menunjuk ke IP publik yang benar. Router harus
meneruskan port website `80` dan `443` ke VM; firewall VM harus mengizinkannya;
Caddy harus mendengarkan pada port tersebut dan mengurus HTTPS. **Mengganti DNS
saja belum membuka jalur website.** Port SSH bukan port website.

## Apa yang sudah diketahui dari pemeriksaan VM

- IP VM di jaringan kantor: `192.168.10.95`; alamat router: `192.168.10.1`.
- SSH dari luar berhasil lewat `103.118.175.181:58811` dan sampai ke port `22`
  VM. Ini membuktikan jalur SSH, bukan jalur website.
- Saat VM membuka internet, IP yang terlihat adalah `36.77.235.25`. Perbedaan
  dari IP SSH belum dijelaskan oleh konfigurasi router, jadi jangan memilih IP
  untuk DNS berdasarkan dugaan.
- Di VM, Caddy baru tersedia pada `127.0.0.1:8080`. Port `80` dan `443` belum
  mendengarkan di host VM.
- Firewall UFW aktif, menolak koneksi masuk secara default, dan baru mengizinkan
  SSH port `22`. Belum ada aturan website yang diubah.
- Web dan Caddy sehat; permintaan ke Caddy lokal menghasilkan HTTP `200`.

Pemeriksaan jaringan di atas hanya membaca kondisi VM saat itu. Setelahnya,
DNS domain utama telah dialihkan ke tunnel tanpa mengubah router atau firewall.

## Istilah yang sering tertukar

- **Domain/DNS:** alamat yang dicari pengunjung dan petunjuk ke mana mereka
  harus pergi. DNS tidak menjalankan website.
- **IP publik:** alamat yang dapat dituju dari internet. IP lokal
  `192.168.10.95` tidak dapat langsung dipakai sebagai tujuan DNS publik.
- **Port:** nomor pintu layanan. SSH memakai jalur tersendiri; browser biasanya
  memakai `80` untuk HTTP dan `443` untuk HTTPS.
- **Router:** jika memakai jalur langsung, meneruskan request dari IP publik
  ke VM kantor.
- **Firewall:** menentukan port masuk yang diizinkan. Router dan firewall VM
  adalah dua pemeriksaan yang berbeda.

Rincian operasional ada di
[panduan deployment](../deploy/README.md). File sumber konfigurasi repository dapat
dilihat pada [Compose web/gateway](../compose.yaml),
[Compose Named Tunnel](../deploy/named-tunnel.compose.yaml), dan
[Caddyfile](../deploy/Caddyfile). Route Caddy staging dipasang manual di VM;
perbedaannya dengan file repository dicatat pada deployment CMS.
