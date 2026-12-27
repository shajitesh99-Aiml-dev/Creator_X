import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { SheetModal } from './SheetModal.tsx';
import { CreatorXLogo } from './CreatorXLogo.tsx';
import {
  formatDealMoney,
  formatRateLine,
  getCampaignReportingCents,
  getUserCurrencyPreferences,
  normalizeCurrency,
  PRIMARY_CURRENCIES,
} from '../lib/currency.ts';
import { formatMoney, formatTimestamp } from '../lib/format.ts';
import type {
  Campaign,
  CreatorProfile,
  CurrencyPreferences,
  ExchangeRateSnapshot,
  PrimaryCurrencyCode,
} from '../types.ts';

interface CurrencyOnboardingModalProps {
  open: boolean;
  onConfirm: (code: PrimaryCurrencyCode) => Promise<void>;
}

export function CurrencyOnboardingModal({ open, onConfirm }: CurrencyOnboardingModalProps) {
  const [selected, setSelected] = useState<PrimaryCurrencyCode>('USD');
  const [saving, setSaving] = useState(false);

  const handleConfirm = async () => {
    setSaving(true);
    try {
      await onConfirm(selected);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      open={open}
      onClose={() => {
        // Explicit choice is required once during first-time setup
      }}
      title="Choose your preferred currency"
      subtitle="Personalize how Creator_X displays your dashboard totals and new deals"
    >
      <div className="space-y-5">
        <div className="flex justify-center pt-1">
          <CreatorXLogo
            variant="lockup"
            symbolClassName="h-5 w-auto"
            wordmarkClassName="h-3 w-auto"
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          {PRIMARY_CURRENCIES.map((currency) => {
            const active = selected === currency.code;
            return (
              <button
                key={currency.code}
                type="button"
                onClick={() => setSelected(currency.code)}
                className={`w-full min-h-[60px] px-4 rounded-2xl border flex items-center justify-between gap-3 text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-black border-white shadow-[0_8px_24px_-12px_rgba(255,255,255,0.45)]'
                    : 'bg-white/[0.04] text-white border-white/[0.12] hover:bg-white/[0.09] hover:border-white/[0.24]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span
                    className={`w-10 h-10 rounded-xl font-mono text-lg font-semibold flex items-center justify-center ${
                      active ? 'bg-black/10 text-black' : 'bg-white/[0.08] text-white'
                    }`}
                  >
                    {currency.symbol}
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{currency.name}</p>
                    <p
                      className={`text-xs font-mono ${
                        active ? 'text-black/70' : 'text-zinc-400'
                      }`}
                    >
                      {currency.code}
                    </p>
                  </div>
                </div>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-zinc-400 leading-relaxed text-center">
          You can change your currency anytime in <span className="text-zinc-200">Settings → Preferences → Currency</span>. You can still record individual deals in INR, USD, or EUR.
        </p>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleConfirm()}
          className="w-full min-h-[46px] rounded-xl btn-primary-aurora text-sm font-semibold cursor-pointer disabled:opacity-60"
        >
          {saving ? 'Saving preference...' : `Continue with ${selected}`}
        </button>
      </div>
    </SheetModal>
  );
}

interface SettingsModalProps {
  open: boolean;
  initialSection?: 'profile' | 'currency';
  profile: CreatorProfile;
  campaigns: Campaign[];
  exchangeRates: ExchangeRateSnapshot;
  refreshingRates: boolean;
  onRefreshRates: () => Promise<void>;
  onClose: () => void;
  onSaveProfile: (input: Partial<CreatorProfile>) => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenLegalPage?: (page: 'privacy' | 'terms') => void;
}

export function SettingsModal({
  open,
  initialSection = 'currency',
  profile,
  campaigns,
  exchangeRates,
  refreshingRates,
  onRefreshRates,
  onClose,
  onSaveProfile,
  onSignOut,
  onOpenLegalPage,
}: SettingsModalProps) {
  const [section, setSection] = useState<'profile' | 'currency'>(initialSection);

  // Profile fields
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [niche, setNiche] = useState(profile.niche);

  // Draft Currency Preferences (applied only when user clicks Save)
  const [defaultCurrency, setDefaultCurrency] = useState<PrimaryCurrencyCode>('USD');
  const [newDealCurrency, setNewDealCurrency] = useState<PrimaryCurrencyCode>('USD');
  const [reportingCurrency, setReportingCurrency] = useState<PrimaryCurrencyCode>('USD');
  const [autoConvertCurrency, setAutoConvertCurrency] = useState(true);
  const [showOriginalCurrencies, setShowOriginalCurrencies] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSection(initialSection);
    setDisplayName(profile.displayName);
    setHandle(profile.handle);
    setNiche(profile.niche);

    const prefs = getUserCurrencyPreferences(profile);
    const toPrimary = (code: string): PrimaryCurrencyCode => {
      const n = normalizeCurrency(code);
      return n === 'INR' || n === 'USD' || n === 'EUR' ? n : 'USD';
    };
    setDefaultCurrency(toPrimary(prefs.defaultCurrency));
    setNewDealCurrency(toPrimary(prefs.newDealCurrency));
    setReportingCurrency(toPrimary(prefs.reportingCurrency));
    setAutoConvertCurrency(prefs.autoConvertCurrency);
    setShowOriginalCurrencies(prefs.showOriginalCurrencies);
  }, [open, initialSection, profile]);

  const draftPrefs: CurrencyPreferences = useMemo(
    () => ({
      defaultCurrency,
      newDealCurrency,
      reportingCurrency,
      autoConvertCurrency,
      showOriginalCurrencies,
      currencyOnboarded: true,
    }),
    [defaultCurrency, newDealCurrency, reportingCurrency, autoConvertCurrency, showOriginalCurrencies],
  );

  // Live revenue dashboard preview computed strictly from draft preferences (does not mutate DB)
  const preview = useMemo(() => {
    const hasRealDeals = campaigns.length > 0;
    const sourceDeals = hasRealDeals
      ? campaigns
      : [
          { amountCents: 150000, currency: 'USD', paymentStatus: 'paid' as const },
          { amountCents: 90000, currency: 'EUR', paymentStatus: 'invoiced' as const },
          { amountCents: 6500000, currency: 'INR', paymentStatus: 'unpaid' as const },
        ];

    const contractedCents = sourceDeals.reduce(
      (sum, c) => sum + getCampaignReportingCents(c, draftPrefs, exchangeRates.rates),
      0,
    );
    const paidCents = sourceDeals
      .filter((c) => c.paymentStatus === 'paid')
      .reduce((sum, c) => sum + getCampaignReportingCents(c, draftPrefs, exchangeRates.rates), 0);
    const invoicedCents = sourceDeals
      .filter((c) => c.paymentStatus === 'invoiced' || c.paymentStatus === 'partial')
      .reduce((sum, c) => sum + getCampaignReportingCents(c, draftPrefs, exchangeRates.rates), 0);
    const unbilledCents = Math.max(0, contractedCents - paidCents - invoicedCents);

    const sampleDeal =
      campaigns.find((c) => c.currency !== reportingCurrency) ??
      campaigns[0] ?? {
        amountCents: 150000,
        currency: reportingCurrency === 'USD' ? 'EUR' : 'USD',
      };

    return {
      hasRealDeals,
      contractedCents,
      paidCents,
      invoicedCents,
      unbilledCents,
      samplePair: formatDealMoney(
        sampleDeal.amountCents,
        sampleDeal.currency,
        draftPrefs,
        exchangeRates.rates,
      ),
      sampleOriginalCode: sampleDeal.currency,
    };
  }, [campaigns, draftPrefs, exchangeRates.rates, reportingCurrency]);

  const handleSelectPreferred = (code: PrimaryCurrencyCode) => {
    setDefaultCurrency(code);
    setNewDealCurrency(code);
    setReportingCurrency(code);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        handle: handle.trim(),
        niche: niche.trim() || 'Lifestyle & Design',
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCurrency = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveProfile({
        defaultCurrency,
        newDealCurrency,
        reportingCurrency,
        autoConvertCurrency,
        showOriginalCurrencies,
        currencyOnboarded: true,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="Settings"
      subtitle={profile.email}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        {/* Section Tabs: Profile | Preferences → Currency */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={section === 'profile'}
            onClick={() => setSection('profile')}
            className={`flex-1 min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              section === 'profile'
                ? 'bg-white text-black font-semibold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Profile
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'currency'}
            onClick={() => setSection('currency')}
            className={`flex-1 min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              section === 'currency'
                ? 'bg-white text-black font-semibold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Preferences · Currency
          </button>
        </div>

        {section === 'profile' ? (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Display name</span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/35"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-zinc-400 block mb-1.5">Instagram handle</span>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder="@yourhandle"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/35"
                />
              </label>
              <label className="block">
                <span className="text-xs text-zinc-400 block mb-1.5">Content niche</span>
                <input
                  type="text"
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  placeholder="Minimalist Design, Tech, Beauty..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/35"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-xl btn-primary-aurora text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>

            <div className="pt-3 border-t border-white/[0.07] space-y-3">
              {onOpenLegalPage && (
                <div className="flex items-center justify-center gap-3 text-[11px] text-zinc-400">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLegalPage('privacy');
                    }}
                    className="hover:text-white underline underline-offset-4 cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLegalPage('terms');
                    }}
                    className="hover:text-white underline underline-offset-4 cursor-pointer"
                  >
                    Terms of Service
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="w-full min-h-[42px] rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs font-medium text-zinc-400 hover:text-white hover:border-white/25 transition-colors cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleSaveCurrency(e)} className="space-y-5">
            {/* 1. Preferred Display Currency */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-200">Preferred currency</p>
              <p className="text-[11px] text-zinc-400">
                Sets your main preference and updates the defaults below (existing deals are never altered).
              </p>
              <div className="grid grid-cols-3 gap-2 pt-1">
                {PRIMARY_CURRENCIES.map((c) => {
                  const active = defaultCurrency === c.code;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => handleSelectPreferred(c.code)}
                      className={`min-h-[54px] px-2.5 py-2 rounded-xl border text-center transition-all cursor-pointer ${
                        active
                          ? 'bg-white text-black border-white font-semibold'
                          : 'bg-white/[0.04] text-zinc-200 border-white/[0.1] hover:bg-white/[0.09]'
                      }`}
                    >
                      <span className="block font-mono text-sm leading-none">
                        {c.symbol} {c.code}
                      </span>
                      <span
                        className={`block text-[10px] mt-1 ${
                          active ? 'text-black/70' : 'text-zinc-500'
                        }`}
                      >
                        {c.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Independent New Deal & Dashboard Reporting Currency */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-zinc-400 block mb-1.5">Default for new deals</span>
                <select
                  value={newDealCurrency}
                  onChange={(e) => setNewDealCurrency(e.target.value as PrimaryCurrencyCode)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-xs text-white"
                >
                  {PRIMARY_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code} className="bg-[#0D0E11]">
                      {c.shortLabel} · {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-zinc-400 block mb-1.5">Dashboard reporting currency</span>
                <select
                  value={reportingCurrency}
                  onChange={(e) => setReportingCurrency(e.target.value as PrimaryCurrencyCode)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-xs text-white"
                >
                  {PRIMARY_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code} className="bg-[#0D0E11]">
                      {c.shortLabel} · {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* 3. Conversion & Original Currency Toggles */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] divide-y divide-white/[0.06]">
              <label className="flex items-center justify-between gap-3 p-3.5 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-white">Automatic currency conversion</p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Convert multi-currency deals into your reporting currency on totals and cards.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={autoConvertCurrency}
                  onChange={(e) => setAutoConvertCurrency(e.target.checked)}
                  className="w-4 h-4 accent-white cursor-pointer shrink-0"
                />
              </label>
              <label className="flex items-center justify-between gap-3 p-3.5 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-white">Show original transaction currencies</p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Display the original deal amount alongside converted figures.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={showOriginalCurrencies}
                  onChange={(e) => setShowOriginalCurrencies(e.target.checked)}
                  className="w-4 h-4 accent-white cursor-pointer shrink-0"
                />
              </label>
            </div>

            {/* 4. Latest Exchange-Rate Update */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-300">
                    Exchange Rates
                  </p>
                  <p className="text-[10px] text-zinc-500 mt-0.5">
                    {exchangeRates.source} · Updated {formatTimestamp(exchangeRates.updatedAt) || 'just now'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={refreshingRates}
                  onClick={() => void onRefreshRates()}
                  className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.06] border border-white/[0.12] text-[11px] text-zinc-200 hover:bg-white/[0.12] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${refreshingRates ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-zinc-300">
                <span>{formatRateLine('USD', 'INR', exchangeRates.rates)}</span>
                <span>{formatRateLine('USD', 'EUR', exchangeRates.rates)}</span>
                <span>{formatRateLine('EUR', 'INR', exchangeRates.rates)}</span>
              </div>
            </div>

            {/* 5. Live Revenue Dashboard Preview */}
            <div className="rounded-2xl bg-black/80 border border-white/[0.16] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                  Live Dashboard Preview
                </p>
                <span className="text-[10px] font-mono text-zinc-500">
                  {preview.hasRealDeals ? 'From your deals' : 'Sample mix (USD/EUR/INR)'}
                </span>
              </div>
              <div>
                <p className="text-[11px] text-zinc-400">Pipeline revenue ({reportingCurrency})</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-white mt-0.5">
                  {formatMoney(preview.contractedCents, reportingCurrency)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums">
                <span className="text-white">Paid {formatMoney(preview.paidCents, reportingCurrency)}</span>
                <span className="text-zinc-300">Invoiced {formatMoney(preview.invoicedCents, reportingCurrency)}</span>
                <span className="text-zinc-400">Unbilled {formatMoney(preview.unbilledCents, reportingCurrency)}</span>
              </div>
              <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-zinc-400">Sample {preview.sampleOriginalCode} deal display</span>
                <span className="font-mono tabular-nums text-white">
                  {preview.samplePair.primary}
                  {preview.samplePair.secondary && (
                    <span className="text-zinc-500 ml-1.5">({preview.samplePair.secondary})</span>
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[44px] rounded-xl bg-white/[0.05] border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-[2] min-h-[44px] rounded-xl btn-primary-aurora text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Applying...' : 'Save Currency Preferences'}
              </button>
            </div>
          </form>
        )}

        <div className="pt-2 border-t border-white/[0.06] flex flex-col items-center gap-1.5 text-center">
          <CreatorXLogo variant="wordmark" className="h-2.5 w-auto opacity-75" alt="Creator_X" />
          <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-zinc-500">
            A Tri_X Studios Product
          </p>
        </div>
      </div>
    </SheetModal>
  );
}
