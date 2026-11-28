<div align="center">
  <img src="public/assets/burjo-logo.svg" alt="Logo Burjo Mang Kusnadi" width="110" />
  <h1>Burjo Mang Kusnadi</h1>
  <p><strong>Sistem Pemesanan Digital &amp; Informasi Manajemen (SIM) Warung Burjo</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 22.5" />
    <img src="https://img.shields.io/badge/Database-SQLite%20(node%3Asqlite)-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
    <img src="https://img.shields.io/badge/3D%20Seat%20Picker-Three.js-000000?style=flat-square&logo=three.js&logoColor=white" alt="Three.js" />
    <img src="https://img.shields.io/badge/Payment-Midtrans%20QRIS%20Sandbox-C8431F?style=flat-square" alt="Midtrans QRIS Sandbox" />
    <img src="https://img.shields.io/badge/Dependencies-Zero%20npm%20Packages-F4BA2F?style=flat-square" alt="Zero Dependencies" />
  </p>
</div>

---

Aplikasi web pemesanan dan manajemen operasional untuk **Burjo Mang Kusnadi**. Dibangun tanpa dependensi `npm` eksternal menggunakan **Node.js built-in HTTP & SQLite (`node:sqlite`)**, sinkronisasi real-time **Server-Sent Events (SSE)**, integrasi pembayaran **QRIS Midtrans Sandbox**, serta **Denah Meja 3D interaktif** berbasis Three.js.

## Tangkapan Layar

### 1. Pemesanan Pelanggan (Desktop & Mobile)

<table>
  <tr>
    <td width="68%" valign="top">
      <img src="docs/screenshots/01-daftar-menu-desktop.png" alt="Daftar Menu Desktop Burjo Mang Kusnadi" />
      <p align="center"><sub><strong>Daftar Menu (Desktop)</strong> · Mode QR di Tempat &amp; Pre-Order, pencarian cepat, filter kategori, dan keranjang interaktif</sub></p>
    </td>
    <td width="32%" valign="top">
      <img src="docs/screenshots/07-tampilan-mobile.png" alt="Tampilan Mobile Daftar Menu" />
      <p align="center"><sub><strong>Tampilan Mobile</strong> · Grid responsif 2 kolom &amp; bilah keranjang melayang</sub></p>
    </td>
  </tr>
</table>

### 2. Denah Meja 3D & Pelacakan Pesanan Real-Time

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/02-denah-meja-3d.png" alt="Denah Meja 3D Interaktif" />
      <p align="center"><sub><strong>Pilih Tempat Duduk 3D</strong> · Visualisasi okupansi kursi real-time untuk Pre-Order makan di tempat</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/03-pelacakan-pesanan.png" alt="Pelacakan Status Pesanan" />
      <p align="center"><sub><strong>Pelacakan Pesanan Live</strong> · Alur 5 tahap (Cek Bahan, Bayar QRIS, Dimasak, Siap, Selesai) dengan hitung mundur batas bayar</sub></p>
    </td>
  </tr>
</table>

### 3. Panel Karyawan (Kasir & Dapur) & Dasbor Pemilik (MIS)

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/04-panel-karyawan.png" alt="Panel Karyawan Antrean Kanban" />
      <p align="center"><sub><strong>Panel Karyawan</strong> · Antrean Kanban 3 kolom, Input Pesanan Kasir (POS), dan kontrol ketersediaan menu</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/05-dasbor-pemilik.png" alt="Dasbor Pemilik Ringkasan Penjualan" />
      <p align="center"><sub><strong>Dasbor Pemilik</strong> · Ringkasan pendapatan lunas, grafik jam ramai, sebaran Cash vs QRIS, dan laporan cetak</sub></p>
    </td>
  </tr>
</table>

### 4. Kelola Menu & Editor Crop Foto 4:3

<p align="center">
  <img src="docs/screenshots/06-edit-menu-cropper.png" alt="Editor Foto Menu dan Panel Crop 4:3" width="760" />
  <br />
  <sub><strong>Kelola Menu &amp; Harga</strong> · Upload foto baru atau atur posisi &amp; zoom langsung pada bingkai crop 4:3 agar tampilan kartu menu selalu konsisten</sub>
</p>

---

## Fitur Utama

### Pelanggan
- **Dua Kanal Pemesanan**:
  - **QR di Tempat (`#qr=QR-1` s/d `QR-11`)**: Pilih meja, pesan langsung dari kursi, dukung pembayaran **Cash** di kasir atau **QRIS**.
  - **Pre-Order**: Pesan lebih awal (makan di tempat dengan **Denah Meja 3D** atau dibungkus) menggunakan **QRIS**.
- **Pengecekan Bahan Sebelum Bayar QRIS**: Pesanan QRIS dicek dulu oleh dapur agar pelanggan tidak terlanjur membayar saat stok habis, lengkap dengan timer batas bayar 10 menit otomatis.
- **Pelacakan Real-Time & Struk Digital**: Status pesanan diperbarui otomatis via SSE tanpa muat ulang halaman, lengkap dengan tampilan dan cetak struk/invoice.

