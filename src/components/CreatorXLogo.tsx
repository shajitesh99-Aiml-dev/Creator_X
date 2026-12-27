import {
  CREATOR_X_LOGO_FULL,
  CREATOR_X_LOGO_ICON,
  CREATOR_X_LOGO_SYMBOL,
  CREATOR_X_LOGO_WORDMARK,
} from '../lib/format.ts';

export type CreatorXLogoVariant = 'full' | 'symbol' | 'wordmark' | 'lockup' | 'icon';

interface CreatorXLogoProps {
  variant?: CreatorXLogoVariant;
  /** Applied directly to the img (or outer lockup container for 'lockup'). Never distorts proportions. */
  className?: string;
  symbolClassName?: string;
  wordmarkClassName?: string;
  alt?: string;
}

/**
 * Single centralized Creator_X logo component derived directly from the
 * official uploaded black-and-white artwork. Preserves original typography,
 * C/X orbital mark, proportions, and strict monochrome identity.
 */
export function CreatorXLogo({
  variant = 'full',
  className = '',
  symbolClassName = 'h-6 w-auto',
  wordmarkClassName = 'h-3.5 w-auto',
  alt = 'Creator_X',
}: CreatorXLogoProps) {
  if (variant === 'lockup') {
    return (
      <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
        <img
          src={CREATOR_X_LOGO_SYMBOL}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={`${symbolClassName} object-contain shrink-0`}
        />
        <img
          src={CREATOR_X_LOGO_WORDMARK}
          alt={alt}
          draggable={false}
          className={`${wordmarkClassName} object-contain shrink-0`}
        />
      </span>
    );
  }

  const src =
    variant === 'symbol'
      ? CREATOR_X_LOGO_SYMBOL
      : variant === 'wordmark'
        ? CREATOR_X_LOGO_WORDMARK
        : variant === 'icon'
          ? CREATOR_X_LOGO_ICON
          : CREATOR_X_LOGO_FULL;

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`object-contain select-none ${className}`}
    />
  );
}
