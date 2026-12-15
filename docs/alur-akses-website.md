# Alur akses website dari internet ke VM

**Diperbarui 6 Desember 2026.** Web, CMS, dan CRM memakai Named Cloudflare
Tunnel langsung ke container aplikasi. Caddy sudah dihentikan; 37 pemeriksaan
HTTPS setelah penghentian lulus. Bukti rilis dan cleanup ada di
[catatan cutover](deployment/direct-tunnel-cutover-plan.md).

## Saat ini: domain sendiri melalui Named Tunnel

```text
Pengunjung
  → hostname web, CMS, atau CRM
  → Cloudflare (HTTPS untuk pengunjung)
  → Named Tunnel ethcargo
  → cloudflared di VM kantor (proyek eth-web-named-tunnel)
  → container Nuxt tujuan pada network eth-web_default, port 3000
```

Respons halaman kembali lewat jalur yang sama, dari Nuxt ke pengunjung. Tunnel
dibuka **dari VM ke Cloudflare**, sehingga pengunjung tidak perlu masuk langsung
melalui router kantor. Hostname domain tetap sama jika proses tunnel mulai ulang.
`www` mendapat redirect 301 ke domain utama sebelum origin, dengan path/query
tetap utuh. Record `api`, `member`, dan `cdn` tetap milik layanan sebelumnya.
Route `revamp-preview.ethcargoindo.com` dihapus atas keputusan pengguna.

| Published application | Service URL HTTP |
| --- | --- |
| `ethcargoindo.com`, `www.ethcargoindo.com` | `http://web:3000` |
| `staging.ethcargoindo.com` | `http://web-staging:3000` |
| `cms.ethcargoindo.com` | `http://cms-production:3000` |
| `cms-staging.ethcargoindo.com` | `http://cms-staging:3000` |
| `crm.ethcargoindo.com` | `http://crm-production:3000` |
| `crm-staging.ethcargoindo.com` | `http://crm-staging:3000` |

Ini tujuh route pada tunnel `ethcargo`; DNS dan published application route
adalah dua pengaturan berbeda. Tidak ada Transform Rule baru. CMS/CRM mengirim
`X-Robots-Tag: noindex, nofollow` melalui route rules aplikasi. Web staging
dibangun dengan `NUXT_NOINDEX=true`; web production tidak membawa noindex.

Untuk section produk di Home, Nuxt juga menjalankan endpoint server yang
menghubungi gateway Ducking dengan signature privat. Browser tidak mengirim
secret ke Ducking. Detailnya ada di [alur produk Ducking](ducking-product-flow.md).

| Bagian | Tugas sederhana |
| --- | --- |
| Cloudflare | Menerima pengunjung di domain dan menyediakan HTTPS. |
| `cloudflared` | Menjaga sambungan tunnel dari VM ke Cloudflare dan meneruskan request ke service URL tiap hostname. |
| Nuxt (`web`) | Membuat dan mengirim halaman website. |
| Docker | Menjalankan `cloudflared` dan aplikasi pada network bersama; web juga memakai network API environment masing-masing. |

Nuxt mendengarkan pada port `3000` **di dalam jaringan Docker**, bukan terbuka
langsung ke internet. HTTPS publik ditangani Cloudflare; koneksi origin dari
`cloudflared` ke aplikasi memakai HTTP internal. Port Caddy lama `127.0.0.1:8080`
tidak lagi dipakai. Probe helper rilis memeriksa container langsung; pemeriksaan
HTTPS publik tetap diperlukan untuk membuktikan routing tunnel.

## Riwayat CMS staging: 29 November 2026

Bagian ini menyimpan kondisi sebelum cutover 6 Desember. Route aktif sekarang
memakai tujuan langsung pada tabel di atas; jangan memasang ulang Caddy.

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
[runbook CMS/API production](deployment/cms-production.md).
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

## Riwayat pemeriksaan jaringan VM sebelum migrasi tunnel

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
dilihat pada [Compose web](../deploy/compose/apps.compose.yaml),
[Compose web staging](../deploy/compose/apps.compose.yaml), dan
[Compose Named Tunnel](../deploy/compose/tunnel.compose.yaml). Root
[Compose](../compose.yaml) tidak lagi mendefinisikan gateway atau Quick Tunnel.
