import { useState, useEffect } from 'react';
import axiosClient from '../api/axiosClient';
import DashboardFilter from './DashboardFilter';
import useAuthStore from '../store/useAuthStore';
import { 
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, 
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend 
} from 'recharts';
import { 
  LineChart as LineChartIcon, PieChart as PieChartIcon, 
  BarChart3, ArrowUpDown, RefreshCw, Store, Ruler
} from 'lucide-react';

const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
const axisValue = value => compact.format(value);
const formatValue = (value, unit) => unit
  ? `${value.toLocaleString('id-ID')} ${unit}`
  : `Rp ${value.toLocaleString('id-ID')}`;

const CustomTooltip = ({ active, payload, label, unit }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#140F0D] border border-[#2D241E] p-3.5 rounded-2xl shadow-2xl text-xs space-y-1.5 backdrop-blur-md">
        <p className="font-bold text-stone-200 border-b border-[#241C18] pb-1 font-mono">{label}</p>
        {payload.map((entry, index) => (
          <div key={`item-${index}`} className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
              <span className="text-stone-400">{entry.name}</span>
            </div>
            <span className="font-extrabold text-white font-mono">
              {formatValue(entry.value, unit)}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

const VisualChartsSection = ({
  initialOutletId = null,
  selectedPeriod = '',
  onOutletChange = null,
  title = "Visual Analytics & Tren Inventaris",
  subtitle = "Pilih rupiah untuk membandingkan semua produk atau pilih satuan untuk melihat jumlah fisik."
}) => {
  const { user } = useAuthStore();
  const isBranchLocked = user?.role === 'STAF_CABANG' || user?.role === 'ADMIN_GUDANG';
  const lockedOutletId = user?.outlet_id ? String(user.outlet_id) : (user?.role === 'ADMIN_GUDANG' ? '1' : '');

  const [data, setData] = useState(null);
  const [outlets, setOutlets] = useState([]);
  const selectedOutlet = isBranchLocked ? lockedOutletId : String(initialOutletId ?? '');
  const [unit, setUnit] = useState('');
  const [categoryMode, setCategoryMode] = useState('NILAI');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (isBranchLocked) return;
    axiosClient.get('/outlets').then(res => {
      const list = res?.data?.data || res?.data || [];
      setOutlets(list.filter(o => o.is_active !== false));
    }).catch(error => console.error('Gagal memuat cabang', error));
  }, [isBranchLocked]);

  useEffect(() => {
    const controller = new AbortController();
    const params = {};
    if (unit) params.satuan = unit;
    if (selectedOutlet) params.outlet_id = selectedOutlet;
    if (selectedPeriod) {
      const [year, month] = selectedPeriod.split('-');
      params.bulan = Number(month);
      params.tahun = Number(year);
    }
    async function loadChart() {
      setLoading(true);
      setFailed(false);
      try {
        const res = await axiosClient.get('/analytics/visual-charts', { params, signal: controller.signal });
        if (!controller.signal.aborted) setData(res?.data?.data || res?.data || null);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadChart();
    return () => controller.abort();
  }, [selectedOutlet, selectedPeriod, refresh, unit]);

  const dailyTrends = data?.daily_usage_trend || [];
  const topProducts = data?.top_products || [];
  const categoryDist = data?.category_distribution || [];
  const branchComparison = data?.branch_comparison || [];

  // Extract keys across all dailyTrends rows so products missing on day 1 are never dropped
  const trendKeys = Array.from(
    new Set(
      dailyTrends.flatMap(d => Object.keys(d).filter(k => k !== 'tanggal' && k !== 'rawDate'))
    )
  );

  const metric = unit || 'Rp';
  const rankKey = unit ? 'qty' : 'nilai';
  const rankMax = Math.max(0, ...topProducts.map(p => p[rankKey]));
  const donutDataKey = { NILAI: 'total_nilai', STOK: 'total_stok', ITEM: 'total_item' }[categoryMode];
  const donutUnit = categoryMode === 'ITEM' ? 'item' : categoryMode === 'STOK' ? unit : '';
  const baseTotal = categoryDist.reduce((sum, row) => sum + row[donutDataKey], 0);
  const sortedCategoryDist = [...categoryDist].sort((a, b) => b[donutDataKey] - a[donutDataKey]);
  const modes = [
    ...(unit ? [{ id: 'STOK', label: unit }] : []),
    { id: 'NILAI', label: 'Rp' },
    { id: 'ITEM', label: 'Item' },
  ];

  const currentOutletObj = outlets.find(o => String(o.id) === String(selectedOutlet));
  const isCK = currentOutletObj?.tipe === 'PUSAT' || (isBranchLocked && (user?.role === 'ADMIN_GUDANG' || user?.outlet_tipe === 'PUSAT'));
  const lockedOutletLabel = currentOutletObj?.nama || user?.outlet_name || (user?.role === 'ADMIN_GUDANG' ? 'Central Kitchen' : 'Cabang Aktif');

  const trendColors = ['#F9610D', '#FFCE00', '#10B981', '#6366F1'];

  return (
    <section className="space-y-6 animate-fade-in text-white">
      {/* Header & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#1A1412] p-5 sm:p-6 rounded-3xl border border-[#2D241E] shadow-xl">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <span className="p-1.5 rounded-lg bg-[#F9610D]/20 text-[#F9610D] border border-[#F9610D]/30">
              <LineChartIcon size={18} />
            </span>
            {title}
          </h2>
          <p className="text-xs text-stone-400 mt-1">
            {subtitle}
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <DashboardFilter
            label="Satuan grafik"
            icon={<Ruler size={15} className="shrink-0 text-richisam-orange" />}
            value={unit}
            onChange={next => {
              setUnit(next);
              setCategoryMode(next ? 'STOK' : 'NILAI');
            }}
            options={[
              { value: '', label: 'Nilai (Rp) · Semua satuan' },
              ...(data?.units || []).map(name => ({ value: name, label: `Jumlah (${name})` })),
            ]}
          />
          {isBranchLocked ? (
            <div className="flex items-center gap-2 bg-[#130E0C] border border-[#2D241E] px-3.5 py-2 rounded-xl text-xs font-semibold text-stone-200">
              <Store size={14} className="text-[#F9610D]" />
              <span>{lockedOutletLabel}</span>
            </div>
          ) : outlets.length > 0 && (
            <DashboardFilter
              label="Cabang grafik"
              icon={<Store size={14} className="shrink-0 text-richisam-orange" />}
              value={selectedOutlet}
              onChange={val => onOutletChange?.(val)}
              options={[
                { value: '', label: 'Seluruh Cabang (Konsolidasi)' },
                ...outlets.map(o => ({ value: String(o.id), label: o.nama })),
              ]}
            />
          )}

          <button
            onClick={() => setRefresh(current => current + 1)}
            className="p-2.5 bg-[#130E0C] border border-[#2D241E] hover:border-stone-500 rounded-xl text-stone-300 hover:text-white transition-all cursor-pointer"
            title="Refresh Grafik"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {failed ? (
        <p role="alert" className="p-5 text-center text-sm text-muted">Grafik gagal dimuat. Klik tombol refresh grafik untuk mencoba lagi.</p>
      ) : loading ? (
        <div className="py-24 text-center rounded-3xl bg-[#1A1412] border border-[#2D241E]">
          <RefreshCw className="w-8 h-8 animate-spin mx-auto text-[#F9610D] mb-3" />
          <p className="text-xs text-stone-400 font-semibold">Menyiapkan visualisasi data analitik...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* ── GRAFIK 1: Tren Konsumsi Harian Bahan Baku Utama (Area Chart) ── */}
          <div className="lg:col-span-2 rounded-3xl bg-[#1A1412] border border-[#2D241E] p-6 shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#241C18]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#F9610D]/15 flex items-center justify-center text-[#F9610D] border border-[#F9610D]/30">
                    <LineChartIcon size={16} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base text-white">{isCK ? 'Tren Distribusi Harian CK' : 'Tren Pemakaian Harian (Usage Trend)'}</h3>
                    <p className="text-[11px] text-stone-400">{isCK ? 'Pengiriman CK ke cabang per hari operasional' : 'Pemakaian cabang di luar distribusi dan barang rusak'}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#130E0C] border border-[#2D241E] text-[10px] font-bold text-stone-300">
                  <span className="text-[#FFCE00]">{metric}</span>
                </div>
              </div>

              {/* Chart Body */}
              <div className="h-72 w-full mt-4">
                {dailyTrends.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dailyTrends} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                      <defs>
                        {trendKeys.map((key, idx) => {
                          const col = trendColors[idx % trendColors.length];
                          return (
                            <linearGradient key={`grad-trend-${idx}`} id={`grad-trend-${idx}`} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={col} stopOpacity={0.42} />
                              <stop offset="95%" stopColor={col} stopOpacity={0.0} />
                            </linearGradient>
                          );
                        })}
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#241C18" vertical={false} />
                      <XAxis 
                        dataKey="tanggal" 
                        stroke="#6B5E57" 
                        fontSize={11} 
                        tickLine={false}
                        axisLine={{ stroke: '#2D241E' }}
                      />
                      <YAxis tickFormatter={axisValue}
                        stroke="#6B5E57" 
                        fontSize={11} 
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip content={<CustomTooltip unit={unit} />} />
                      <Legend 
                        wrapperStyle={{ paddingTop: '10px', fontSize: '11px' }} 
                        formatter={(val) => <span className="text-stone-300 font-semibold">{val}</span>}
                      />
                      {trendKeys.map((key, idx) => {
                        const col = trendColors[idx % trendColors.length];
                        return (
                          <Area
                            key={key}
                            type="monotone"
                            dataKey={key}
                            name={data.trend_units?.[key] ? `${key} (${data.trend_units[key]})` : key}
                            stroke={col}
                            strokeWidth={2.5}
                            fillOpacity={1}
                            fill={`url(#grad-trend-${idx})`}
                            dot={{ r: 4, fill: col, stroke: '#1A1412', strokeWidth: 2 }}
                            activeDot={{ r: 6, fill: col, stroke: '#FFFFFF', strokeWidth: 2 }}
                          />
                        );
                      })}
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-stone-500">
                    Belum ada riwayat mutasi untuk rentang tanggal ini.
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-[#241C18] flex items-center justify-between text-[11px] text-stone-400">
              <span>Hari operasional</span>
              <span className="text-[#F9610D] font-bold">{isCK ? 'Distribusi CK' : 'Pemakaian cabang'} ({metric})</span>
            </div>
          </div>

          {/* ── GRAFIK 2: Komposisi Kategori Persediaan (Donut Chart) ── */}
          <div className="rounded-3xl bg-[#1A1412] border border-[#2D241E] p-6 shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-[#241C18]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#FFCE00]/15 flex items-center justify-center text-[#FFCE00] border border-[#FFCE00]/30 shrink-0">
                    <PieChartIcon size={16} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base text-white">Komposisi Kategori</h3>
                    <p className="text-[11px] text-stone-400">
                      {categoryMode === 'ITEM' ? 'Jumlah jenis bahan' : categoryMode === 'STOK'
                        ? `Jumlah stok (${unit})` : 'Nilai stok saat ini (Rp)'}
                    </p>
                  </div>
                </div>

                {/* Toggle Mode Tampilan Kategori */}
                <div className="flex items-center bg-[#130E0C] border border-[#2D241E] rounded-xl p-0.5 shrink-0">
                  {modes.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={categoryMode === tab.id}
                      onClick={() => setCategoryMode(tab.id)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                        categoryMode === tab.id
                          ? 'bg-[#F9610D] text-white shadow-sm'
                          : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Donut Chart */}
              <div className="h-60 w-full mt-3 relative">
                {baseTotal > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={sortedCategoryDist}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={4}
                        dataKey={donutDataKey}
                      >
                        {sortedCategoryDist.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} stroke="#1A1412" strokeWidth={2} />
                        ))}
                      </Pie>
                      <Tooltip 
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const d = payload[0].payload;
                            return (
                              <div className="bg-[#140F0D] border border-[#2D241E] p-3 rounded-xl shadow-xl text-xs space-y-1 z-30">
                                <p className="font-bold text-white border-b border-[#241C18] pb-1">{d.name}</p>
                                <p className="text-[#FFCE00] font-bold">
                                  Rp {Math.round(d.total_nilai || 0).toLocaleString('id-ID')}
                                </p>
                                {unit && <p className="text-emerald-400 font-semibold">{formatValue(d.total_stok, unit)}</p>}
                                <p className="text-stone-400">{d.total_item} Jenis Bahan Baku</p>
                              </div>
                            );
                          }
                          return null;
                        }} 
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-stone-500">
                    Belum ada data untuk ukuran ini.
                  </div>
                )}
                {baseTotal > 0 && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                    <span className="text-[10px] uppercase tracking-wider text-stone-400 font-bold">
                      {categoryMode === 'NILAI' ? 'Nilai stok' : categoryMode === 'STOK' ? 'Total stok' : 'Jenis bahan'}
                    </span>
                    <span className="text-xs font-black text-white mt-0.5">{formatValue(baseTotal, donutUnit)}</span>
                  </div>
                )}
              </div>

              {/* Custom Legend Pill List (Menampilkan Seluruh Kategori + Persentase) */}
              <div className="mt-3 space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {sortedCategoryDist.map((cat, idx) => {
                  const val = cat[donutDataKey] || 0;
                  const pct = baseTotal > 0 ? Math.round((val / baseTotal) * 100) : 0;
                  return (
                    <div key={idx} className="flex items-center justify-between text-xs p-1.5 rounded-lg hover:bg-[#140F0D]">
                      <div className="flex items-center gap-2 truncate pr-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                        <span className="text-stone-300 truncate">{cat.name}</span>
                        <span className="text-[10px] text-stone-500 font-semibold">({pct}%)</span>
                      </div>
                      <span className="font-bold text-white font-mono shrink-0">
                        {formatValue(val, donutUnit)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-[#241C18] text-[11px] text-stone-500 text-center">
              {unit ? `Produk aktif dengan satuan ${unit}` : 'Semua produk aktif'}
            </div>
          </div>

          {/* ── GRAFIK 3: Top 5 Fast Moving Products (Bar Chart Horizontal) ── */}
          <div className="rounded-3xl bg-[#1A1412] border border-[#2D241E] p-6 shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#241C18]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-400 border border-emerald-500/30">
                    <BarChart3 size={16} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base text-white">{isCK ? 'Distribusi terbesar' : 'Pemakaian terbesar'} ({metric})</h3>
                    <p className="text-[11px] text-stone-400">{unit ? `Urutan berdasarkan jumlah dalam ${unit}` : 'Urutan berdasarkan nilai dalam rupiah'}</p>
                  </div>
                </div>
              </div>

              {topProducts.length ? (
                <ol className="my-4 space-y-3">
                  {topProducts.map(product => (
                    <li key={product.id}>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-[11px]">
                        <span className="font-bold text-ink wrap-anywhere">{product.nama}</span>
                        <span className="font-bold text-ink tabular-nums">{formatValue(product[rankKey], unit)}</span>
                      </div>
                      {!unit && <span className="block text-[11px] text-muted">{formatValue(product.qty, product.satuan)}</span>}
                      <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-sand overflow-hidden">
                        <div className="h-full rounded-full bg-richisam-orange"
                          style={{ width: (rankMax ? product[rankKey] / rankMax * 100 : 0) + '%' }} />
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="py-12 text-center text-xs text-muted">Tidak ada data mutasi keluar.</div>
              )}
            </div>

            <div className="pt-3 border-t border-[#241C18] text-[11px] text-stone-400 flex justify-between">
              <span>Peringkat produk</span>
              <span className="text-[#FFCE00] font-bold">{topProducts.length} produk</span>
            </div>
          </div>

          {/* ── GRAFIK 4: Arus Masuk vs Keluar per Cabang (Bar Chart) ── */}
          <div className="lg:col-span-2 rounded-3xl bg-[#1A1412] border border-[#2D241E] p-6 shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#241C18]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-indigo-500/15 flex items-center justify-center text-indigo-400 border border-indigo-500/30">
                    <ArrowUpDown size={16} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base text-white">Barang masuk dan keluar ({metric})</h3>
                    <p className="text-[11px] text-stone-400">{unit ? `Jumlah dalam ${unit}` : 'Nilai dalam rupiah'}, termasuk pengiriman antarunit</p>
                  </div>
                </div>
              </div>

              {/* In vs Out Bar Chart */}
              <div className="h-64 w-full mt-4">
                {branchComparison.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={branchComparison} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#241C18" vertical={false} />
                      <XAxis dataKey="cabang" stroke="#6B5E57" fontSize={11} tickLine={false} axisLine={{ stroke: '#2D241E' }} />
                      <YAxis tickFormatter={axisValue} stroke="#6B5E57" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip content={<CustomTooltip unit={unit} />} />
                      <Legend 
                        wrapperStyle={{ paddingTop: '10px', fontSize: '11px' }} 
                        formatter={(val) => <span className="text-stone-300 font-semibold">{val}</span>}
                      />
                      <Bar dataKey="masuk" fill="#10B981" radius={[6, 6, 0, 0]} name="Barang masuk" />
                      <Bar dataKey="keluar" fill="#EC1F27" radius={[6, 6, 0, 0]} name="Barang keluar" />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-stone-500">
                    Belum ada data perbandingan cabang.
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-[#241C18] text-[11px] text-stone-400 flex items-center justify-between">
              <span>Barang masuk</span>
              <span className="text-red-400 font-semibold">Barang keluar</span>
            </div>
          </div>

        </div>
      )}
    </section>
  );
};

export default VisualChartsSection;
