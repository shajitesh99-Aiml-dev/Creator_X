import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Mic,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AgentProposedAction } from '../types.ts';
import {
  AiOrb,
  AudioWaveform,
  getAiStateLabel,
  type AiActivityState,
} from './MotionPrimitives.tsx';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  steps?: string[];
  sources?: Array<{ title: string; sourceType: string; score: number }>;
  proposedActions?: AgentProposedAction[];
  executedIds?: string[];
}

interface AiAssistantModalProps {
  open: boolean;
  onClose: () => void;
  onWorkspaceChanged: () => Promise<void>;
  initialPrompt?: string;
}

const STARTER_PROMPTS = [
  'What needs my attention most today?',
  'Which brand deals are unpaid or overdue?',
  'Schedule a follow-up reminder for tomorrow at 10:00',
  'Summarize my pipeline value by stage',
];

export function AiAssistantModal({
  open,
  onClose,
  onWorkspaceChanged,
  initialPrompt,
}: AiAssistantModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [aiState, setAiState] = useState<AiActivityState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialPrompt) {
      setInput(initialPrompt);
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, initialPrompt, onClose]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, aiState]);

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || aiState !== 'idle') return;
    setError(null);
    setInput('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setAiState('retrieving');

    const phaseTimer = window.setTimeout(() => {
      setAiState((curr) => (curr === 'retrieving' ? 'thinking' : curr));
    }, 900);

    try {
      const history = messages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await authFetch('/api/ai/agent', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed, history }),
      });
      window.clearTimeout(phaseTimer);

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'AI request failed. Please try again.');
        setAiState('idle');
        return;
      }

      setAiState('processing');
      const data = (await res.json()) as {
        reply: string;
        steps: string[];
        sources: Array<{ title: string; sourceType: string; score: number }>;
        proposedActions: AgentProposedAction[];
      };

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        steps: data.steps,
        sources: data.sources,
        proposedActions: data.proposedActions,
        executedIds: [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      window.clearTimeout(phaseTimer);
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setAiState('idle');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const handleExecuteAction = async (msgId: string, action: AgentProposedAction) => {
    setExecutingId(action.id);
    setAiState('executing');
    setError(null);
    try {
      const res = await authFetch('/api/ai/agent/execute', {
        method: 'POST',
        body: JSON.stringify({ type: action.type, payload: action.payload }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'Could not execute action.');
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, executedIds: [...(m.executedIds ?? []), action.id] }
            : m,
        ),
      );
      await onWorkspaceChanged();
    } catch {
      setError('Failed to execute approved action.');
    } finally {
      setExecutingId(null);
      setAiState('idle');
    }
  };

  const playTts = async (text: string) => {
    setAiState('speaking');
    setError(null);
    try {
      const res = await authFetch('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text: text.slice(0, 900) }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'Speech playback unavailable.');
        setAiState('idle');
        return;
      }
      const { audioWavBase64 } = (await res.json()) as { audioWavBase64: string };
      const audio = new Audio(`data:audio/wav;base64,${audioWavBase64}`);
      audioRef.current?.pause();
      audioRef.current = audio;
      audio.onended = () => setAiState('idle');
      audio.onerror = () => setAiState('idle');
      await audio.play();
    } catch {
      setAiState('idle');
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
          if (!base64) return;
          setAiState('processing');
          try {
            const res = await authFetch('/api/ai/voice-turn', {
              method: 'POST',
              body: JSON.stringify({
                audioBase64: base64,
                mimeType: blob.type || 'audio/webm',
              }),
            });
            if (!res.ok) {
              const body = (await res.json().catch(() => ({}))) as { error?: string };
              setError(body.error || 'Voice processing failed.');
              setAiState('idle');
              return;
            }
            const data = (await res.json()) as {
              transcript: string;
              replyText: string;
              audioWavBase64: string | null;
            };
            setMessages((prev) => [
              ...prev,
              { id: `vu-${Date.now()}`, role: 'user', content: data.transcript },
              { id: `va-${Date.now()}`, role: 'assistant', content: data.replyText },
            ]);
            if (data.audioWavBase64) {
              setAiState('speaking');
              const audio = new Audio(`data:audio/wav;base64,${data.audioWavBase64}`);
              audioRef.current?.pause();
              audioRef.current = audio;
              audio.onended = () => setAiState('idle');
              audio.onerror = () => setAiState('idle');
              await audio.play();
            } else {
              setAiState('idle');
            }
          } catch {
            setError('Voice assistant request failed.');
            setAiState('idle');
          }
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone permission is required for voice conversations.');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Creator_X AI Agent"
        >
          <motion.button
            type="button"
            aria-label="Close AI Agent"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="relative z-10 w-full md:max-w-2xl h-[88dvh] md:h-[78dvh] flex flex-col rounded-t-3xl md:rounded-3xl bg-[#0A0A0C] border border-white/[0.18] shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-white/[0.04] via-transparent to-white/[0.02]">
              <div className="flex items-center gap-3.5 min-w-0">
                <AiOrb state={recording ? 'speaking' : aiState} size="md" />
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-white tracking-tight">
                    Creator_X Intelligence
                  </h2>
                  <p className="text-xs text-zinc-300 mt-0.5 truncate">
                    {recording ? 'Listening to voice query...' : getAiStateLabel(aiState)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conversation body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
              {messages.length === 0 ? (
                <div className="py-6 space-y-5 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <AiOrb state={recording ? 'speaking' : aiState} size="lg" />
                    <AudioWaveform active={recording || aiState === 'speaking'} />
                  </div>
                  <div>
                    <p className="text-lg font-semibold text-white">
                      Ask your Business Brain anything
                    </p>
                    <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">
                      Queries your live campaigns, brands, outreach threads, payments, and uploaded briefs — and executes actions only after your confirmation.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-lg mx-auto text-left">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendPrompt(prompt)}
                        className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-white/25 hover:bg-white/[0.07] text-xs text-zinc-200 transition-colors cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25 }}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-br from-white/[0.14] to-white/[0.08] border border-white/[0.18] text-white'
                          : 'bg-white/[0.04] border border-white/[0.08] text-zinc-100'
                      }`}
                    >
                      {msg.steps && msg.steps.length > 0 && (
                        <div className="mb-2.5 pb-2 border-b border-white/[0.07] space-y-1">
                          {msg.steps.slice(0, 4).map((step, idx) => (
                            <p key={idx} className="text-[11px] font-mono text-zinc-300">
                              {idx + 1}. {step}
                            </p>
                          ))}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap">{msg.content}</p>

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-white/[0.07] text-[11px] text-zinc-400">
                          Sources:{' '}
                          {msg.sources.map((s) => s.title).join(' · ')}
                        </div>
                      )}

                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => void playTts(msg.content)}
                          className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] text-zinc-200 hover:text-white cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Listen</span>
                        </button>
                      )}
                    </div>

                    {msg.proposedActions && msg.proposedActions.length > 0 && (
                      <div className="mt-2.5 w-full max-w-[88%] space-y-2">
                        {msg.proposedActions.map((act) => {
                          const done = msg.executedIds?.includes(act.id);
                          return (
                            <div
                              key={act.id}
                              className="rounded-xl bg-[#121214] border border-white/[0.18] p-3.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">
                                  {act.label}
                                </p>
                                <p className="text-xs text-zinc-400 mt-0.5 truncate">
                                  {act.summary}
                                </p>
                              </div>
                              {done ? (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-white shrink-0">
                                  <CheckCircle2 className="w-4 h-4" />
                                  Done
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={executingId === act.id}
                                  onClick={() => void handleExecuteAction(msg.id, act)}
                                  className="min-h-[36px] px-3.5 rounded-lg btn-primary-aurora text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                                >
                                  {executingId === act.id ? 'Running...' : 'Approve'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </motion.div>
                ))
              )}

              {(aiState !== 'idle' && aiState !== 'speaking') && (
                <div className="rounded-xl border border-white/[0.18] bg-white/[0.05] px-4 py-3 flex items-center gap-3">
                  <AudioWaveform active bars={10} />
                  <span className="text-xs text-white">{getAiStateLabel(aiState)}...</span>
                </div>
              )}

              {error && (
                <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5">
                  {error}
                </p>
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="p-4 border-t border-white/[0.08] bg-[#050506] pb-safe flex items-center gap-2.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => void toggleVoiceRecording()}
                aria-label={recording ? 'Stop recording' : 'Voice query'}
                className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                  recording
                    ? 'bg-rose-500 text-white shadow-[0_0_24px_rgba(255,255,255,0.35)]'
                    : 'bg-white/[0.06] border border-white/[0.12] text-zinc-200 hover:bg-white/[0.12]'
                }`}
              >
                {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about deals, deadlines, rates, or say what to automate..."
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
              />
              <button
                type="submit"
                disabled={aiState !== 'idle' || !input.trim()}
                aria-label="Send message"
                className="min-w-[44px] min-h-[44px] rounded-xl btn-primary-aurora flex items-center justify-center shrink-0 disabled:opacity-45 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
