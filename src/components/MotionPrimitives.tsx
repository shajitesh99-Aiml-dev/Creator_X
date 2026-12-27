import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { CREATOR_X_LOGO_SYMBOL } from '../lib/format.ts';

export type AiActivityState =
  | 'idle'
  | 'thinking'
  | 'retrieving'
  | 'processing'
  | 'executing'
  | 'speaking';

const AI_STATE_META: Record<
  AiActivityState,
  { label: string; ringClass: string; glowClass: string }
> = {
  idle: {
    label: 'Ready',
    ringClass: 'from-white/55 via-zinc-500/35 to-white/45',
    glowClass: 'shadow-[0_0_16px_rgba(255,255,255,0.1)]',
  },
  thinking: {
    label: 'Thinking',
    ringClass: 'from-white via-zinc-300 to-white/70',
    glowClass: 'shadow-[0_0_24px_rgba(255,255,255,0.26)]',
  },
  retrieving: {
    label: 'Retrieving Business Brain',
    ringClass: 'from-white via-zinc-200 to-zinc-500',
    glowClass: 'shadow-[0_0_24px_rgba(255,255,255,0.26)]',
  },
  processing: {
    label: 'Processing data',
    ringClass: 'from-white via-zinc-300 to-zinc-500',
    glowClass: 'shadow-[0_0_24px_rgba(255,255,255,0.26)]',
  },
  executing: {
    label: 'Executing approved task',
    ringClass: 'from-white via-zinc-100 to-zinc-400',
    glowClass: 'shadow-[0_0_26px_rgba(255,255,255,0.32)]',
  },
  speaking: {
    label: 'Speaking',
    ringClass: 'from-white via-zinc-200 to-zinc-400',
    glowClass: 'shadow-[0_0_28px_rgba(255,255,255,0.32)]',
  },
};

export function getAiStateLabel(state: AiActivityState): string {
  return AI_STATE_META[state].label;
}

export function AiOrb({
  state = 'idle',
  size = 'md',
}: {
  state?: AiActivityState;
  size?: 'sm' | 'md' | 'lg';
}) {
  const meta = AI_STATE_META[state];
  const dims =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-20 h-20' : 'w-12 h-12';
  const imgSize =
    size === 'sm' ? 'w-6' : size === 'lg' ? 'w-12' : 'w-8';
  const active = state !== 'idle';

  return (
    <div
      className={`relative ${dims} shrink-0 flex items-center justify-center rounded-full bg-black`}
      aria-label={`AI status: ${meta.label}`}
    >
      <div
        className={`absolute inset-0 rounded-full bg-gradient-to-tr ${meta.ringClass} ${meta.glowClass} transition-shadow duration-300 ${
          active ? 'animate-ai-orbit opacity-95' : 'opacity-65'
        }`}
        style={{ padding: 1.5 }}
      >
        <div className="w-full h-full rounded-full bg-black" />
      </div>
      <motion.img
        src={CREATOR_X_LOGO_SYMBOL}
        alt="Creator_X"
        draggable={false}
        animate={
          active
            ? { scale: [0.94, 1.04, 0.94], opacity: [0.85, 1, 0.85] }
            : { scale: 1, opacity: 0.95 }
        }
        transition={
          active
            ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 0.2 }
        }
        className={`relative z-10 ${imgSize} h-auto object-contain select-none`}
      />
    </div>
  );
}

export function AudioWaveform({ active, bars = 14 }: { active: boolean; bars?: number }) {
  return (
    <div className="flex items-center justify-center gap-1 h-8" aria-hidden="true">
      {Array.from({ length: bars }).map((_, idx) => (
        <span
          key={idx}
          className="w-1 h-7 rounded-full bg-gradient-to-t from-zinc-500 via-zinc-200 to-white origin-center transition-opacity"
          style={
            active
              ? {
                  animation: `ai-wave-pulse ${0.7 + (idx % 5) * 0.14}s ease-in-out ${
                    idx * 0.06
                  }s infinite`,
                }
              : { transform: 'scaleY(0.22)', opacity: 0.35 }
          }
        />
      ))}
    </div>
  );
}

export function StaggerSection({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AiLoader({ label = 'Thinking...' }: { label?: string }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-3 flex items-center gap-3 ai-shimmer-line">
      <AiOrb state="processing" size="sm" />
      <span className="text-xs font-medium text-zinc-200 tracking-wide relative z-10">
        {label}
      </span>
    </div>
  );
}
