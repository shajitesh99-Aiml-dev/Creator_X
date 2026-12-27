import type { BrandCoverKey } from '../types.ts';

export const CREATOR_X_LOGO_FULL = '/assets/logo/creator_x_full.png';
export const CREATOR_X_LOGO_SYMBOL = '/assets/logo/creator_x_symbol.png';
export const CREATOR_X_LOGO_WORDMARK = '/assets/logo/creator_x_wordmark.png';
export const CREATOR_X_LOGO_ICON = '/assets/logo/creator_x_icon.png';
export const CREATOR_X_LOGO_ORIGINAL =
  '/assets/aistudio/Futuristic_Creator_X_Monochrome_Logo_cc51f882.png';
export const BRAND_COVER_URLS: Record<Exclude<BrandCoverKey, 'monogram'>, string> = {
  skincare: '/src/assets/images/brand_skincare_1798373943469.jpg',
  audio: '/src/assets/images/brand_audio_1798373944562.jpg',
};

const CURRENCY_LOCALES: Record<string, string> = {
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
  INR: 'en-IN',
  CAD: 'en-CA',
  AUD: 'en-AU',
  SGD: 'en-SG',
};

export function formatMoney(amountCents: number, currency = 'USD'): string {
  const locale = CURRENCY_LOCALES[currency] ?? 'en-US';
  const amount = amountCents / 100;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(0)}`;
  }
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysUntil(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatRelativeDate(isoDate: string | null | undefined): string {
  const diff = daysUntil(isoDate);
  if (diff === null) return 'No date';
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff <= 14) return `In ${diff}d`;
  if (diff < -1) return `${Math.abs(diff)}d overdue`;
  return formatShortDate(isoDate);
}

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) return 'No date';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function safeExternalHref(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'BR';
  const words = cleaned.split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
}
