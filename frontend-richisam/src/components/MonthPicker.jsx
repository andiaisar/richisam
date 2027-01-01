import { useRef, useState } from 'react';
import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, shift,
  useClick, useDismiss, useFloating, useInteractions, useRole,
} from '@floating-ui/react';
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { calendarDate, monthName, monthNames } from '../utils/calendar';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-richisam-orange';
const arrow = `cursor-pointer rounded-full border border-line p-2 text-ink hover:bg-cream disabled:opacity-30 disabled:cursor-default ${focus}`;

const pad = n => String(n).padStart(2, '0');
const dayLabel = date => `${Number(date.slice(8))} ${monthName(date.slice(0, 7))}`;

function moveFocus(event, columns) {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  if (!step) return;
  event.preventDefault();
  const buttons = Array.from(event.currentTarget.parentElement.querySelectorAll('button'));
  buttons[buttons.indexOf(event.currentTarget) + step]?.focus();
}

function Marker({ checked }) {
  return <span aria-hidden="true" className={`absolute bottom-1 left-1/2 -translate-x-1/2 size-1.5 rounded-full bg-emerald-500 ${checked ? 'ring-1 ring-white' : ''}`} />;
}

function DayGrid({ period, days, value, min, other, choose, loading, selectedButton }) {
  const [year, month] = period.split('-').map(Number);
  const first = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return (
    <div className="grid grid-cols-7 gap-1">
      {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map(name => (
        <span key={name} className="text-center pb-1 font-semibold text-muted text-[11px]">{name}</span>
      ))}
      {Array.from({ length: count }, (_, index) => {
        const date = period + '-' + pad(index + 1);
        const checked = value === date;
        const between = value && other && ((date > value && date < other) || (date > other && date < value));
        const hasData = !loading && days.includes(index + 1);
        return (
          <button type="button" key={date} ref={checked ? selectedButton : null}
            style={index === 0 ? { gridColumnStart: first + 1 } : undefined}
            aria-label={dayLabel(date)} aria-pressed={checked} disabled={!!min && date < min}
            aria-description={loading ? 'Memuat data' : hasData ? 'Ada mutasi' : 'Belum ada mutasi'}
            onClick={() => choose(date)} onKeyDown={event => moveFocus(event, 7)}
            className={`relative h-10 pb-1 rounded-xl text-xs tabular-nums cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${focus}
              ${checked ? 'bg-[#c2410c] text-[#fff] font-extrabold'
                : date === other ? 'ring-1 ring-inset ring-richisam-orange text-ink font-bold'
                  : between ? 'bg-richisam-orange/15 text-ink font-bold'
                    : 'text-ink font-medium enabled:hover:bg-sand'}`}>
            {index + 1}
            {hasData && <Marker checked={checked} />}
          </button>
        );
      })}
    </div>
  );
}

// Nilai kosong mengikuti mutasi terakhir, sedangkan pilihan manual tetap saat unit berubah.
export default function MonthPicker({ value, onChange, periods = [], latest, until = false, loading = false }) {
  const selected = value || latest || periods[0] || calendarDate().slice(0, 7);
  const label = until ? 'Bulan akhir perbandingan' : 'Filter periode';
  const caption = until ? 'Hingga ' + monthName(selected)
    : value ? monthName(selected) : `Periode Aktif (${monthName(selected)})`;
  return <CalendarPicker {...{ selected, onChange, periods, loading, label, caption, until }} />;
}

export function DatePicker({ value, onChange, label, period, mutationDays = {}, loading, min, other }) {
  const selected = (value || other || period).slice(0, 7);
  return (
    <div className="min-w-0">
      <div className="mb-1.5 text-xs font-bold text-muted">{label}</div>
      <CalendarPicker {...{ selected, onChange, loading, label }}
        periods={Object.keys(mutationDays)} caption={value ? dayLabel(value) : 'Pilih tanggal'}
        daily={{ value, min, other, mutationDays }} />
    </div>
  );
}

