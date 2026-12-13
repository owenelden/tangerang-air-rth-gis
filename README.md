# Tangerang EcoAir GIS

Website GIS interaktif 2D/3D untuk menganalisis **Kualitas Udara (PM2.5 & NO₂) vs Ruang Terbuka Hijau (RTH)** di **Kota Tangerang (13 Kecamatan)** dan **Kota Tangerang Selatan (7 Kecamatan)**.

## Fitur Utama
- **MapLibre GL JS 2D & 3D Extrusion** (engine WebGL open-source yang sama dengan GeoLibre).
- **Split-Screen Comparison**: Perbandingan interaktif sisi kiri (Interpolasi Raster IDW Polusi Udara) vs sisi kanan (Poligon & Rasio RTH %).
- **Data Vektor & Raster Nyata**:
  - **Vektor**: 20 batas kecamatan + poligon Ruang Terbuka Hijau (RTH) asli dari OpenStreetMap.
  - **Raster**: Permukaan interpolasi spasial **Inverse Distance Weighting (IDW)** kontinu.
  - **API Live**: Integrasi langsung **Open-Meteo Air Quality API** (model Copernicus CAMS — rata-rata 30 hari & data real-time).
- **4 Metode Analisis Spasial**:
  1. *Polygon Intersection, Spatial Union & Area Ratio* (Rasio RTH per kecamatan dibanding target minimal 30% **UU No. 26 Tahun 2007**).
  2. *Spatial Interpolation (IDW, p = 2.2)* menghasilkan permukaan raster kontinu PM2.5 & NO₂.
  3. *Weighted Overlay / MCDA* untuk menyusun **Indeks Prioritas Penambahan RTH** dengan slider bobot interaktif.
  4. *Proximity Analysis (Nearest RTH)* via Turf.js + *Uji Korelasi Pearson (r)*.

## Cara Menjalankan
```bash
npm install
npm run dev
```

Untuk memperbarui data spasial dari OpenStreetMap & Open-Meteo:
```bash
npm run fetch-data
npm run analyze
```
