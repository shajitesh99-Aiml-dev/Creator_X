import { useState } from 'react';
import type { BrandCoverKey } from '../types.ts';
import { BRAND_COVER_URLS, getInitials } from '../lib/format.ts';

interface BrandCoverProps {
  name: string;
  coverKey: BrandCoverKey;
  className?: string;
}

export function BrandCover({ name, coverKey, className = 'w-12 h-12 rounded-xl' }: BrandCoverProps) {
  const [failed, setFailed] = useState(false);
  const src = coverKey !== 'monogram' ? BRAND_COVER_URLS[coverKey] : null;

  if (!src || failed) {
    return (
      <div
        className={`${className} shrink-0 bg-[#121214] border border-white/[0.1] flex items-center justify-center text-white font-semibold tracking-wider select-none`}
        aria-hidden="true"
      >
        <span className="text-xs font-mono">{getInitials(name)}</span>
      </div>
    );
  }

  return (
    <div className={`${className} shrink-0 overflow-hidden bg-[#101012] border border-white/[0.1]`}>
      <img
        src={src}
        alt={`${name} brand visual`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover grayscale contrast-[1.06]"
      />
    </div>
  );
}

interface CreatorAvatarProps {
  src: string;
  name: string;
  className?: string;
}

export function CreatorAvatar({ src, name, className = 'w-9 h-9 rounded-full' }: CreatorAvatarProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;

  if (!showImage) {
    return (
      <div
        className={`${className} shrink-0 bg-[#161618] border border-white/[0.14] flex items-center justify-center text-white select-none`}
        aria-label={name || 'Creator profile'}
      >
        <span className="text-[11px] font-mono font-medium">
          {getInitials(name || 'CX')}
        </span>
      </div>
    );
  }

  return (
    <div className={`${className} shrink-0 overflow-hidden bg-[#141416] border border-white/[0.14]`}>
      <img
        src={src}
        alt={name || 'Creator profile'}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover grayscale-[0.2]"
      />
    </div>
  );
}
