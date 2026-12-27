import { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  Brand,
  Campaign,
  Deliverable,
  Reminder,
} from '../types.ts';
import { formatMoney, formatShortDate, todayIso } from '../lib/format.ts';
import { FALLBACK_RATE_SNAPSHOT, formatDealMoney } from '../lib/currency.ts';
import type { CurrencyPreferences, ExchangeRateSnapshot } from '../types.ts';

interface CalendarViewProps {
  brands: Brand[];
  campaigns: Campaign[];
  deliverables: Deliverable[];
  reminders: Reminder[];
  currencyPrefs?: CurrencyPreferences;
  exchangeRates?: ExchangeRateSnapshot;
  onOpenCampaign: (campaignId: number) => void;
  onToggleReminder: (reminder: Reminder) => Promise<void>;
}

interface CalendarEvent {
  id: string;
  date: string;
  kind: 'deadline' | 'deliverable' | 'payment' | 'reminder';
  title: string;
  subtitle: string;
  campaignId?: number;
  reminder?: Reminder;
  completed?: boolean;
}

const KIND_META: Record<
  CalendarEvent['kind'],
  { label: string; colorClass: string; dotClass: string }
> = {
  deadline: { label: 'Deadline', colorClass: 'text-white', dotClass: 'bg-white' },
  deliverable: { label: 'Deliverable', colorClass: 'text-zinc-200', dotClass: 'bg-zinc-300' },
  payment: { label: 'Payment due', colorClass: 'text-white', dotClass: 'bg-white' },
  reminder: { label: 'Reminder', colorClass: 'text-zinc-300', dotClass: 'bg-zinc-400' },
};

