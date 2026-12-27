import { useMemo, useState } from 'react';
import {
  ChevronRight,
  LayoutGrid,
  List,
  Plus,
  Search,
} from 'lucide-react';
import {
  PAYMENT_STATUS_META,
  PIPELINE_STAGES,
  type Brand,
  type Campaign,
  type Deliverable,
  type OutreachMessage,
  type PipelineStage,
} from '../types.ts';
import { BrandCover } from './BrandVisual.tsx';
import { formatMoney, formatRelativeDate } from '../lib/format.ts';
import {
  FALLBACK_RATE_SNAPSHOT,
  formatDealMoney,
  getCampaignReportingCents,
} from '../lib/currency.ts';
import type { CurrencyPreferences, ExchangeRateSnapshot } from '../types.ts';

interface PipelineViewProps {
  brands: Brand[];
  campaigns: Campaign[];
  deliverables: Deliverable[];
  outreachMessages: OutreachMessage[];
  currencyPrefs?: CurrencyPreferences;
  exchangeRates?: ExchangeRateSnapshot;
  onOpenCampaign: (campaignId: number) => void;
  onOpenNewCampaign: () => void;
  onUpdateCampaignStage: (campaignId: number, stage: PipelineStage) => Promise<void>;
}

const DEFAULT_PREFS: CurrencyPreferences = {
  defaultCurrency: 'USD',
  newDealCurrency: 'USD',
  reportingCurrency: 'USD',
  autoConvertCurrency: true,
  showOriginalCurrencies: true,
  currencyOnboarded: true,
};

