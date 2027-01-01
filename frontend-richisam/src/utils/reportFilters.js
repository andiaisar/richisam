import { useSearchParams } from 'react-router-dom';

export function reportQuery(period, outlet) {
  const params = new URLSearchParams();
  if (period) {
    const [year, month] = period.split('-');
    params.set('bulan', String(Number(month)));
    params.set('tahun', year);
  }
  if (outlet) params.set('outlet_id', outlet);
  return params.toString();
}

// Kedua halaman memakai URL yang sama untuk filter. Tanpa periode, gunakan
// bulan mutasi terakhir unit yang dipilih, termasuk saat masuk dari sidebar.
export function useReportFilters(lockedOutlet = null) {
  const [params, setParams] = useSearchParams();
  const month = params.get('bulan');
  const year = params.get('tahun');
  const id = params.get('outlet_id');
  const period = /^(20\d\d|2100)$/.test(year) && /^(0?[1-9]|1[0-2])$/.test(month)
    ? `${year}-${month.padStart(2, '0')}` : '';
  const outlet = lockedOutlet ?? (/^[1-9]\d*$/.test(id) ? id : '');
  return {
    period, outlet,
    setPeriod: value => setParams(reportQuery(value, lockedOutlet === null ? outlet : ''), { replace: true }),
    setOutlet: value => setParams(reportQuery(period, value), { replace: true }),
  };
}
