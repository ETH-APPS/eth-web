# Transport Named Tunnel dan mitigasi 1033

**Checkpoint operator, 29 Desember 2026, 08:53:50 WIB:** konektor utama
memiliki empat koneksi aktif; keenam endpoint health publik mengembalikan HTTP
200. QUIC diaktifkan pada 28 Desember, 16:02:49 WIB, setelah pemeriksaan tanpa
konektor penyangga. Bukti berasal dari output VM yang dijalankan pengguna,
bukan akses VM langsung oleh agent.

Ini mitigasi yang sudah diterima operator, bukan kesimpulan bahwa akar gangguan
jaringan sudah ditemukan atau semua request sepanjang malam berhasil.

## Alur dan identitas yang tetap

```mermaid
flowchart LR
    U["Pengunjung HTTPS"] --> CF["Cloudflare"]
    T["cloudflared pada VM<br/>transport QUIC"] -->|"koneksi keluar UDP 7844"| CF
    CF -->|"trafik melalui tunnel"| T
    T --> N["network eth-web_default"]
    N --> W["web / web-staging"]
    N --> C["cms-production / cms-staging"]
    N --> R["crm-production / crm-staging"]
```

| Bagian | Kondisi pada penerimaan |
| --- | --- |
| Project / service Compose | `eth-web-named-tunnel` / `cloudflared` |
| Nama container utama | `eth-web-named-tunnel-cloudflared-1`; rename tunnel masih ditunda |
| Transport | QUIC eksplisit; bukan perubahan DNS atau route Cloudflare |
| Versi runtime | `cloudflared 2026.10.3` |
| Image lokal runtime | `sha256:faa8e0a1475f137c910be6025f43c8e4092fdd35461b31e19fd1390657a1ff39` |
| Container ID setelah penerimaan | `4a7b1b0ca4ea3e27e04d5f884d992a5589746785d07b6f69cb50a034574de879` |
| Network | `eth-web_default` |
| Token | File existing di-mount read-only; tidak dirotasi oleh perubahan ini |
| Konektor penyangga | `eth-tunnel-quic-test-1`, dihentikan sebelum penerimaan akhir |
| Aplikasi dan database | Tidak menjadi target recreate pada perubahan transport |

File Compose VM tetap dua path existing:

- `/etc/eth-web/named-tunnel.compose.yaml`;
- `/etc/eth-web/named-tunnel.http2.compose.yaml`.

**Nama file kedua adalah nama historis. Isinya sekarang override QUIC**, dengan
image lokal yang dipatok dan `pull_policy: never`. Jangan menyimpulkan protokol
aktif dari nama file. Operasi Compose tunnel berikutnya perlu mempertahankan
kedua file, project, image, network, dan mount token yang sudah diperiksa.
Jangan memakai root Compose aplikasi untuk mengganti tunnel.

## Batas keselarasan repo dan VM

Source [tunnel Compose](../../deploy/compose/tunnel.compose.yaml) kini menetapkan
`--protocol quic`, sesuai transport yang diterima operator. Tes Compose parity
memeriksa nilai QUIC secara eksplisit, kemudian membandingkan resolved model
dengan baseline HTTP/2 setelah mengganti hanya nilai protokol. Assertion nama
container yang sudah ada tetap terpisah; project, image, network, mount token,
restart, logging, serta konfigurasi lainnya tetap ikut dibandingkan.

Template source tetap menggunakan `cloudflare/cloudflared:latest` dan nama
target `eth-shared-cloudflared-1`, sedangkan VM memakai image ID lokal di atas
dan nama lama. Penetapan image dan rename runtime merupakan keputusan terpisah.
Jangan menyalin template lalu menjalankan `up` sebagai bagian penyelarasan ini.
Lihat [transisi nama container](container-names.md).

Merge aplikasi, launcher rilis, dan workflow staging/production tidak memasang
Compose tunnel ini. Penyelarasan source tidak menjadi izin recreate tunnel,
upgrade image, atau perubahan VM berikutnya. Keselarasan transport tidak berarti
template source dan runtime VM identik sepenuhnya.

