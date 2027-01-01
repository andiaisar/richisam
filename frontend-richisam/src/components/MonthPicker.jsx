import { useRef, useState } from 'react';
import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, shift,
  useClick, useDismiss, useFloating, useInteractions, useRole,
} from '@floating-ui/react';
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { calendarDate, monthName, monthNames } from '../utils/calendar';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-richisam-orange';
const arrow = `cursor-pointer rounded-full border border-line p-2 text-ink hover:bg-cream disabled:opacity-30 disabled:cursor-default ${focus}`;

// Nilai kosong mengikuti mutasi terakhir, sedangkan pilihan manual tetap saat unit berubah.
export default function MonthPicker({ value, onChange, periods = [], latest, until = false, loading = false }) {
  const active = latest || periods[0] || calendarDate().slice(0, 7);
  const selected = value || active;
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(selected.slice(0, 4)));
  const selectedButton = useRef(null);
  const label = until ? 'Bulan akhir perbandingan' : 'Filter periode';
  const caption = until ? 'Hingga ' + monthName(selected)
    : value ? monthName(selected) : `Periode Aktif (${monthName(active)})`;

  const { refs: { setReference, setFloating }, floatingStyles, context } = useFloating({
    open,
    onOpenChange(next) {
      if (next) setYear(Number(selected.slice(0, 4)));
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

  function moveFocus(event, index) {
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    event.currentTarget.parentElement.children[index + step]?.focus();
  }

  return (
    <>
      <button type="button" ref={setReference}
        {...getReferenceProps({ 'aria-label': label, 'aria-description': caption, title: caption })}
        className={`flex items-center h-10 max-w-full gap-2 rounded-full border px-3.5 bg-cream cursor-pointer text-xs font-bold text-ink transition-colors ${focus}
          ${until ? '' : 'w-full sm:w-[17rem]'}
          ${open ? 'border-richisam-orange ring-2 ring-richisam-orange/15' : 'border-line hover:border-richisam-orange/60'}`}>
        <CalendarClock size={16} className="shrink-0 text-[#FFCE00]" />
        <span className="flex-1 truncate text-left">{caption}</span>
        <ChevronDown size={15} className={`shrink-0 transition-transform ${open ? 'rotate-180 text-richisam-orange' : 'text-muted'}`} />
      </button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={selectedButton}>
            <div ref={setFloating} style={floatingStyles} {...getFloatingProps({ 'aria-label': label })}
              className="z-50 w-80 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain rounded-3xl border border-line bg-white p-4 shadow-[0_12px_36px_rgba(48,24,8,0.18)] outline-none">
              <div className="flex items-center justify-between mb-3">
                <button type="button" className={arrow} aria-label="Tahun sebelumnya" disabled={year <= 2000}
                  onClick={() => setYear(year - 1)}><ChevronLeft size={16} /></button>
                <strong aria-live="polite" className="text-lg font-extrabold tabular-nums text-ink">{year}</strong>
                <button type="button" className={arrow} aria-label="Tahun berikutnya" disabled={year >= 2100}
                  onClick={() => setYear(year + 1)}><ChevronRight size={16} /></button>
              </div>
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
                      onClick={() => choose(period)} onKeyDown={event => moveFocus(event, index)}
                      className={`relative h-12 rounded-xl text-sm cursor-pointer transition-colors ${focus} ${checked
                        ? 'bg-[#c2410c] text-[#fff] font-extrabold shadow-sm'
                        : hasData ? 'bg-cream font-bold text-ink hover:bg-sand' : 'text-muted font-medium hover:bg-cream'}`}>
                      {name.slice(0, 3)}
                      {hasData && <span aria-hidden="true" className={`absolute bottom-1 left-1/2 -translate-x-1/2 size-1.5 rounded-full bg-emerald-500 ${checked ? 'ring-1 ring-white' : ''}`} />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center justify-center gap-2 text-xs text-muted">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
                {loading ? 'Memuat data…' : 'Ada transaksi stok'}
              </div>
              <div className="mt-3 border-t border-line pt-2">
                <button type="button" onClick={() => choose('')}
                  className={`flex w-full justify-center items-center gap-2 py-2.5 rounded-xl text-xs font-bold text-orange-400 hover:bg-cream cursor-pointer ${focus}`}>
                  <RotateCcw size={15} /> Kembali ke Periode Aktif
                </button>
              </div>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
