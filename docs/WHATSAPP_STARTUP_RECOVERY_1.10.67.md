# WhatsApp Startup and Recovery — Ocha v1.10.67

## Tujuan perubahan

WhatsApp adalah transport inti Ocha. Provisioning host Nexora Code Lab, NADI sidecar, dan gateway Code Lab adalah layanan opsional; kegagalannya tidak boleh menahan pembuatan socket WhatsApp. v1.10.67 mengubah urutan startup agar ketiga layanan tersebut diluncurkan secara independen setelah percobaan socket pertama.

Perubahan runtime yang terverifikasi pada source:

- `src/index.js` tidak lagi menunggu `runNexoraBootstrap()` sebelum memanggil `start()`. Host preflight tetap berjalan, tetapi sebagai pekerjaan opsional setelah socket pertama dibuat/dicoba.
- `startConsciousnessRuntime()` tidak lagi ditunggu pada jalur transport inti. NADI tetap menggunakan HTTP API v1 dan source Python tidak disalin atau diubah.
- `startCodeLab()` dipindah ke jalur opsional yang sama. Kegagalan NADI, host preflight, atau Code Lab tidak menggagalkan task saudara.
- `startAutoPushRuntime()` tidak lagi memeriksa remote GitHub sebelum socket. `createDeferredRuntime()` menjaga kontrak `pause`, `resume`, `flush`, dan `close` untuk source handoff; status pause yang datang sebelum startup akan diterapkan ketika runtime siap.
- Rental expiry scheduler dan HTTP dashboard API juga diinisialisasi setelah percobaan socket pertama, secara terpisah.
- `src/runtime/background-startup.js` mencatat status tugas opsional secara terisolasi dan tidak menulis pesan error mentah ke log yang berpotensi mengandung token.
- Timer reconnect WhatsApp tetap menjadi handle aktif; ia tidak lagi di-`unref()`. Kegagalan socket sementara tidak menetapkan `process.exitCode=1` sebelum bounded reconnect selesai.
- Negosiasi versi WhatsApp Web tidak lagi ditunggu sebelum socket pertama. Socket pertama menggunakan revisi bawaan Baileys yang dipin; jika metadata resmi berhasil diambil, revisi itu digunakan pada koneksi berikutnya. Timeout fetch metadata tetap dibatasi 8 detik.

## Persyaratan host

- Node.js `>=20.18.0` (lihat `package.json`).
- Dependensi project harus terpasang. ZIP operator tidak menyertakan `node_modules`; source input ini juga tidak menyediakan `package-lock.json`, sehingga hasil instalasi mengikuti versi yang dideklarasikan dalam `package.json` dan perlu diuji di host target.
- `.env` harus berasal dari penyimpanan rahasia operator. ZIP hasil tidak menyertakan `.env`. Jangan menimpa `.env` yang sudah benar di VPS saat memperbarui source.
- `data/` dan direktori sesi WhatsApp harus berada di storage persisten yang dapat ditulis. Jangan menghapus `sessions/ocha-lidya/` saat deployment rutin.

## Prosedur instalasi / pemulihan

Jalankan dari direktori project Ocha yang benar:

```bash
node --version
npm install --no-audit --no-fund
npm run wa:diagnose
npm start
```

`npm start` tetap menjalankan `prestart`: pemeriksaan dependency dan sinkronisasi environment inventory strict. Jika dependency belum ada, bootstrap dependency juga dapat mencoba instalasi melalui npm. Instalasi manual di atas membuat kegagalan dependency terlihat sebelum proses utama dijalankan.

`npm run wa:diagnose` adalah pemeriksaan lokal tanpa membuat socket WhatsApp. Ia memeriksa versi Node, resolusi package Baileys dan QR, konfigurasi login, browser identity, nomor pairing (tanpa mencetak digit), file session, izin direktori, serta runtime lock. Hasil `READY` hanya berarti pemeriksaan lokal lulus; itu bukan bukti WhatsApp menerima login atau jaringan WebSocket berfungsi.

Untuk deployment dari ZIP, pertahankan direktori `data/`, `sessions/`, `.env`, serta file runtime lokal yang sudah ada. Ekstrak source ke direktori baru atau lakukan backup terlebih dahulu; jangan menghapus database JSONL, auth state, atau konfigurasi operator. Jalankan satu proses Ocha per session directory.

## Perilaku koneksi dan session

- `authMode` yang didukung: `pairing` atau `qr`. Browser identity Baileys harus salah satu nama kanonis: `Chrome`, `Firefox`, `IE`, `Opera`, `Safari`, atau `Edge`.
- `pairingNumber` harus nomor internasional 8–15 digit tanpa `+`, spasi, atau tanda baca. Diagnosis hanya melaporkan valid/tidak, bukan digitnya.
- Session yang valid digunakan kembali. Jangan menghapus credentials untuk mengatasi error koneksi yang belum didiagnosis.
- `408`, `428`, `503`, dan kegagalan transient lain memakai exponential backoff terbatas. `515` memulai ulang socket di proses Node yang sama setelah penulisan credentials selesai.
- `403` menghentikan reconnect otomatis dan mempertahankan auth state. Periksa linked devices, proses duplikat, proxy/firewall, dan log. Jangan melakukan pairing ulang berulang-ulang.
- `401`, `411`, `440`, dan `500` memerlukan pemeriksaan session/account. Perilaku recovery satu kali untuk session invalid yang sudah terdaftar tetap mengikuti `whatsapp.recoverInvalidSession`; backup session tidak dihapus otomatis.

Panduan protokol dan penanganan status lengkap: [`WHATSAPP_CONNECTION.md`](WHATSAPP_CONNECTION.md).

## Urutan startup setelah v1.10.67

```mermaid
flowchart TD
  A[npm start] --> B[prestart: dependency + env inventory]
  B --> C[Runtime lock + database + ACIE + config]
  C --> D[Core services + store + plugins]
  D --> E[Baileys auth state + socket attempt]
  E --> F[WhatsApp connection lifecycle / reconnect]
  E -. independent optional task .-> G[GitHub Auto Sync]
  E -. independent optional task .-> H[Rental scheduler / HTTP API]
  E -. independent optional task .-> I[Nexora host preflight]
  E -. independent optional task .-> J[NADI sidecar / HTTP API v1]
  E -. independent optional task .-> K[Code Lab gateway]
  I --> L[Apply host readiness to Code Lab]
  J --> M[Operational telemetry only]
```

ACIE remains initialized before plugins/socket so virtual plugin descriptors and governance gates are available to the existing loader. NADI and Code Lab are not required to create a WhatsApp socket.

## Batas verifikasi

Unit test helper startup dan policy reconnect, syntax checks, documentation checks, source inventory, dan package-integrity checks dapat diuji secara lokal. Live pairing, `connection: open`, pengiriman/penerimaan pesan, provider endpoint health, VPS process state, dan WhatsApp account acceptance harus diverifikasi pada host operator dengan session sah. Tidak ada koneksi WhatsApp live atau deployment VPS yang diklaim oleh arsip source ini.