Pemeriksaan lokal memakai konfigurasi dummy tanpa menghubungi daemon Docker:

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover \
  -s deploy/tests -p 'test_compose_parity.py' -v
```

Suite tersebut juga mempertahankan pemeriksaan parity aplikasi staging dan
production. Hasil lokal tidak menggantikan bukti penerimaan VM di bawah.

## Bukti diagnosis dan penerimaan

| Waktu WIB | Bukti operator dan batasnya |
| --- | --- |
| 28 Desember, sekitar 11:00 | Error publik `1033`; container HTTP/2 tetap Up. Log menunjukkan koneksi edge terputus dan reconnect berulang, termasuk keempat koneksi pada waktu berdekatan. |
| Diagnosis hari yang sama | `tcpdump` menangkap TCP RST masuk melalui interface VM, lalu diteruskan ke container. Alamat sumber tertera sebagai IP edge; capture tidak menentukan apakah reset berasal dari Cloudflare atau perangkat perantara. |
| Pemeriksaan jaringan | Tes TCP singkat dan pre-check DNS, UDP/QUIC, TCP/HTTP2 serta API Cloudflare lulus. Hasil sesaat tidak membuktikan koneksi jangka panjang stabil. |
| Pemeriksaan aplikasi | Health web di loopback container merespons 200 saat akses publik bermasalah. Ini mempersempit fokus ke tunnel, bukan membuktikan seluruh fungsi aplikasi bebas masalah. |
| 28 Desember, 11:25–12:39 | Konektor QUIC sementara memakai image existing dan network yang sama. Empat koneksi tersambung; tidak terlihat disconnect baru sampai shutdown timer. Pernah tercatat 66 request dan 0 error proxy. HTTP/2 masih mengalami disconnect dalam periode pembanding. |
| 28 Desember, sekitar 14:49 | Timer pengaman percobaan cutover menjalankan rollback; journal mencatat `ROLLBACK_HTTP2_READY`. Perubahan ID saat itu berasal dari recreate oleh rollback, bukan bukti QUIC crash. |
| 28 Desember, 16:02:49 | Skrip final mengaktifkan QUIC utama, menghentikan penyangga, lalu memeriksa empat koneksi, trafik utama, dan enam health HTTPS 200. Hasil `QUIC_ACCEPTED`; timer rollback otomatis dibatalkan. |
| 29 Desember, 05:40:30 | Container running, `RestartCount=0`. Log sekitar 13 jam 38 menit mencatat empat timeout koneksi terpisah; masing-masing diikuti registrasi ulang. Tidak terlihat empat koneksi terputus bersamaan pada output ini. |
| 29 Desember, 08:53:50 | `/ready` utama 200 dengan empat koneksi; health web, CMS, dan CRM kedua environment seluruhnya 200. Ini pemeriksaan saat itu, bukan pemantauan publik kontinu. |

Peringatan buffer UDP saat startup belum dibuktikan sebagai penyebab insiden.
Kegagalan `traceroute` pada diagnostik disebabkan executable tidak tersedia di
image; itu bukan hasil tes bahwa konektivitas gagal. Jangan memasang tool,
mengubah buffer kernel, atau mengganti versi image hanya berdasarkan pesan itu.

QUIC pernah bermasalah pada checkpoint awal Desember, sehingga hasil terbaru
tidak mengubah riwayat tersebut. Pilihan transport dievaluasi dari kondisi dan
bukti saat ini. Penyebab tepat reset HTTP/2 masih belum diketahui.

## Pemeriksaan baca saja

Operator menjalankan command VM, lalu mengirim output terbatas. Jangan mengirim
isi token, full inspect, resolved Compose, atau seluruh ZIP diagnostik; arsip
dapat memuat konfigurasi meskipun pengumpulan log dinonaktifkan.

```bash
date -Is

sudo docker inspect \
  --format '{{.Name}} | running={{.State.Running}} | restarts={{.RestartCount}}' \
  eth-web-named-tunnel-cloudflared-1

sudo docker logs --since 12h --timestamps --tail 150 \
  eth-web-named-tunnel-cloudflared-1 2>&1
