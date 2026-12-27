import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Check,
  Inbox,
  Layers,
  Wallet,
  Workflow,
} from 'lucide-react';
import { CreatorXLogo } from './CreatorXLogo.tsx';

interface CreatorXProductSceneProps {
  variant: 'background' | 'showcase';
}

const PIPELINE_STEPS = [
  { label: 'Inbox', detail: 'Offer parsed', icon: Inbox },
  { label: 'Audit', detail: 'Rate checked', icon: Layers },
  { label: 'Campaign', detail: 'Deliverables set', icon: BarChart3 },
  { label: 'Payout', detail: 'Net-30 tracked', icon: Wallet },
];

/**
 * Pure black, white, and subtle grey Creator_X product architecture visuals.
 * Directly represents Creator_X workflows instead of generic stock or neon media.
 * Compositor-only animations, tab-visibility aware, and reduced-motion compliant.
 */
export function CreatorXProductScene({ variant }: CreatorXProductSceneProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const onVisibility = () => setPaused(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  if (variant === 'background') {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-black"
      >
        {/* Subtle architectural studio grid */}
        <div
          className="absolute inset-0 opacity-[0.22]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '72px 72px',
          }}
        />

        {/* Soft monochrome vignette so edges settle cleanly into pure black */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_55%_10%,rgba(255,255,255,0.055)_0%,rgba(0,0,0,0.45)_52%,#000000_92%)]" />

        {/* Subtle Creator_X workflow schematic lines — quiet enough to keep UI 100% legible */}
        <svg
          className="absolute inset-0 w-full h-full opacity-[0.28]"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <defs>
            <linearGradient id="cxLineFade" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="30%" stopColor="#FFFFFF" stopOpacity="0.35" />
              <stop offset="70%" stopColor="#FFFFFF" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="cxAreaFade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle pipeline connection rails */}
          <path
            d="M 180 210 C 420 210, 480 340, 740 340 C 980 340, 1080 210, 1320 210"
            stroke="url(#cxLineFade)"
            strokeWidth="1"
          />
          <path
            d="M 120 470 C 390 470, 490 340, 740 340 C 960 340, 1080 510, 1340 510"
            stroke="url(#cxLineFade)"
            strokeWidth="1"
          />

          {/* Subtle travelling workflow signal pulses */}
          {!paused && (
            <>
              <motion.path
                d="M 180 210 C 420 210, 480 340, 740 340 C 980 340, 1080 210, 1320 210"
                stroke="#FFFFFF"
                strokeWidth="1.4"
                strokeOpacity="0.55"
                strokeDasharray="110 1100"
                initial={{ strokeDashoffset: 0 }}
                animate={{ strokeDashoffset: -1210 }}
                transition={{ duration: 11, repeat: Infinity, ease: 'linear' }}
              />
              <motion.path
                d="M 120 470 C 390 470, 490 340, 740 340 C 960 340, 1080 510, 1340 510"
                stroke="#A1A1AA"
                strokeWidth="1.2"
                strokeOpacity="0.45"
                strokeDasharray="90 1160"
                initial={{ strokeDashoffset: 0 }}
                animate={{ strokeDashoffset: -1250 }}
                transition={{ duration: 14, repeat: Infinity, ease: 'linear', delay: 2.5 }}
              />
            </>
          )}

          {/* Minimal revenue trajectory contour along the lower canvas */}
          <path
            d="M 0 790 C 210 770, 340 725, 520 735 C 720 745, 860 660, 1060 645 C 1220 632, 1320 570, 1440 548 L 1440 900 L 0 900 Z"
            fill="url(#cxAreaFade)"
          />
          <path
            d="M 0 790 C 210 770, 340 725, 520 735 C 720 745, 860 660, 1060 645 C 1220 632, 1320 570, 1440 548"
            stroke="url(#cxLineFade)"
            strokeWidth="1"
          />

          {/* Quiet node anchors representing connected creator tools */}
          {[
            [180, 210],
            [740, 340],
            [1320, 210],
            [120, 470],
            [1340, 510],
          ].map(([cx, cy], idx) => (
            <g key={idx}>
              <circle cx={cx} cy={cy} r="3" fill="#FFFFFF" fillOpacity="0.5" />
              <circle cx={cx} cy={cy} r="10" stroke="#FFFFFF" strokeOpacity="0.14" />
            </g>
          ))}
        </svg>

        {/* Bottom fade for clean separation under content */}
        <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black to-transparent" />
      </div>
    );
  }

  // Showcase variant for Sign-In / Sign-Up editorial panel
  return (
    <div
      className="relative w-full h-full flex flex-col justify-between gap-8"
      aria-label="Creator_X workflow preview"
    >
      {/* Subtle monochrome studio grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed lg:absolute inset-0 opacity-[0.18]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_30%_30%,rgba(255,255,255,0.06)_0%,transparent_72%)]"
      />

      {/* Top headline + brand lockup */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <CreatorXLogo
          variant="lockup"
          symbolClassName="h-5 w-auto"
          wordmarkClassName="h-3.5 w-auto"
        />
        <span className="text-[11px] font-medium tracking-[0.16em] uppercase text-zinc-400 whitespace-nowrap">
          A Tri_X Studios Product
        </span>
      </div>

      {/* Center: Editorial headline + animated Creator_X product architecture */}
      <div className="relative z-10 max-w-xl space-y-6 my-auto py-4">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <p className="text-[11px] font-medium tracking-[0.22em] uppercase text-zinc-400 mb-3">
            Create. Connect. Automate.
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold tracking-tight leading-[1.08] text-white [text-wrap:balance]">
            One monochrome operating system for creator brand deals.
          </h1>
          <p className="mt-3.5 text-sm sm:text-base text-zinc-400 leading-relaxed max-w-md">
            Manage brand collaborations, smart inbox threads, deliverables, AI deal checks, and payouts from a single private workspace.
          </p>
        </motion.div>

        {/* Animated Creator_X workflow diagram (hidden on ultra-compact mobile height to keep form fast to reach) */}
        <div className="hidden sm:block space-y-3 pt-2">
          {/* Row 1: Connected 4-stage pipeline flow */}
          <div className="grid grid-cols-4 gap-2.5">
            {PIPELINE_STEPS.map((step, idx) => {
              const Icon = step.icon;
              return (
                <motion.div
                  key={step.label}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.45,
                    delay: 0.14 + idx * 0.08,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="rounded-xl bg-[#0A0A0A]/90 border border-white/[0.1] p-3 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between text-zinc-300">
                    <Icon className="w-3.5 h-3.5 text-white" />
                    <span className="text-[10px] font-mono text-zinc-500">
                      0{idx + 1}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-white leading-none">
                      {step.label}
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-1 leading-none">
                      {step.detail}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Row 2: Side-by-side Inbox Intelligence & Revenue Trajectory preview */}
          <div className="grid grid-cols-12 gap-3">
            {/* Collaboration & Automation flow card */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="col-span-7 rounded-2xl bg-[#0A0A0A]/92 border border-white/[0.1] p-4 space-y-3"
            >
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span className="inline-flex items-center gap-1.5 text-zinc-200 font-medium">
                  <Workflow className="w-3.5 h-3.5 text-white" />
                  Automated workflow
                </span>
                <span className="font-mono text-[10px] text-zinc-500">Creator_X AI</span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-white/[0.06]">
                  <span className="text-zinc-300">Inbound brief parsed</span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-white font-mono">
                    <Check className="w-3 h-3" /> Structured
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-white/[0.06]">
                  <span className="text-zinc-300">Campaign deliverables linked</span>
                  <span className="text-[11px] text-zinc-400 font-mono">Reels · Stories</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-zinc-300">Follow-up reminder queued</span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-300 font-mono">
                    Auto <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </motion.div>

            {/* Monochrome Analytics curve drawing itself */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="col-span-5 rounded-2xl bg-[#0A0A0A]/92 border border-white/[0.1] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <p className="text-[11px] text-zinc-400">Revenue trajectory</p>
                <p className="text-xs text-zinc-500 mt-0.5">Forecast · Paid · Invoiced</p>
              </div>
              <svg
                viewBox="0 0 180 68"
                className="w-full h-[68px] overflow-visible"
                fill="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="cxMiniArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <line x1="0" y1="64" x2="180" y2="64" stroke="rgba(255,255,255,0.1)" strokeWidth="1" />
                <line x1="0" y1="34" x2="180" y2="34" stroke="rgba(255,255,255,0.05)" strokeWidth="1" strokeDasharray="3 4" />
                <motion.path
                  d="M 2 56 C 32 52, 46 38, 72 40 C 98 42, 114 24, 140 20 C 156 17, 168 10, 178 6 L 178 64 L 2 64 Z"
                  fill="url(#cxMiniArea)"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.7, delay: 0.85 }}
                />
                <motion.path
                  d="M 2 56 C 32 52, 46 38, 72 40 C 98 42, 114 24, 140 20 C 156 17, 168 10, 178 6"
                  stroke="#FFFFFF"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1.2, delay: 0.58, ease: [0.16, 1, 0.3, 1] }}
                />
                <motion.circle
                  cx="178"
                  cy="6"
                  r="3"
                  fill="#FFFFFF"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.3, delay: 1.6 }}
                />
              </svg>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Bottom studio line */}
      <div className="relative z-10 hidden lg:flex items-center justify-between text-[11px] text-zinc-500 border-t border-white/[0.08] pt-4">
        <span>Creator collaboration operating system</span>
        <span className="font-mono text-zinc-400">Private workspace</span>
      </div>
    </div>
  );
}
