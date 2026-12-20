# Tangerang EcoAir GIS

Website GIS interaktif 2D/3D untuk menganalisis **Kualitas Udara (PM2.5 & NO₂)** terhadap **Ketersediaan Ruang Terbuka Hijau (RTH)** di **Kota Tangerang (13 Kecamatan)** dan **Kota Tangerang Selatan (7 Kecamatan)**.

**Live Demo:** https://owenelden.github.io/tangerang-air-rth-gis/

## Kelompok 7
- **Jodie Obadja** — `2802399021`
- **Marco Sukandar** — `2802392040`
- **Owen Dienta Malachin** — `2802389090`
- **Owen Elden** — `2802393831`
- **Reynald Aditya Putra Suyudi** — `2802394001`

## Fitur Utama
- **MapLibre GL JS 2D, 3D Extrusion (Orbit & Tilt), dan Proyeksi Globe 3D** *(engine WebGL open-source yang sama dengan GeoLibre)*.
- **Split-Screen Comparison**: Perbandingan interaktif sisi kiri (Interpolasi Raster IDW Polusi Udara) vs sisi kanan (Poligon & Rasio RTH %).
- **Time-Lapse 14 Hari Otomatis**: Animasi dinamika polusi 14 hari terakhir yang otomatis menarik data terbaru dari Open-Meteo API setiap kali halaman dibuka.
- **Data Vektor & Raster Nyata**:
  - **Vektor**: 20 batas kecamatan (`admin_level=6`) + 1.277 poligon RTH asli dari OpenStreetMap.
  - **Raster**: Permukaan interpolasi spasial **Inverse Distance Weighting (IDW)** kontinu + basemap Esri Light/Dark/Satelit.
  - **API Live**: Integrasi **Open-Meteo Air Quality API** (Copernicus CAMS).
- **4 Metode Analisis Spasial**:
  1. *Polygon Clipping, Spatial Union & Area Ratio* (Rasio RTH per kecamatan dibanding target minimal 30% **UU No. 26 Tahun 2007**).
  2. *Spatial Interpolation (IDW, p = 2,2)* menghasilkan permukaan raster kontinu PM2.5 & NO₂.
  3. *Weighted Overlay / MCDA* untuk menyusun **Indeks Prioritas Penambahan RTH** dengan slider bobot interaktif.
  4. *Proximity Analysis (Nearest RTH)* via Turf.js + *Uji Korelasi Pearson (r)*.

## Menjalankan Secara Lokal
```bash
npm install
npm run dev
```

Untuk memperbarui snapshot data spasial dari OpenStreetMap & Open-Meteo:
```bash
npm run fetch-data
npm run analyze
```