```

Untuk melihat koneksi aktif tanpa membuka port host:

```bash
sudo docker exec eth-prod-web-1 node -e '
fetch("http://eth-web-named-tunnel-cloudflared-1:20241/ready", {
  signal: AbortSignal.timeout(10000)
}).then(async r => {
  console.log("TUNNEL_READY_HTTP=" + r.status);
  console.log(await r.text());
  process.exitCode = r.status === 200 ? 0 : 1;
}).catch(() => {
  console.error("TUNNEL_READY_UNREACHABLE");
  process.exitCode = 1;
});
'
```

`readyConnections=3` berarti satu dari empat koneksi tidak aktif pada sampel itu;
bukan berarti tiga request gagal. Korelasikan waktunya dengan disconnect dan
registrasi ulang di log. Readiness utama harus dilengkapi pemeriksaan HTTPS
publik; `running=true` dan pre-check PASS saja tidak membuktikan jalur pengguna.

## Cadangan dan kontrak rollback

| Artefak privat VM | Tujuan |
| --- | --- |
| `/root/eth-tunnel-before-test.827ywvlj/container.inspect.json` | Baseline konektor sebelum uji; dapat memuat konfigurasi sensitif |
| `/root/eth-tunnel-compose-before-quic.3GCvUxLn/` | Salinan dua Compose HTTP/2 sebelum perubahan, skrip rollback, dan bukti penerimaan |
| `rollback-http2.sh` dan `rollback-image.json` di folder tersebut | Mengembalikan override HTTP/2 dan memakai exact image ID existing tanpa pull |
| `quic-autoaccept.sh` di folder tersebut | Skrip cutover satu kali; pin ID awalnya sudah usang setelah penerimaan, jangan dijalankan ulang |
| `/root/eth-tunnel-quic-candidate.j9keswbn/transport.override.json` | Kandidat QUIC yang dibandingkan terhadap konfigurasi sebelumnya |

Skrip rollback merupakan artefak insiden, bukan perintah umum yang boleh
dijalankan kapan saja. Ia memerlukan `cutover.armed` yang valid. **Penanda itu
dihapus setelah penerimaan; menjalankan skrip tanpa arming hanya menghasilkan
`ROLLBACK_NOT_ARMED`.** Timer rollback otomatis juga sudah dibatalkan.

Jika perlu kembali ke HTTP/2, operator harus terlebih dahulu memeriksa kondisi
runtime, backup, konfigurasi aktif, keberadaan exact image, kesiapan penyangga,
dan kapasitas pemeliharaan. Lalu siapkan arming serta pengaman sesuai kondisi
terbaru; jangan menyalin command insiden lama yang memakai ID usang. Skrip
rollback mengambil lock deployment sendiri; jangan memanggilnya sambil menahan
lock yang sama. Recreate dapat mengubah ID container.

Rollback hanya mengembalikan kondisi HTTP/2 sebelumnya; itu tidak menjamin
gangguan reset awal ikut hilang. Setelahnya tetap periksa koneksi, keenam route
publik, dan log. Artefak serta container uji belum dinyatakan telah dihapus;
pembersihan perlu inventaris dan keputusan operator tersendiri.

## Batas bukti dan tindak lanjut

- Pertahankan QUIC sebagai mitigasi yang sudah diterima, dengan pemantauan
  koneksi dan HTTP publik. Empat timeout terpisah semalam berarti mitigasi tidak
  boleh dilaporkan sebagai koneksi tanpa gangguan.
- Transport source sudah diselaraskan ke QUIC dengan regresi parity; perubahan
  ini tidak mengganti image, nama container, token, DNS, route, atau CI.
- Source dan runbook baru harus tetap membedakan runtime yang dipatok operator
  dari template generik. Merge tidak melakukan rollout tunnel otomatis.
- Pemantauan aplikasi eksternal yang kontinu tetap backlog audit; Healthchecks
  backup tidak memantau akses website atau kesiapan tunnel.

Rujukan: [error 1033](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1033/),
[parameter transport](https://developers.cloudflare.com/tunnel/reference/run-parameters/),
[konektivitas awal](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/troubleshoot-tunnels/connectivity-prechecks/),
dan [metrics tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/monitor-tunnels/metrics/).
