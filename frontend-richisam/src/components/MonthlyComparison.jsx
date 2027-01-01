import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import axiosClient from '../api/axiosClient';
import { calendarDate, monthName } from '../utils/calendar';
import MonthPicker from './MonthPicker';

const rupiah = value => 'Rp ' + value.toLocaleString('id-ID');

function monthRange(data, end, length) {
  const [year, month] = end.split('-').map(Number);
  const byPeriod = new Map(data.map(row => [row.periode, row]));
  return Array.from({ length }, (_, index) => {
    const lastDay = new Date(Date.UTC(year, month - length + index + 1, 0));
    const periode = lastDay.toISOString().slice(0, 7);
    return { periode, days: lastDay.getUTCDate(), nilai: null, ...byPeriod.get(periode) };
  });
}

function Change({ current, previous }) {
  if (previous.nilai === null) return <span>Belum ada catatan pada bulan sebelumnya.</span>;
  const delta = current.nilai - previous.nilai;
  const direction = delta > 0 ? 'Naik' : delta < 0 ? 'Turun' : 'Tetap';
  const percentage = previous.nilai > 0 && delta !== 0
    ? (Math.abs(delta) / previous.nilai).toLocaleString('id-ID', { style: 'percent', maximumFractionDigits: 2 })
    : '';
  return (
    <span>
      <strong className="text-ink">{direction}{delta !== 0 && ' ' + rupiah(Math.abs(delta))}{percentage && ' (' + percentage + ')'}</strong>
      {' dibanding '}{monthName(previous.periode)}
    </span>
  );
}

export default function MonthlyComparison({ outletId, isCK }) {
  const [result, setResult] = useState(null);
  const data = result?.outletId === outletId ? result?.rows : null;
  const [length, setLength] = useState(3);
  const [endMonth, setEndMonth] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setFailed(false);
      setResult(null);
      try {
        const response = await axiosClient.get('/analytics/monthly-comparison', {
          params: { outlet_id: outletId || undefined }, signal: controller.signal
        });
        if (!controller.signal.aborted) setResult({ outletId, rows: response.data });
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    load();
    return () => controller.abort();
  }, [outletId, refresh]);

  const end = endMonth || data?.[0]?.periode || calendarDate().slice(0, 7);
  const rows = data ? monthRange(data, end, length) : [];
  const current = rows.at(-1);
  const previous = rows.at(-2);
  const max = Math.max(0, ...rows.map(row => row.nilai ?? 0));
  const title = isCK ? 'Nilai distribusi CK' : 'Nilai pemakaian cabang';

  return (
    <section className="bg-white border border-line rounded-2xl shadow-sm p-4 sm:p-6 space-y-5" aria-label="Perbandingan antarbulan">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <p className="text-sm text-muted mt-1">
            {isCK ? 'Pengiriman dari Central Kitchen setelah dikurangi barang rusak.'
              : 'Pemakaian di luar transfer internal dan barang rusak.'}
          </p>
        </div>
        <div className="flex items-center flex-wrap gap-3 text-sm">
          <div role="group" aria-label="Rentang perbandingan" className="flex p-1 bg-cream border border-line rounded-xl">
            {[3, 6, 12].map(size => (
              <button key={size} type="button" aria-pressed={size === length} onClick={() => setLength(size)}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${size === length ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
                {size} bulan
              </button>
            ))}
          </div>
          <MonthPicker
            until
            value={endMonth}
            onChange={setEndMonth}
            periods={data?.map(row => row.periode)}
            loading={!data && !failed}
          />
          <button type="button" aria-label="Muat ulang perbandingan" title="Muat ulang perbandingan"
            className="p-2.5 rounded-xl border border-line text-muted hover:text-ink"
            onClick={() => setRefresh(n => n + 1)}>
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {failed ? <p role="alert">Perbandingan gagal dimuat. Silakan muat ulang.</p>
        : !data ? <p role="status">Memuat data bulanan…</p>
          : !data.length ? <p role="status">Belum ada data transaksi pada periode ini. Cabang yang dipilih belum memiliki mutasi.</p>
            : (
              <>
                {current.nilai === null ? (
                  <div role="status" className="rounded-xl bg-cream border border-line px-5 py-4 text-sm text-muted">
                    <strong className="block text-ink">{monthName(end)}</strong>
                    Belum ada data transaksi pada periode ini.
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream border border-line px-5 py-4">
                    <div>
                      <div className="text-sm font-semibold text-muted">{monthName(end)}</div>
                      <div className="text-2xl font-extrabold text-ink tabular-nums">{rupiah(current.nilai)}</div>
                    </div>
                    <div className="text-sm text-muted">
                      <Change current={current} previous={previous} />
                      {previous.nilai !== null && (previous.hari < previous.days || current.hari < current.days) && (
                        <div className="mt-1">Perbandingan mencakup bulan dengan catatan sebagian hari.</div>
                      )}
                    </div>
                  </div>
                )}
                <figure aria-label={title + ' per bulan'}>
                  <ol className="space-y-5">
                    {rows.map(row => (
                      <li key={row.periode} className="grid grid-cols-[1fr_auto] sm:grid-cols-[9rem_1fr_10rem] items-center gap-x-4 gap-y-2">
                        <div>
                          <div className="text-sm text-ink font-bold">{monthName(row.periode)}</div>
                          {row.nilai !== null && <div className="text-xs text-muted mt-1">{row.hari} dari {row.days} hari</div>}
                        </div>
                        <div aria-hidden="true" className="col-span-2 row-start-2 sm:col-span-1 sm:row-auto h-5 rounded-lg bg-sand overflow-hidden">
                          {row.nilai !== null && (
                            <div className={`h-full rounded-lg ${row.periode === end ? 'bg-richisam-orange' : 'bg-teal-600'}`}
                              style={{ width: (max ? row.nilai / max * 100 : 0) + '%' }} />
                          )}
                        </div>
                        <span className={`text-right tabular-nums ${row.nilai === null ? 'text-xs text-muted' : 'text-sm text-ink font-bold'}`}>
                          {row.nilai === null ? 'Tidak ada data' : rupiah(row.nilai)}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <figcaption className="mt-5 border-t border-line pt-4 text-xs text-muted">
                    Jumlah hari menunjukkan tanggal yang memiliki mutasi. Bulan tanpa data tidak dihitung sebagai nol.
                  </figcaption>
                </figure>
              </>
            )}
    </section>
  );
}
