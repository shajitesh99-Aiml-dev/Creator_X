import { formatMoney } from './format.ts';
import type {
  CreatorProfile,
  CurrencyPreferences,
  ExchangeRateSnapshot,
  PrimaryCurrencyCode,
  SupportedCurrencyCode,
} from '../types.ts';

export const PRIMARY_CURRENCIES: Array<{
  code: PrimaryCurrencyCode;
  symbol: string;
  name: string;
  shortLabel: string;
}> = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', shortLabel: 'INR ₹' },
  { code: 'USD', symbol: '$', name: 'US Dollar', shortLabel: 'USD $' },
  { code: 'EUR', symbol: '€', name: 'Euro', shortLabel: 'EUR €' },
];

export const ALL_DEAL_CURRENCIES: SupportedCurrencyCode[] = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'SGD',
];

export const DEFAULT_FALLBACK_RATES: Record<string, number> = {
  USD: 1,
  INR: 84.5,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.38,
  AUD: 1.52,
  SGD: 1.34,
};

export const FALLBACK_RATE_SNAPSHOT: ExchangeRateSnapshot = {
  base: 'USD',
  rates: DEFAULT_FALLBACK_RATES,
  updatedAt: new Date().toISOString(),
  source: 'Reference rates (offline fallback)',
  isLive: false,
};

export function normalizeCurrency(code: string | null | undefined, fallback: SupportedCurrencyCode = 'USD'): SupportedCurrencyCode {
  const upper = String(code ?? '').toUpperCase() as SupportedCurrencyCode;
  return ALL_DEAL_CURRENCIES.includes(upper) ? upper : fallback;
}

export function getCurrencyMeta(code: string) {
  const upper = normalizeCurrency(code);
  const match = PRIMARY_CURRENCIES.find((c) => c.code === upper);
  if (match) return match;
  return { code: upper, symbol: upper, name: upper, shortLabel: upper };
}

export function getUserCurrencyPreferences(profile: CreatorProfile | null | undefined): CurrencyPreferences {
  const defaultCurrency = normalizeCurrency(profile?.defaultCurrency, 'USD');
  const newDealCurrency = normalizeCurrency(profile?.newDealCurrency ?? defaultCurrency, defaultCurrency);
  const reportingCurrency = normalizeCurrency(profile?.reportingCurrency ?? defaultCurrency, defaultCurrency);
  return {
    defaultCurrency,
    newDealCurrency,
    reportingCurrency,
    autoConvertCurrency: profile?.autoConvertCurrency ?? true,
    showOriginalCurrencies: profile?.showOriginalCurrencies ?? true,
    currencyOnboarded: profile?.currencyOnboarded ?? false,
  };
}

export function convertAmountCents(
  amountCents: number,
  fromCurrency: string,
  toCurrency: string,
  rates: Record<string, number>,
): number {
  const from = normalizeCurrency(fromCurrency);
  const to = normalizeCurrency(toCurrency);
  if (from === to) return amountCents;
  const fromRate = rates[from] ?? DEFAULT_FALLBACK_RATES[from] ?? 1;
  const toRate = rates[to] ?? DEFAULT_FALLBACK_RATES[to] ?? 1;
  if (!Number.isFinite(fromRate) || fromRate <= 0) return amountCents;
  const inUsd = amountCents / fromRate;
  return Math.round(inUsd * toRate);
}

export function getCampaignReportingCents(
  campaign: { amountCents: number; currency: string },
  prefs: Pick<CurrencyPreferences, 'reportingCurrency' | 'autoConvertCurrency'>,
  rates: Record<string, number>,
): number {
  if (!prefs.autoConvertCurrency) return campaign.amountCents;
  return convertAmountCents(
    campaign.amountCents,
    campaign.currency,
    prefs.reportingCurrency,
    rates,
  );
}

export function formatDealMoney(
  amountCents: number,
  dealCurrency: string,
  prefs: Pick<CurrencyPreferences, 'reportingCurrency' | 'autoConvertCurrency' | 'showOriginalCurrencies'>,
  rates: Record<string, number>,
): { primary: string; secondary: string | null } {
  const deal = normalizeCurrency(dealCurrency);
  const target = normalizeCurrency(prefs.reportingCurrency);
  const originalFormatted = formatMoney(amountCents, deal);

  if (!prefs.autoConvertCurrency || deal === target) {
    return { primary: originalFormatted, secondary: null };
  }

  const convertedCents = convertAmountCents(amountCents, deal, target, rates);
  const convertedFormatted = formatMoney(convertedCents, target);

  return {
    primary: convertedFormatted,
    secondary: prefs.showOriginalCurrencies ? originalFormatted : null,
  };
}

export function formatRateLine(
  fromCode: string,
  toCode: string,
  rates: Record<string, number>,
): string {
  const from = normalizeCurrency(fromCode);
  const to = normalizeCurrency(toCode);
  if (from === to) return `1 ${from} = 1 ${to}`;
  const fromRate = rates[from] ?? DEFAULT_FALLBACK_RATES[from] ?? 1;
  const toRate = rates[to] ?? DEFAULT_FALLBACK_RATES[to] ?? 1;
  const ratio = toRate / fromRate;
  return `1 ${from} = ${ratio >= 10 ? ratio.toFixed(2) : ratio.toFixed(4)} ${to}`;
}