export function PipelineView({
  brands,
  campaigns,
  deliverables,
  outreachMessages,
  currencyPrefs = DEFAULT_PREFS,
  exchangeRates = FALLBACK_RATE_SNAPSHOT,
  onOpenCampaign,
  onOpenNewCampaign,
  onUpdateCampaignStage,
}: PipelineViewProps) {
  const [stageFilter, setStageFilter] = useState<PipelineStage | 'all'>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');

  const brandById = useMemo(
    () => new Map<number, Brand>(brands.map((b) => [b.id, b])),
    [brands],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (stageFilter !== 'all' && c.stage !== stageFilter) return false;
      if (!q) return true;
      const brandName = brandById.get(c.brandId)?.name.toLowerCase() ?? '';
      return c.title.toLowerCase().includes(q) || brandName.includes(q);
    });
  }, [campaigns, stageFilter, query, brandById]);

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = { all: campaigns.length };
    for (const c of campaigns) {
      counts[c.stage] = (counts[c.stage] ?? 0) + 1;
    }
    return counts;
  }, [campaigns]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-400">Outreach to paid payout</p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Pipeline
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="hidden lg:flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'board'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Board</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenNewCampaign}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white text-black text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-zinc-200 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Deal</span>
          </button>
        </div>
      </div>

      {/* Search & Stage Filter Rail */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search brand or campaign title..."
            className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-white/[0.04] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 transition-colors"
          />
        </div>

        <div
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
          role="tablist"
          aria-label="Filter pipeline by stage"
        >
          <button
            type="button"
            role="tab"
            aria-selected={stageFilter === 'all'}
            onClick={() => setStageFilter('all')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              stageFilter === 'all'
                ? 'bg-white text-black'
                : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200 border border-white/[0.06]'
            }`}
          >
            All <span className="font-mono tabular-nums opacity-75 ml-1">{stageCounts.all ?? 0}</span>
          </button>
          {PIPELINE_STAGES.map((stage) => {
            const active = stageFilter === stage.key;
            return (
              <button
                key={stage.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStageFilter(stage.key)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200 border border-white/[0.06]'
                }`}
              >
                {stage.shortLabel}{' '}
                <span className="font-mono tabular-nums opacity-75 ml-1">
                  {stageCounts[stage.key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty state */}
      {filtered.length === 0 ? (
        <div className="glass-panel rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-white">No collaborations match this view</p>
          <p className="text-xs text-zinc-400 mt-1">
            Try clearing your filter or add a new brand deal to your pipeline.
          </p>
          <button
            type="button"
            onClick={onOpenNewCampaign}
            className="mt-5 min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.07] border border-white/[0.1] text-xs font-medium text-white hover:bg-white/[0.12] transition-colors cursor-pointer"
          >
            Add Collaboration
          </button>
        </div>
      ) : viewMode === 'board' ? (
        /* Desktop Board View */
        <div className="hidden lg:flex gap-4 overflow-x-auto pb-4">
          {PIPELINE_STAGES.filter((s) => stageFilter === 'all' || s.key === stageFilter).map(
            (stage) => {
              const items = filtered.filter((c) => c.stage === stage.key);
              const stageTotal = items.reduce(
                (sum, c) => sum + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates),
                0,
              );
              return (
                <div
                  key={stage.key}
                  className="w-[290px] shrink-0 glass-panel rounded-2xl p-3.5 flex flex-col gap-3"
                >
                  <div className="flex items-baseline justify-between px-1 pb-2 border-b border-white/[0.07]">
                    <p className="text-xs font-semibold text-white">
                      {stage.shortLabel}{' '}
                      <span className="text-zinc-500 font-mono tabular-nums ml-1">
                        {items.length}
                      </span>
                    </p>
                    <span className="text-xs font-mono tabular-nums text-zinc-400">
                      {formatMoney(stageTotal, currencyPrefs.reportingCurrency)}
                    </span>
                  </div>
                  <div className="space-y-2.5 min-h-[120px]">
                    {items.length === 0 ? (
                      <p className="text-xs text-zinc-600 py-6 text-center">Empty</p>
                    ) : (
                      items.map((campaign) => {
                        const brand = brandById.get(campaign.brandId);
                        const campDeliverables = deliverables.filter(
                          (d) => d.campaignId === campaign.id,
                        );
                        const nextStageIdx =
                          PIPELINE_STAGES.findIndex((s) => s.key === campaign.stage) + 1;
                        const nextStage = PIPELINE_STAGES[nextStageIdx];
                        return (
                          <div
                            key={campaign.id}
                            className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 hover:border-white/[0.15] transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenCampaign(campaign.id)}
                              className="w-full text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5">
                                <BrandCover
                                  name={brand?.name ?? 'Brand'}
                                  coverKey={brand?.coverKey ?? 'monogram'}
                                  className="w-8 h-8 rounded-lg"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs text-zinc-400 truncate">
                                    {brand?.name ?? 'Brand'}
                                  </p>
                                  <p className="text-sm font-medium text-white truncate">
                                    {campaign.title}
                                  </p>
                                </div>
                              </div>
                              <div className="mt-3 flex items-center justify-between text-xs font-mono tabular-nums">
                                <span className="text-white">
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
                                          <span className="text-zinc-500 text-[10px] ml-1">
                                            ({pair.secondary})
                                          </span>
                                        )}
                                      </>
                                    );
                                  })()}
                                </span>
                                <span className="text-zinc-500">
                                  {campaign.deadline ? formatRelativeDate(campaign.deadline) : 'No deadline'}
                                </span>
                              </div>
                              <p className="mt-1.5 text-xs text-zinc-500">
                                <span className={PAYMENT_STATUS_META[campaign.paymentStatus].textClass}>
                                  {PAYMENT_STATUS_META[campaign.paymentStatus].label}
                                </span>
                                {campDeliverables.length > 0 && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-mono tabular-nums">
                                      {campDeliverables.filter((d) => d.status === 'posted').length}/
                                      {campDeliverables.length} done
                                    </span>
                                  </>
                                )}
                              </p>
                            </button>
                            {nextStage && (
                              <button
                                type="button"
                                onClick={() => onUpdateCampaignStage(campaign.id, nextStage.key)}
                                className="mt-3 w-full min-h-[32px] rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer"
                              >
                                Move to {nextStage.shortLabel}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            },
          )}
        </div>
      ) : null}

      {/* List View (always shown on mobile, and on desktop when list selected) */}
      <div className={viewMode === 'board' ? 'lg:hidden' : ''}>
        <div className="glass-panel rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
          {filtered.map((campaign) => {
            const brand = brandById.get(campaign.brandId);
            const stageMeta = PIPELINE_STAGES.find((s) => s.key === campaign.stage);
            const campDeliverables = deliverables.filter((d) => d.campaignId === campaign.id);
            const openReplyCount = outreachMessages.filter(
              (m) =>
                m.campaignId === campaign.id &&
                (m.replyStatus === 'awaiting' || m.replyStatus === 'follow_up_needed'),
            ).length;
            return (
              <button
                key={campaign.id}
                type="button"
                onClick={() => onOpenCampaign(campaign.id)}
                className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-white/[0.03] active:bg-white/[0.05] transition-colors min-h-[76px] cursor-pointer"
              >
                <BrandCover
                  name={brand?.name ?? 'Brand'}
                  coverKey={brand?.coverKey ?? 'monogram'}
                  className="w-12 h-12 rounded-xl"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <span className="truncate">{brand?.name ?? 'Unknown brand'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-white shrink-0">
                      {stageMeta?.shortLabel ?? campaign.stage}
                    </span>
                    {openReplyCount > 0 && (
                      <>
                        <span aria-hidden="true" className="hidden sm:inline">·</span>
                        <span className="hidden sm:inline text-zinc-300 shrink-0">
                          {openReplyCount} awaiting reply
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm sm:text-base font-medium text-white truncate">
                    {campaign.title}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500 truncate">
                    <span className={PAYMENT_STATUS_META[campaign.paymentStatus].textClass}>
                      {PAYMENT_STATUS_META[campaign.paymentStatus].label}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      {campaign.deadline ? `Due ${formatRelativeDate(campaign.deadline)}` : 'No deadline'}
                    </span>
                    {campDeliverables.length > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {campDeliverables.filter((d) => d.status === 'posted').length}/
                          {campDeliverables.length} deliverables
                        </span>
                      </>
                    )}
                  </p>
                </div>
                <div className="text-right shrink-0 flex items-center gap-2">
                  <div>
                    <p className="text-sm font-semibold font-mono tabular-nums text-white">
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
                              <span className="text-zinc-500 text-[11px] font-normal ml-1.5">
                                ({pair.secondary})
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </p>
                    <p className="text-xs text-zinc-500 capitalize">
                      {campaign.priority} priority
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-600 hidden sm:block" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
