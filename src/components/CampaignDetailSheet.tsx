import { useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  Check,
  ExternalLink,
  MessageSquarePlus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DELIVERABLE_STATUS_META,
  PAYMENT_STATUS_META,
  PIPELINE_STAGES,
  type Brand,
  type Campaign,
  type Deliverable,
  type DeliverableFormat,
  type DeliverableStatus,
  type OutreachChannel,
  type OutreachDirection,
  type OutreachMessage,
  type PaymentStatus,
  type PipelineStage,
  type PriorityLevel,
  type Reminder,
  type ReminderCategory,
  type ReplyStatus,
} from '../types.ts';
import { SheetModal } from './SheetModal.tsx';
import { BrandCover } from './BrandVisual.tsx';
import {
  formatMoney,
  formatShortDate,
  formatTimestamp,
  safeExternalHref,
  todayIso,
} from '../lib/format.ts';
import { FALLBACK_RATE_SNAPSHOT, formatDealMoney } from '../lib/currency.ts';
import type { CurrencyPreferences, ExchangeRateSnapshot } from '../types.ts';

interface CampaignDetailSheetProps {
  campaign: Campaign | null;
  brand: Brand | undefined;
  deliverables: Deliverable[];
  outreachMessages: OutreachMessage[];
  reminders: Reminder[];
  currencyPrefs?: CurrencyPreferences;
  exchangeRates?: ExchangeRateSnapshot;
  onClose: () => void;
  onOpenAiDealCheck?: (campaignId: number) => void;
  onUpdateCampaign: (id: number, patch: Partial<Campaign>) => Promise<void>;
  onDeleteCampaign: (id: number) => Promise<void>;
  onCreateDeliverable: (input: {
    campaignId: number;
    title: string;
    format: DeliverableFormat;
    dueDate: string | null;
    status: DeliverableStatus;
    postUrl: string;
  }) => Promise<void>;
  onUpdateDeliverable: (id: number, patch: Partial<Deliverable>) => Promise<void>;
  onDeleteDeliverable: (id: number) => Promise<void>;
  onCreateOutreach: (input: {
    campaignId: number;
    direction: OutreachDirection;
    channel: OutreachChannel;
    subject: string;
    body: string;
    replyStatus: ReplyStatus;
    followUpDate: string | null;
  }) => Promise<void>;
  onUpdateOutreachReply: (id: number, replyStatus: ReplyStatus) => Promise<void>;
  onDeleteOutreach: (id: number) => Promise<void>;
  onCreateReminder: (input: {
    campaignId: number | null;
    title: string;
    category: ReminderCategory;
    dueDate: string;
    dueTime: string;
  }) => Promise<void>;
  onToggleReminder: (reminder: Reminder) => Promise<void>;
  onDeleteReminder: (id: number) => Promise<void>;
}

const DELIVERABLE_CYCLE: DeliverableStatus[] = [
  'pending',
  'in_production',
  'submitted',
  'approved',
  'posted',
];

