import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  MessageSquare,
  Plus,
  RefreshCw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts';
import { authFetch } from '../lib/firebase.ts';
import {
  PAYMENT_STATUS_META,
  PIPELINE_STAGES,
  type AiActionLog,
  type Brand,
  type Campaign,
  type CreatorProfile,
  type Deliverable,
  type IntelligenceReport,
  type OutreachMessage,
  type Reminder,
} from '../types.ts';
import { BrandCover } from './BrandVisual.tsx';
import { CreatorXLogo } from './CreatorXLogo.tsx';
import { AiOrb, StaggerSection } from './MotionPrimitives.tsx';
import {
  daysUntil,
  formatMoney,
  formatRelativeDate,
  formatShortDate,
  formatTimestamp,
} from '../lib/format.ts';
import {
  FALLBACK_RATE_SNAPSHOT,
  formatDealMoney,
  getCampaignReportingCents,
  getUserCurrencyPreferences,
} from '../lib/currency.ts';
import type { ExchangeRateSnapshot } from '../types.ts';
import type { AiHubSubTab } from './AiHubView.tsx';

interface BriefingData {
  headline: string;
  summary: string;
  priorities: Array<{ title: string; detail: string; urgency: 'high' | 'medium' | 'low' }>;
  recommendedActions: string[];
}

interface DashboardViewProps {
  profile: CreatorProfile;
  brands: Brand[];
  campaigns: Campaign[];
  deliverables: Deliverable[];
  outreachMessages: OutreachMessage[];
  reminders: Reminder[];
  aiActionLogs: AiActionLog[];
  intelligenceReports: IntelligenceReport[];
  onOpenCampaign: (campaignId: number) => void;
  onOpenNewCampaign: () => void;
  onOpenNewBrand: () => void;
  onOpenAiAgent: (initialPrompt?: string) => void;
  onNavigateTab: (tab: 'pipeline' | 'ai' | 'calendar' | 'brands' | 'reminders', aiSubTab?: AiHubSubTab) => void;
  onToggleReminder: (reminder: Reminder) => Promise<void>;
  onMarkMessageReplied: (message: OutreachMessage) => Promise<void>;
  onRefreshAiState: () => Promise<void>;
  onSeedSampleWorkspace: () => Promise<void>;
  seeding: boolean;
  exchangeRates?: ExchangeRateSnapshot;
  onOpenLegalPage?: (page: 'privacy' | 'terms') => void;
}

const PREVIEW_COLORS = [
  '#52525B',
  '#71717A',
  '#A1A1AA',
  '#D4D4D8',
  '#E4E4E7',
  '#F4F4F5',
  '#FFFFFF',
];

const QUICK_AI_PROMPTS = [
  'What needs my attention today?',
  'Check unpaid invoices',
  'Draft a follow-up reminder',
];

