import { useMemo, useState } from 'react';
import {
  ChevronRight,
  ExternalLink,
  Mail,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  PAYMENT_STATUS_META,
  PIPELINE_STAGES,
  type Brand,
  type BrandTier,
  type Campaign,
} from '../types.ts';
import { BrandCover } from './BrandVisual.tsx';
import { SheetModal } from './SheetModal.tsx';
import { formatMoney, safeExternalHref } from '../lib/format.ts';
import {
  FALLBACK_RATE_SNAPSHOT,
  formatDealMoney,
  getCampaignReportingCents,
  normalizeCurrency,
} from '../lib/currency.ts';
import type { CurrencyPreferences, ExchangeRateSnapshot } from '../types.ts';

interface BrandsViewProps {
  brands: Brand[];
  campaigns: Campaign[];
  defaultCurrency: string;
  currencyPrefs?: CurrencyPreferences;
  exchangeRates?: ExchangeRateSnapshot;
  onOpenNewBrand: () => void;
  onOpenEditBrand: (brand: Brand) => void;
  onDeleteBrand: (brandId: number) => Promise<void>;
  onOpenNewCampaignForBrand: (brandId: number) => void;
  onOpenCampaign: (campaignId: number) => void;
}

export function BrandsView({
  brands,
  campaigns,
  defaultCurrency,
  currencyPrefs,
  exchangeRates = FALLBACK_RATE_SNAPSHOT,
  onOpenNewBrand,
  onOpenEditBrand,
  onDeleteBrand,
  onOpenNewCampaignForBrand,
  onOpenCampaign,
}: BrandsViewProps) {
  const effectivePrefs: CurrencyPreferences = currencyPrefs ?? {
    defaultCurrency: normalizeCurrency(defaultCurrency),
    newDealCurrency: normalizeCurrency(defaultCurrency),
    reportingCurrency: normalizeCurrency(defaultCurrency),
    autoConvertCurrency: true,
    showOriginalCurrencies: true,
    currencyOnboarded: true,
  };
  const [tierFilter, setTierFilter] = useState<'all' | BrandTier>('all');
  const [query, setQuery] = useState('');
  const [selectedBrandId, setSelectedBrandId] = useState<number | null>(null);

  const selectedBrand = brands.find((b) => b.id === selectedBrandId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return brands.filter((b) => {
      if (tierFilter !== 'all' && b.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.handle.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    });
  }, [brands, tierFilter, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-400">Contacts, history &amp; deal terms</p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Brands
          </h1>
        </div>
        <button
          type="button"
          onClick={onOpenNewBrand}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white text-black text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-zinc-200 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Brand</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search brand name, handle, or category..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white/[0.04] border border-white/[0.09] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.07] shrink-0 overflow-x-auto no-scrollbar">
          {(['all', 'Flagship', 'Partner', 'Prospect'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                tierFilter === tier
                  ? 'bg-white text-black'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tier === 'all' ? 'All' : tier}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="glass-panel rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-white">No brand profiles yet</p>
          <p className="text-xs text-zinc-400 mt-1">
            Add brand contacts to track outreach history and repeat collaborations.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((brand) => {
            const brandCampaigns = campaigns.filter((c) => c.brandId === brand.id);
            const totalCents = brandCampaigns.reduce(
              (sum, c) => sum + getCampaignReportingCents(c, effectivePrefs, exchangeRates.rates),
              0,
            );
            const activeCount = brandCampaigns.filter((c) => c.stage !== 'paid').length;
            return (
              <button
                key={brand.id}
                type="button"
                onClick={() => setSelectedBrandId(brand.id)}
                className="glass-panel rounded-2xl overflow-hidden text-left hover:border-white/[0.16] transition-colors flex flex-col cursor-pointer"
              >
                <div className="h-32 w-full relative overflow-hidden bg-[#101116]">
                  {brand.coverKey === 'monogram' ? (
                    <div className="w-full h-full bg-gradient-to-br from-[#191B21] via-[#101115] to-[#08090C] flex items-center justify-center">
                      <span className="text-3xl font-semibold tracking-tight text-zinc-300">
                        {brand.name.slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                  ) : (
                    <BrandCover
                      name={brand.name}
                      coverKey={brand.coverKey}
                      className="w-full h-full rounded-none border-0"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D0E11] via-transparent to-transparent" />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs text-zinc-400">
                      {brand.category}
                      <span aria-hidden="true"> · </span>
                      <span className="text-white">{brand.tier}</span>
                    </p>
                    <h2 className="mt-1 text-base font-semibold text-white truncate">
                      {brand.name}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5 truncate">
                      {brand.handle || brand.contactEmail || 'No handle added'}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-zinc-400">
                      {activeCount} active · {brandCampaigns.length} total
                    </span>
                    <span className="text-white font-medium">
                      {formatMoney(totalCents, effectivePrefs.reportingCurrency)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Brand Profile Detail Sheet */}
      <SheetModal
        open={Boolean(selectedBrand)}
        onClose={() => setSelectedBrandId(null)}
        title={selectedBrand?.name ?? ''}
        subtitle={
          selectedBrand
            ? `${selectedBrand.category} · ${selectedBrand.tier}`
            : undefined
        }
        maxWidthClass="md:max-w-xl"
      >
        {selectedBrand && (() => {
          const brandCampaigns = campaigns.filter((c) => c.brandId === selectedBrand.id);
          const websiteHref = safeExternalHref(selectedBrand.website);
          return (
            <div className="space-y-5">
              <div className="flex items-start gap-3.5">
                <BrandCover
                  name={selectedBrand.name}
                  coverKey={selectedBrand.coverKey}
                  className="w-16 h-16 rounded-2xl"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white">
                    {selectedBrand.contactName || 'Primary contact not set'}
                  </p>
                  {selectedBrand.contactEmail && (
                    <a
                      href={`mailto:${selectedBrand.contactEmail}`}
                      className="mt-1 inline-flex items-center gap-1.5 text-xs text-white hover:underline break-all"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span>{selectedBrand.contactEmail}</span>
                    </a>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                    {selectedBrand.handle && <span>{selectedBrand.handle}</span>}
                    {websiteHref && (
                      <a
                        href={websiteHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>Website</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {selectedBrand.notes && (
                <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4">
                  <p className="text-xs text-zinc-400 mb-1">Creative preferences &amp; notes</p>
                  <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    {selectedBrand.notes}
                  </p>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBrandId(null);
                    onOpenNewCampaignForBrand(selectedBrand.id);
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
                >
                  New Campaign
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBrandId(null);
                    onOpenEditBrand(selectedBrand);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs font-medium text-white hover:bg-white/[0.1] transition-colors cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const id = selectedBrand.id;
                    setSelectedBrandId(null);
                    await onDeleteBrand(id);
                  }}
                  aria-label="Delete brand"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.04] border border-white/[0.08] text-zinc-400 hover:text-rose-400 hover:border-rose-500/30 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="pt-2 border-t border-white/[0.07]">
                <p className="text-xs font-medium text-zinc-400 mb-3">
                  Campaign history ({brandCampaigns.length})
                </p>
                {brandCampaigns.length === 0 ? (
                  <p className="text-sm text-zinc-500 py-4 text-center">
                    No collaborations logged with this brand yet.
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-white/[0.02]">
                    {brandCampaigns.map((camp) => {
                      const stageLabel =
                        PIPELINE_STAGES.find((s) => s.key === camp.stage)?.shortLabel ??
                        camp.stage;
                      return (
                        <button
                          key={camp.id}
                          type="button"
                          onClick={() => {
                            setSelectedBrandId(null);
                            onOpenCampaign(camp.id);
                          }}
                          className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {camp.title}
                            </p>
                            <p className="text-xs text-zinc-500 mt-0.5">
                              {stageLabel} ·{' '}
                              <span className={PAYMENT_STATUS_META[camp.paymentStatus].textClass}>
                                {PAYMENT_STATUS_META[camp.paymentStatus].label}
                              </span>
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-mono tabular-nums text-white">
                              {(() => {
                                const pair = formatDealMoney(
                                  camp.amountCents,
                                  camp.currency,
                                  effectivePrefs,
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
                            <ChevronRight className="w-4 h-4 text-zinc-600" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </SheetModal>
    </div>
  );
}