export function CampaignDetailSheet({
  campaign,
  brand,
  deliverables,
  outreachMessages,
  reminders,
  currencyPrefs,
  exchangeRates = FALLBACK_RATE_SNAPSHOT,
  onClose,
  onOpenAiDealCheck,
  onUpdateCampaign,
  onDeleteCampaign,
  onCreateDeliverable,
  onUpdateDeliverable,
  onDeleteDeliverable,
  onCreateOutreach,
  onUpdateOutreachReply,
  onDeleteOutreach,
  onCreateReminder,
  onToggleReminder,
  onDeleteReminder,
}: CampaignDetailSheetProps) {
  const [tab, setTab] = useState<'overview' | 'outreach' | 'deliverables' | 'reminders'>('overview');
  const [saving, setSaving] = useState(false);

  // Overview editable draft
  const [title, setTitle] = useState('');
  const [rateDollars, setRateDollars] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [deadline, setDeadline] = useState('');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [briefSummary, setBriefSummary] = useState('');
  const [usageRights, setUsageRights] = useState('');

  // Deliverable form
  const [delTitle, setDelTitle] = useState('');
  const [delFormat, setDelFormat] = useState<DeliverableFormat>('Reel');
  const [delDue, setDelDue] = useState('');
  const [delUrl, setDelUrl] = useState('');

  // Outreach form
  const [msgDir, setMsgDir] = useState<OutreachDirection>('outbound');
  const [msgChannel, setMsgChannel] = useState<OutreachChannel>('Email');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgStatus, setMsgStatus] = useState<ReplyStatus>('awaiting');
  const [msgFollowUp, setMsgFollowUp] = useState('');

  // Reminder form
  const [remTitle, setRemTitle] = useState('');
  const [remCategory, setRemCategory] = useState<ReminderCategory>('follow_up');
  const [remDate, setRemDate] = useState(todayIso());
  const [remTime, setRemTime] = useState('10:00');

  useEffect(() => {
    if (!campaign) return;
    setTitle(campaign.title);
    setRateDollars(String(campaign.amountCents / 100));
    setPriority(campaign.priority);
    setDeadline(campaign.deadline ?? '');
    setPaymentDueDate(campaign.paymentDueDate ?? '');
    setBriefSummary(campaign.briefSummary);
    setUsageRights(campaign.usageRights);
    setDelDue(campaign.deadline ?? '');
  }, [campaign]);

  if (!campaign) return null;

  const handleSaveOverview = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedAmount = Math.max(0, Math.round((Number(rateDollars) || 0) * 100));
      await onUpdateCampaign(campaign.id, {
        title: title.trim() || campaign.title,
        amountCents: parsedAmount,
        priority,
        deadline: deadline || null,
        paymentDueDate: paymentDueDate || null,
        briefSummary: briefSummary.trim(),
        usageRights: usageRights.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddDeliverable = async (e: FormEvent) => {
    e.preventDefault();
    if (!delTitle.trim()) return;
    setSaving(true);
    try {
      await onCreateDeliverable({
        campaignId: campaign.id,
        title: delTitle.trim(),
        format: delFormat,
        dueDate: delDue || null,
        status: 'pending',
        postUrl: delUrl.trim(),
      });
      setDelTitle('');
      setDelUrl('');
    } finally {
      setSaving(false);
    }
  };

  const handleAddOutreach = async (e: FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    setSaving(true);
    try {
      await onCreateOutreach({
        campaignId: campaign.id,
        direction: msgDir,
        channel: msgChannel,
        subject: msgSubject.trim(),
        body: msgBody.trim(),
        replyStatus: msgDir === 'inbound' ? 'replied' : msgStatus,
        followUpDate: msgFollowUp || null,
      });
      setMsgSubject('');
      setMsgBody('');
      setMsgFollowUp('');
    } finally {
      setSaving(false);
    }
  };

  const handleAddReminder = async (e: FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDate) return;
    setSaving(true);
    try {
      await onCreateReminder({
        campaignId: campaign.id,
        title: remTitle.trim(),
        category: remCategory,
        dueDate: remDate,
        dueTime: remTime || '09:00',
      });
      setRemTitle('');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await onDeleteCampaign(campaign.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      open={Boolean(campaign)}
      onClose={onClose}
      title={campaign.title}
      subtitle={(() => {
        if (!currencyPrefs) {
          return `${brand?.name ?? 'Brand'} · ${formatMoney(campaign.amountCents, campaign.currency)}`;
        }
        const pair = formatDealMoney(
          campaign.amountCents,
          campaign.currency,
          currencyPrefs,
          exchangeRates.rates,
        );
        return `${brand?.name ?? 'Brand'} · ${pair.primary}${pair.secondary ? ` (${pair.secondary})` : ''}`;
      })()}
      maxWidthClass="md:max-w-2xl"
    >
      <div className="space-y-5">
        {/* Top brand summary & stage selector */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <BrandCover
              name={brand?.name ?? 'Brand'}
              coverKey={brand?.coverKey ?? 'monogram'}
              className="w-11 h-11 rounded-xl"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">
                {brand?.name ?? 'Unknown brand'}
                {brand?.handle ? ` · ${brand.handle}` : ''}
              </p>
              <p className="text-xs text-zinc-400 mt-0.5 font-mono tabular-nums">
                <span className={PAYMENT_STATUS_META[campaign.paymentStatus].textClass}>
                  {PAYMENT_STATUS_META[campaign.paymentStatus].label}
                </span>
                {campaign.deadline ? ` · Due ${formatShortDate(campaign.deadline)}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenAiDealCheck && (
              <button
                type="button"
                onClick={() => onOpenAiDealCheck(campaign.id)}
                className="min-h-[38px] px-3 rounded-xl bg-white/[0.1] border border-white/[0.18] text-xs font-medium text-white hover:bg-white/[0.16] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">AI Deal Check</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              aria-label="Delete campaign"
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pipeline stage & payment controls */}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Pipeline stage</span>
            <select
              value={campaign.stage}
              onChange={(e) =>
                onUpdateCampaign(campaign.id, { stage: e.target.value as PipelineStage })
              }
              className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/50"
            >
              {PIPELINE_STAGES.map((s) => (
                <option key={s.key} value={s.key} className="bg-[#0D0E11]">
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Payment status</span>
            <select
              value={campaign.paymentStatus}
              onChange={(e) =>
                onUpdateCampaign(campaign.id, {
                  paymentStatus: e.target.value as PaymentStatus,
                })
              }
              className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/50"
            >
              <option value="unpaid" className="bg-[#0D0E11]">Unpaid</option>
              <option value="invoiced" className="bg-[#0D0E11]">Invoiced</option>
              <option value="partial" className="bg-[#0D0E11]">Partial</option>
              <option value="paid" className="bg-[#0D0E11]">Paid</option>
            </select>
          </label>
        </div>

        {/* Sub-navigation tabs */}
        <div
          className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.07] overflow-x-auto no-scrollbar"
          role="tablist"
        >
          {(
            [
              { key: 'overview', label: 'Overview' },
              { key: 'outreach', label: `Outreach (${outreachMessages.length})` },
              { key: 'deliverables', label: `Deliverables (${deliverables.length})` },
              { key: 'reminders', label: `Reminders (${reminders.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap flex-1 transition-colors cursor-pointer ${
                tab === item.key
                  ? 'bg-white text-black'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        {tab === 'overview' && (
          <form onSubmit={handleSaveOverview} className="space-y-4">
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Campaign title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/50"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-zinc-400 block mb-1.5">
                  Agreed rate ({campaign.currency})
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={rateDollars}
                  onChange={(e) => setRateDollars(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-white/50"
                />
              </label>
              <label className="block">
                <span className="text-xs text-zinc-400 block mb-1.5">Priority</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/50"
                >
                  <option value="high" className="bg-[#0D0E11]">High</option>
                  <option value="medium" className="bg-[#0D0E11]">Medium</option>
                  <option value="low" className="bg-[#0D0E11]">Low</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-zinc-400 block mb-1.5">Campaign deadline</span>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-white/50"
                />
              </label>
              <label className="block">
                <span className="text-xs text-zinc-400 block mb-1.5">Payment due date</span>
                <input
                  type="date"
                  value={paymentDueDate}
                  onChange={(e) => setPaymentDueDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-white/50"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Usage rights &amp; exclusivity</span>
              <input
                type="text"
                value={usageRights}
                onChange={(e) => setUsageRights(e.target.value)}
                placeholder="e.g., 60 days paid social whitelisting"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
              />
            </label>
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Brief summary &amp; notes</span>
              <textarea
                rows={3}
                value={briefSummary}
                onChange={(e) => setBriefSummary(e.target.value)}
                placeholder="Key talking points, hook ideas, approval requirements..."
                className="w-full p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 resize-none"
              />
            </label>
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Campaign Changes'}
            </button>
          </form>
        )}

        {tab === 'outreach' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddOutreach}
              className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-white">
                <MessageSquarePlus className="w-4 h-4" />
                <span>Log outreach message or reply</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <select
                  value={msgDir}
                  onChange={(e) => setMsgDir(e.target.value as OutreachDirection)}
                  className="min-h-[40px] px-3 rounded-lg bg-white/[0.05] border border-white/[0.09] text-xs text-white"
                >
                  <option value="outbound" className="bg-[#0D0E11]">Outbound (Sent)</option>
                  <option value="inbound" className="bg-[#0D0E11]">Inbound (Reply)</option>
                </select>
                <select
                  value={msgChannel}
                  onChange={(e) => setMsgChannel(e.target.value as OutreachChannel)}
                  className="min-h-[40px] px-3 rounded-lg bg-white/[0.05] border border-white/[0.09] text-xs text-white"
                >
                  <option value="Email" className="bg-[#0D0E11]">Email</option>
                  <option value="Instagram DM" className="bg-[#0D0E11]">Instagram DM</option>
                  <option value="Agency Portal" className="bg-[#0D0E11]">Agency Portal</option>
                  <option value="WhatsApp" className="bg-[#0D0E11]">WhatsApp</option>
                </select>
                {msgDir === 'outbound' && (
                  <select
                    value={msgStatus}
                    onChange={(e) => setMsgStatus(e.target.value as ReplyStatus)}
                    className="min-h-[40px] px-3 rounded-lg bg-white/[0.05] border border-white/[0.09] text-xs text-white col-span-2 sm:col-span-1"
                  >
                    <option value="awaiting" className="bg-[#0D0E11]">Awaiting reply</option>
                    <option value="follow_up_needed" className="bg-[#0D0E11]">Follow up needed</option>
                    <option value="replied" className="bg-[#0D0E11]">Replied</option>
                    <option value="closed" className="bg-[#0D0E11]">Closed</option>
                  </select>
                )}
              </div>
              <input
                type="text"
                value={msgSubject}
                onChange={(e) => setMsgSubject(e.target.value)}
                placeholder="Subject or short label (optional)"
                className="w-full min-h-[40px] px-3 rounded-lg bg-white/[0.04] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
              />
              <textarea
                rows={3}
                required
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Paste the pitch message or brand reply summary..."
                className="w-full p-3 rounded-lg bg-white/[0.04] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 resize-none"
              />
              <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-zinc-400">
                  <span>Follow-up</span>
                  <input
                    type="date"
                    value={msgFollowUp}
                    onChange={(e) => setMsgFollowUp(e.target.value)}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.04] border border-white/[0.09] text-xs font-mono tabular-nums text-white"
                  />
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
                >
                  Log Message
                </button>
              </div>
            </form>

            {outreachMessages.length === 0 ? (
              <p className="text-sm text-zinc-500 text-center py-6">
                No outreach messages recorded yet.
              </p>
            ) : (
              <div className="space-y-3">
                {outreachMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-white">
                          {msg.direction === 'inbound' ? 'Brand reply' : 'Outbound pitch'} ·{' '}
                          {msg.channel}
                        </p>
                        {msg.subject && (
                          <p className="text-sm font-medium text-white mt-0.5">
                            {msg.subject}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteOutreach(msg.id)}
                        aria-label="Delete message"
                        className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">
                      {msg.body}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.05] text-xs text-zinc-500">
                      <span className="font-mono tabular-nums">
                        {formatTimestamp(msg.sentAt)}
                        {msg.followUpDate ? ` · Follow up ${formatShortDate(msg.followUpDate)}` : ''}
                      </span>
                      <select
                        value={msg.replyStatus}
                        onChange={(e) =>
                          onUpdateOutreachReply(msg.id, e.target.value as ReplyStatus)
                        }
                        className="min-h-[30px] px-2 rounded-md bg-white/[0.05] border border-white/[0.09] text-xs text-zinc-200"
                      >
                        <option value="awaiting" className="bg-[#0D0E11]">Awaiting reply</option>
                        <option value="follow_up_needed" className="bg-[#0D0E11]">Follow up</option>
                        <option value="replied" className="bg-[#0D0E11]">Replied</option>
                        <option value="closed" className="bg-[#0D0E11]">Closed</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'deliverables' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddDeliverable}
              className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-white">
                <Plus className="w-4 h-4" />
                <span>Add agreed deliverable</span>
              </div>
              <input
                type="text"
                required
                value={delTitle}
                onChange={(e) => setDelTitle(e.target.value)}
                placeholder="e.g., 45s GRWM Reel with link sticker"
                className="w-full min-h-[42px] px-3 rounded-lg bg-white/[0.04] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={delFormat}
                  onChange={(e) => setDelFormat(e.target.value as DeliverableFormat)}
                  className="min-h-[40px] px-3 rounded-lg bg-white/[0.05] border border-white/[0.09] text-xs text-white"
                >
                  {(['Reel', 'Story', 'Carousel', 'Post', 'UGC', 'Live'] as const).map((fmt) => (
                    <option key={fmt} value={fmt} className="bg-[#0D0E11]">
                      {fmt}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={delDue}
                  onChange={(e) => setDelDue(e.target.value)}
                  className="min-h-[40px] px-3 rounded-lg bg-white/[0.04] border border-white/[0.09] text-xs font-mono tabular-nums text-white"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="url"
                  value={delUrl}
                  onChange={(e) => setDelUrl(e.target.value)}
                  placeholder="Optional post URL (https://...)"
                  className="flex-1 min-h-[40px] px-3 rounded-lg bg-white/[0.04] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
                >
                  Add
                </button>
              </div>
            </form>

            {deliverables.length === 0 ? (
              <p className="text-sm text-zinc-500 text-center py-6">
                No deliverables added yet.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-white/[0.02]">
                {deliverables.map((item) => {
                  const href = safeExternalHref(item.postUrl);
                  const currentIdx = DELIVERABLE_CYCLE.indexOf(item.status);
                  const nextStatus =
                    DELIVERABLE_CYCLE[(currentIdx + 1) % DELIVERABLE_CYCLE.length];
                  return (
                    <div key={item.id} className="p-3.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onUpdateDeliverable(item.id, { status: nextStatus })}
                        title={`Advance to ${DELIVERABLE_STATUS_META[nextStatus].label}`}
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          item.status === 'posted'
                            ? 'bg-white/[0.14] border-white/[0.32] text-white'
                            : 'border-white/[0.18] text-transparent hover:border-white hover:text-white'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium truncate ${
                            item.status === 'posted'
                              ? 'text-zinc-500 line-through'
                              : 'text-white'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5">
                          {item.format}
                          {item.dueDate ? ` · Due ${formatShortDate(item.dueDate)}` : ''}
                          {' · '}
                          <span className={DELIVERABLE_STATUS_META[item.status].textClass}>
                            {DELIVERABLE_STATUS_META[item.status].label}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {href && (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 text-zinc-400 hover:text-white transition-colors"
                            aria-label="Open published link"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteDeliverable(item.id)}
                          aria-label="Delete deliverable"
                          className="p-2 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'reminders' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddReminder}
              className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-white">
                <Bell className="w-4 h-4" />
                <span>Schedule notification reminder</span>
              </div>
              <input
                type="text"
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="e.g., Send invoice after Reel goes live"
                className="w-full min-h-[42px] px-3 rounded-lg bg-white/[0.04] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={remCategory}
                  onChange={(e) => setRemCategory(e.target.value as ReminderCategory)}
                  className="min-h-[40px] px-2.5 rounded-lg bg-white/[0.05] border border-white/[0.09] text-xs text-white"
                >
                  <option value="deadline" className="bg-[#0D0E11]">Deadline</option>
                  <option value="follow_up" className="bg-[#0D0E11]">Follow-up</option>
                  <option value="deliverable" className="bg-[#0D0E11]">Deliverable</option>
                  <option value="payment" className="bg-[#0D0E11]">Payment</option>
                </select>
                <input
                  type="date"
                  required
                  value={remDate}
                  onChange={(e) => setRemDate(e.target.value)}
                  className="min-h-[40px] px-2.5 rounded-lg bg-white/[0.04] border border-white/[0.09] text-xs font-mono tabular-nums text-white"
                />
                <input
                  type="time"
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                  className="min-h-[40px] px-2.5 rounded-lg bg-white/[0.04] border border-white/[0.09] text-xs font-mono tabular-nums text-white"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[40px] rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                Add Reminder
              </button>
            </form>

            {reminders.length === 0 ? (
              <p className="text-sm text-zinc-500 text-center py-6">
                No reminders linked to this campaign yet.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-white/[0.02]">
                {reminders.map((rem) => (
                  <div key={rem.id} className="p-3.5 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleReminder(rem)}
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
                        className={`text-sm truncate ${
                          rem.isCompleted ? 'text-zinc-500 line-through' : 'text-white'
                        }`}
                      >
                        {rem.title}
                      </p>
                      <p className="text-xs text-zinc-500 font-mono tabular-nums mt-0.5 capitalize">
                        {rem.category.replace('_', ' ')} · {formatShortDate(rem.dueDate)} {rem.dueTime}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(rem.id)}
                      aria-label="Delete reminder"
                      className="p-2 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </SheetModal>
  );
}
