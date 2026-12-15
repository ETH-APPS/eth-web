# Implementasi kurs RMB — urutan kerja lintas project

Status: **API, CMS dan web sudah direview; bootstrap kurs kedua environment
tersedia dan scheduler production sudah diaktifkan operator**.
Smoke browser CMS → NestJS/PostgreSQL → web dengan scheduler disabled tercatat
di [handoff web](03-web-plan.md#10-hasil-verifikasi-lokal). Aktivasi runtime
7 Desember 10.08 WIB, budget operasional Desember dan batas verifikasinya berada
di [runbook production](../deployment/cms-production.md#aktivasi-kurs-estimasi-rmb).
Pengambilan otomatis pertama masih menunggu bukti pada slot 11.00 WIB;
staging tetap fixture tanpa provider. Diperbarui 7 Desember 2026.
Keputusan bisnis mengikuti [rencana yang disepakati](../rmb-exchange-rate-plan.md).
Dokumen ini dan plan per project menjabarkan cara mengerjakannya; checkbox hanya
boleh dicentang setelah ada implementasi dan bukti verifikasi.

## 1. Baca dan kerjakan berurutan

1. Baca [AGENTS.md](../../AGENTS.md), [CONTEXT.md](../../CONTEXT.md),
   [development](../development.md), dan bagian keputusan bisnis pada
   [rencana utama](../rmb-exchange-rate-plan.md).
2. Kerjakan [01 — API](01-api-plan.md): migration, kontrak, provider, scheduler,
   budget, dan integration tests. Public/CMS API harus berfungsi sebelum UI
   dihubungkan. API plan adalah sumber kontrak wire untuk CMS dan web.
3. Kerjakan [02 — CMS](02-cms-plan.md): BFF bersesi dan pengaturan margin.
4. Kerjakan [03 — web](03-web-plan.md): BFF publik, snapshot halaman,
   kalkulasi presisi, serta ketiga halaman existing.
5. Ikuti bagian rilis di bawah setelah pemeriksaan terpadu lulus.

Semua langkah di tahap 2–4 juga membaca guidelines yang ditautkan pada plan
masing-masing. Periksa source dan staged/unstaged diff sebelum mengedit.
Pertahankan perubahan lokal yang tidak terkait. Saat plan ditulis terdapat
perubahan lain di `apps/web/nuxt.config.ts` dan dokumen deployment; jangan reset
atau membawa perubahan tersebut ke commit fitur tanpa memeriksa kepemilikannya.
Fakta source dapat berubah; verifikasi ulang sebelum mengikuti peta file.

## 2. Batas tanggung jawab

| Area | Tanggung jawab | Tidak dilakukan di area ini |
| --- | --- | --- |
| API | Ambil CNH sell, simpan sumber/margin, atur jadwal dan kuota, publikasikan snapshot | Rendering UI |
| CMS | Edit margin melalui sesi existing, preview, status sumber | Memanggil provider atau menyimpan key di browser |
| Web | Baca snapshot, tampilkan kurs, hitung estimasi dan simpan hasil per sesi halaman | Menjadwalkan provider atau menambahkan margin sendiri |
| CRM | Tidak ada perubahan fitur | Menyalin pengaturan kurs ke CRM |
| PostgreSQL | Sumber tersimpan, margin, claim percobaan, ledger budget | Cache dalam memori sebagai satu-satunya sumber kebenaran |

Tidak menambah Redis, antrean, service baru, role admin, atau package kontrak
lintas aplikasi untuk fitur ini. Frontend mempunyai tipe wire lokal yang sama
isinya dengan kontrak API; jangan mengimpor source backend/generated Prisma.
Tidak ada perubahan aplikasi pada tahap penulisan plan ini.

## 3. Nilai yang harus identik di semua project

- Provider bank BCA, mata uang `CNH`, `tt-counter`, field `sell`.
- Kurs efektif = kurs bank + margin aktif; margin awal 90 rupiah per yuan.
- Admin 50 yuan; total = `(nominal yuan + 50) × kurs efektif`.
- Kurs wire decimal string dua desimal; timestamp wire ISO UTC, tampilan WIB.
- Total dibulatkan half-up satu kali ke integer rupiah.
- Senin–Jumat 09.00/11.00/14.00 Jakarta; retry maksimal satu setelah 10 menit
  untuk gangguan sementara, jika budget melindungi slot utama mendatang.
- Batas sumber 72 jam; perubahan margin tidak mengubah umur sumber.
- CMS_ACCESS cukup untuk read/write pengaturan; tidak perlu author profile.
- API.co.id tidak dipanggil oleh CMS save, public read, startup, atau web submit.
- Hasil estimasi yang telah ditampilkan tidak diganti oleh background refresh.

## 4. Gerbang antar tahap

| Gerbang | Bukti yang diserahkan |
| --- | --- |
| API siap untuk CMS/web | Contoh GET sukses/error, PATCH dan konflik versi, OpenAPI, migration, tests, env example tanpa key |
| CMS siap | Login → ubah 90 ke 100 → save → reload tetap 100 → public API ikut berubah tanpa provider call |
| Web siap | Ketiga page memakai API, hitung ulang memakai margin baru, hasil lama tidak berubah, unavailable aman |
| Siap staging | Semua checks lulus, fixture tanpa provider, env terisolasi, matriks viewport dan overflow dicatat |
| Siap live | Header provider dan periode kuota diketahui, budget direkonsiliasi, key server, scheduler production saja |

## 5. Skenario terpadu wajib

Gunakan provider fake dan waktu terkontrol untuk verifikasi otomatis:

1. Sumber sell 2841.15 dan margin 90 → public rate `2931.15`.
2. Nominal `1000.00`, admin `50.00` → total integer `3077708`.
3. Biarkan hasil terbuka; di CMS simpan margin 100. Public API menjadi
   `2941.15`, tanpa provider call; hasil yang sudah terbuka tetap `3077708`.
4. Tekan Hitung ulang → total `3088208`, rate `2941.15`. Tidak ada margin ganda.
5. API provider timeout pada slot; satu retry jatuh tempo 10 menit kemudian.
   Dua instance menjalankan tick bersamaan → satu HTTP request per percobaan.
6. Sisa 10 hit dengan 10 slot utama mendatang → retry tidak berjalan.
   Sisa 11 hit → satu retry boleh berjalan dan sisa menjadi 10.
7. Umur sumber mencapai tepat 72 jam → public API 503 EXPIRED, tidak ada
   estimasi baru. CMS tetap dapat mengubah margin.
8. Sabtu/Minggu, development/staging, restart di luar slot, dan reload web
   tidak menambah request provider.

## 6. Rilis dan operasional

Baca [status deployment](../../deploy/README.md),
[release flow](../deployment/release-flow.md),
[web staging](../web-staging-plan.md), serta
[runbook CMS production](../deployment/cms-production.md).

- API dan CMS dirilis lebih dahulu; web lama masih memakai constant sampai
  rilis web baru. Jangan membuat perubahan breaking pada endpoint existing.
- Tambahkan migration dan konfigurasi API pada payload/Compose yang benar,
  berdasarkan file deployment existing. Key tidak diteruskan ke CMS/web.
- Staging menguji alur dengan fixture; tidak mengaktifkan scheduler live.
- Sebelum production live, verifikasi header provider dalam satu percobaan
  terkontrol yang tercatat di budget. Perbedaan `x-api-co-id` dan `x-api-key`
  tetap gerbang integrasi, bukan alasan mengirim dua request setiap slot.
- Periode reset dan sisa hit akun harus diketahui sebelum retry diaktifkan.
  Ledger menghitung request gagal secara konservatif dan tidak mengetahui
  pemakaian Postman yang tidak dilaporkan.
- Scheduler disabled sampai env, budget, dan akses jaringan siap. Sebelum
  snapshot pertama, website menampilkan status belum tersedia dan kontak CS.
- Rollback aplikasi tidak mereset margin, snapshot, atau ledger. Migration
  awal bersifat additive; jangan drop tabel ketika rollback image.
- Kerjakan di `dev`. Promosi lewat PR `dev` → `staging` → `main`, pengguna
  review/approve/merge. Jelaskan migration, aktivasi scheduler, rollback,
  dan dampak deployment; source sama tidak menjamin SHA image runtime sama.

## 7. Checklist handoff

- [x] API selesai lokal dan bukti checks ditambahkan pada 01-api-plan.
- [x] CMS selesai lokal dan bukti checks ditambahkan pada 02-cms-plan.
- [x] Web selesai lokal dan bukti checks ditambahkan pada 03-web-plan.
- [x] Skenario perubahan margin CMS → NestJS/PostgreSQL → web diverifikasi lokal.
- [ ] Verifikasi staging dan provider live sebelum rilis; smoke web lokal tidak
  mengaktifkan scheduler dan bukan uji ulang skenario scheduler bagian 5.
- [x] Batas verifikasi nyata provider dan deployment dicatat tanpa secret.
- [x] Dokumen utama dan indeks docs mencerminkan status implementasi yang sebenarnya.
