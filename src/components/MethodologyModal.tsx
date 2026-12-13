import React from 'react';
import { X } from 'lucide-react';

interface MethodologyModalProps {
  open: boolean;
  onClose: () => void;
}

export const MethodologyModal: React.FC<MethodologyModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/35 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-zinc-200 rounded-lg max-w-2xl w-full max-h-[84vh] flex flex-col shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">Metodologi & Spesifikasi Data</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Analisis Spasial Kualitas Udara (PM2.5, NO₂) terhadap Ruang Terbuka Hijau — Kota
              Tangerang & Tangerang Selatan
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup modal metodologi"
            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs text-zinc-700 leading-relaxed">
          {/* Dataset Table */}
          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
              Sumber Dataset & Sistem Referensi
            </h3>
            <div className="border border-zinc-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-[11px] text-zinc-500">
                  <tr>
                    <th className="py-2 px-3 font-medium">Layer</th>
                    <th className="py-2 px-3 font-medium">Tipe</th>
                    <th className="py-2 px-3 font-medium">Sumber</th>
                    <th className="py-2 px-3 font-medium">Proyeksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-[11px]">
                  <tr>
                    <td className="py-2 px-3 font-medium text-zinc-900">Batas 20 Kecamatan</td>
                    <td className="py-2 px-3">Vektor (Poligon)</td>
                    <td className="py-2 px-3">OpenStreetMap (admin_level=6)</td>
                    <td className="py-2 px-3 font-mono">EPSG:4326</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium text-zinc-900">1.277 Poligon RTH</td>
                    <td className="py-2 px-3">Vektor (Poligon)</td>
                    <td className="py-2 px-3">OpenStreetMap Overpass API</td>
                    <td className="py-2 px-3 font-mono">EPSG:4326</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium text-zinc-900">PM2.5, NO₂, AQI</td>
                    <td className="py-2 px-3">API & Raster IDW</td>
                    <td className="py-2 px-3">Open-Meteo (Copernicus CAMS)</td>
                    <td className="py-2 px-3 font-mono">EPSG:3857</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Methods */}
          <section className="space-y-3.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Metode Analisis Spasial
            </h3>

            <div className="space-y-1">
              <div className="font-semibold text-zinc-950">
                1. Polygon Clipping, Spatial Union & Area Ratio (UU No. 26/2007)
              </div>
              <p className="text-zinc-600">
                Setiap poligon RTH dipotong terhadap batas administratif kecamatan dan dideduplikasi
                melalui operasi spatial union agar area tumpang tindih tidak terhitung ganda. Rasio
                luas RTH dibandingkan terhadap standar minimal 30% wilayah perkotaan sesuai UU No.
                26 Tahun 2007 tentang Penataan Ruang.
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-zinc-950">
                2. Spatial Interpolation — Inverse Distance Weighting (IDW Raster)
              </div>
              <p className="text-zinc-600">
                Menghasilkan permukaan raster kontinu PM2.5 dan NO₂ pada resolusi grid 240×240 piksel
                dengan eksponen jarak <span className="font-mono text-zinc-900">p = 2.2</span>,
                dibatasi tepat mengikuti geometri gabungan 20 kecamatan.
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-zinc-950">
                3. Weighted Overlay / Multi-Criteria Decision Analysis (MCDA)
              </div>
              <p className="text-zinc-600">
                Menggabungkan tiga variabel ternormalisasi min–max untuk menentukan skor prioritas
                penambahan RTH (skala 0–100):
              </p>
              <div className="font-mono text-[11px] bg-zinc-50 border border-zinc-200 rounded px-3 py-2 text-zinc-800">
                Prioritas = (0.40 × N_PM2.5 + 0.25 × N_NO2 + 0.35 × N_Defisit_RTH) × 100
              </div>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-zinc-950">
                4. Proximity Analysis & Korelasi Pearson (r)
              </div>
              <p className="text-zinc-600">
                Mode Inspeksi Titik menghitung interpolasi IDW lokal dan jarak geodesik (Haversine)
                ke RTH terdekat secara langsung di browser menggunakan Turf.js. Korelasi Pearson
                mengukur keterkaitan linier antara rasio RTH dan konsentrasi polutan lintas 20
                kecamatan.
              </p>
            </div>
          </section>

          <section className="pt-3 border-t border-zinc-200 text-[11px] text-zinc-500">
            Engine peta: MapLibre GL JS (WebGL 2D/3D) · Geoprocessing: Turf.js · Data atmosfer
            berasal dari model grid Copernicus CAMS (~11–40 km) yang diinterpolasi dengan IDW dan
            dikombinasikan dengan poligon RTH resolusi tinggi dari OpenStreetMap.
          </section>
        </div>
      </div>
    </div>
  );
};
