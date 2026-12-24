# Transisi nama container

Ini rencana operator setelah review lokal, bukan catatan deployment atau izin
mengaktifkan flag. Nama lama di audit, log, dan snapshot historis tetap valid.

| Scope | Project Compose | Service | Nama lama | Nama baru |
| --- | --- | --- | --- | --- |
| Production | `eth-web` | `web` | `eth-web-web-1` | `eth-prod-web-1` |
| Production | `eth-cms-production` | `api` | `eth-cms-production-api-1` | `eth-prod-api-1` |
| Production | `eth-cms-production` | `cms` | `eth-cms-production-cms-1` | `eth-prod-cms-1` |
| Production | `eth-crm-production` | `crm-production` | `eth-crm-production-crm-production-1` | `eth-prod-crm-1` |
| Production | `eth-cms-production` | `postgres` | `eth-cms-production-postgres-1` | `eth-prod-postgres-1` |
| Staging | `eth-web-staging` | `staging-web` | `eth-web-staging-staging-web-1` | `eth-staging-web-1` |
| Staging | `eth-cms-staging` | `api` | `eth-cms-staging-api-1` | `eth-staging-api-1` |
| Staging | `eth-cms-staging` | `cms` | `eth-cms-staging-cms-1` | `eth-staging-cms-1` |
| Staging | `eth-crm-staging` | `crm-staging` | `eth-crm-staging-crm-staging-1` | `eth-staging-crm-1` |
| Staging | `eth-cms-staging` | `postgres` | `eth-cms-staging-postgres-1` | `eth-staging-postgres-1` |
| Bersama | `eth-web-named-tunnel` | `cloudflared` | `eth-web-named-tunnel-cloudflared-1` | `eth-shared-cloudflared-1` |

`container_name` adalah nama runtime, bukan identitas Compose. Project, service,
profile, dan label Compose tetap. `1` tetap literal, bukan opsi scaling.
`migrate` tetap one-off. Helper CMS memilih `CMS_CONTAINER_PREFIX` berdasarkan
scope (`eth-prod` atau `eth-staging`). Untuk pemeriksaan operator dengan `compose
config`, pakai project/profile/env scope terkait; `eth-unscoped` hanya fallback
interpolasi template untuk profil CMS yang tidak dipilih, bukan nama rollout.

Routing tetap melalui alias `web`, `web-staging`, `cms-production`, `cms-staging`,
`crm-production`, `crm-staging`. Koneksi aplikasi tetap ke `api:3001` dan
`postgres` dalam jaringan scope yang sama. Tidak ada perubahan port host.

Contoh baca log setelah swap:

```bash
docker logs --tail 100 eth-staging-api-1
docker logs --tail 100 eth-prod-web-1
```

Saat transisi atau setelah rollback, cari nama runtime dari identitas yang tetap:

```bash
docker ps --filter label=com.docker.compose.project=eth-cms-production \
  --filter label=com.docker.compose.service=postgres --format '{{.ID}} {{.Names}}'
```

Backup menggunakan label tersebut dan memeriksa ID/health, bukan nama tampilan.

## Urutan penerapan yang diusulkan

1. Review hasil lokal. Sebelum promosi, pastikan versi helper yang dipakai dan
   keadaan recovery yang **sudah** berlaku; jangan mengubah flag untuk rename.
   Periksa bahwa nama tujuan bebas, identitas jaringan/runtime cocok, dan model
   lama masih dapat dibaca dari pointer aktif atau template baseline tepercaya.
   Jika guard menolak drift, berhenti dan investigasi. Jangan menimpa snapshot,
   mengganti checksum, atau menghapus bukti agar lolos.
2. Promosikan staging melalui alur normal. Swap aplikasi hanya menyasar service
   terkait dengan `--no-deps`. Verifikasi nama dan label, exact image ID, health,
   alias dan koneksi internal, marker, recovery, serta ID PostgreSQL dan tunnel
   yang tidak berubah. Jika swap gagal dan replay berhasil, rilis tetap gagal;
   periksa predecessor dan kondisi runtime sebelum percobaan berikutnya.
3. Setelah staging lolos review, promosikan production melalui alur normal dan
   ulangi pemeriksaan per komponen. Jangan memperluas `up` ke seluruh project.
   Jalur fallback image-only tanpa recovery tidak menjanjikan pemulihan nama
   lama; replay konfigurasi persis memerlukan snapshot yang terverifikasi.

Snapshot versi 1 lama tanpa `container_name` tetap menghasilkan nama Compose
lama; snapshot dengan nama eksplisit menghasilkan nama tersebut. Replay hanya
menyasar container aplikasi, memakai exact image ID dan jaringan existing, dan
menguji nama/hostname/alias sesuai model snapshot. Rilis berikutnya dapat membaca
pointer hasil rollback lama lalu kembali memakai nama baru.

## PostgreSQL dan tunnel: maintenance terpisah

Biarkan PostgreSQL existing dan tunnel tetap dengan nama lama saat rollout
aplikasi. Helper CMS memakai PostgreSQL existing berdasarkan label dan ID;
bootstrap hanya jika tidak ada database existing. Tunnel tidak dikelola oleh
rilis aplikasi. Jangan menjalankan rename/recreate otomatis untuk keduanya.

Jika operator ingin menerapkan nama baru pada runtime itu, jadwalkan dan review
maintenance masing-masing secara terpisah. Untuk PostgreSQL, catat ID, image,
health, network/alias, backup yang terverifikasi, dan mount `/var/lib/postgresql/data`
ke `eth-cms-staging_postgres_data` atau `eth-cms-production_postgres_data` sesuai
scope. Periksa kembali label, mount, konektivitas ke `postgres`, dan hasil backup
setelah tindakan. Untuk tunnel, catat ID dan konektivitas ke semua alias rute,
serta pertahankan token, network dan route existing.

Menambah `container_name` mengubah konfigurasi efektif dan dapat menyebabkan
Compose melakukan **recreate** saat `up`, termasuk saat nama runtime sudah cocok
karena `docker rename`. Rename saja bukan bukti hash/config atau alias endpoint
telah direkonsiliasi, dan bukan bukti `up` berikutnya aman. Jangan menjalankan
`up` terhadap PostgreSQL/tunnel untuk menguji dugaan itu di lingkungan operasional.
Verifikasi perilaku Compose pada fixture setara sebelum menyetujui tindakan
maintenance atau rekonsiliasi runtime berikutnya.