export function CalendarView({
  brands,
  campaigns,
  deliverables,
  reminders,
  currencyPrefs,
  exchangeRates = FALLBACK_RATE_SNAPSHOT,
  onOpenCampaign,
  onToggleReminder,
}: CalendarViewProps) {
  const today = todayIso();
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(today);

  const brandById = useMemo(
    () => new Map<number, Brand>(brands.map((b) => [b.id, b])),
    [brands],
  );
  const campaignById = useMemo(
    () => new Map<number, Campaign>(campaigns.map((c) => [c.id, c])),
    [campaigns],
  );

  const events = useMemo<CalendarEvent[]>(() => {
    const list: CalendarEvent[] = [];
    for (const c of campaigns) {
      const brandName = brandById.get(c.brandId)?.name ?? 'Brand';
      if (c.deadline) {
        list.push({
          id: `camp-deadline-${c.id}`,
          date: c.deadline,
          kind: 'deadline',
          title: c.title,
          subtitle: `${brandName} · Campaign deadline`,
          campaignId: c.id,
          completed: c.stage === 'paid',
        });
      }
      if (c.paymentDueDate && c.paymentStatus !== 'paid') {
        const payLabel = currencyPrefs
          ? (() => {
              const pair = formatDealMoney(
                c.amountCents,
                c.currency,
                currencyPrefs,
                exchangeRates.rates,
              );
              return `${pair.primary}${pair.secondary ? ` (${pair.secondary})` : ''}`;
            })()
          : formatMoney(c.amountCents, c.currency);
        list.push({
          id: `camp-pay-${c.id}`,
          date: c.paymentDueDate,
          kind: 'payment',
          title: `${brandName} payout`,
          subtitle: `${payLabel} · ${c.title}`,
          campaignId: c.id,
        });
      }
    }
    for (const d of deliverables) {
      if (!d.dueDate) continue;
      const camp = campaignById.get(d.campaignId);
      const brandName = camp ? brandById.get(camp.brandId)?.name ?? 'Brand' : 'Brand';
      list.push({
        id: `del-${d.id}`,
        date: d.dueDate,
        kind: 'deliverable',
        title: d.title,
        subtitle: `${brandName} · ${d.format}`,
        campaignId: d.campaignId,
        completed: d.status === 'posted',
      });
    }
    for (const r of reminders) {
      list.push({
        id: `rem-${r.id}`,
        date: r.dueDate,
        kind: 'reminder',
        title: r.title,
        subtitle: `${r.dueTime} · ${r.category.replace('_', ' ')}`,
        campaignId: r.campaignId ?? undefined,
        reminder: r,
        completed: r.isCompleted,
      });
    }
    return list;
  }, [campaigns, deliverables, reminders, brandById, campaignById]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const arr = map.get(ev.date) ?? [];
      arr.push(ev);
      map.set(ev.date, arr);
    }
    return map;
  }, [events]);

  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const result: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      result.push({ iso: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const m = String(cursor.month + 1).padStart(2, '0');
      const dayStr = String(d).padStart(2, '0');
      result.push({ iso: `${cursor.year}-${m}-${dayStr}`, day: d });
    }
    return result;
  }, [cursor]);

  const selectedEvents = eventsByDate.get(selectedDate) ?? [];

  const goMonth = (delta: number) => {
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-400">Deadlines, deliverables, payouts &amp; reminders</p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Calendar
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            const now = new Date();
            setCursor({ year: now.getFullYear(), month: now.getMonth() });
            setSelectedDate(today);
          }}
          className="min-h-[40px] px-4 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs font-medium text-white hover:bg-white/[0.1] transition-colors self-start sm:self-auto cursor-pointer"
        >
          Jump to Today
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Month grid */}
        <section className="lg:col-span-7 glass-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-white">{monthLabel}</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => goMonth(-1)}
                aria-label="Previous month"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => goMonth(1)}
                aria-label="Next month"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-2 text-center">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
              <span key={idx} className="text-[11px] font-medium text-zinc-500 py-1">
                {d}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              if (!cell.iso || !cell.day) {
                return <div key={`empty-${idx}`} className="aspect-square" />;
              }
              const dayEvents = eventsByDate.get(cell.iso) ?? [];
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === today;
              const uniqueKinds = Array.from(new Set(dayEvents.map((e) => e.kind))).slice(0, 3);
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso!)}
                  className={`aspect-square rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer border ${
                    isSelected
                      ? 'bg-white text-black border-white font-semibold'
                      : isToday
                        ? 'bg-white/[0.08] text-white border-white/[0.16]'
                        : 'border-transparent text-zinc-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="text-xs font-mono tabular-nums">{cell.day}</span>
                  <div className="flex items-center gap-0.5 h-1.5">
                    {uniqueKinds.map((kind) => (
                      <span
                        key={kind}
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-black/70' : KIND_META[kind].dotClass
                        }`}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 pt-4 border-t border-white/[0.07] flex flex-wrap gap-x-4 gap-y-2 text-xs text-zinc-400">
            {(Object.entries(KIND_META) as Array<[CalendarEvent['kind'], typeof KIND_META['deadline']]>).map(
              ([key, meta]) => (
                <span key={key} className="inline-flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                  <span>{meta.label}</span>
                </span>
              ),
            )}
          </div>
        </section>

        {/* Day Agenda */}
        <section className="lg:col-span-5 glass-panel rounded-2xl p-5">
          <div className="pb-4 border-b border-white/[0.07] flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-white">
              {selectedDate === today ? 'Today' : formatShortDate(selectedDate)}
            </h2>
            <span className="text-xs font-mono tabular-nums text-zinc-500">
              {selectedEvents.length} {selectedEvents.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {selectedEvents.length === 0 ? (
            <p className="py-10 text-sm text-zinc-500 text-center">
              Clear day — no deadlines or reminders scheduled.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {selectedEvents.map((ev) => (
                <div key={ev.id} className="py-3.5 flex items-start gap-3">
                  {ev.reminder ? (
                    <button
                      type="button"
                      onClick={() => onToggleReminder(ev.reminder!)}
                      className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        ev.completed
                          ? 'bg-white/[0.14] border-white/[0.32] text-white'
                          : 'border-white/[0.2] text-transparent hover:border-white hover:text-white'
                      }`}
                      aria-label={`Toggle reminder ${ev.title}`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span
                      className={`mt-2 w-2 h-2 rounded-full shrink-0 ${KIND_META[ev.kind].dotClass}`}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => ev.campaignId && onOpenCampaign(ev.campaignId)}
                    className={`min-w-0 flex-1 text-left ${ev.campaignId ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <p className={`text-xs font-medium ${KIND_META[ev.kind].colorClass}`}>
                      {KIND_META[ev.kind].label}
                    </p>
                    <p
                      className={`text-sm font-medium mt-0.5 truncate ${
                        ev.completed ? 'text-zinc-500 line-through' : 'text-white'
                      }`}
                    >
                      {ev.title}
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5 truncate">{ev.subtitle}</p>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
