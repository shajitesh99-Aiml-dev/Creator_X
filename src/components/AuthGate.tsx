import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CalendarDays, Layers, Lock, Wallet } from 'lucide-react';
import { classifyAuthError, type StructuredAuthError } from '../lib/auth-errors.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import { CreatorXLogo } from './CreatorXLogo.tsx';
import { CreatorXProductScene } from './CreatorXProductScene.tsx';

interface AuthGateProps {
  onError?: (message: string) => void;
  onOpenLegalPage?: (page: 'privacy' | 'terms') => void;
}

export function AuthGate({ onError, onOpenLegalPage }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<StructuredAuthError | null>(null);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const classified = classifyAuthError(err, 'signin');
      setAuthError(classified);
      onError?.(classified.message);
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-black text-white flex flex-col lg:grid lg:grid-cols-12">
      {/* Left Creator_X product showcase panel */}
      <div className="relative lg:col-span-7 min-h-[34dvh] lg:min-h-[100dvh] overflow-hidden flex flex-col justify-between p-6 md:p-12 bg-[#050505] border-b lg:border-b-0 lg:border-r border-white/[0.1]">
        <CreatorXProductScene variant="showcase" />
      </div>

      {/* Right authentication panel */}
      <div className="lg:col-span-5 flex-1 flex flex-col justify-center px-6 py-10 md:px-12 lg:px-14 bg-black">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-sm mx-auto"
        >
          <div className="mb-8 flex justify-start">
            <CreatorXLogo
              variant="full"
              className="w-48 sm:w-52 h-auto"
              alt="Creator_X — A Tri_X Studios Product"
            />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            Sign in to your studio
          </h2>
          <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
            Your brands, outreach threads, deliverables, calendar dates, and payment records stay strictly private to your account.
          </p>

          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="mt-8 w-full min-h-[50px] px-5 py-3 rounded-xl bg-white text-black hover:bg-zinc-200 active:scale-[0.98] transition-all font-semibold text-sm flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
          >
            <span>{signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
            {!signingIn && <ArrowRight className="w-4 h-4" />}
          </button>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-xl bg-white/[0.06] border border-white/[0.18] px-3.5 py-3 space-y-1.5"
            >
              <p className="text-xs font-semibold text-white">{authError.title}</p>
              <p className="text-xs text-zinc-300 leading-relaxed">{authError.message}</p>
            </div>
          )}

          <div className="mt-10 pt-8 border-t border-white/[0.1] space-y-4">
            <div className="flex items-start gap-3">
              <Layers className="w-4 h-4 text-zinc-200 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-white">AI collaboration pipeline</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Track deals from outreach to reply, deliverables, rate audits, and paid invoices.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CalendarDays className="w-4 h-4 text-zinc-200 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-white">Schedule &amp; automations</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Unified monthly calendar with automated follow-up and deadline reminders.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Wallet className="w-4 h-4 text-zinc-200 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-white">Payment intelligence</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Monitor agreed rates, invoiced totals, revenue forecasts, and Net-30 dates.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="w-4 h-4 text-zinc-200 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-white">Isolated creator data</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Every record is scoped strictly to your verified account.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-white/[0.08] flex items-center justify-center gap-3 text-[11px] text-zinc-500">
            <button
              type="button"
              onClick={() => onOpenLegalPage?.('privacy')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onOpenLegalPage?.('terms')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Terms of Service
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
