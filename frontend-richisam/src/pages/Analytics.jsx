import { useState, useEffect } from 'react';
import { calendarDate } from '../utils/calendar';
import axiosClient from '../api/axiosClient';
import { LineChart, Search, Box, TrendingUp, AlertTriangle, Activity, BarChart3 } from 'lucide-react';
import useAuthStore from '../store/useAuthStore';
import toast from 'react-hot-toast';
import VisualChartsSection from '../components/VisualChartsSection';
import SearchableProductSelect from '../components/SearchableProductSelect';

const dateLabel = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('id-ID', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Makassar'
});

const Analytics = () => {
  const { user } = useAuthStore();
  const isBranchLocked = user?.role === 'STAF_CABANG' || user?.role === 'ADMIN_GUDANG';
  const [activeTab, setActiveTab] = useState('abc'); // 'abc', 'forecast', or 'charts'
  
  // Data State
  const [outlets, setOutlets] = useState([]);
  const [chosenOutlet, setSelectedOutlet] = useState('');
  const selectedOutlet = isBranchLocked ? String(user?.outlet_id || (user?.role === 'ADMIN_GUDANG' ? 1 : '')) : chosenOutlet;
  
  // ABC State
  const [abcData, setAbcData] = useState([]);
  const [abcSummary, setAbcSummary] = useState(null);
  const [abcLoading, setAbcLoading] = useState(false);
  const [abcSearch, setAbcSearch] = useState('');

  // Forecast State
  const [products, setProducts] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [forecastData, setForecastData] = useState(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [referenceMode, setReferenceMode] = useState(
    import.meta.env.VITE_MODE_LOKAL === 'simulasi' ? 'latest' : 'today'
  );
  const [customDate, setCustomDate] = useState(() => calendarDate());
  const asOf = referenceMode === 'custom' ? customDate : referenceMode === 'latest' ? 'latest' : undefined;
  const unit = products.find(p => String(p.id) === String(selectedProduct))?.satuan || 'unit';
  const isCK = outlets.find(o => String(o.id) === String(selectedOutlet))?.tipe === 'PUSAT';
  const invalidDate = referenceMode === 'custom' && (!customDate || customDate < '2000-01-01' || customDate > calendarDate());

  useEffect(() => {
    if (!isBranchLocked) {
      const fetchOutlets = async () => {
        try {
          const res = await axiosClient.get('/outlets?limit=1000');
          const list = (res?.data?.data || res?.data || []).filter(o => o.is_active !== false);
          setOutlets(list);
          if (list.length > 0) {
            setSelectedOutlet(list[0].id.toString());
          }
        } catch { toast.error('Gagal memuat cabang'); }
      };
      fetchOutlets();
    }

    const fetchProducts = async () => {
      try {
        const res = await axiosClient.get('/products?limit=1000');
        const list = res?.data?.data || res?.data || [];
        setProducts(list);
        if (list.length > 0) {
          setSelectedProduct(prev => prev || list[0].id.toString());
        }
      } catch { toast.error('Gagal memuat produk'); }
    };
    fetchProducts();
  }, [isBranchLocked]);

  // Fetch ABC Data
  useEffect(() => {
    const controller = new AbortController();
    const fetchABC = async () => {
      if (!selectedOutlet) return;
      try {
        setAbcLoading(true);
        const res = await axiosClient.get('/analytics/abc-analysis', {
          signal: controller.signal,
          params: { outlet_id: selectedOutlet }
        });
        if (controller.signal.aborted) return;
        setAbcData(res?.data || []);
        setAbcSummary(res?.summary || null);
      } catch {
        if (controller.signal.aborted) return;
        setAbcData([]);
        setAbcSummary(null);
        toast.error('Gagal mengambil data klasifikasi ABC');
      } finally {
        if (!controller.signal.aborted) setAbcLoading(false);
      }
    };
    if (activeTab === 'abc') {
      fetchABC();
    }
    return () => controller.abort();
  }, [selectedOutlet, activeTab]);

  // Fetch Forecast Data
  useEffect(() => {
    const controller = new AbortController();
    const fetchForecast = async () => {
      if (!selectedOutlet || !selectedProduct || invalidDate) return;
      try {
        setForecastLoading(true);
        const res = await axiosClient.get('/analytics/forecast', {
          signal: controller.signal,
          params: { outlet_id: selectedOutlet, product_id: selectedProduct, history_days: 14, as_of: asOf }
        });
        if (!controller.signal.aborted) setForecastData(res);
      } catch {
        if (controller.signal.aborted) return;
        setForecastData(null);
        toast.error('Gagal memuat prediksi');
      } finally {
        if (!controller.signal.aborted) setForecastLoading(false);
      }
    };
    if (activeTab === 'forecast' && selectedProduct) {
      fetchForecast();
    }
    return () => controller.abort();
  }, [selectedOutlet, selectedProduct, activeTab, asOf, invalidDate]);

  const filteredAbc = abcData.filter(item => 
    item.nama.toLowerCase().includes(abcSearch.toLowerCase()) || 
    item.kode.toLowerCase().includes(abcSearch.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-fade-in max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <LineChart className="h-6 w-6 text-richisam-orange" />
            Analitik & Prediksi (DSS)
          </h1>
          <p className="mt-1 text-sm text-muted">Keputusan berbasis data untuk efisiensi persediaan gudang.</p>
        </div>
        
        {!isBranchLocked && (
          <div className="flex items-center gap-2">
            <label className="text-sm font-semibold text-muted">Cabang:</label>
            <select 
              value={selectedOutlet}
              onChange={(e) => setSelectedOutlet(e.target.value)}
              className="bg-white border border-line text-ink text-sm rounded-lg focus:ring-richisam-orange focus:border-richisam-orange block p-2.5 shadow-sm font-semibold"
            >
              {activeTab === 'charts' && (
                <option value="">Seluruh Cabang (Konsolidasi)</option>
              )}
              {outlets.map(o => (
                <option key={o.id} value={o.id}>{o.nama}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TABS */}
      <div className="flex flex-wrap gap-1 p-1.5 bg-cream/60 rounded-xl border border-line">
        <button
          onClick={() => {
            if (!selectedOutlet && outlets.length > 0) setSelectedOutlet(outlets[0].id.toString());
            setActiveTab('abc');
          }}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${
            activeTab === 'abc' ? 'bg-richisam-orange text-white shadow-md' : 'text-muted hover:text-ink hover:bg-black/5'
          }`}
        >
          <Box size={18} /> Klasifikasi Kelas ABC
        </button>
        <button
          onClick={() => {
            if (!selectedOutlet && outlets.length > 0) setSelectedOutlet(outlets[0].id.toString());
            setActiveTab('forecast');
          }}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${
            activeTab === 'forecast' ? 'bg-richisam-orange text-white shadow-md' : 'text-muted hover:text-ink hover:bg-black/5'
          }`}
        >
          <TrendingUp size={18} /> Prediksi Kebutuhan (Forecasting)
        </button>
        <button
          onClick={() => setActiveTab('charts')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${
            activeTab === 'charts' ? 'bg-richisam-orange text-white shadow-md' : 'text-muted hover:text-ink hover:bg-black/5'
          }`}
        >
          <BarChart3 size={18} /> Visual Analytics & Grafik Tren
        </button>
      </div>

      {activeTab === 'abc' && (
        <div className="space-y-6">
          {/* ABC Summary Cards */}
          {abcSummary && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-white border border-line rounded-2xl p-5 relative overflow-hidden group shadow-sm">
                <div className="absolute top-0 right-0 p-4 opacity-5">
                  <Activity size={80} />
                </div>
                <p className="text-sm font-bold text-muted uppercase tracking-wider mb-1">{isCK ? 'Nilai Distribusi CK' : 'Nilai Pemakaian'}</p>
                <h3 className="text-2xl font-black text-ink">Rp {abcSummary.total_nilai.toLocaleString('id-ID')}</h3>
                <p className="text-xs text-muted mt-2 font-medium">Dari 30 Hari Terakhir</p>
              </div>
              <div className="bg-white border border-emerald-500/30 rounded-2xl p-5 shadow-sm">
                <p className="text-sm font-bold text-emerald-700 uppercase tracking-wider mb-1">Kelas A (Kritis)</p>
                <h3 className="text-2xl font-black text-ink">{abcSummary.kelas_A_count} Barang</h3>
                <p className="text-xs text-muted mt-2 font-medium">Fokuskan pengawasan di sini (80% Nilai)</p>
              </div>
              <div className="bg-white border border-blue-500/30 rounded-2xl p-5 shadow-sm">
                <p className="text-sm font-bold text-blue-700 uppercase tracking-wider mb-1">Kelas B (Moderat)</p>
                <h3 className="text-2xl font-black text-ink">{abcSummary.kelas_B_count} Barang</h3>
                <p className="text-xs text-muted mt-2 font-medium">Evaluasi rutin (15% Nilai)</p>
              </div>
              <div className="bg-white border border-line rounded-2xl p-5 shadow-sm">
                <p className="text-sm font-bold text-muted uppercase tracking-wider mb-1">Kelas C (Rendah)</p>
                <h3 className="text-2xl font-black text-ink">{abcSummary.kelas_C_count} Barang</h3>
                <p className="text-xs text-muted mt-2 font-medium">Pengawasan minimal (5% Nilai)</p>
              </div>
            </div>
          )}

          <div className="bg-white border border-line rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-line flex flex-col sm:flex-row justify-between gap-4 items-center">
              <h2 className="text-lg font-bold text-ink">Daftar Peringkat Barang</h2>
              <div className="relative w-full sm:w-64">
                <input
                  type="text"
                  placeholder="Cari barang..."
                  value={abcSearch}
                  onChange={(e) => setAbcSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-cream/40 border border-line rounded-xl text-sm focus:ring-richisam-orange focus:border-richisam-orange text-ink font-medium"
                />
                <Search className="absolute left-3 top-2.5 text-muted" size={18} />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase bg-cream/60 text-muted font-bold border-b border-line">
                  <tr>
                    <th className="px-6 py-4 font-bold">Peringkat</th>
                    <th className="px-6 py-4 font-bold">Barang</th>
                    <th className="px-6 py-4 font-bold text-right">Total Keluar (30h)</th>
                    <th className="px-6 py-4 font-bold text-right">Nilai Rupiah</th>
                    <th className="px-6 py-4 font-bold text-center">% Nilai</th>
                    <th className="px-6 py-4 font-bold text-center">% Kumulatif</th>
                    <th className="px-6 py-4 font-bold text-center">Kelas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {abcLoading ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-muted">
                        <Activity className="animate-spin inline-block mr-2" size={18} />
                        Menganalisis data...
                      </td>
                    </tr>
                  ) : filteredAbc.length > 0 ? (
                    filteredAbc.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-cream/40 transition-colors">
                        <td className="px-6 py-4 font-bold text-ink">#{idx + 1}</td>
                        <td className="px-6 py-4 font-semibold text-ink">
                          {item.nama}
                          <p className="text-xs text-muted font-normal mt-0.5">{item.kode} • Rp {parseFloat(item.harga).toLocaleString('id-ID')}/{item.satuan}</p>
                        </td>
                        <td className="px-6 py-4 text-right font-medium text-ink">{item.total_keluar} {item.satuan}</td>
                        <td className="px-6 py-4 text-right font-bold text-richisam-orange">Rp {item.total_nilai.toLocaleString('id-ID')}</td>
                        <td className="px-6 py-4 text-center font-bold text-ink">{Number(item.persentase || 0).toFixed(1)}%</td>
                        <td className="px-6 py-4 text-center text-muted font-medium">{item.kumulatif.toFixed(1)}%</td>
                        <td className="px-6 py-4 text-center">
                          <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg font-black text-sm border ${
                            item.kelas === 'A' ? 'bg-emerald-100 text-emerald-800 border-emerald-300' :
                            item.kelas === 'B' ? 'bg-blue-100 text-blue-800 border-blue-300' :
                            'bg-stone-100 text-stone-800 border-stone-300'
                          }`}>
                            {item.kelas}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-muted">Tidak ada data pemakaian untuk dianalisis.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'forecast' && (
        <div className="space-y-6">
          <div className="relative z-20 bg-white border border-line rounded-2xl p-5 flex flex-col sm:flex-row gap-4 items-end shadow-sm">
            <div className="min-w-0 flex-1 w-full">
              <label className="block text-sm font-bold text-ink mb-2">Pilih Barang untuk Diprediksi</label>
              <SearchableProductSelect
                products={products}
                value={selectedProduct}
                onChange={(productId) => setSelectedProduct(productId)}
                placeholder="Cari nama, kode, atau kategori barang (contoh: Ayam, Teh, PRD-004)..."
              />
            </div>
            <label className="block w-full sm:w-auto text-sm font-bold text-ink">
              Acuan prediksi
              <select value={referenceMode} onChange={e => {
                if (e.target.value === 'custom') setCustomDate(forecastData?.reference_date || calendarDate());
                setReferenceMode(e.target.value);
              }} className="block mt-2 w-full rounded-xl border border-line bg-cream px-3 py-2.5 text-sm font-medium">
                <option value="today">Hari ini</option>
                <option value="latest">Mutasi terakhir</option>
                <option value="custom">Pilih tanggal</option>
              </select>
            </label>
            {referenceMode === 'custom' && (
              <label className="block w-full sm:w-auto text-sm font-bold text-ink">
                Tanggal acuan (WITA)
                <input type="date" min="2000-01-01" max={calendarDate()} value={customDate}
                  onChange={e => setCustomDate(e.target.value)}
                  className="block mt-2 w-full rounded-xl border border-line bg-cream px-3 py-2.5 text-sm font-medium" />
              </label>
            )}
          </div>

          {invalidDate ? (
            <p role="alert" className="text-rose-400">Pilih tanggal acuan yang valid hingga hari ini.</p>
          ) : !selectedProduct ? (
            <div className="bg-white border border-dashed border-line rounded-2xl p-16 flex flex-col items-center justify-center text-center shadow-sm">
              <TrendingUp size={48} className="text-muted mb-4 opacity-40" />
              <h3 className="text-xl font-bold text-ink mb-2">Pilih Barang Dulu</h3>
              <p className="text-muted max-w-sm">Sistem akan membaca tren historis mutasi keluar untuk memberikan rekomendasi persediaan yang akurat.</p>
            </div>
          ) : forecastLoading ? (
            <div className="bg-white border border-line rounded-2xl p-16 flex flex-col items-center justify-center shadow-sm">
              <Activity size={32} className="text-richisam-orange animate-spin mb-3" />
              <p className="text-muted font-medium">Menghitung model forecasting (WMA)...</p>
            </div>
          ) : forecastData?.history_used === 0 ? (
            <div className="bg-white border border-line rounded-2xl p-10 text-center shadow-sm">
              <h3 className="text-lg font-bold text-ink">Belum ada data untuk prediksi</h3>
              <p className="mt-2 text-muted">Belum ada mutasi barang ini di unit terpilih{forecastData.reference_date ? ` selama 14 hari hingga ${dateLabel(forecastData.reference_date)}` : ''}. Pilih barang, unit, atau tanggal lain.</p>
            </div>
          ) : forecastData ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-cream border border-line px-5 py-3 text-sm text-muted">
                <strong className="text-ink">{referenceMode === 'today' ? 'Prediksi operasional' : 'Analisis historis'}</strong>
                <span>{dateLabel(forecastData.history_start)} – {dateLabel(forecastData.reference_date)} · {forecastData.history_used} dari 14 hari tercatat</span>
                <span className="font-bold text-ink">Prediksi untuk {dateLabel(forecastData.next_forecast_date)}</span>
              </div>
              <div className="bg-white border border-richisam-orange/40 rounded-2xl p-6 relative overflow-hidden shadow-sm">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <TrendingUp size={100} className="text-richisam-orange" />
                </div>
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center text-richisam-orange">
                    <TrendingUp size={16} />
                  </div>
                  <h3 className="text-lg font-bold text-ink">{isCK ? 'Prediksi Distribusi CK' : 'Prediksi Pemakaian Cabang'}</h3>
                </div>
                <div className="mb-6">
                  <p className="text-sm text-muted font-semibold mb-1">Kebutuhan 1 hari setelah tanggal acuan</p>
                  <div className="flex items-end gap-2">
                    <span className="text-5xl font-black text-ink analytics-forecast-val">{forecastData.wma_1_hari}</span>
                    <span className="text-muted font-semibold mb-1 border-b border-line pb-1 text-xs">{unit}/hari</span>
                  </div>
                </div>
                <div>
                  <p className="text-sm text-muted font-semibold mb-1">Estimasi Kebutuhan Seminggu (7 Hari)</p>
                  <div className="flex items-end gap-2">
                    <span className="text-3xl font-black text-richisam-orange">{forecastData.wma_7_hari}</span>
                    <span className="text-muted font-semibold mb-1 text-sm">{unit}</span>
                  </div>
                </div>
                
                <div className="mt-6 p-4 rounded-xl flex gap-3 shadow-sm analytics-wma-alert">
                  <AlertTriangle size={20} className="text-[#F9610D] shrink-0 mt-0.5" />
                  <p className="text-xs leading-relaxed font-medium">
                    Sistem menggunakan metode <strong className="font-bold">Weighted Moving Average (WMA)</strong> berdasarkan {forecastData.history_used} hari yang tercatat. Hari terbaru mendapat bobot terbesar. Hari tanpa catatan tidak dihitung sebagai nol.
                  </p>
                </div>
              </div>
              
              <div className="bg-white border border-line rounded-2xl p-6 shadow-sm">
                <h3 className="text-lg font-bold text-ink mb-4">Riwayat hingga tanggal acuan</h3>
                <div className="space-y-3">
                  {forecastData.chartData && forecastData.chartData.length > 0 ? (
                    forecastData.chartData.map((d, idx) => (
                      <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-cream/40 border border-line">
                        <span className="text-ink font-bold text-sm">{d.tanggal}</span>
                        <div className="flex items-center gap-4">
                          <span className="text-ink font-extrabold">{d.actual} {unit}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-8 text-center text-muted">Belum ada data historis yang cukup.</div>
                  )}
                  
                  <div className="flex items-center justify-between p-3.5 mt-4 rounded-xl shadow-sm analytics-prediction-highlight">
                    <span className="font-black text-sm tracking-wide text-richisam-orange">PREDIKSI {forecastData.next_forecast_date}</span>
                    <span className="text-ink font-black text-lg">{forecastData.wma_1_hari} <span className="text-xs text-muted font-semibold">{unit}</span></span>
                  </div>
                </div>
              </div>
            </div>
          ) : <p role="status" className="text-muted">Prediksi belum tersedia. Periksa pilihan unit dan barang.</p>}
        </div>
      )}

      {/* TAB 3: VISUAL CHARTS & TREN OPERASIONAL */}
      {activeTab === 'charts' && (
        <VisualChartsSection 
          initialOutletId={selectedOutlet}
          onOutletChange={(val) => {
            if (val) setSelectedOutlet(val);
            else if (activeTab === 'charts') setSelectedOutlet('');
          }}
          title="Visual Analytics Lanjutan"
          subtitle="Analisis grafik tren pemakaian harian, perputaran stok, dan arus logistik cabang"
        />
      )}
    </div>
  );
};

export default Analytics;
