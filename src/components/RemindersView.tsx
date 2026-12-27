import { useMemo, useState, type FormEvent } from 'react';
import { Bell, Check, Plus, Trash2 } from 'lucide-react';
import type {
  Brand,
  Campaign,
  Reminder,
  ReminderCategory,
} from '../types.ts';
import { daysUntil, formatRelativeDate, formatShortDate, todayIso } from '../lib/format.ts';

interface RemindersViewProps {
  brands: Brand[];
  campaigns: Campaign[];
  reminders: Reminder[];
  onCreateReminder: (input: {
    campaignId: number | null;
    title: string;
    category: ReminderCategory;
    dueDate: string;
    dueTime: string;
  }) => Promise<void>;
  onToggleReminder: (reminder: Reminder) => Promise<void>;
  onDeleteReminder: (id: number) => Promise<void>;
  onOpenCampaign: (campaignId: number) => void;
}

export function RemindersView({
  brands,
  campaigns,
  reminders,
  onCreateReminder,
  onToggleReminder,
  onDeleteReminder,
  onOpenCampaign,
}: RemindersViewProps) {
  const [filter, setFilter] = useState<'upcoming' | 'overdue' | 'completed'>('upcoming');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ReminderCategory>('follow_up');
  const [dueDate, setDueDate] = useState(todayIso());
  const [dueTime, setDueTime] = useState('10:00');
  const [campaignId, setCampaignId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const brandById = useMemo(
    () => new Map<number, Brand>(brands.map((b) => [b.id, b])),
    [brands],
  );
  const campaignById = useMemo(
    () => new Map<number, Campaign>(campaigns.map((c) => [c.id, c])),
    [campaigns],
  );

  const filtered = useMemo(() => {
    return reminders.filter((r) => {
      if (filter === 'completed') return r.isCompleted;
      if (r.isCompleted) return false;
      const diff = daysUntil(r.dueDate) ?? 0;
      if (filter === 'overdue') return diff < 0;
      return diff >= 0;
    });
  }, [reminders, filter]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueDate) return;
    setSaving(true);
    try {
      await onCreateReminder({
        campaignId: campaignId ? Number(campaignId) : null,
        title: title.trim(),
        category,
        dueDate,
        dueTime: dueTime || '09:00',
      });
      setTitle('');
      setCampaignId('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-zinc-400">Follow-ups, approvals &amp; payment nudges</p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Reminders
        </h1>
      </div>

      {/* Add reminder form */}
      <form onSubmit={handleSubmit} className="glass-panel rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-medium text-white">
          <Bell className="w-4 h-4" />
          <span>Create notification reminder</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Reminder note (e.g., Chase Net-14 invoice with Nocturne)"
            className="md:col-span-6 min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ReminderCategory)}
            className="md:col-span-3 min-h-[44px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
          >
            <option value="follow_up" className="bg-[#0D0E11]">Follow-up</option>
            <option value="deadline" className="bg-[#0D0E11]">Deadline</option>
            <option value="deliverable" className="bg-[#0D0E11]">Deliverable</option>
            <option value="payment" className="bg-[#0D0E11]">Payment</option>
          </select>
          <select
            value={campaignId}
            onChange={(e) => setCampaignId(e.target.value)}
            className="md:col-span-3 min-h-[44px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
          >
            <option value="" className="bg-[#0D0E11]">No linked campaign</option>
            {campaigns.map((c) => (
              <option key={c.id} value={String(c.id)} className="bg-[#0D0E11]">
                {c.title}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono tabular-nums text-white"
            />
            <input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono tabular-nums text-white"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl bg-white text-black text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-zinc-200 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Schedule Reminder</span>
          </button>
        </div>
      </form>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.07] w-fit">
        {(
          [
            { key: 'upcoming', label: 'Upcoming' },
            { key: 'overdue', label: 'Overdue' },
            { key: 'completed', label: 'Completed' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`min-h-[36px] px-4 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              filter === tab.key
                ? 'bg-white text-black'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="glass-panel rounded-2xl p-10 text-center">
          <p className="text-sm text-zinc-400">No {filter} reminders.</p>
        </div>
      ) : (
        <div className="glass-panel rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
          {filtered.map((rem) => {
            const camp = rem.campaignId ? campaignById.get(rem.campaignId) : undefined;
            const brand = camp ? brandById.get(camp.brandId) : undefined;
            const diff = daysUntil(rem.dueDate);
            const isOverdue = !rem.isCompleted && diff !== null && diff < 0;
            return (
              <div key={rem.id} className="p-4 flex items-center gap-3.5 min-h-[68px]">
                <button
                  type="button"
                  onClick={() => onToggleReminder(rem)}
                  aria-label={`Complete ${rem.title}`}
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    rem.isCompleted
                      ? 'bg-white/[0.14] border-white/[0.32] text-white'
                      : 'border-white/[0.18] text-transparent hover:border-white hover:text-white'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium truncate ${
                      rem.isCompleted ? 'text-zinc-500 line-through' : 'text-white'
                    }`}
                  >
                    {rem.title}
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5 truncate">
                    <span className="capitalize">{rem.category.replace('_', ' ')}</span>
                    <span aria-hidden="true"> · </span>
                    <span
                      className={`font-mono tabular-nums ${
                        isOverdue ? 'text-zinc-300' : 'text-zinc-400'
                      }`}
                    >
                      {formatRelativeDate(rem.dueDate)} ({formatShortDate(rem.dueDate)}) · {rem.dueTime}
                    </span>
                    {camp && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <button
                          type="button"
                          onClick={() => onOpenCampaign(camp.id)}
                          className="text-white hover:underline cursor-pointer"
                        >
                          {brand?.name ? `${brand.name}: ` : ''}
                          {camp.title}
                        </button>
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteReminder(rem.id)}
                  aria-label="Delete reminder"
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
