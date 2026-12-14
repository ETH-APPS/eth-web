# Pengaturan harga pengiriman kalkulator kargo

**Status 10 Desember 2026:** implementasi lokal di `dev`; belum dirilis. Fitur ini
dipakai form estimasi kargo di beranda `/`, halaman `/calculator`, dan pemakai
`RateEstimator` lain yang mengaktifkan `showShippingPriceField`.

## Perilaku produk

FCL, LCL, dan Air Cargo memiliki pengaturan terpisah. Satuan yang sudah dipakai
kalkulator tetap: FCL/LCL dalam Rp/m³ dan Air Cargo dalam Rp/kg. Editor berizin
`CMS_ACCESS` membuka menu **Konten → Tarif kargo** (`/tarif-kargo`) dan memilih
salah satu mode untuk tiap layanan:

| Mode | Tampilan publik | Nilai yang dihitung |
| --- | --- | --- |
| `MANUAL` | Input harga pengiriman seperti sekarang | Angka yang dimasukkan pengunjung |
| `FIXED` | Satu harga tetap, terlihat tetapi tidak dapat diubah | Angka tunggal dari CMS |
| `DROPDOWN` | Pilihan berlabel, misalnya Baterai/Kain | Harga opsi yang dipilih pengunjung |

Saat migration pertama kali diterapkan, ketiga layanan mulai dengan mode
`MANUAL`. Simpan pada satu layanan langsung mengubah respons publik berikutnya,
tanpa deploy ulang web. Halaman yang sudah terbuka memakai snapshot yang telah
dimuat sampai pengunjung memuat ulang. Jika API pengaturan gagal, form tidak
menghitung tarif lama secara diam-diam; pengunjung melihat pesan untuk mencoba
lagi atau menghubungi CS.

Label opsi dropdown bebas diisi editor dan unik dalam satu layanan. Satu layanan
dapat memiliki 1–20 opsi. Harga tetap maupun harga opsi berupa rupiah bulat
positif, maksimal Rp2.147.483.647 per satuan. Kalkulasi volume, berat, dan jumlah
box yang sudah ada tidak berubah.

## Data dan API

Migration `20261210140300_cargo_shipping_rates` menambah
`CargoShippingRate` per `ShippingMethod`. `version` dipakai untuk menolak
penyimpanan dari tab yang sudah usang. Respons tetap memakai envelope API
`{ request_id, data }` dan `Cache-Control: no-store`.

| Endpoint | Akses | Fungsi |
| --- | --- | --- |
| `GET /cargo-rates` | Publik | Tiga konfigurasi lengkap dalam urutan FCL, LCL, AIR |
| `GET /cms/cargo-rates` | `CMS_ACCESS` | Baca konfigurasi untuk editor |
| `PUT /cms/cargo-rates/:service` | `CMS_ACCESS` | Ganti satu konfigurasi; `:service` = `FCL`, `LCL`, atau `AIR` |

Contoh body harga tetap:

```json
{"mode":"FIXED","fixedPrice":500000,"options":[],"expectedVersion":1}
```

Mode manual mengirim `fixedPrice: null` dan `options: []`. Mode dropdown
mengirim `fixedPrice: null` serta opsi `{ id, label, price }` dengan UUID stabil.
Konflik versi menghasilkan 409 `CARGO_RATE_VERSION_CONFLICT`; editor harus
memuat ulang versi server dan meninjau isian sebelum menyimpan lagi. Validasi
input menghasilkan 400 `VALIDATION_ERROR`. BFF CMS memakai sesi dan pemeriksaan
same-origin; BFF web publik hanya meneruskan endpoint GET tanpa credential
browser.

## Rilis dan verifikasi

Rilis API dan migration lebih dahulu, lalu CMS dan web. Periksa
`GET /cargo-rates` menampilkan tiga mode `MANUAL` sebelum mengalihkan web;
sesudahnya uji satu layanan pada tiap mode di staging. Promosi tetap melalui PR
`dev` → `staging` → `main` oleh pengguna sesuai [alur rilis](deployment/release-flow.md).
Rollback aplikasi tidak menghapus tabel pengaturan. Web versi baru memerlukan
API baru; jika API tidak tersedia, kalkulator menampilkan pesan gagal memuat.

Verifikasi lokal: Prisma validate/generate, build/lint/type-check API,
type-check/build CMS dan web, tes HTTP API dengan PostgreSQL sementara,
tes BFF serta editor CMS, tes SSR beranda dan `/calculator`, tes browser pada
320/390/768/1023/1024/1280/1440px, dan `git diff --check`. Tes browser
memakai fixture lokal; tidak membuktikan deployment atau tarif produksi.
Referensi Figma khusus form tarif tidak ditemukan, sehingga verifikasi visual
berdasarkan UI existing dan aturan responsive repository.
