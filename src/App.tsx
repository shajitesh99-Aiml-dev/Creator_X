import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bell,
  Building2,
  CalendarDays,
  Home,
  Layers,
  Plus,
  Sparkles,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import type {
  AiActionLog,
  Automation,
  AutomationRun,
  Brand,
  BrandCoverKey,
  BrandTier,
  BusinessDocument,
  Campaign,
  CreatorProfile,
  Deliverable,
  DeliverableFormat,
  DeliverableStatus,
  IntelligenceReport,
  OutreachChannel,
  OutreachDirection,
  OutreachMessage,
  PaymentStatus,
  PipelineStage,
  PriorityLevel,
  Reminder,
  ReminderCategory,
  ReplyStatus,
  WorkspacePayload,
} from './types.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { LegalPage } from './components/LegalPages.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { PipelineView } from './components/PipelineView.tsx';
import { AiHubView, type AiHubSubTab } from './components/AiHubView.tsx';
import { BrandsView } from './components/BrandsView.tsx';
import { CalendarView } from './components/CalendarView.tsx';
import { RemindersView } from './components/RemindersView.tsx';
import { CampaignDetailSheet } from './components/CampaignDetailSheet.tsx';
import { AiAssistantModal } from './components/AiAssistantModal.tsx';
import { CreatorXProductScene } from './components/CreatorXProductScene.tsx';
import { CreatorXLogo } from './components/CreatorXLogo.tsx';
import {
  BrandFormModal,
  CampaignFormModal,
} from './components/Forms.tsx';
import {
  CurrencyOnboardingModal,
  SettingsModal,
} from './components/CurrencySettingsModal.tsx';
import {
  FALLBACK_RATE_SNAPSHOT,
  getUserCurrencyPreferences,
} from './lib/currency.ts';
import type { ExchangeRateSnapshot, PrimaryCurrencyCode } from './types.ts';
import { CreatorAvatar } from './components/BrandVisual.tsx';

type NavTab = 'home' | 'pipeline' | 'ai' | 'calendar' | 'brands' | 'reminders';

const DESKTOP_NAV_ITEMS: Array<{ key: NavTab; label: string; icon: typeof Home }> = [
  { key: 'home', label: 'Home', icon: Home },
  { key: 'pipeline', label: 'Pipeline', icon: Layers },
  { key: 'ai', label: 'AI Suite', icon: Sparkles },
  { key: 'calendar', label: 'Calendar', icon: CalendarDays },
  { key: 'brands', label: 'Brands', icon: Building2 },
  { key: 'reminders', label: 'Alerts', icon: Bell },
];

const MOBILE_NAV_ITEMS: Array<{ key: NavTab; label: string; icon: typeof Home }> = [
  { key: 'home', label: 'Home', icon: Home },
  { key: 'pipeline', label: 'Pipeline', icon: Layers },
  { key: 'ai', label: 'AI', icon: Sparkles },
  { key: 'calendar', label: 'Calendar', icon: CalendarDays },
  { key: 'brands', label: 'Brands', icon: Building2 },
];

