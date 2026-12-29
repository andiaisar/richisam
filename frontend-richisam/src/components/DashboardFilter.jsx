import { useMemo, useRef, useState } from 'react';
import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, shift, size,
  useClick, useDismiss, useFloating, useInteractions, useListNavigation, useRole, useTypeahead,
} from '@floating-ui/react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';

export default function DashboardFilter({ label, icon, options, value, onChange, resetLabel }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(null);
  const items = useRef([]);
  const labels = useMemo(() => ({ current: options.map(option => option.label) }), [options]);
  const selectedIndex = options.findIndex(option => option.value === String(value));
  const selected = options[selectedIndex] ?? options[0];

  const { refs: { setReference, setFloating }, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-start',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(7), flip({ padding: 12 }), shift({ padding: 12 }),
      size({
        padding: 12,
        apply({ availableHeight, elements }) {
          elements.floating.style.maxHeight = `min(22rem, ${Math.max(0, availableHeight)}px)`;
        },
      }),
    ],
  });

  const choose = index => {
    onChange(options[index].value);
    setOpen(false);
  };

  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'select' }),
    useListNavigation(context, {
      listRef: items, activeIndex, selectedIndex, onNavigate: setActiveIndex, loop: true,
    }),
    useTypeahead(context, {
      listRef: labels, activeIndex, selectedIndex, onMatch: open ? setActiveIndex : choose,
    }),
  ]);

  return (
    <div className={`flex h-10 w-full max-w-full items-center rounded-full border bg-cream transition-colors
      ${resetLabel ? 'sm:w-72' : 'sm:w-[17rem]'}
      ${open ? 'border-richisam-orange ring-2 ring-richisam-orange/15' : 'border-line hover:border-richisam-orange/60'}`}>
      <button
        type="button"
        ref={setReference}
        {...getReferenceProps({ 'aria-label': label, title: selected.label })}
        className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-full px-3.5 text-xs font-bold text-ink focus-visible:outline-2 focus-visible:outline-richisam-orange"
      >
        {icon}
        <span className="flex-1 truncate text-left">{selected.label}</span>
        <ChevronDown size={15} className={`shrink-0 transition-transform ${open ? 'rotate-180 text-richisam-orange' : 'text-muted'}`} />
      </button>
      {resetLabel && value && (
        <button
          type="button"
          onClick={() => onChange('')}
          title={resetLabel}
          aria-label={resetLabel}
          className="mr-1.5 shrink-0 cursor-pointer rounded-full p-2 text-muted hover:bg-sand"
        >
          <RotateCcw size={14} />
        </button>
      )}
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={setFloating}
              style={floatingStyles}
              {...getFloatingProps({ 'aria-label': label })}
              className={`z-50 max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain rounded-[1.25rem] border border-line bg-white p-1.5 shadow-[0_12px_36px_rgba(48,24,8,0.16)] outline-none ${resetLabel ? 'w-80' : 'w-[17rem]'}`}
            >
              {options.map((option, index) => {
                const checked = index === selectedIndex;
                return (
                  <button
                    key={option.value}
                    type="button"
                    ref={node => { items.current[index] = node; }}
                    tabIndex={index === activeIndex ? 0 : -1}
                    {...getItemProps({ active: index === activeIndex, selected: checked, onClick: () => choose(index) })}
                    className={`flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs text-ink transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-richisam-orange
                      ${checked ? 'bg-richisam-orange/12 font-bold' : 'font-medium hover:bg-cream'}`}
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">{option.label}</span>
                    {option.detail && <span className="text-[11px] text-muted">{option.detail}</span>}
                    <Check size={16} strokeWidth={2.5} className={`shrink-0 text-richisam-orange ${checked ? '' : 'invisible'}`} />
                  </button>
                );
              })}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </div>
  );
}