export function DashboardView({
  profile,
  brands,
  campaigns,
  deliverables,
  outreachMessages,
  reminders,
  aiActionLogs,
  intelligenceReports,
  onOpenCampaign,
  onOpenNewCampaign,
  onOpenNewBrand,
  onOpenAiAgent,
  onNavigateTab,
  onToggleReminder,
  onMarkMessageReplied,
  onRefreshAiState,
  onSeedSampleWorkspace,
  seeding,
  exchangeRates = FALLBACK_RATE_SNAPSHOT,
  onOpenLegalPage,
}: DashboardViewProps) {
  const brandById = useMemo(() => new Map<number, Brand>(brands.map((b) => [b.id, b])), [brands]);
  const campaignById = useMemo(
    () => new Map<number, Campaign>(campaigns.map((c) => [c.id, c])),
    [campaigns],
  );
  const currencyPrefs = useMemo(() => getUserCurrencyPreferences(profile), [profile]);
  const currency = currencyPrefs.reportingCurrency;

  const latestBriefing = useMemo<BriefingData | null>(() => {
    const row = intelligenceReports.find((r) => r.reportType === 'daily_briefing');
    if (!row) return null;
    try {
      return JSON.parse(row.contentJson) as BriefingData;
    } catch {
      return null;
    }
  }, [intelligenceReports]);

  const [briefing, setBriefing] = useState<BriefingData | null>(latestBriefing);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const activeBriefing = briefing ?? latestBriefing;

  const generateBriefing = async () => {
    setBriefingLoading(true);
    setBriefingError(null);
    try {
      const res = await authFetch('/api/ai/briefing', { method: 'POST' });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setBriefingError(body.error || 'Could not generate daily briefing.');
        return;
      }
      const { data } = (await res.json()) as { data: BriefingData };
      setBriefing(data);
      await onRefreshAiState();
    } catch {
      setBriefingError('Could not reach AI briefing service.');
    } finally {
      setBriefingLoading(false);
    }
  };

  const listenBriefing = async () => {
    if (!activeBriefing) return;
    if (speaking) {
      audioRef.current?.pause();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const text = `${activeBriefing.headline}. ${activeBriefing.summary}`;
      const res = await authFetch('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text: text.slice(0, 900) }),
      });
      if (!res.ok) {
        setSpeaking(false);
        return;
      }
      const { audioWavBase64 } = (await res.json()) as { audioWavBase64: string };
      const audio = new Audio(`data:audio/wav;base64,${audioWavBase64}`);
      audioRef.current?.pause();
      audioRef.current = audio;
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => setSpeaking(false);
      await audio.play();
    } catch {
      setSpeaking(false);
    }
  };

  const totalCollaborations = campaigns.length;
  const activeCampaigns = campaigns.filter(
    (c) => c.stage === 'active' || c.stage === 'negotiating' || c.stage === 'delivered',
  );
  const pendingRepliesList = outreachMessages.filter(
    (m) => m.replyStatus === 'awaiting' || m.replyStatus === 'follow_up_needed',
  );
  const upcomingDeadlines = campaigns
    .filter((c) => {
      if (!c.deadline || c.stage === 'paid') return false;
      const d = daysUntil(c.deadline);
      return d !== null && d >= -7 && d <= 21;
    })
    .sort((a, b) => (a.deadline ?? '').localeCompare(b.deadline ?? ''));

  const openReminders = reminders
    .filter((r) => !r.isCompleted)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.dueTime.localeCompare(b.dueTime));

  const paidCents = campaigns
    .filter((c) => c.paymentStatus === 'paid')
    .reduce((sum, c) => sum + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates), 0);
  const invoicedCents = campaigns
    .filter((c) => c.paymentStatus === 'invoiced' || c.paymentStatus === 'partial')
    .reduce((sum, c) => sum + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates), 0);
  const contractedCents = campaigns.reduce(
    (sum, c) => sum + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates),
    0,
  );
  const paidPct =
    contractedCents > 0 ? Math.min(100, Math.round((paidCents / contractedCents) * 100)) : 0;
  const invoicedPct =
    contractedCents > 0
      ? Math.min(100 - paidPct, Math.round((invoicedCents / contractedCents) * 100))
      : 0;

  const stagePreviewData = useMemo(
    () =>
      PIPELINE_STAGES.map((s, idx) => ({
        stage: s.shortLabel,
        value: Math.round(
          campaigns
            .filter((c) => c.stage === s.key)
            .reduce((sum, c) => sum + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates), 0) /
            100,
        ),
        color: PREVIEW_COLORS[idx % PREVIEW_COLORS.length],
      })),
    [campaigns, currencyPrefs, exchangeRates.rates],
  );

  const firstName = (profile.displayName || profile.email.split('@')[0] || 'Creator')
    .trim()
    .split(/\s+/)[0];

  // Empty workspace onboarding floats cleanly above the monochrome Creator_X product scene
  if (brands.length === 0 && campaigns.length === 0) {
    return (
      <div className="min-h-[70dvh] flex items-center justify-center py-8">
        <StaggerSection className="w-full max-w-2xl">
          <section className="glass-panel-video rounded-3xl p-7 sm:p-11 text-center bg-black/75">
            <div className="mx-auto flex justify-center">
              <CreatorXLogo
                variant="full"
                className="w-56 sm:w-64 h-auto"
                alt="Creator_X — A Tri_X Studios Product"
              />
            </div>
            <h1 className="mt-6 text-2xl sm:text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
              Welcome, {firstName}
            </h1>
            <p className="mt-2.5 text-sm text-zinc-300/90 max-w-md mx-auto leading-relaxed">
              Your private AI business operating system is ready. Add your first brand partner or load an example pipeline to unlock deal intelligence, outreach tracking, automations, and forecasts.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenNewBrand}
                className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-xl btn-primary-aurora text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add First Brand</span>
              </button>
              <button
                type="button"
                onClick={onSeedSampleWorkspace}
                disabled={seeding}
                className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-xl bg-white/[0.08] border border-white/[0.14] text-white text-sm font-medium hover:bg-white/[0.14] active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
              >
                {seeding ? 'Loading Examples...' : 'Load Example Workspace'}
              </button>
            </div>
          </section>
        </StaggerSection>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Homepage hero masthead over the Creator_X monochrome workflow backdrop */}
      <StaggerSection>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2 pb-1">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <CreatorXLogo
                variant="wordmark"
                className="h-3.5 w-auto opacity-95"
                alt="Creator_X"
              />
              <span className="text-[10px] font-medium tracking-[0.18em] uppercase text-zinc-300/85">
                A Tri_X Studios Product · Create. Connect. Automate.
              </span>
            </div>
            <h1 className="mt-2.5 text-3xl sm:text-4xl font-semibold tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]">
              Good to see you, {firstName}
            </h1>
            <p className="mt-1 text-xs text-zinc-300/85">
              {new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
              {profile.handle ? ` · ${profile.handle}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewCampaign}
            className="min-h-[44px] px-4 py-2.5 rounded-xl btn-primary-aurora text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Collaboration</span>
          </button>
        </div>
      </StaggerSection>

      {/* 2. Intelligent AI Assistant entry bar */}
      <StaggerSection delay={0.06}>
        <section className="glass-panel-video glass-panel-hover rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onOpenAiAgent()}
            className="flex items-center gap-3.5 text-left min-w-0 flex-1 cursor-pointer"
          >
            <AiOrb state="idle" size="md" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                Creator_X Intelligence Agent
              </p>
              <p className="text-xs text-zinc-300/85 truncate mt-0.5">
                Ask by text or voice — analyzes your deals, briefs, emails, and schedules approved actions.
              </p>
            </div>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {QUICK_AI_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onOpenAiAgent(p)}
                className="min-h-[36px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.09] hover:border-white/30 hover:bg-white/[0.09] text-xs text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {p}
              </button>
            ))}
          </div>
        </section>
      </StaggerSection>

      {/* 4. AI Daily Business Briefing */}
      <StaggerSection delay={0.13}>
        <section className="glass-panel-video rounded-2xl p-5 sm:p-6 bg-gradient-to-br from-white/[0.04] via-transparent to-white/[0.02]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-zinc-200" />
              <h2 className="text-base font-semibold text-white">
                Daily Business Briefing
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {activeBriefing && (
                <button
                  type="button"
                  onClick={() => void listenBriefing()}
                  className="min-h-[36px] px-3 rounded-lg bg-white/[0.05] border border-white/[0.1] text-xs text-white inline-flex items-center gap-1.5 hover:bg-white/[0.1] cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{speaking ? 'Stop' : 'Listen'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={briefingLoading}
                onClick={() => void generateBriefing()}
                className="min-h-[36px] px-3.5 rounded-lg bg-white/[0.1] border border-white/[0.18] text-xs font-medium text-white inline-flex items-center gap-1.5 hover:bg-white/[0.16] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${briefingLoading ? 'animate-spin' : ''}`} />
                <span>{briefingLoading ? 'Generating...' : activeBriefing ? 'Refresh' : 'Generate Briefing'}</span>
              </button>
            </div>
          </div>

          {briefingError && (
            <p role="alert" className="mt-3 text-xs text-rose-300">{briefingError}</p>
          )}

          {activeBriefing ? (
            <div className="mt-4 space-y-4">
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-aurora">
                  {activeBriefing.headline}
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {activeBriefing.summary}
                </p>
              </div>
              {activeBriefing.priorities?.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {activeBriefing.priorities.slice(0, 3).map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-1"
                    >
                      <p
                        className={`text-[10px] font-mono uppercase ${
                          item.urgency === 'high'
                            ? 'text-rose-400'
                            : item.urgency === 'medium'
                              ? 'text-zinc-300'
                              : 'text-zinc-200'
                        }`}
                      >
                        {item.urgency} priority
                      </p>
                      <p className="text-xs font-semibold text-white">{item.title}</p>
                      <p className="text-[11px] text-zinc-400 leading-snug">{item.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-4 text-xs text-zinc-400 leading-relaxed">
              Generate an executive daily summary of urgent deadlines, unpaid invoices, unanswered outreach, and your top 3 moves based strictly on live database records.
            </p>
          )}
        </section>
      </StaggerSection>

      {/* 5 & 6. Live collaboration overview (4 KPI cards) */}
      <StaggerSection delay={0.17}>
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Workspace metrics">
          <button
            type="button"
            onClick={() => onNavigateTab('pipeline')}
            className="glass-panel-video glass-panel-hover rounded-2xl p-4 sm:p-5 text-left cursor-pointer"
          >
            <p className="text-xs text-zinc-400">Total collaborations</p>
            <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-white">
              {totalCollaborations}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500 font-mono tabular-nums">
              {brands.length} {brands.length === 1 ? 'brand' : 'brands'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('pipeline')}
            className="glass-panel-video glass-panel-hover rounded-2xl p-4 sm:p-5 text-left cursor-pointer"
          >
            <p className="text-xs text-zinc-400">Active campaigns</p>
            <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-zinc-200">
              {activeCampaigns.length}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500 font-mono tabular-nums">
              {deliverables.filter((d) => d.status !== 'posted').length} deliverables open
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('pipeline')}
            className="glass-panel-video glass-panel-hover rounded-2xl p-4 sm:p-5 text-left cursor-pointer"
          >
            <p className="text-xs text-zinc-400">Pending replies</p>
            <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-zinc-300">
              {pendingRepliesList.length}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500">
              {pendingRepliesList.filter((m) => m.replyStatus === 'follow_up_needed').length} follow-ups due
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('calendar')}
            className="glass-panel-video glass-panel-hover rounded-2xl p-4 sm:p-5 text-left cursor-pointer"
          >
            <p className="text-xs text-zinc-400">Upcoming deadlines</p>
            <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-white">
              {upcomingDeadlines.length}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500">Next 21 days</p>
          </button>
        </section>
      </StaggerSection>

      {/* 7. Payment intelligence & analytics preview */}
      <StaggerSection delay={0.2}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 glass-panel-video rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
              <div>
                <p className="text-xs text-zinc-400">Pipeline revenue intelligence</p>
                <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-white">
                  {formatMoney(contractedCents, currency)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                <span className="text-white">Paid {formatMoney(paidCents, currency)}</span>
                <span className="text-zinc-200">Invoiced {formatMoney(invoicedCents, currency)}</span>
                <span className="text-zinc-400">
                  Unbilled {formatMoney(Math.max(0, contractedCents - paidCents - invoicedCents), currency)}
                </span>
              </div>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden flex">
              <div
                className="h-full bg-white transition-all duration-500"
                style={{ width: `${paidPct}%` }}
              />
              <div
                className="h-full bg-zinc-500 transition-all duration-500"
                style={{ width: `${invoicedPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs">
              <span className="text-zinc-400">
                Collection rate:{' '}
                <span className="font-mono text-white tabular-nums">{paidPct}%</span>
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('ai', 'analytics')}
                className="text-zinc-200 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open AI Forecast</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>

          {/* 8. Performance analytics preview */}
          <section className="lg:col-span-5 glass-panel-video rounded-2xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-zinc-300">Value by stage</p>
              <button
                type="button"
                onClick={() => onNavigateTab('ai', 'analytics')}
                className="text-[11px] text-zinc-200 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Details</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
            <div className="h-[110px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stagePreviewData} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                  <XAxis
                    dataKey="stage"
                    stroke="#71717A"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.06)' }}
                    contentStyle={{
                      backgroundColor: '#0B0D14',
                      border: '1px solid rgba(148,163,184,0.2)',
                      borderRadius: '10px',
                      fontSize: '11px',
                    }}
                  />
                  <Bar dataKey="value" radius={[5, 5, 0, 0]} animationDuration={700}>
                    {stagePreviewData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      </StaggerSection>

      {/* Main 2-column content grid: Deadlines, Pending Replies, Reminders */}
      <StaggerSection delay={0.23}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 glass-panel-video rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-zinc-200" />
                <h2 className="text-base font-semibold text-white">Upcoming deadlines</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('calendar')}
                className="text-xs text-zinc-400 hover:text-white transition-colors inline-flex items-center gap-1 min-h-[36px] px-2 cursor-pointer"
              >
                <span>Calendar</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {upcomingDeadlines.length === 0 ? (
              <p className="py-8 text-sm text-zinc-500 text-center">
                No campaign deadlines scheduled in the next three weeks.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {upcomingDeadlines.slice(0, 5).map((campaign) => {
                  const brand = brandById.get(campaign.brandId);
                  const diff = daysUntil(campaign.deadline);
                  const isUrgent = diff !== null && diff <= 3;
                  return (
                    <button
                      key={campaign.id}
                      type="button"
                      onClick={() => onOpenCampaign(campaign.id)}
                      className="w-full py-3.5 flex items-center gap-3.5 text-left hover:bg-white/[0.03] -mx-2 px-2 rounded-xl transition-colors min-h-[64px] cursor-pointer"
                    >
                      <BrandCover
                        name={brand?.name ?? 'Brand'}
                        coverKey={brand?.coverKey ?? 'monogram'}
                        className="w-11 h-11 rounded-xl"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-white truncate">
                          {campaign.title}
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5 truncate">
                          {brand?.name ?? 'Unknown brand'}
                          <span aria-hidden="true"> · </span>
                          <span className={PAYMENT_STATUS_META[campaign.paymentStatus].textClass}>
                            {PAYMENT_STATUS_META[campaign.paymentStatus].label}
                          </span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`text-xs font-mono tabular-nums font-medium ${
                            isUrgent ? 'text-zinc-200' : 'text-zinc-300'
                          }`}
                        >
                          {formatRelativeDate(campaign.deadline)}
                        </p>
                        <p className="text-xs text-zinc-400 font-mono tabular-nums mt-0.5">
                          {(() => {
                            const pair = formatDealMoney(
                              campaign.amountCents,
                              campaign.currency,
                              currencyPrefs,
                              exchangeRates.rates,
                            );
                            return (
                              <>
                                {pair.primary}
                                {pair.secondary && (
                                  <span className="text-zinc-600 ml-1">({pair.secondary})</span>
                                )}
                              </>
                            );
                          })()}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <div className="lg:col-span-5 space-y-5">
            <section className="glass-panel-video rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-zinc-300" />
                  <h2 className="text-base font-semibold text-white">Pending replies</h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-zinc-400">
                  {pendingRepliesList.length}
                </span>
              </div>

              {pendingRepliesList.length === 0 ? (
                <p className="py-6 text-sm text-zinc-500 text-center">
                  All outreach threads are caught up.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {pendingRepliesList.slice(0, 4).map((msg) => {
                    const camp = campaignById.get(msg.campaignId);
                    const brand = camp ? brandById.get(camp.brandId) : undefined;
                    return (
                      <div key={msg.id} className="py-3.5 flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => camp && onOpenCampaign(camp.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="text-sm font-medium text-white truncate">
                            {brand?.name ?? 'Brand'} · {msg.channel}
                          </p>
                          <p className="text-xs text-zinc-400 mt-0.5 line-clamp-1">
                            {msg.subject || msg.body}
                          </p>
                          <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
                            {msg.replyStatus === 'follow_up_needed' ? 'Follow up' : 'Awaiting reply'}
                            {msg.followUpDate ? ` · ${formatShortDate(msg.followUpDate)}` : ''}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => onMarkMessageReplied(msg)}
                          className="min-h-[36px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-zinc-200 shrink-0 transition-colors cursor-pointer"
                        >
                          Replied
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="glass-panel-video rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
                <h2 className="text-base font-semibold text-white">Reminders</h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab('reminders')}
                  className="text-xs text-zinc-400 hover:text-white transition-colors inline-flex items-center gap-1 min-h-[36px] px-2 cursor-pointer"
                >
                  <span>View all</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {openReminders.length === 0 ? (
                <p className="py-6 text-sm text-zinc-500 text-center">
                  No pending notification reminders.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {openReminders.slice(0, 4).map((reminder) => (
                    <div key={reminder.id} className="py-3 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleReminder(reminder)}
                        aria-label={`Complete reminder ${reminder.title}`}
                        className="w-7 h-7 rounded-lg border border-white/[0.18] flex items-center justify-center text-transparent hover:border-white hover:text-white transition-colors shrink-0 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-white truncate">{reminder.title}</p>
                        <p className="text-xs text-zinc-500 font-mono tabular-nums mt-0.5">
                          {formatRelativeDate(reminder.dueDate)} · {reminder.dueTime}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </StaggerSection>

      {/* 9 & 10. Recent AI Automation Activity + Recommended Next Actions */}
      <StaggerSection delay={0.26}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-6 glass-panel-video rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-zinc-200" />
                <h2 className="text-sm font-semibold text-white">
                  Recent AI &amp; automation activity
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('ai', 'automations')}
                className="text-xs text-zinc-200 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Manage</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
            {aiActionLogs.length === 0 ? (
              <p className="text-xs text-zinc-500 py-5">
                AI queries, brief extractions, and workflow runs will log here for full visibility.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {aiActionLogs.slice(0, 4).map((log) => (
                  <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                    <p className="text-xs text-zinc-200 line-clamp-1">{log.summary}</p>
                    <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-6 glass-panel-video rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Recommended next actions</h2>
            <div className="space-y-2">
              {(activeBriefing?.recommendedActions?.length
                ? activeBriefing.recommendedActions.slice(0, 3).map((text, idx) => ({
                    label: text,
                    onClick: () => onOpenAiAgent(text),
                    key: `b-${idx}`,
                  }))
                : [
                    {
                      label: 'Scan Gmail inbox for incoming brand offers',
                      onClick: () => onNavigateTab('ai', 'inbox'),
                      key: 'inbox',
                    },
                    {
                      label: 'Upload a DM screenshot or PDF brief to extract deal terms',
                      onClick: () => onNavigateTab('ai', 'extract'),
                      key: 'extract',
                    },
                    {
                      label: 'Audit an active campaign rate and draft a counter-offer',
                      onClick: () => onNavigateTab('ai', 'deals'),
                      key: 'deals',
                    },
                  ]
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  className="w-full p-3 rounded-xl bg-white/[0.03] border border-white/[0.07] hover:border-white/25 hover:bg-white/[0.07] flex items-center justify-between gap-3 text-left text-xs text-zinc-200 transition-colors cursor-pointer"
                >
                  <span className="line-clamp-1">{item.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-200 shrink-0" />
                </button>
              ))}
            </div>
          </section>
        </div>
      </StaggerSection>

      {/* Subtle monochrome brand attribution footer */}
      <footer className="pt-6 pb-2 flex flex-col items-center gap-2 text-center">
        <CreatorXLogo
          variant="wordmark"
          className="h-3 w-auto opacity-85"
          alt="Creator_X"
        />
        <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-zinc-400/90">
          A Tri_X Studios Product · Create. Connect. Automate.
        </p>
        {onOpenLegalPage && (
          <div className="flex items-center gap-3 text-[11px] text-zinc-400 mt-1">
            <button
              type="button"
              onClick={() => onOpenLegalPage('privacy')}
              className="hover:text-white underline underline-offset-4 decoration-white/20 hover:decoration-white/60 transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <span className="text-zinc-600" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onOpenLegalPage('terms')}
              className="hover:text-white underline underline-offset-4 decoration-white/20 hover:decoration-white/60 transition-colors cursor-pointer"
            >
              Terms of Service
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