interface AiStatePayload {
  aiActionLogs: AiActionLog[];
  automations: Automation[];
  automationRuns: AutomationRun[];
  intelligenceReports: IntelligenceReport[];
  businessDocuments: BusinessDocument[];
}

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const lastUidRef = useRef<string | null>(null);
  const [legalPage, setLegalPage] = useState<'privacy' | 'terms' | null>(() => {
    if (typeof window === 'undefined') return null;
    if (window.location.pathname === '/privacy') return 'privacy';
    if (window.location.pathname === '/terms') return 'terms';
    return null;
  });

  useEffect(() => {
    const syncPath = () => {
      if (window.location.pathname === '/privacy') setLegalPage('privacy');
      else if (window.location.pathname === '/terms') setLegalPage('terms');
      else setLegalPage(null);
    };
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, []);

  const openLegalPage = useCallback((page: 'privacy' | 'terms') => {
    window.history.pushState({}, '', `/${page}`);
    setLegalPage(page);
  }, []);

  const closeLegalPage = useCallback(() => {
    window.history.pushState({}, '', '/');
    setLegalPage(null);
  }, []);

  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [aiState, setAiState] = useState<AiStatePayload>({
    aiActionLogs: [],
    automations: [],
    automationRuns: [],
    intelligenceReports: [],
    businessDocuments: [],
  });
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [aiHubSubTab, setAiHubSubTab] = useState<AiHubSubTab>('inbox');
  const [aiHubCampaignId, setAiHubCampaignId] = useState<number | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);

  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string | undefined>(undefined);

  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [campaignDefaultBrandId, setCampaignDefaultBrandId] = useState<number | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [exchangeRates, setExchangeRates] = useState<ExchangeRateSnapshot>(FALLBACK_RATE_SNAPSHOT);
  const [refreshingRates, setRefreshingRates] = useState(false);

  const loadExchangeRates = useCallback(async (force = false) => {
    setRefreshingRates(true);
    try {
      const res = await authFetch(`/api/exchange-rates${force ? '?refresh=1' : ''}`);
      if (!res.ok) return;
      const data = (await res.json()) as ExchangeRateSnapshot;
      if (data && data.rates) {
        setExchangeRates(data);
      }
    } catch {
      // Non-blocking fallback rates remain active
    } finally {
      setRefreshingRates(false);
    }
  }, []);

  useEffect(() => {
    if (authUser) {
      void loadExchangeRates(false);
    }
  }, [authUser, loadExchangeRates]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2600);
  }, []);

  const readJsonError = async (res: Response, fallback: string) => {
    try {
      const body = (await res.json()) as { error?: string };
      return body.error || fallback;
    } catch {
      return fallback;
    }
  };

  const loadWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    setErrorBanner(null);
    try {
      const res = await authFetch('/api/workspace');
      if (!res.ok) {
        const msg = await readJsonError(res, 'Could not load your workspace.');
        setErrorBanner(msg);
        return;
      }
      const data = (await res.json()) as WorkspacePayload;
      setWorkspace(data);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to reach the server.',
      );
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  const loadAiState = useCallback(async () => {
    try {
      const res = await authFetch('/api/ai/state');
      if (!res.ok) return;
      const data = (await res.json()) as AiStatePayload;
      setAiState(data);
    } catch {
      // Keep UI functional even if AI state fetch fails transiently
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadWorkspace(), loadAiState()]);
  }, [loadWorkspace, loadAiState]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      const nextUid = user?.uid ?? null;
      if (lastUidRef.current !== nextUid) {
        lastUidRef.current = nextUid;
        setWorkspace(null);
        setAiState({
          aiActionLogs: [],
          automations: [],
          automationRuns: [],
          intelligenceReports: [],
          businessDocuments: [],
        });
        setSelectedCampaignId(null);
        setAiHubCampaignId(null);
        setErrorBanner(null);
      }
      setAuthUser(user);
      setAuthChecked(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (authUser) {
      void loadWorkspace();
      void loadAiState();
    }
  }, [authUser, loadWorkspace, loadAiState]);

  const openAiAgent = useCallback((initialPrompt?: string) => {
    setAiInitialPrompt(initialPrompt);
    setAiModalOpen(true);
  }, []);

  const handleNavigateTab = useCallback((tab: NavTab, subTab?: AiHubSubTab) => {
    if (tab === 'ai' && subTab) {
      setAiHubSubTab(subTab);
    }
    setActiveTab(tab);
  }, []);

  const handleOpenAiDealCheck = useCallback((campaignId: number) => {
    setSelectedCampaignId(null);
    setAiHubCampaignId(campaignId);
    setAiHubSubTab('deals');
    setActiveTab('ai');
  }, []);

  const handleSeedSampleWorkspace = async () => {
    setSeeding(true);
    setErrorBanner(null);
    try {
      const res = await authFetch('/api/workspace/seed', { method: 'POST' });
      if (!res.ok) {
        setErrorBanner(await readJsonError(res, 'Could not load example campaigns.'));
        return;
      }
      const data = (await res.json()) as WorkspacePayload;
      setWorkspace(data);
      showToast('Example workspace loaded');
    } catch {
      setErrorBanner('Could not load example campaigns.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveProfile = async (input: Partial<CreatorProfile>) => {
    const res = await authFetch('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not save settings.'));
      return;
    }
    const { profile } = (await res.json()) as { profile: CreatorProfile };
    setWorkspace((prev) => (prev ? { ...prev, profile } : prev));
    showToast(
      input.reportingCurrency || input.defaultCurrency
        ? 'Currency preferences saved'
        : 'Profile saved',
    );
  };

  const handleConfirmOnboardingCurrency = async (code: PrimaryCurrencyCode) => {
    await handleSaveProfile({
      defaultCurrency: code,
      newDealCurrency: code,
      reportingCurrency: code,
      autoConvertCurrency: true,
      showOriginalCurrencies: true,
      currencyOnboarded: true,
    });
  };

  const handleSubmitBrand = async (input: {
    name: string;
    handle: string;
    category: string;
    website: string;
    contactName: string;
    contactEmail: string;
    tier: BrandTier;
    notes: string;
    coverKey: BrandCoverKey;
  }) => {
    const isEdit = Boolean(editingBrand);
    const res = await authFetch(
      isEdit ? `/api/brands/${editingBrand!.id}` : '/api/brands',
      {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify(input),
      },
    );
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not save brand.'));
      return;
    }
    const { brand } = (await res.json()) as { brand: Brand };
    setWorkspace((prev) => {
      if (!prev) return prev;
      const nextBrands = isEdit
        ? prev.brands.map((b) => (b.id === brand.id ? brand : b))
        : [brand, ...prev.brands];
      return { ...prev, brands: nextBrands };
    });
    setEditingBrand(null);
    showToast(isEdit ? 'Brand updated' : 'Brand added');
  };

  const handleDeleteBrand = async (brandId: number) => {
    const res = await authFetch(`/api/brands/${brandId}`, { method: 'DELETE' });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not delete brand.'));
      return;
    }
    setWorkspace((prev) => {
      if (!prev) return prev;
      const removedCampaignIds = new Set(
        prev.campaigns.filter((c) => c.brandId === brandId).map((c) => c.id),
      );
      return {
        ...prev,
        brands: prev.brands.filter((b) => b.id !== brandId),
        campaigns: prev.campaigns.filter((c) => c.brandId !== brandId),
        deliverables: prev.deliverables.filter((d) => !removedCampaignIds.has(d.campaignId)),
        outreachMessages: prev.outreachMessages.filter(
          (m) => !removedCampaignIds.has(m.campaignId),
        ),
        reminders: prev.reminders.map((r) =>
          r.campaignId && removedCampaignIds.has(r.campaignId)
            ? { ...r, campaignId: null }
            : r,
        ),
      };
    });
    showToast('Brand removed');
  };

  const handleCreateCampaign = async (input: {
    brandId: number;
    title: string;
    stage: PipelineStage;
    priority: PriorityLevel;
    amountCents: number;
    currency: string;
    paymentStatus: PaymentStatus;
    paymentDueDate: string | null;
    deadline: string | null;
    briefSummary: string;
    usageRights: string;
  }) => {
    const res = await authFetch('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not create campaign.'));
      return;
    }
    const { campaign } = (await res.json()) as { campaign: Campaign };
    setWorkspace((prev) =>
      prev ? { ...prev, campaigns: [campaign, ...prev.campaigns] } : prev,
    );
    showToast('Collaboration added');
  };

  const handleUpdateCampaign = async (id: number, patch: Partial<Campaign>) => {
    const res = await authFetch(`/api/campaigns/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not update campaign.'));
      return;
    }
    const { campaign } = (await res.json()) as { campaign: Campaign };
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            campaigns: prev.campaigns.map((c) => (c.id === id ? campaign : c)),
          }
        : prev,
    );
  };

  const handleDeleteCampaign = async (id: number) => {
    const res = await authFetch(`/api/campaigns/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not delete campaign.'));
      return;
    }
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            campaigns: prev.campaigns.filter((c) => c.id !== id),
            deliverables: prev.deliverables.filter((d) => d.campaignId !== id),
            outreachMessages: prev.outreachMessages.filter((m) => m.campaignId !== id),
            reminders: prev.reminders.map((r) =>
              r.campaignId === id ? { ...r, campaignId: null } : r,
            ),
          }
        : prev,
    );
    showToast('Campaign deleted');
  };

  const handleCreateDeliverable = async (input: {
    campaignId: number;
    title: string;
    format: DeliverableFormat;
    dueDate: string | null;
    status: DeliverableStatus;
    postUrl: string;
  }) => {
    const res = await authFetch('/api/deliverables', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not add deliverable.'));
      return;
    }
    const { deliverable } = (await res.json()) as { deliverable: Deliverable };
    setWorkspace((prev) =>
      prev ? { ...prev, deliverables: [...prev.deliverables, deliverable] } : prev,
    );
    showToast('Deliverable added');
  };

  const handleUpdateDeliverable = async (id: number, patch: Partial<Deliverable>) => {
    const res = await authFetch(`/api/deliverables/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not update deliverable.'));
      return;
    }
    const { deliverable } = (await res.json()) as { deliverable: Deliverable };
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            deliverables: prev.deliverables.map((d) => (d.id === id ? deliverable : d)),
          }
        : prev,
    );
  };

  const handleDeleteDeliverable = async (id: number) => {
    const res = await authFetch(`/api/deliverables/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not delete deliverable.'));
      return;
    }
    setWorkspace((prev) =>
      prev
        ? { ...prev, deliverables: prev.deliverables.filter((d) => d.id !== id) }
        : prev,
    );
  };

  const handleCreateOutreach = async (input: {
    campaignId: number;
    direction: OutreachDirection;
    channel: OutreachChannel;
    subject: string;
    body: string;
    replyStatus: ReplyStatus;
    followUpDate: string | null;
  }) => {
    const res = await authFetch('/api/outreach', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not log message.'));
      return;
    }
    const { message, campaign } = (await res.json()) as {
      message: OutreachMessage;
      campaign: Campaign | null;
    };
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            outreachMessages: [message, ...prev.outreachMessages],
            campaigns: campaign
              ? prev.campaigns.map((c) => (c.id === campaign.id ? campaign : c))
              : prev.campaigns,
          }
        : prev,
    );
    showToast('Message logged');
  };

  const handleUpdateOutreachReply = async (id: number, replyStatus: ReplyStatus) => {
    const res = await authFetch(`/api/outreach/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ replyStatus }),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not update message.'));
      return;
    }
    const { message } = (await res.json()) as { message: OutreachMessage };
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            outreachMessages: prev.outreachMessages.map((m) =>
              m.id === id ? message : m,
            ),
          }
        : prev,
    );
  };

  const handleDeleteOutreach = async (id: number) => {
    const res = await authFetch(`/api/outreach/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not delete message.'));
      return;
    }
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            outreachMessages: prev.outreachMessages.filter((m) => m.id !== id),
          }
        : prev,
    );
  };

  const handleCreateReminder = async (input: {
    campaignId: number | null;
    title: string;
    category: ReminderCategory;
    dueDate: string;
    dueTime: string;
  }) => {
    const res = await authFetch('/api/reminders', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not create reminder.'));
      return;
    }
    const { reminder } = (await res.json()) as { reminder: Reminder };
    setWorkspace((prev) =>
      prev ? { ...prev, reminders: [...prev.reminders, reminder] } : prev,
    );
    showToast('Reminder scheduled');
  };

  const handleToggleReminder = async (reminder: Reminder) => {
    const res = await authFetch(`/api/reminders/${reminder.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted: !reminder.isCompleted }),
    });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not update reminder.'));
      return;
    }
    const { reminder: updated } = (await res.json()) as { reminder: Reminder };
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            reminders: prev.reminders.map((r) => (r.id === updated.id ? updated : r)),
          }
        : prev,
    );
  };

  const handleDeleteReminder = async (id: number) => {
    const res = await authFetch(`/api/reminders/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setErrorBanner(await readJsonError(res, 'Could not delete reminder.'));
      return;
    }
    setWorkspace((prev) =>
      prev ? { ...prev, reminders: prev.reminders.filter((r) => r.id !== id) } : prev,
    );
  };

  const handleSignOut = async () => {
    setProfileModalOpen(false);
    await logOut();
  };

  if (legalPage) {
    return <LegalPage page={legalPage} onBack={closeLegalPage} />;
  }

  if (!authChecked) {
    return (
      <div className="min-h-[100dvh] bg-black flex flex-col items-center justify-center gap-6 px-6 text-zinc-400 text-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        >
          <CreatorXLogo
            variant="full"
            className="w-56 sm:w-64 h-auto"
            alt="Creator_X — A Tri_X Studios Product"
          />
        </motion.div>
        <p className="text-[11px] tracking-[0.2em] uppercase text-zinc-400">
          Initializing workspace...
        </p>
      </div>
    );
  }

  if (!authUser) {
    return <AuthGate onOpenLegalPage={openLegalPage} />;
  }

  const profile = workspace?.profile;
  const brands = workspace?.brands ?? [];
  const campaigns = workspace?.campaigns ?? [];
  const deliverables = workspace?.deliverables ?? [];
  const outreachMessages = workspace?.outreachMessages ?? [];
  const reminders = workspace?.reminders ?? [];

  const selectedCampaign =
    selectedCampaignId !== null
      ? campaigns.find((c) => c.id === selectedCampaignId) ?? null
      : null;

  const selectedCampaignBrand = selectedCampaign
    ? brands.find((b) => b.id === selectedCampaign.brandId)
    : undefined;

  const openAlertsCount = reminders.filter((r) => !r.isCompleted).length;

  return (
    <div className="min-h-[100dvh] bg-black text-white flex flex-col lg:flex-row relative overflow-x-clip">
      {/* Subtle monochrome Creator_X product workflow canvas behind homepage; calm black canvas elsewhere */}
      {activeTab === 'home' && <CreatorXProductScene variant="background" />}

      {/* Layer 4: Desktop Left Sidebar */}
      <aside className={`hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-[100dvh] border-r border-white/[0.1] backdrop-blur-xl z-30 p-5 justify-between ${
        activeTab === 'home' ? 'bg-black/82' : 'bg-black/95'
      }`}>
        <div>
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            aria-label="Creator_X Home"
            className="px-2 flex flex-col items-start gap-1.5 text-left cursor-pointer"
          >
            <CreatorXLogo
              variant="lockup"
              symbolClassName="h-5 w-auto"
              wordmarkClassName="h-[13px] w-auto"
            />
            <span className="block text-[9px] font-medium tracking-[0.2em] uppercase text-zinc-400">
              A Tri_X Studios Product
            </span>
          </button>

          <nav className="mt-8 space-y-1" aria-label="Primary navigation">
            {DESKTOP_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`relative w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between text-sm font-medium transition-colors cursor-pointer ${
                    active ? 'text-[#F5F7FF]' : 'text-zinc-400 hover:text-[#F5F7FF] hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-active"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-white/[0.1] border border-white/[0.16]"
                    />
                  )}
                  <span className="flex items-center gap-3 relative z-10">
                    <Icon className={`w-[18px] h-[18px] ${active ? 'text-white' : ''}`} />
                    <span>{item.label}</span>
                  </span>
                  {item.key === 'reminders' && openAlertsCount > 0 && (
                    <span className="text-xs font-mono tabular-nums text-zinc-200 relative z-10">
                      {openAlertsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              onClick={() => openAiAgent()}
              className="w-full min-h-[44px] px-4 rounded-xl bg-white/[0.06] border border-white/[0.14] text-white text-sm font-medium flex items-center justify-center gap-2 hover:bg-white/[0.12] transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Ask AI Agent</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCampaignDefaultBrandId(null);
                setCampaignModalOpen(true);
              }}
              className="w-full min-h-[44px] px-4 rounded-xl btn-primary-aurora text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Collaboration</span>
            </button>
          </div>
        </div>

        {profile && (
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
          >
            <CreatorAvatar
              src={profile.avatarUrl}
              name={profile.displayName}
              className="w-9 h-9 rounded-full"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#F5F7FF] truncate">
                {profile.displayName || 'Creator'}
              </p>
              <p className="text-xs text-zinc-500 truncate">
                {profile.handle || profile.niche}
              </p>
            </div>
          </button>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        {/* Compact Mobile Top App Bar (<= 54px) */}
        <header className="lg:hidden sticky top-0 z-30 h-[54px] px-3.5 glass-bar border-b flex items-center justify-between pt-safe">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            aria-label="Creator_X Home"
            className="flex items-center whitespace-nowrap cursor-pointer"
          >
            <CreatorXLogo
              variant="lockup"
              symbolClassName="h-[18px] w-auto"
              wordmarkClassName="h-[11px] w-auto"
            />
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openAiAgent()}
              aria-label="Open AI Agent"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.08] border border-white/[0.16] text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reminders')}
              aria-label="Alerts and reminders"
              className={`relative min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                activeTab === 'reminders'
                  ? 'bg-white/[0.16] text-white border border-white/[0.28]'
                  : 'bg-white/[0.05] text-zinc-300 border border-white/[0.1]'
              }`}
            >
              <Bell className="w-4 h-4" />
              {openAlertsCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-white text-black text-[9px] font-bold font-mono flex items-center justify-center">
                  {openAlertsCount > 9 ? '9+' : openAlertsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setCampaignDefaultBrandId(null);
                setCampaignModalOpen(true);
              }}
              aria-label="New collaboration"
              className="min-w-[40px] min-h-[40px] rounded-xl btn-primary-aurora flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            {profile && (
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                aria-label="Open creator profile"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
              >
                <CreatorAvatar
                  src={profile.avatarUrl}
                  name={profile.displayName}
                  className="w-8 h-8 rounded-full"
                />
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 pb-24 lg:pb-10">
          {errorBanner && (
            <div
              role="alert"
              className="mb-5 rounded-xl bg-rose-500/10 border border-rose-500/25 px-4 py-3 text-sm text-rose-200 flex items-center justify-between gap-3"
            >
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-xs font-medium text-rose-200 underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {loadingWorkspace && !workspace ? (
            <div className="space-y-4 py-4">
              <div className="h-8 w-44 rounded-lg bg-white/[0.05] animate-pulse" />
              <div className="h-64 rounded-3xl bg-white/[0.04] animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-white/[0.04] animate-pulse" />
                ))}
              </div>
            </div>
          ) : profile ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'home' && (
                  <DashboardView
                    profile={profile}
                    brands={brands}
                    campaigns={campaigns}
                    deliverables={deliverables}
                    outreachMessages={outreachMessages}
                    reminders={reminders}
                    aiActionLogs={aiState.aiActionLogs}
                    intelligenceReports={aiState.intelligenceReports}
                    onOpenCampaign={(id) => setSelectedCampaignId(id)}
                    onOpenNewCampaign={() => {
                      setCampaignDefaultBrandId(null);
                      setCampaignModalOpen(true);
                    }}
                    onOpenNewBrand={() => {
                      setEditingBrand(null);
                      setBrandModalOpen(true);
                    }}
                    onOpenAiAgent={openAiAgent}
                    onNavigateTab={handleNavigateTab}
                    onToggleReminder={handleToggleReminder}
                    onMarkMessageReplied={(msg) =>
                      handleUpdateOutreachReply(msg.id, 'replied')
                    }
                    onRefreshAiState={loadAiState}
                    onSeedSampleWorkspace={handleSeedSampleWorkspace}
                    seeding={seeding}
                    exchangeRates={exchangeRates}
                    onOpenLegalPage={openLegalPage}
                  />
                )}

                {activeTab === 'pipeline' && (
                  <PipelineView
                    brands={brands}
                    campaigns={campaigns}
                    deliverables={deliverables}
                    outreachMessages={outreachMessages}
                    currencyPrefs={getUserCurrencyPreferences(profile)}
                    exchangeRates={exchangeRates}
                    onOpenCampaign={(id) => setSelectedCampaignId(id)}
                    onOpenNewCampaign={() => {
                      setCampaignDefaultBrandId(null);
                      setCampaignModalOpen(true);
                    }}
                    onUpdateCampaignStage={(id, stage) =>
                      handleUpdateCampaign(id, { stage })
                    }
                  />
                )}

                {activeTab === 'ai' && (
                  <AiHubView
                    profile={profile}
                    brands={brands}
                    campaigns={campaigns}
                    aiActionLogs={aiState.aiActionLogs}
                    automations={aiState.automations}
                    automationRuns={aiState.automationRuns}
                    intelligenceReports={aiState.intelligenceReports}
                    businessDocuments={aiState.businessDocuments}
                    initialSubTab={aiHubSubTab}
                    initialCampaignId={aiHubCampaignId}
                    exchangeRates={exchangeRates}
                    onRefreshWorkspace={loadWorkspace}
                    onRefreshAiState={loadAiState}
                    onOpenCampaign={(id) => setSelectedCampaignId(id)}
                    onShowToast={showToast}
                  />
                )}

                {activeTab === 'brands' && (
                  <BrandsView
                    brands={brands}
                    campaigns={campaigns}
                    defaultCurrency={getUserCurrencyPreferences(profile).newDealCurrency}
                    currencyPrefs={getUserCurrencyPreferences(profile)}
                    exchangeRates={exchangeRates}
                    onOpenNewBrand={() => {
                      setEditingBrand(null);
                      setBrandModalOpen(true);
                    }}
                    onOpenEditBrand={(brand) => {
                      setEditingBrand(brand);
                      setBrandModalOpen(true);
                    }}
                    onDeleteBrand={handleDeleteBrand}
                    onOpenNewCampaignForBrand={(brandId) => {
                      setCampaignDefaultBrandId(brandId);
                      setCampaignModalOpen(true);
                    }}
                    onOpenCampaign={(id) => setSelectedCampaignId(id)}
                  />
                )}

                {activeTab === 'calendar' && (
                  <CalendarView
                    brands={brands}
                    campaigns={campaigns}
                    deliverables={deliverables}
                    reminders={reminders}
                    currencyPrefs={getUserCurrencyPreferences(profile)}
                    exchangeRates={exchangeRates}
                    onOpenCampaign={(id) => setSelectedCampaignId(id)}
                    onToggleReminder={handleToggleReminder}
                  />
                )}

                {activeTab === 'reminders' && (
                  <RemindersView
                    brands={brands}
                    campaigns={campaigns}
                    reminders={reminders}
                    onCreateReminder={handleCreateReminder}
                    onToggleReminder={handleToggleReminder}
                    onDeleteReminder={handleDeleteReminder}
                    onOpenCampaign={(id) => setSelectedCampaignId(id)}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          ) : null}
        </main>
      </div>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (<= 60px, 5 clean items) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-bar border-t pb-safe"
      >
        <div className="grid grid-cols-5 h-[60px] items-center">
          {MOBILE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    className="absolute top-0 w-8 h-[2px] rounded-full bg-white"
                  />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Autonomous AI Agent Morphing Modal */}
      <AiAssistantModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        onWorkspaceChanged={refreshAll}
        initialPrompt={aiInitialPrompt}
      />

      {/* Modals & Detail Sheets */}
      <CampaignDetailSheet
        campaign={selectedCampaign}
        brand={selectedCampaignBrand}
        deliverables={
          selectedCampaign
            ? deliverables.filter((d) => d.campaignId === selectedCampaign.id)
            : []
        }
        outreachMessages={
          selectedCampaign
            ? outreachMessages.filter((m) => m.campaignId === selectedCampaign.id)
            : []
        }
        reminders={
          selectedCampaign
            ? reminders.filter((r) => r.campaignId === selectedCampaign.id)
            : []
        }
        currencyPrefs={profile ? getUserCurrencyPreferences(profile) : undefined}
        exchangeRates={exchangeRates}
        onClose={() => setSelectedCampaignId(null)}
        onOpenAiDealCheck={handleOpenAiDealCheck}
        onUpdateCampaign={handleUpdateCampaign}
        onDeleteCampaign={handleDeleteCampaign}
        onCreateDeliverable={handleCreateDeliverable}
        onUpdateDeliverable={handleUpdateDeliverable}
        onDeleteDeliverable={handleDeleteDeliverable}
        onCreateOutreach={handleCreateOutreach}
        onUpdateOutreachReply={handleUpdateOutreachReply}
        onDeleteOutreach={handleDeleteOutreach}
        onCreateReminder={handleCreateReminder}
        onToggleReminder={handleToggleReminder}
        onDeleteReminder={handleDeleteReminder}
      />

      <BrandFormModal
        open={brandModalOpen}
        editingBrand={editingBrand}
        onClose={() => {
          setBrandModalOpen(false);
          setEditingBrand(null);
        }}
        onSubmit={handleSubmitBrand}
      />

      <CampaignFormModal
        open={campaignModalOpen}
        brands={brands}
        defaultBrandId={campaignDefaultBrandId}
        defaultCurrency={profile ? getUserCurrencyPreferences(profile).newDealCurrency : 'USD'}
        onClose={() => setCampaignModalOpen(false)}
        onOpenNewBrand={() => {
          setEditingBrand(null);
          setBrandModalOpen(true);
        }}
        onSubmit={handleCreateCampaign}
      />

      {profile && (
        <SettingsModal
          open={profileModalOpen}
          initialSection="currency"
          profile={profile}
          campaigns={campaigns}
          exchangeRates={exchangeRates}
          refreshingRates={refreshingRates}
          onRefreshRates={() => loadExchangeRates(true)}
          onClose={() => setProfileModalOpen(false)}
          onSaveProfile={handleSaveProfile}
          onSignOut={handleSignOut}
          onOpenLegalPage={openLegalPage}
        />
      )}

      {profile && profile.currencyOnboarded === false && (
        <CurrencyOnboardingModal
          open
          onConfirm={handleConfirmOnboardingCurrency}
        />
      )}

      {/* Subtle transient confirmation toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#111113]/95 border border-white/[0.16] backdrop-blur-md text-xs font-medium text-white shadow-xl pointer-events-none"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