### Karyawan (Kasir & Dapur)
- **Antrean Kanban 3 Kolom**: Kelola pesanan masuk (`Diterima & Cek Bahan`), proses masak (`Sedang Dimasak`), hingga penyerahan & pencatatan pembayaran (`Siap Disajikan`).
- **Input Pesanan Kasir (POS)**: Input pesanan walk-in secara cepat dengan tombol `+` dan stepper jumlah langsung pada kartu menu.
- **Manajemen Ketersediaan & Penolakan Otomatis**: Menolak pesanan karena bahan habis otomatis menonaktifkan menu terkait agar tidak bisa dipesan pelanggan lain.

### Pemilik (Dasbor MIS)
- **Analitik Penjualan**: KPI pendapatan lunas, total transaksi, menu terlaris, pesanan ditolak, grafik jam ramai, serta perbandingan metode bayar (Cash vs QRIS) dan kanal pesanan.
- **Laporan Siap Cetak**: Rekap penjualan, rincian per menu, dan audit pesanan ditolak berdasarkan filter periode (`Hari Ini`, `7 Hari Terakhir`, `Semua Data`).
- **Kelola Menu, Harga & Foto 4:3**: Tambah/ubah menu, upload foto baru, geser posisi & zoom pada panel crop rasio `4:3` (ekspor `800 x 600` JPEG), atau reset ke foto bawaan.

---

## Arsitektur & Teknologi

| Lapisan | Teknologi |
| :--- | :--- |
| **Backend** | Node.js (`node:http`, `node:crypto`, `node:fs`) tanpa library eksternal |
| **Database** | SQLite bawaan Node (`node:sqlite` `DatabaseSync`, WAL mode, 6 tabel ERD) |
| **Real-Time** | Server-Sent Events (`/api/events`) |
| **Pembayaran** | Midtrans Core API v2 QRIS (Sandbox) |
| **Frontend** | HTML5, CSS3 modular, Vanilla JS ES Modules |
| **Visualisasi 3D** | Three.js (bundel lokal di `public/vendor/three.module.min.js`) |

### Struktur Proyek

```text
.
├── server.js                 # Entry point aplikasi
├── start.bat                 # Shortcut jalankan server di Windows
├── .env.example              # Template konfigurasi environment (tanpa kunci rahasia)
├── server/
│   ├── server.js             # HTTP router, static file server, upload foto menu & API
│   ├── db.js                 # Skema 6 tabel ERD SQLite, seed data demo & transaksi
│   ├── midtrans.js           # Integrasi QRIS Midtrans Sandbox
│   ├── sse.js                # Broadcast update real-time ke seluruh klien
│   └── http-utils.js         # Helper JSON request/response
├── public/
│   ├── index.html            # Halaman utama & seluruh modal
│   ├── css/                  # base.css, layout.css, components.css, animations.css
│   ├── js/                   # state, api, utils, buyer, qris, seat3d, staff, owner, main
│   ├── assets/               # Logo SVG vektor, ikon, doodle header & foto menu bawaan
│   └── vendor/               # Three.js modul lokal
└── docs/
    └── screenshots/          # Tangkapan layar dokumentasi README
```

---

## Cara Menjalankan Secara Lokal

### Prasyarat
- **Node.js v22.5+** (mendukung modul bawaan `node:sqlite`)
- Akun **Midtrans Sandbox** (opsional, diperlukan untuk simulasi pembayaran QRIS)

### Langkah Instalasi

1. **Clone repositori**
   ```bash
   git clone https://github.com/justmabion/burjo-mang-kusnadi.git
   cd burjo-mang-kusnadi
   ```

2. **Siapkan file environment (`.env`)**
   ```bash
   cp .env.example .env
   ```
   Buka file `.env` dan isi `MIDTRANS_SERVER_KEY` dengan Server Key Midtrans Sandbox milik Anda (format `SB-Mid-server-...`).

3. **Jalankan server**
   ```bash
   npm start
   ```
   Atau langsung dengan:
   ```bash
   node server.js
   ```
   Di Windows, Anda juga bisa menjalankan `start.bat`.

4. **Buka di browser**
   ```text
   http://localhost:3000
   ```
   Database SQLite (`data/burjo.sqlite`) akan otomatis dibuat dan diisi data demo (44 menu, 11 meja, serta sampel transaksi) saat pertama kali dijalankan.

---

## Akses Mode Admin & Akun Demo

Untuk menjaga tampilan pelanggan tetap bersih, tombol **Mode Admin** disembunyikan dari navbar utama. **Klik logo Burjo Mang Kusnadi di pojok kiri atas** untuk masuk ke Mode Admin (klik logo sekali lagi untuk kembali ke tampilan pelanggan).

| Peran | Username | Kata Sandi (Demo) | Hak Akses |
| :--- | :--- | :--- | :--- |
| **Pemilik** | `wahyu` | `pemilik123` | Dasbor Pemilik (MIS), Kelola Menu & Foto, dan Panel Karyawan |
| **Karyawan** | `kasir1` / `kasir2` | `karyawan123` | Panel Karyawan (Antrean, Input Kasir, Ketersediaan, Riwayat) |

> **Catatan Keamanan:** File `.env`, database runtime `data/*.sqlite*`, dan hasil upload foto runtime tidak disimpan ke repositori (sudah diatur di `.gitignore`). Jangan pernah mengunggah kunci API produksi atau `.env` ke repositori publik.
