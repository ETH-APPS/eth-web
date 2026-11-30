# Deployment ETH Cargo

**Status per 30 November 2026 (WIB).** Ringkasan ini berdasarkan output VM dan
GitHub Actions yang dikirim operator; cek kondisi live lagi sebelum tindakan VM.
Peta semua dokumentasi ada di [docs/README.md](../docs/README.md). Detail CMS
production ada di [runbook](cms-production.md); checklist web staging ada di
[docs/web-staging-plan.md](../docs/web-staging-plan.md).

## Kondisi saat handoff

| Layanan | Sumber rilis | Kondisi terakhir yang dilaporkan |
| --- | --- | --- |
| Web production: `ethcargoindo.com`, `www` | `main` | Image `eth-web-web:642a60067b1f`, healthy; health, artikel, dan sitemap HTTP 200. Canonical artikel production kembali benar setelah mitigasi di bawah. |
| CMS/API production: `cms.ethcargoindo.com` | `main` | API/CMS image `642a60067b1f`, PostgreSQL healthy; health dan login HTTP 200. Akun penulis dengan `CMS_ACCESS` sudah diprovisi. |
| CMS/API staging: `cms-staging.ethcargoindo.com` | `staging` | API/CMS image `642a60067b1f`, PostgreSQL healthy; health HTTP 200. |
| Web staging: `staging.ethcargoindo.com` | `staging` | Container image `642a60067b1f` pernah healthy, tetapi **diputus dari network gateway** untuk melindungi production. Anggap hostname staging belum siap sampai alias diperbaiki dan diuji. |

Exact SHA rilis yang dilaporkan pada `main` dan `staging`:
`642a60067b1f02569a1f9f784e81b202acea4f07`. Branch `dev` dipakai untuk
pengembangan; `prod` adalah branch rilis lama dan **bukan** sumber deployment
production sekarang. Commit dokumentasi di `dev` tidak otomatis memperbarui VM.

### Masalah yang harus dibereskan lebih dulu

Compose web staging memakai nama service `web` dan alias eksplisit `web-staging`.
Docker juga memberi alias service `web` pada network `eth-web_default`. Web
production memiliki alias `web` pada network yang sama, sementara Caddy
production memakai `reverse_proxy web:3000`. Setelah keduanya berjalan,
respons artikel production sempat berisi canonical menuju
`staging.ethcargoindo.com`, meskipun `NUXT_PUBLIC_SITE_URL` production benar.
Operator memutus `eth-web-staging-web-1` dari network tersebut; canonical
production kemudian kembali ke `https://ethcargoindo.com/artikel/airwaybill-adalah`.

**Jangan sambungkan kembali container staging lama** atau deploy ulang Compose
staging yang masih memakai service `web`. Ganti nama service dengan nama unik,
sesuaikan helper deploy, pasang helper/Compose root-owned yang cocok dengan exact
SHA kandidat di VM, lalu deploy staging. Pastikan alias staging tidak memuat
`web`, route staging sehat, dan canonical production tetap benar. Draft perubahan
dua file ini berada **belum di-commit** di worktree
`/private/tmp/eth-web-main-cutover` pada branch `codex/main-cutover`; agent
berikutnya perlu review dan verifikasi sebelum memakainya.

## Jalur request dan rilis

```text
Browser → Cloudflare Named Tunnel → Caddy (`eth-web-gateway-1`)
  ├─ ethcargoindo.com / www       → web production
  ├─ staging.ethcargoindo.com     → web staging (sementara terisolasi)
  ├─ cms.ethcargoindo.com        → CMS production → API + PostgreSQL production
  └─ cms-staging.ethcargoindo.com → CMS staging → API + PostgreSQL staging
```

API CMS berkomunikasi dengan PostgreSQL dalam project Compose masing-masing.
`api.ethcargoindo.com` tetap milik layanan lain. Staging dan production memakai
database, session secret, dan prefix Spaces terpisah. Bucket Spaces boleh sama
dengan prefix `articles/staging` dan `articles/production`.

| Workflow | Trigger branch | Helper VM | Catatan |
| --- | --- | --- | --- |
| [Web staging](../.github/workflows/deploy-web-staging.yml) | `staging` (path filter atau manual) | `/usr/local/sbin/deploy-eth-web-staging` | Tahan sampai tabrakan alias diperbaiki. |
| [CMS staging](../.github/workflows/deploy-cms-staging.yml) | `staging` (path filter atau manual) | `/usr/local/sbin/deploy-eth-cms-staging` | Menyiapkan artifact API/CMS kandidat. |
| [Web production](../.github/workflows/deploy-web.yml) | `main` (setiap push atau manual) | `/usr/local/sbin/deploy-eth-web` | Berbagi antrean `production-release` dengan CMS. |
| [CMS production](../.github/workflows/deploy-cms-production.yml) | `main` (path filter atau manual) | `/usr/local/sbin/deploy-eth-cms-production` | Mempromosikan artifact staging, backup sebelum migration. |