function CalendarPicker({ selected, onChange, periods, loading, label, caption, until, daily }) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(selected);
  const [showDays, setShowDays] = useState(!!daily);
  const selectedButton = useRef(null);
  const [year, month] = cursor.split('-').map(Number);
  const unit = showDays ? 'Bulan' : 'Tahun';

  function navigate(step) {
    setCursor(showDays
      ? new Date(Date.UTC(year, month - 1 + step, 1)).toISOString().slice(0, 7)
      : (year + step) + '-' + pad(month));
  }

  const { refs: { setReference, setFloating }, floatingStyles, context } = useFloating({
    open,
    onOpenChange(next) {
      if (next) {
        setCursor(selected);
        setShowDays(!!daily);
      }
      setOpen(next);
    },
    placement: 'bottom-start',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8), flip({ padding: 12 }), shift({ padding: 12, crossAxis: true }),
    ],
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context), useDismiss(context), useRole(context, { role: 'dialog' }),
  ]);

  function choose(next) {
    setOpen(false);
    onChange(next);
  }

  return (
    <>
      <button type="button" ref={setReference}
        {...getReferenceProps({ 'aria-label': label, 'aria-description': caption, title: caption })}
        className={`flex items-center h-10 max-w-full gap-2 rounded-full border px-3.5 bg-cream cursor-pointer text-xs font-bold text-ink transition-colors ${focus}
          ${daily ? 'w-full' : until ? '' : 'w-full sm:w-[17rem]'}
          ${open ? 'border-richisam-orange ring-2 ring-richisam-orange/15' : 'border-line hover:border-richisam-orange/60'}`}>
        <CalendarClock size={16} className="shrink-0 text-[#FFCE00]" />
        <span className="flex-1 truncate text-left">{caption}</span>
        <ChevronDown size={15} className={`shrink-0 transition-transform ${open ? 'rotate-180 text-richisam-orange' : 'text-muted'}`} />
      </button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={daily && !daily.value ? 0 : selectedButton}>
            <div ref={setFloating} style={floatingStyles} {...getFloatingProps({ 'aria-label': label })}
              className="z-50 w-80 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain rounded-3xl border border-line bg-white p-4 shadow-[0_12px_36px_rgba(48,24,8,0.18)] outline-none">
              <div className="flex items-center justify-between mb-3">
                <button type="button" className={arrow} aria-label={unit + ' sebelumnya'}
                  disabled={showDays ? cursor <= '2000-01' : year <= 2000}
                  onClick={() => navigate(-1)}><ChevronLeft size={16} /></button>
                {showDays ? (
                  <button type="button" aria-label="Pilih bulan dan tahun" onClick={() => setShowDays(false)}
                    className={`flex items-center gap-1 rounded-xl px-2 py-1 text-sm font-extrabold text-ink hover:bg-cream cursor-pointer ${focus}`}>
                    {monthName(cursor)} <ChevronDown size={14} />
                  </button>
                ) : <strong aria-live="polite" className="text-lg font-extrabold tabular-nums text-ink">{year}</strong>}
                <button type="button" className={arrow} aria-label={unit + ' berikutnya'}
                  disabled={showDays ? cursor >= '2100-12' : year >= 2100}
                  onClick={() => navigate(1)}><ChevronRight size={16} /></button>
              </div>
              {showDays ? (
                <DayGrid {...daily} days={daily.mutationDays[cursor] || []} period={cursor}
                  choose={choose} loading={loading} selectedButton={selectedButton} />
              ) : (
                <div className="grid grid-cols-4 gap-1.5">
                  {monthNames.map((name, index) => {
                    const period = `${year}-${String(index + 1).padStart(2, '0')}`;
                    const checked = period === selected;
                    const hasData = !loading && periods.includes(period);
                    const description = loading ? 'Memuat data' : hasData ? 'Ada mutasi' : 'Belum ada mutasi';
                    return (
                      <button type="button" key={name} ref={checked ? selectedButton : null}
                        aria-label={monthName(period)} aria-pressed={checked} aria-description={description}
                        title={`${monthName(period)} · ${description}`}
                        onClick={() => {
                          if (!daily) return choose(period);
                          setCursor(period);
                          setShowDays(true);
                        }} onKeyDown={event => moveFocus(event, 4)}
                        className={`relative h-12 rounded-xl text-sm cursor-pointer transition-colors ${focus} ${checked
                          ? 'bg-[#c2410c] text-[#fff] font-extrabold shadow-sm'
                          : hasData ? 'bg-cream font-bold text-ink hover:bg-sand' : 'text-muted font-medium hover:bg-cream'}`}>
                        {name.slice(0, 3)}
                        {hasData && <Marker checked={checked} />}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="mt-3 flex items-center justify-center gap-2 text-xs text-muted">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
                {loading ? 'Memuat data…' : 'Ada transaksi stok'}
              </div>
              <div className="mt-3 flex border-t border-line pt-2">
                {daily && (
                  <button type="button" disabled={!!daily.min && calendarDate() < daily.min}
                    onClick={() => choose(calendarDate())}
                    className={`w-full rounded-xl text-xs font-bold text-ink cursor-pointer hover:bg-cream disabled:opacity-40 ${focus}`}>
                    Hari ini
                  </button>
                )}
                <button type="button" onClick={() => choose('')}
                  className={`flex w-full justify-center items-center gap-2 py-2.5 rounded-xl text-xs font-bold text-orange-400 hover:bg-cream cursor-pointer ${focus}`}>
                  <RotateCcw size={15} /> {daily ? 'Hapus tanggal' : 'Kembali ke Periode Aktif'}
                </button>
              </div>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