Alur yang dituju: `dev` → `staging` → `main`. Sebelum mempromosikan perubahan
CMS/API ke `main`, pastikan exact SHA sudah diuji di staging dan artifact yang
disyaratkan helper tersedia. Push ke `main` dapat memicu deployment production.
File helper/Compose di repository **tidak otomatis** mengganti salinan root-owned
di VM; helper memeriksa kecocokan source saat deploy.

## File operasional

| Repository | Dipakai untuk |
| --- | --- |
| `deploy/deploy-web.sh`, `deploy/web.compose.yaml` | Rilis website production. |
| `deploy/deploy-web-staging.sh`, `deploy/web-staging.compose.yaml` | Rilis website staging; saat ini perlu perbaikan alias. |
| `deploy/deploy-cms-staging.sh`, `deploy/deploy-cms-production.sh`, `deploy/cms.compose.yaml` | Rilis CMS/API/PostgreSQL per environment. |
| `deploy/Caddyfile` | Baseline route web dalam repo; **bukan** salinan lengkap Caddyfile aktif di VM. |
| `deploy/named-tunnel.compose.yaml` | Cloudflare Named Tunnel. |
| `deploy/github-runner*.sudoers` | Batas perintah runner. |
| `deploy/provision-cms-production-user.mjs` | Provision akun CMS production; bukan bagian setiap deploy. |
| `deploy/tests/` | Uji helper deployment dan backup. |

Caddyfile aktif di VM adalah `/opt/eth-web/deploy/Caddyfile`, dengan route CMS
dan staging yang ditambahkan operator. Container gateway memasang file itu via
bind mount. Jangan menimpa file aktif dengan `deploy/Caddyfile` dari repository
tanpa merekonsiliasi route. Env production CMS berada di
`/etc/eth-cms/production/`; env staging di `/etc/eth-cms/staging/`. Jangan cetak
secret ke terminal, log, atau dokumen. Manifest CMS production berada di
`/var/lib/eth-cms-deploy/production/manifests/` dan backup database di
`/var/backups/eth-cms/production/`.

Backup sebelum cutover `20261130T021623Z-before-main-cutover.dump` berhasil
di-restore ke PostgreSQL 17 terpisah dan tabel akun/izin/profil berisi data.
Rilis CMS production `642a600` juga menghasilkan backup dan manifest. Backup di
luar VM, jadwal, serta retensi belum disiapkan.

## Pemeriksaan sebelum melanjutkan

Periksa kondisi live secara baca saja; jangan menyimpulkan dari snapshot dokumen:

```bash
sudo docker ps --all --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
sudo docker inspect eth-web-web-1 eth-web-staging-web-1 \
  --format '{{.Name}} aliases={{range .NetworkSettings.Networks}}{{json .Aliases}}{{end}}'
curl --silent --show-error --dump-header - --output /dev/null \
  --max-time 20 https://ethcargoindo.com/artikel/airwaybill-adalah
```

Periksa juga nilai canonical di HTML production dan staging setelah perbaikan,
bukan hanya kode HTTP. Jalankan operasi VM yang mengubah state satu langkah per
giliran dan validasi hasilnya sebelum langkah berikutnya.

## Prioritas perbaikan

1. **P0 — Pulihkan web staging tanpa alias `web` bersama**, lalu buktikan
   canonical production/staging benar dan health semua host berhasil. Lihat
   [checklist staging](../docs/web-staging-plan.md).
2. **P1 — Satukan sumber konfigurasi Caddy** agar route aktif CMS/web staging
   tercatat di repo dan prosedur rilis tidak menimpa perubahan VM.
3. **P1 — Selesaikan penerimaan CMS production:** login browser, refresh/logout,
   sesi dan izin, lalu upload/create/read konten yang disetujui.
4. **P1 — Backup berkelanjutan:** salinan di luar VM, jadwal, retensi, dan uji
   restore berkala. Backup sebelum migration saja tidak cukup.
5. **P2 — Lindungi staging dengan Cloudflare Access** ketika izin akun tersedia.
   Untuk sementara staging dipublikasikan atas persetujuan operator dengan
   `noindex`; header ini tidak membatasi akses pengunjung.
6. **P2 — Integrasikan artikel website dengan API** setelah penerimaan CMS;
   website masih membaca katalog lokal. Lihat
   [rencana frontend artikel](../docs/article-cms/02-frontend-plan.md).
