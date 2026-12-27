import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  FileAudio,
  FileText,
  Film,
  Inbox,
  Mail,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Workflow,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  authFetch,
  clearGmailAccessToken,
  connectGmailWithPopup,
  disconnectGmail,
  getGmailAccessToken,
  getGmailConnectionInfo,
} from '../lib/firebase.ts';
import {
  classifyAuthError,
  classifyServerOAuthPayload,
  type StructuredAuthError,
} from '../lib/auth-errors.ts';
import {
  PIPELINE_STAGES,
  type AiActionLog,
  type Automation,
  type AutomationRun,
  type Brand,
  type BusinessDocument,
  type Campaign,
  type CreatorProfile,
  type IntelligenceReport,
  type OutreachChannel,
  type SmartInboxEmailAnalysis,
} from '../types.ts';
import { formatMoney, formatShortDate, formatTimestamp } from '../lib/format.ts';
import {
  FALLBACK_RATE_SNAPSHOT,
  getCampaignReportingCents,
  getUserCurrencyPreferences,
} from '../lib/currency.ts';
import type { ExchangeRateSnapshot } from '../types.ts';
import { AiLoader, StaggerSection } from './MotionPrimitives.tsx';
import { CreatorXLogo } from './CreatorXLogo.tsx';

export type AiHubSubTab =
  | 'inbox'
  | 'extract'
  | 'deals'
  | 'content'
  | 'automations'
  | 'analytics';

interface AiHubViewProps {
  profile: CreatorProfile;
  brands: Brand[];
  campaigns: Campaign[];
  aiActionLogs: AiActionLog[];
  automations: Automation[];
  automationRuns: AutomationRun[];
  intelligenceReports: IntelligenceReport[];
  businessDocuments: BusinessDocument[];
  initialSubTab?: AiHubSubTab;
  initialCampaignId?: number | null;
  onRefreshWorkspace: () => Promise<void>;
  onRefreshAiState: () => Promise<void>;
  onOpenCampaign: (campaignId: number) => void;
  onShowToast: (message: string) => void;
  exchangeRates?: ExchangeRateSnapshot;
}

const SUB_TABS: Array<{ key: AiHubSubTab; label: string; icon: typeof Inbox }> = [
  { key: 'inbox', label: 'Smart Inbox', icon: Inbox },
  { key: 'extract', label: 'Extract', icon: Upload },
  { key: 'deals', label: 'Deals & Reply', icon: Scale },
  { key: 'content', label: 'Content Intel', icon: Film },
  { key: 'automations', label: 'Automations', icon: Workflow },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
];

const TRIGGER_LABELS: Record<Automation['triggerType'], string> = {
  stale_outreach: 'Stale outreach awaiting reply',
  upcoming_deadline: 'Deadlines due within 7 days',
  overdue_payment: 'Overdue invoiced payments',
  unscheduled_deliverables: 'Deliverables missing due dates',
};

const STAGE_BAR_COLORS = [
  '#64748B',
  '#71717A',
  '#A1A1AA',
  '#D4D4D8',
  '#E4E4E7',
  '#F4F4F5',
  '#FFFFFF',
];

function parseAmountFromRate(rateStr: string): number {
  if (!rateStr) return 0;
  const cleaned = rateStr.replace(/[, ]/g, '').match(/\d+(\.\d+)?/);
  if (!cleaned) return 0;
  const num = Number(cleaned[0]);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : '';
      if (!base64) {
        reject(new Error('Could not read file contents.'));
        return;
      }
      resolve({ base64, mimeType: file.type || 'application/octet-stream' });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

interface DealReportData {
  riskLevel: 'low' | 'moderate' | 'high';
  dealScore: number;
  verdict: string;
  missingTerms: string[];
  paymentNotes: string[];
  negotiationRecommendations: string[];
  suggestedCounterOffer: string;
}

interface CopilotDraft {
  subject: string;
  body: string;
  talkingPoints: string[];
}

interface ExtractResult {
  extracted: {
    brandName?: string;
    campaignTitle?: string;
    contactName?: string;
    contactEmail?: string;
    proposedAmount?: number;
    currency?: string;
    deliverables?: string[];
    deadline?: string;
    usageRights?: string;
    paymentTerms?: string;
    summary?: string;
    rawExtractedText?: string;
  };
  document: BusinessDocument;
  transcript?: string;
}

interface ContentIntelResult {
  hookAssessment: string;
  pacingNotes: string;
  captionCritique: string;
  improvedHooks: string[];
  ctaSuggestion: string;
  brandReadinessNotes: string[];
}

interface PredictiveReportData {
  headline: string;
  confidenceNote: string;
  projected30DayRange: string;
  trends: string[];
  risks: string[];
  opportunities: string[];
}

export function AiHubView({
  profile,
  brands,
  campaigns,
  aiActionLogs,
  automations,
  automationRuns,
  intelligenceReports,
  businessDocuments,
  initialSubTab = 'inbox',
  initialCampaignId = null,
  onRefreshWorkspace,
  onRefreshAiState,
  onOpenCampaign,
  onShowToast,
  exchangeRates = FALLBACK_RATE_SNAPSHOT,
}: AiHubViewProps) {
  const [subTab, setSubTab] = useState<AiHubSubTab>(initialSubTab);

  // Sync external navigation jumps (e.g., from CampaignDetailSheet or Dashboard)
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // --- Smart Inbox (Gmail OAuth) ---
  const initialGmailInfo = getGmailConnectionInfo();
  const [gmailConnected, setGmailConnected] = useState<boolean>(initialGmailInfo.connected);
  const [gmailEmail, setGmailEmail] = useState<string>(initialGmailInfo.email);
  const [disconnectingGmail, setDisconnectingGmail] = useState(false);
  const [confirmDisconnectGmail, setConfirmDisconnectGmail] = useState(false);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<StructuredAuthError | null>(null);
  const [inboxGoogleReason, setInboxGoogleReason] = useState<string | null>(null);
  const [inboxItems, setInboxItems] = useState<SmartInboxEmailAnalysis[]>([]);
  const [importedMsgIds, setImportedMsgIds] = useState<string[]>([]);
  const [inboxScanned, setInboxScanned] = useState(false);
  const [inboxHistory, setInboxHistory] = useState<
    Array<{
      id: number;
      title: string;
      connectedEmail: string;
      totalScanned: number;
      offerCount: number;
      relevantCount: number;
      scannedAt: string;
      analyzed: SmartInboxEmailAnalysis[];
    }>
  >([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const loadInboxHistory = async () => {
    try {
      const res = await authFetch('/api/ai/inbox-history');
      if (!res.ok) return;
      const data = (await res.json()) as {
        history?: Array<{
          id: number;
          title: string;
          connectedEmail: string;
          totalScanned: number;
          offerCount: number;
          relevantCount: number;
          scannedAt: string;
          analyzed: SmartInboxEmailAnalysis[];
        }>;
      };
      setInboxHistory(Array.isArray(data.history) ? data.history : []);
      setHistoryLoaded(true);
    } catch {
      // Non-blocking history fetch
    }
  };

  useEffect(() => {
    if (subTab === 'inbox' && !historyLoaded) {
      void loadInboxHistory();
    }
  }, [subTab, historyLoaded]);

  // --- Direct Email / .eml Analysis (works on any account without Gmail OAuth) ---
  const [manualEmailFrom, setManualEmailFrom] = useState('');
  const [manualEmailSubject, setManualEmailSubject] = useState('');
  const [manualEmailBody, setManualEmailBody] = useState('');
  const [manualAnalyzing, setManualAnalyzing] = useState(false);
  const manualFileRef = useRef<HTMLInputElement | null>(null);
  const manualEmailSectionRef = useRef<HTMLElement | null>(null);
  const manualEmailBodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [showGmailComingSoon, setShowGmailComingSoon] = useState(false);

  const scrollToManualEmailAnalyzer = () => {
    manualEmailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      manualEmailBodyRef.current?.focus();
    }, 320);
  };

  // --- Multimodal Extraction ---
  const [extractTitle, setExtractTitle] = useState('');
  const [extractText, setExtractText] = useState('');
  const [extractFile, setExtractFile] = useState<File | null>(null);
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractResult, setExtractResult] = useState<ExtractResult | null>(null);
  const [extractImported, setExtractImported] = useState(false);
  const extractInputRef = useRef<HTMLInputElement | null>(null);

  // --- Deals & Negotiation Copilot ---
  const [selectedDealCampId, setSelectedDealCampId] = useState<number>(
    initialCampaignId ?? campaigns[0]?.id ?? 0,
  );
  const [dealOfferText, setDealOfferText] = useState('');
  const [dealLoading, setDealLoading] = useState(false);
  const [dealError, setDealError] = useState<string | null>(null);
  const [dealResult, setDealResult] = useState<DealReportData | null>(null);

  const [copilotIntent, setCopilotIntent] = useState<
    'pitch' | 'follow_up' | 'counter_offer' | 'accept' | 'invoice_reminder'
  >('follow_up');
  const [copilotTone, setCopilotTone] = useState<'executive' | 'warm' | 'concise' | 'firm'>(
    'executive',
  );
  const [copilotNote, setCopilotNote] = useState('');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const [copilotDraft, setCopilotDraft] = useState<CopilotDraft | null>(null);
  const [copilotLogged, setCopilotLogged] = useState(false);

  useEffect(() => {
    if (initialCampaignId) {
      setSelectedDealCampId(initialCampaignId);
    } else if (!selectedDealCampId && campaigns[0]) {
      setSelectedDealCampId(campaigns[0].id);
    }
  }, [initialCampaignId, campaigns, selectedDealCampId]);

  // --- Content Intelligence ---
  const [contentTitle, setContentTitle] = useState('');
  const [contentHook, setContentHook] = useState('');
  const [contentCaption, setContentCaption] = useState('');
  const [contentMetrics, setContentMetrics] = useState('');
  const [contentFile, setContentFile] = useState<File | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [contentResult, setContentResult] = useState<ContentIntelResult | null>(null);
  const contentInputRef = useRef<HTMLInputElement | null>(null);

  // --- Automations ---
  const [autoName, setAutoName] = useState('');
  const [autoTrigger, setAutoTrigger] = useState<Automation['triggerType']>('stale_outreach');
  const [autoBusyId, setAutoBusyId] = useState<number | 'create' | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);

  // --- Predictive Analytics ---
  const [igFollowers, setIgFollowers] = useState('');
  const [igReach, setIgReach] = useState('');
  const [igEngagement, setIgEngagement] = useState('');
  const [igPostingGoal, setIgPostingGoal] = useState('');
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [analyticsReport, setAnalyticsReport] = useState<PredictiveReportData | null>(() => {
    const latest = intelligenceReports.find((r) => r.reportType === 'predictive_analytics');
    if (!latest) return null;
    try {
      return JSON.parse(latest.contentJson) as PredictiveReportData;
    } catch {
      return null;
    }
  });

  const brandById = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);
  const currencyPrefs = useMemo(() => getUserCurrencyPreferences(profile), [profile]);
  const currency = currencyPrefs.reportingCurrency;

  // Real Recharts data derived strictly from PostgreSQL campaigns (converted into reporting currency)
  const stageChartData = useMemo(() => {
    return PIPELINE_STAGES.map((stage, idx) => {
      const matched = campaigns.filter((c) => c.stage === stage.key);
      const value =
        matched.reduce(
          (sum, c) => sum + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates),
          0,
        ) / 100;
      return {
        stage: stage.shortLabel,
        value: Math.round(value),
        deals: matched.length,
        color: STAGE_BAR_COLORS[idx % STAGE_BAR_COLORS.length],
      };
    });
  }, [campaigns, currencyPrefs, exchangeRates.rates]);

  const paymentSummary = useMemo(() => {
    const paid = campaigns
      .filter((c) => c.paymentStatus === 'paid')
      .reduce((s, c) => s + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates), 0);
    const invoiced = campaigns
      .filter((c) => c.paymentStatus === 'invoiced' || c.paymentStatus === 'partial')
      .reduce((s, c) => s + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates), 0);
    const unpaid = campaigns
      .filter((c) => c.paymentStatus === 'unpaid')
      .reduce((s, c) => s + getCampaignReportingCents(c, currencyPrefs, exchangeRates.rates), 0);
    return { paid, invoiced, unpaid, total: paid + invoiced + unpaid };
  }, [campaigns, currencyPrefs, exchangeRates.rates]);

  // --- Handlers: Smart Inbox (server-side Gmail scan with transient header token) ---
  const scanGmailInbox = async (forceReconnect = false) => {
    setInboxLoading(true);
    setInboxError(null);
    setInboxGoogleReason(null);
    try {
      let token = forceReconnect ? null : getGmailAccessToken();
      if (!token) {
        const session = await connectGmailWithPopup();
        token = session.accessToken;
        setGmailConnected(true);
        setGmailEmail(session.email);
        setConfirmDisconnectGmail(false);
      }

      const scanRes = await authFetch('/api/ai/inbox-scan', {
        method: 'POST',
        headers: {
          'X-Gmail-Access-Token': token,
        },
      });

      const body = (await scanRes.json().catch(() => ({}))) as {
        connectedEmail?: string;
        totalScanned?: number;
        analyzed?: SmartInboxEmailAnalysis[];
        errorCode?: string;
        errorTitle?: string;
        error?: string;
        googleReason?: string;
      };

      if (!scanRes.ok) {
        if (scanRes.status === 401 || scanRes.status === 403) {
          clearGmailAccessToken();
          setGmailConnected(false);
          setGmailEmail('');
        }
        const structured = classifyServerOAuthPayload(
          body,
          'Could not scan Gmail inbox. Please try again.',
        );
        setInboxError(structured);
        if (body.googleReason) {
          setInboxGoogleReason(body.googleReason);
        }
        return;
      }

      if (body.connectedEmail) {
        setGmailEmail(body.connectedEmail);
      }
      setInboxItems(Array.isArray(body.analyzed) ? body.analyzed : []);
      setInboxScanned(true);
      await Promise.all([onRefreshAiState(), loadInboxHistory()]);
    } catch (err) {
      const classified = classifyAuthError(err, 'gmail');
      setInboxError(classified);
    } finally {
      setInboxLoading(false);
    }
  };

  const handleDisconnectGmail = async () => {
    setDisconnectingGmail(true);
    setInboxError(null);
    setInboxGoogleReason(null);
    try {
      await disconnectGmail();
      setGmailConnected(false);
      setGmailEmail('');
      setInboxItems([]);
      setInboxScanned(false);
      setConfirmDisconnectGmail(false);
      await onRefreshAiState();
      onShowToast('Gmail disconnected and session revoked');
    } finally {
      setDisconnectingGmail(false);
    }
  };

  const handleManualEmailFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setInboxError({
        code: 'gmail_api_error',
        title: 'File too large',
        message: 'Please choose a .eml or .txt email file under 1 MB.',
        recoverable: true,
        actionLabel: 'Choose another file',
      });
      e.target.value = '';
      return;
    }
    const raw = await file.text();
    const fromMatch = raw.match(/^From:\s*(.+)$/im);
    const subjectMatch = raw.match(/^Subject:\s*(.+)$/im);
    const splitIdx = raw.search(/\r?\n\r?\n/);
    const bodyText = splitIdx >= 0 ? raw.slice(splitIdx).trim() : raw.trim();
    if (fromMatch?.[1]) setManualEmailFrom(fromMatch[1].trim().slice(0, 240));
    if (subjectMatch?.[1]) setManualEmailSubject(subjectMatch[1].trim().slice(0, 300));
    setManualEmailBody(bodyText.slice(0, 2000));
    setInboxError(null);
    e.target.value = '';
  };

  const handleAnalyzeManualEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualEmailBody.trim()) {
      setInboxError({
        code: 'gmail_api_error',
        title: 'Email content required',
        message: 'Paste an email body or upload a .eml/.txt file to analyze it.',
        recoverable: true,
        actionLabel: 'Retry',
      });
      return;
    }
    setManualAnalyzing(true);
    setInboxError(null);
    setInboxGoogleReason(null);
    try {
      const res = await authFetch('/api/ai/inbox-analyze', {
        method: 'POST',
        body: JSON.stringify({
          messages: [
            {
              id: `manual-${Date.now()}`,
              from: manualEmailFrom.trim().slice(0, 240) || 'Brand Contact',
              subject: manualEmailSubject.trim().slice(0, 300) || '(Pasted email)',
              date: new Date().toISOString().slice(0, 10),
              snippet: manualEmailBody.trim().slice(0, 2000),
            },
          ],
        }),
      });
      if (!res.ok) {
        const msg = await readApiError(res, 'Could not analyze pasted email.');
        setInboxError({
          code: 'gmail_api_error',
          title: 'Email analysis failed',
          message: msg,
          recoverable: true,
          actionLabel: 'Retry',
        });
        return;
      }
      const data = (await res.json()) as { analyzed?: SmartInboxEmailAnalysis[] };
      const analyzed = Array.isArray(data.analyzed) ? data.analyzed : [];
      setInboxItems((prev) => [...analyzed, ...prev.filter((p) => !analyzed.some((a) => a.messageId === p.messageId))]);
      setInboxScanned(true);
      setManualEmailFrom('');
      setManualEmailSubject('');
      setManualEmailBody('');
      await onRefreshAiState();
      onShowToast('Email classified by Smart Inbox');
    } catch {
      setInboxError({
        code: 'network_error',
        title: 'Could not reach Creator_X server',
        message: 'Check your connection and try analyzing the email again.',
        recoverable: true,
        actionLabel: 'Retry',
      });
    } finally {
      setManualAnalyzing(false);
    }
  };

  const handleImportInboxOffer = async (item: SmartInboxEmailAnalysis) => {
    try {
      const res = await authFetch('/api/ai/agent/execute', {
        method: 'POST',
        body: JSON.stringify({
          type: 'create_campaign',
          payload: {
            brandName: item.brandName || item.from.split('<')[0].trim() || 'New Brand',
            title: item.subject.slice(0, 120) || 'Brand collaboration offer',
            stage: item.classification === 'negotiation' ? 'negotiating' : 'replied',
            priority: item.urgency,
            amount: parseAmountFromRate(item.proposedRate),
            deadline: /^\d{4}-\d{2}-\d{2}$/.test(item.deadline) ? item.deadline : null,
            briefSummary: `${item.summary}${item.deliverables ? `\nDeliverables: ${item.deliverables}` : ''}\nFrom: ${item.from}`,
          },
        }),
      });
      if (!res.ok) {
        const msg = await readApiError(res, 'Could not import email to pipeline.');
        setInboxError({
          code: 'gmail_api_error',
          title: 'Import failed',
          message: msg,
          recoverable: true,
          actionLabel: 'Retry',
        });
        return;
      }
      setImportedMsgIds((prev) => [...prev, item.messageId]);
      await Promise.all([onRefreshWorkspace(), onRefreshAiState()]);
      onShowToast('Imported into pipeline');
    } catch {
      setInboxError({
        code: 'gmail_api_error',
        title: 'Import failed',
        message: 'Could not import email to pipeline.',
        recoverable: true,
        actionLabel: 'Retry',
      });
    }
  };

  // --- Handlers: Multimodal Extraction ---
  const handleExtractSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!extractText.trim() && !extractFile) {
      setExtractError('Upload a screenshot, PDF, voice clip, or paste email/DM text.');
      return;
    }
    setExtractLoading(true);
    setExtractError(null);
    setExtractImported(false);
    try {
      let fileBase64: string | undefined;
      let mimeType: string | undefined;
      if (extractFile) {
        if (extractFile.size > 8 * 1024 * 1024) {
          setExtractError('Please keep files under 8 MB.');
          setExtractLoading(false);
          return;
        }
        const encoded = await fileToBase64(extractFile);
        fileBase64 = encoded.base64;
        mimeType = encoded.mimeType;
      }

      const res = await authFetch('/api/ai/multimodal-extract', {
        method: 'POST',
        body: JSON.stringify({
          title: extractTitle.trim() || extractFile?.name || 'Uploaded brief',
          text: extractText.trim() || undefined,
          fileBase64,
          mimeType,
        }),
      });
      if (!res.ok) {
        setExtractError(await readApiError(res, 'Extraction failed.'));
        return;
      }
      const data = (await res.json()) as ExtractResult;
      setExtractResult(data);
      await onRefreshAiState();
      onShowToast('Brief extracted & indexed');
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setExtractLoading(false);
    }
  };

  const handleImportExtracted = async () => {
    if (!extractResult) return;
    const ex = extractResult.extracted;
    try {
      const res = await authFetch('/api/ai/agent/execute', {
        method: 'POST',
        body: JSON.stringify({
          type: 'create_campaign',
          payload: {
            brandName: ex.brandName || 'New Brand',
            title: ex.campaignTitle || extractResult.document.title || 'Extracted collaboration',
            stage: 'replied',
            priority: 'medium',
            amount: Number(ex.proposedAmount) || 0,
            deadline: ex.deadline && /^\d{4}-\d{2}-\d{2}$/.test(ex.deadline) ? ex.deadline : null,
            usageRights: ex.usageRights || '',
            briefSummary: [
              ex.summary,
              ex.deliverables?.length ? `Deliverables: ${ex.deliverables.join(', ')}` : '',
              ex.paymentTerms ? `Payment: ${ex.paymentTerms}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
          },
        }),
      });
      if (!res.ok) {
        setExtractError(await readApiError(res, 'Could not add campaign to pipeline.'));
        return;
      }
      setExtractImported(true);
      await Promise.all([onRefreshWorkspace(), onRefreshAiState()]);
      onShowToast('Added extracted deal to pipeline');
    } catch {
      setExtractError('Could not add campaign to pipeline.');
    }
  };

  // --- Handlers: Deal Intelligence & Negotiation Copilot ---
  const handleAnalyzeDeal = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDealCampId && !dealOfferText.trim()) {
      setDealError('Select a campaign or paste offer text to analyze.');
      return;
    }
    setDealLoading(true);
    setDealError(null);
    try {
      const res = await authFetch('/api/ai/deal-intelligence', {
        method: 'POST',
        body: JSON.stringify({
          campaignId: selectedDealCampId > 0 ? selectedDealCampId : undefined,
          offerText: dealOfferText.trim() || undefined,
        }),
      });
      if (!res.ok) {
        setDealError(await readApiError(res, 'Deal check failed.'));
        return;
      }
      const { data } = (await res.json()) as { data: DealReportData };
      setDealResult(data);
      await onRefreshAiState();
    } catch {
      setDealError('Could not analyze deal right now.');
    } finally {
      setDealLoading(false);
    }
  };

  const handleDraftReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDealCampId) {
      setCopilotError('Create or select a campaign first.');
      return;
    }
    setCopilotLoading(true);
    setCopilotError(null);
    setCopilotLogged(false);
    try {
      const res = await authFetch('/api/ai/negotiation-copilot', {
        method: 'POST',
        body: JSON.stringify({
          campaignId: selectedDealCampId,
          intent: copilotIntent,
          tone: copilotTone,
          customNote: copilotNote.trim(),
        }),
      });
      if (!res.ok) {
        setCopilotError(await readApiError(res, 'Could not draft reply.'));
        return;
      }
      const { draft } = (await res.json()) as { draft: CopilotDraft };
      setCopilotDraft(draft);
      await onRefreshAiState();
    } catch {
      setCopilotError('Could not draft reply.');
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleLogDraftToCampaign = async () => {
    if (!copilotDraft || !selectedDealCampId) return;
    try {
      const channel: OutreachChannel = 'Email';
      const res = await authFetch('/api/outreach', {
        method: 'POST',
        body: JSON.stringify({
          campaignId: selectedDealCampId,
          direction: 'outbound',
          channel,
          subject: copilotDraft.subject,
          body: copilotDraft.body,
          replyStatus: 'awaiting',
          followUpDate: null,
        }),
      });
      if (!res.ok) {
        setCopilotError(await readApiError(res, 'Could not save draft to campaign outreach.'));
        return;
      }
      setCopilotLogged(true);
      await onRefreshWorkspace();
      onShowToast('Saved to campaign outreach');
    } catch {
      setCopilotError('Could not save draft to campaign outreach.');
    }
  };

  // --- Handlers: Content Intelligence ---
  const handleContentReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!contentHook.trim() && !contentCaption.trim() && !contentFile) {
      setContentError('Add an opening hook, caption, screenshot, or short clip.');
      return;
    }
    setContentLoading(true);
    setContentError(null);
    try {
      let fileBase64: string | undefined;
      let mimeType: string | undefined;
      if (contentFile) {
        if (contentFile.size > 8 * 1024 * 1024) {
          setContentError('Please keep media files under 8 MB.');
          setContentLoading(false);
          return;
        }
        const encoded = await fileToBase64(contentFile);
        fileBase64 = encoded.base64;
        mimeType = encoded.mimeType;
      }
      const res = await authFetch('/api/ai/content-intelligence', {
        method: 'POST',
        body: JSON.stringify({
          title: contentTitle.trim() || 'Reel draft',
          hook: contentHook.trim(),
          caption: contentCaption.trim(),
          metricsNote: contentMetrics.trim(),
          fileBase64,
          mimeType,
        }),
      });
      if (!res.ok) {
        setContentError(await readApiError(res, 'Content review failed.'));
        return;
      }
      const { analysis } = (await res.json()) as { analysis: ContentIntelResult };
      setContentResult(analysis);
      await onRefreshAiState();
    } catch (err) {
      setContentError(err instanceof Error ? err.message : 'Content review failed.');
    } finally {
      setContentLoading(false);
    }
  };

  // --- Handlers: Automations ---
  const handleCreateAutomation = async (e: FormEvent) => {
    e.preventDefault();
    if (!autoName.trim()) return;
    setAutoBusyId('create');
    setAutoError(null);
    try {
      const res = await authFetch('/api/ai/automations', {
        method: 'POST',
        body: JSON.stringify({
          name: autoName.trim(),
          triggerType: autoTrigger,
          enabled: true,
        }),
      });
      if (!res.ok) {
        setAutoError(await readApiError(res, 'Could not create automation.'));
        return;
      }
      setAutoName('');
      await onRefreshAiState();
      onShowToast('Automation created');
    } finally {
      setAutoBusyId(null);
    }
  };

  const handleToggleAutomation = async (rule: Automation) => {
    setAutoBusyId(rule.id);
    setAutoError(null);
    try {
      const res = await authFetch(`/api/ai/automations/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      if (!res.ok) {
        setAutoError(await readApiError(res, 'Could not update automation.'));
        return;
      }
      await onRefreshAiState();
    } finally {
      setAutoBusyId(null);
    }
  };

  const handleRunAutomation = async (rule: Automation) => {
    setAutoBusyId(rule.id);
    setAutoError(null);
    try {
      const res = await authFetch(`/api/ai/automations/${rule.id}/run`, {
        method: 'POST',
      });
      if (!res.ok) {
        setAutoError(await readApiError(res, 'Could not run automation.'));
        return;
      }
      const { run } = (await res.json()) as { run: AutomationRun };
      await Promise.all([onRefreshWorkspace(), onRefreshAiState()]);
      onShowToast(run.summary);
    } finally {
      setAutoBusyId(null);
    }
  };

  const handleDeleteAutomation = async (rule: Automation) => {
    setAutoBusyId(rule.id);
    setAutoError(null);
    try {
      const res = await authFetch(`/api/ai/automations/${rule.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setAutoError(await readApiError(res, 'Could not delete automation.'));
        return;
      }
      await onRefreshAiState();
      onShowToast('Automation removed');
    } finally {
      setAutoBusyId(null);
    }
  };

  // --- Handlers: Predictive Analytics ---
  const handleRunPredictive = async (e: FormEvent) => {
    e.preventDefault();
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const payload: Record<string, number> = {};
      if (igFollowers.trim()) payload['followers'] = Number(igFollowers);
      if (igReach.trim()) payload['avgReach'] = Number(igReach);
      if (igEngagement.trim()) payload['avgEngagementRate'] = Number(igEngagement);
      if (igPostingGoal.trim()) payload['monthlyPostingGoal'] = Number(igPostingGoal);

      const res = await authFetch('/api/ai/predictive-analytics', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        setAnalyticsError(await readApiError(res, 'Could not generate forecast.'));
        return;
      }
      const { data } = (await res.json()) as { data: PredictiveReportData };
      setAnalyticsReport(data);
      await onRefreshAiState();
      onShowToast('Forecast updated');
    } catch {
      setAnalyticsError('Could not generate forecast.');
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const copyText = (text: string, label = 'Copied to clipboard') => {
    navigator.clipboard?.writeText(text).then(
      () => onShowToast(label),
      () => onShowToast('Copy unavailable'),
    );
  };

  return (
    <div className="space-y-6">
      <StaggerSection>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CreatorXLogo variant="symbol" className="h-3.5 w-auto opacity-90" alt="" />
              <p className="text-xs font-medium text-zinc-300 tracking-[0.12em] uppercase">
                Creator_X Intelligence
              </p>
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              AI Command Suite
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Scan Gmail offers, extract briefs, audit deals, automate reminders, and forecast revenue from your live data.
            </p>
          </div>
        </div>
      </StaggerSection>

      {/* Animated Sub-Tab Bar */}
      <div
        role="tablist"
        aria-label="AI Command Suite tools"
        className="flex items-center gap-1.5 p-1.5 rounded-2xl glass-panel overflow-x-auto no-scrollbar"
      >
        {SUB_TABS.map((item) => {
          const Icon = item.icon;
          const active = subTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(item.key)}
              className={`relative min-h-[40px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
                active ? 'text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="ai-hub-subtab"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-white shadow-[0_6px_18px_-8px_rgba(255,255,255,0.45)]"
                />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={subTab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* 1. SMART INBOX */}
          {subTab === 'inbox' && (
            <div className="space-y-5">
              <section className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-white/[0.1] border border-white/[0.18] flex items-center justify-center text-zinc-200 shrink-0">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Smart Inbox Intelligence
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1 max-w-xl leading-relaxed">
                      Connects read-only to your Gmail account to detect brand offers, negotiations, payment updates, and unanswered threads. Your Gmail access token stays in memory only.
                    </p>
                    <p className="text-[11px] font-mono text-zinc-300 mt-2">
                      {gmailConnected
                        ? `Connected${gmailEmail ? ` · ${gmailEmail}` : ''} · Read-only session`
                        : 'Direct Gmail sync · Coming soon'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {gmailConnected && !confirmDisconnectGmail && (
                    <>
                      <button
                        type="button"
                        disabled={inboxLoading || disconnectingGmail}
                        onClick={() => void scanGmailInbox(true)}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-xs font-medium text-zinc-200 hover:bg-white/[0.1] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        Reconnect
                      </button>
                      <button
                        type="button"
                        disabled={inboxLoading || disconnectingGmail}
                        onClick={() => setConfirmDisconnectGmail(true)}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.12] text-xs font-medium text-zinc-300 hover:text-white hover:border-white/30 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        Disconnect
                      </button>
                    </>
                  )}
                  {confirmDisconnectGmail && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={disconnectingGmail}
                        onClick={() => void handleDisconnectGmail()}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {disconnectingGmail ? 'Disconnecting...' : 'Confirm Disconnect'}
                      </button>
                      <button
                        type="button"
                        disabled={disconnectingGmail}
                        onClick={() => setConfirmDisconnectGmail(false)}
                        className="min-h-[42px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setInboxError(null);
                      setInboxGoogleReason(null);
                      setShowGmailComingSoon(true);
                    }}
                    className="min-h-[42px] px-4 rounded-xl btn-primary-aurora text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Connect Gmail & Scan</span>
                  </button>
                </div>
              </section>

              <AnimatePresence>
                {showGmailComingSoon && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    role="status"
                    className="glass-panel rounded-2xl p-4 sm:p-5 border-white/[0.2] flex flex-col items-center text-center gap-2.5"
                  >
                    <p className="text-sm font-semibold text-white">
                      This feature is coming soon
                    </p>
                    <p className="text-xs text-zinc-400 max-w-md leading-relaxed">
                      Direct Gmail auto-connect is coming soon. Meanwhile, use <span className="text-zinc-200 font-medium">Analyze Any Brand Email</span> below right now.
                    </p>
                    <button
                      type="button"
                      onClick={scrollToManualEmailAnalyzer}
                      aria-label="Go to Analyze Any Brand Email"
                      className="mt-0.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/[0.16] text-[11px] font-medium text-white hover:bg-white/[0.16] transition-colors cursor-pointer"
                    >
                      <span>Analyze Any Brand Email</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {inboxLoading && <AiLoader label="Reading Gmail headers and classifying brand inquiries..." />}
              {inboxError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-white/[0.06] border border-white/[0.2] p-4 sm:p-5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-white font-semibold text-sm">
                      <AlertTriangle className="w-4 h-4 text-zinc-200 shrink-0" />
                      <span>{inboxError.title}</span>
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-white/[0.08] border border-white/[0.15] text-zinc-300">
                      {inboxError.code}
                      {inboxGoogleReason ? ` · ${inboxGoogleReason}` : ''}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {inboxError.message}
                  </p>
                  {inboxError.ownerActionRequired && (
                    <p className="text-[11px] text-zinc-400 pt-1 border-t border-white/[0.08] leading-relaxed">
                      Project: <span className="font-mono text-zinc-300">spiritual-tranquility-qlhpf</span> · Auth domain: <span className="font-mono text-zinc-300">spiritual-tranquility-qlhpf.firebaseapp.com</span> · Public access requires moving the OAuth consent screen from <span className="text-zinc-200">Testing</span> to <span className="text-zinc-200">In production</span> in Google Cloud Console.
                    </p>
                  )}
                </div>
              )}

              {!inboxLoading && inboxScanned && inboxItems.length === 0 && (
                <div className="glass-panel rounded-2xl p-8 text-center text-sm text-zinc-400">
                  No recent Gmail messages were found in your inbox.
                </div>
              )}

              {!inboxLoading && inboxItems.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {inboxItems.map((item) => {
                    const imported = importedMsgIds.includes(item.messageId);
                    const isRelevant = item.classification !== 'other';
                    return (
                      <div
                        key={item.messageId}
                        className={`glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                          isRelevant ? 'border-white/[0.18]' : ''
                        }`}
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-mono uppercase tracking-wider text-zinc-200">
                              {item.classification.replace('_', ' ')}
                              {item.urgency === 'high' ? ' · High urgency' : ''}
                            </span>
                            {item.proposedRate && (
                              <span className="text-xs font-mono tabular-nums text-zinc-200 shrink-0">
                                {item.proposedRate}
                              </span>
                            )}
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-white line-clamp-1">
                              {item.subject}
                            </h3>
                            <p className="text-xs text-zinc-500 truncate mt-0.5">
                              {item.from}
                            </p>
                          </div>
                          <p className="text-xs text-zinc-300 leading-relaxed">
                            {item.summary}
                          </p>
                          {(item.brandName || item.deliverables || item.deadline) && (
                            <div className="pt-2 border-t border-white/[0.06] flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-400 font-mono">
                              {item.brandName && <span>Brand: {item.brandName}</span>}
                              {item.deadline && <span>Due: {item.deadline}</span>}
                              {item.deliverables && <span className="line-clamp-1">Scope: {item.deliverables}</span>}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                          <span className="text-[11px] text-zinc-500">
                            {item.needsReply ? 'Reply recommended' : 'FYI / Reviewed'}
                          </span>
                          {imported ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-white">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Imported
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleImportInboxOffer(item)}
                              className="min-h-[36px] px-3 rounded-lg bg-white/[0.1] border border-white/[0.18] text-xs font-medium text-white hover:bg-white/[0.16] transition-colors cursor-pointer"
                            >
                              Import to Pipeline
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Direct Email / .eml Analysis (Zero OAuth required — works for every public account immediately) */}
              <section
                id="analyze-any-brand-email"
                ref={manualEmailSectionRef}
                className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-24"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Analyze Any Brand Email (No Gmail Login Needed)
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      Works on every Creator_X account right now — paste a brand inquiry email or upload a <span className="font-mono text-zinc-300">.eml</span> / <span className="font-mono text-zinc-300">.txt</span> file for instant AI classification and pipeline import.
                    </p>
                  </div>
                  <div className="shrink-0">
                    <input
                      ref={manualFileRef}
                      type="file"
                      accept=".eml,.txt,message/rfc822,text/plain"
                      onChange={(e) => void handleManualEmailFile(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => manualFileRef.current?.click()}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs font-medium text-zinc-200 hover:bg-white/[0.12] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload .eml / .txt</span>
                    </button>
                  </div>
                </div>

                <form onSubmit={(e) => void handleAnalyzeManualEmail(e)} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={manualEmailFrom}
                      onChange={(e) => setManualEmailFrom(e.target.value)}
                      placeholder="Sender (e.g. partnerships@brand.com)"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/60 border border-white/[0.12] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                    />
                    <input
                      type="text"
                      value={manualEmailSubject}
                      onChange={(e) => setManualEmailSubject(e.target.value)}
                      placeholder="Subject (e.g. Q2 Paid Reel Partnership)"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/60 border border-white/[0.12] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                    />
                  </div>
                  <textarea
                    ref={manualEmailBodyRef}
                    value={manualEmailBody}
                    onChange={(e) => setManualEmailBody(e.target.value)}
                    rows={3}
                    placeholder="Paste the brand email, offer rate, deliverables, or negotiation thread here..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/[0.12] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35 resize-y"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">
                      Zero OAuth popup · Uses real Gemini classification
                    </span>
                    <button
                      type="submit"
                      disabled={manualAnalyzing || !manualEmailBody.trim()}
                      className="min-h-[40px] px-4 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors disabled:opacity-45 cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{manualAnalyzing ? 'Analyzing...' : 'Analyze Email'}</span>
                    </button>
                  </div>
                </form>
              </section>

              {!inboxScanned && !inboxLoading && (
                <div className="glass-panel rounded-2xl p-6 text-center space-y-2">
                  <ShieldCheck className="w-6 h-6 text-zinc-200 mx-auto" />
                  <p className="text-sm font-medium text-white">
                    Zero mock emails — real email classification
                  </p>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    Connect Gmail above once OAuth is published, or paste any brand email above right now to extract rates, deliverables, and deadlines.
                  </p>
                </div>
              )}

              {inboxHistory.length > 0 && (
                <section className="glass-panel rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
                      Your Recent Scans (Private)
                    </h3>
                    <span className="text-[11px] font-mono text-zinc-500">
                      {inboxHistory.length} saved
                    </span>
                  </div>
                  <div className="divide-y divide-white/[0.06]">
                    {inboxHistory.map((scan) => (
                      <div
                        key={scan.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-zinc-200 font-medium truncate">
                            {scan.connectedEmail || 'Gmail Inbox'} · {scan.totalScanned} scanned
                          </p>
                          <p className="text-[11px] text-zinc-500 font-mono">
                            {formatTimestamp(scan.scannedAt)} · {scan.offerCount} offers · {scan.relevantCount} relevant
                          </p>
                        </div>
                        {scan.analyzed.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setInboxItems(scan.analyzed);
                              setInboxScanned(true);
                              setInboxError(null);
                            }}
                            className="shrink-0 min-h-[32px] px-3 rounded-lg bg-white/[0.06] border border-white/[0.12] text-[11px] text-zinc-200 hover:bg-white/[0.12] transition-colors cursor-pointer"
                          >
                            Load
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* 2. MULTIMODAL EXTRACT */}
          {subTab === 'extract' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <form
                onSubmit={handleExtractSubmit}
                className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Multimodal Brief &amp; Offer Extractor
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Upload a DM screenshot, PDF contract/brief, or voice note, or paste email copy to index it into your Business Brain and extract structured deal terms.
                  </p>
                </div>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">Document title</span>
                  <input
                    type="text"
                    value={extractTitle}
                    onChange={(e) => setExtractTitle(e.target.value)}
                    placeholder="e.g., Summer SPF Reel Brief"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
                  />
                </label>

                <div>
                  <span className="text-xs text-zinc-400 block mb-1.5">
                    Screenshot, PDF, or audio clip (optional, max 8 MB)
                  </span>
                  <input
                    ref={extractInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf,audio/*"
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      setExtractFile(e.target.files?.[0] ?? null)
                    }
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => extractInputRef.current?.click()}
                    className="w-full min-h-[72px] rounded-xl border border-dashed border-white/[0.18] bg-white/[0.05] hover:bg-white/[0.09] transition-colors px-4 py-3 flex items-center justify-center gap-3 text-xs text-zinc-300 cursor-pointer"
                  >
                    {extractFile ? (
                      <>
                        {extractFile.type.startsWith('audio/') ? (
                          <FileAudio className="w-5 h-5 text-zinc-300" />
                        ) : (
                          <FileText className="w-5 h-5 text-zinc-200" />
                        )}
                        <span className="truncate font-medium text-white">
                          {extractFile.name}
                        </span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 text-zinc-200" />
                        <span>Choose PNG, JPG, WebP, PDF, or voice note</span>
                      </>
                    )}
                  </button>
                </div>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">
                    Or paste DM / email / call notes
                  </span>
                  <textarea
                    rows={5}
                    value={extractText}
                    onChange={(e) => setExtractText(e.target.value)}
                    placeholder="Paste the brand's outreach message, agreed deliverables, rate, and usage terms..."
                    className="w-full p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 resize-none"
                  />
                </label>

                {extractError && (
                  <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5">
                    {extractError}
                  </p>
                )}

                {extractLoading && <AiLoader label="Extracting terms and embedding into Business Brain..." />}

                <button
                  type="submit"
                  disabled={extractLoading}
                  className="w-full min-h-[46px] rounded-xl btn-primary-aurora text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {extractLoading ? 'Extracting...' : 'Extract & Index Brief'}
                </button>

                {extractResult && (
                  <div className="rounded-2xl bg-[#0C111C] border border-white/[0.18] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-mono uppercase text-zinc-200">
                          Indexed into Business Brain
                        </p>
                        <h3 className="text-base font-semibold text-white mt-0.5">
                          {extractResult.extracted.campaignTitle || extractResult.document.title}
                        </h3>
                      </div>
                      {extractImported ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-white">
                          <CheckCircle2 className="w-4 h-4" /> Added
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleImportExtracted()}
                          className="min-h-[36px] px-3 rounded-lg btn-primary-aurora text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          Add to Pipeline
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {extractResult.extracted.summary}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 text-xs pt-2 border-t border-white/[0.06]">
                      <div>
                        <span className="text-zinc-500 block">Brand</span>
                        <span className="text-zinc-200">{extractResult.extracted.brandName || '—'}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Proposed rate</span>
                        <span className="text-zinc-200 font-mono tabular-nums">
                          {extractResult.extracted.proposedAmount
                            ? `${extractResult.extracted.currency || currency} ${extractResult.extracted.proposedAmount}`
                            : 'Not specified'}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Deadline</span>
                        <span className="text-zinc-200 font-mono">{extractResult.extracted.deadline || '—'}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Usage rights</span>
                        <span className="text-zinc-200">{extractResult.extracted.usageRights || '—'}</span>
                      </div>
                    </div>
                    {extractResult.transcript && (
                      <div className="pt-2 border-t border-white/[0.06]">
                        <p className="text-[11px] font-medium text-zinc-300 mb-1">Transcript</p>
                        <p className="text-xs text-zinc-400 whitespace-pre-wrap max-h-32 overflow-y-auto">
                          {extractResult.transcript}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </form>

              <section className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">
                    Business Brain Library
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-zinc-400">
                    {businessDocuments.length}
                  </span>
                </div>
                {businessDocuments.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">
                    Extracted briefs, contracts, and voice notes will appear here for AI agent retrieval.
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {businessDocuments.slice(0, 8).map((doc) => (
                      <div key={doc.id} className="py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-white truncate">
                            {doc.title}
                          </p>
                          <span className="text-[10px] font-mono uppercase text-zinc-200 shrink-0">
                            {doc.sourceType.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 line-clamp-2">
                          {doc.extractedText}
                        </p>
                        <p className="text-[10px] text-zinc-500 font-mono">
                          {formatTimestamp(doc.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 3. DEALS & NEGOTIATION COPILOT */}
          {subTab === 'deals' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Deal Intelligence */}
              <form
                onSubmit={handleAnalyzeDeal}
                className="lg:col-span-6 glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-white">
                    AI Deal Intelligence
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Spots missing clauses, usage-rights gaps, payment risks, and counter-offer leverage.
                  </p>
                </div>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">Select campaign</span>
                  <select
                    value={selectedDealCampId}
                    onChange={(e) => setSelectedDealCampId(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/50"
                  >
                    <option value={0} className="bg-[#0B0D12]">
                      Paste custom offer only
                    </option>
                    {campaigns.map((c) => {
                      const brand = brandById.get(c.brandId);
                      return (
                        <option key={c.id} value={c.id} className="bg-[#0B0D12]">
                          {brand?.name ?? 'Brand'} — {c.title} ({formatMoney(c.amountCents, c.currency)})
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">
                    Additional offer text or contract terms (optional)
                  </span>
                  <textarea
                    rows={3}
                    value={dealOfferText}
                    onChange={(e) => setDealOfferText(e.target.value)}
                    placeholder="Paste usage terms, exclusivity, revision count, or Net-60 payment clauses..."
                    className="w-full p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 resize-none"
                  />
                </label>

                {dealError && (
                  <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5">
                    {dealError}
                  </p>
                )}
                {dealLoading && <AiLoader label="Auditing deal structure and usage terms..." />}

                <button
                  type="submit"
                  disabled={dealLoading}
                  className="w-full min-h-[44px] rounded-xl btn-primary-aurora text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {dealLoading ? 'Analyzing...' : 'Analyze Deal'}
                </button>

                {dealResult && (
                  <div className="rounded-2xl bg-[#0B0F1A] border border-white/[0.09] p-4 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-zinc-400">Deal score</p>
                        <p className="text-2xl font-semibold font-mono tabular-nums text-white">
                          {Math.round(dealResult.dealScore)}/100
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono uppercase font-semibold ${
                          dealResult.riskLevel === 'high'
                            ? 'text-rose-400'
                            : dealResult.riskLevel === 'moderate'
                              ? 'text-zinc-300'
                              : 'text-white'
                        }`}
                      >
                        {dealResult.riskLevel} risk
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, Math.max(0, dealResult.dealScore))}%` }}
                        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                        className="h-full bg-white"
                      />
                    </div>
                    <p className="text-xs text-zinc-200 leading-relaxed">{dealResult.verdict}</p>

                    {dealResult.missingTerms.length > 0 && (
                      <div>
                        <p className="text-[11px] font-medium text-zinc-300 mb-1">Missing terms</p>
                        <ul className="space-y-1 text-xs text-zinc-300 list-disc pl-4">
                          {dealResult.missingTerms.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {dealResult.paymentNotes.length > 0 && (
                      <div>
                        <p className="text-[11px] font-medium text-zinc-200 mb-1">Payment checks</p>
                        <ul className="space-y-1 text-xs text-zinc-300 list-disc pl-4">
                          {dealResult.paymentNotes.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {dealResult.negotiationRecommendations.length > 0 && (
                      <div>
                        <p className="text-[11px] font-medium text-zinc-300 mb-1">Negotiation levers</p>
                        <ul className="space-y-1 text-xs text-zinc-300 list-disc pl-4">
                          {dealResult.negotiationRecommendations.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {dealResult.suggestedCounterOffer && (
                      <div className="pt-2 border-t border-white/[0.07]">
                        <p className="text-[11px] font-medium text-zinc-200 mb-1">Suggested counter-offer</p>
                        <p className="text-xs text-zinc-200 leading-relaxed">{dealResult.suggestedCounterOffer}</p>
                      </div>
                    )}
                  </div>
                )}
              </form>

              {/* Negotiation Copilot */}
              <form
                onSubmit={handleDraftReply}
                className="lg:col-span-6 glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-white">
                    AI Negotiation Copilot
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Generates tailored replies using the selected brand contact, rate, deliverables, and thread history.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs text-zinc-400 block mb-1.5">Intent</span>
                    <select
                      value={copilotIntent}
                      onChange={(e) => setCopilotIntent(e.target.value as typeof copilotIntent)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs text-white"
                    >
                      <option value="pitch" className="bg-[#0B0D12]">Pitch</option>
                      <option value="follow_up" className="bg-[#0B0D12]">Follow-up</option>
                      <option value="counter_offer" className="bg-[#0B0D12]">Counter-offer</option>
                      <option value="accept" className="bg-[#0B0D12]">Accept terms</option>
                      <option value="invoice_reminder" className="bg-[#0B0D12]">Invoice reminder</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs text-zinc-400 block mb-1.5">Tone</span>
                    <select
                      value={copilotTone}
                      onChange={(e) => setCopilotTone(e.target.value as typeof copilotTone)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs text-white"
                    >
                      <option value="executive" className="bg-[#0B0D12]">Executive</option>
                      <option value="warm" className="bg-[#0B0D12]">Warm</option>
                      <option value="concise" className="bg-[#0B0D12]">Concise</option>
                      <option value="firm" className="bg-[#0B0D12]">Firm</option>
                    </select>
                  </label>
                </div>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">
                    Specific instructions (optional)
                  </span>
                  <textarea
                    rows={3}
                    value={copilotNote}
                    onChange={(e) => setCopilotNote(e.target.value)}
                    placeholder="e.g., Ask for +25% fee for 60-day paid social whitelisting..."
                    className="w-full p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 resize-none"
                  />
                </label>

                {copilotError && (
                  <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5">
                    {copilotError}
                  </p>
                )}
                {copilotLoading && <AiLoader label="Drafting response with campaign context..." />}

                <button
                  type="submit"
                  disabled={copilotLoading || !selectedDealCampId}
                  className="w-full min-h-[44px] rounded-xl bg-white/[0.07] border border-white/[0.18] text-sm font-semibold text-white hover:bg-white/[0.12] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {copilotLoading ? 'Drafting...' : 'Draft Reply'}
                </button>

                {copilotDraft && (
                  <div className="rounded-2xl bg-[#101012] border border-white/[0.16] p-4 space-y-3">
                    <div>
                      <p className="text-[11px] text-zinc-500">Subject</p>
                      <p className="text-sm font-medium text-white">{copilotDraft.subject}</p>
                    </div>
                    <p className="text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed border-t border-white/[0.06] pt-3">
                      {copilotDraft.body}
                    </p>
                    {copilotDraft.talkingPoints.length > 0 && (
                      <div className="border-t border-white/[0.06] pt-2.5">
                        <p className="text-[11px] text-zinc-300 mb-1">Key points covered</p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-zinc-400">
                          {copilotDraft.talkingPoints.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `Subject: ${copilotDraft.subject}\n\n${copilotDraft.body}`,
                            'Draft copied',
                          )
                        }
                        className="min-h-[38px] px-3.5 rounded-lg bg-white/[0.06] border border-white/[0.1] text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 hover:bg-white/[0.12] cursor-pointer"
                      >
                        <Clipboard className="w-3.5 h-3.5" />
                        Copy Draft
                      </button>
                      {copilotLogged ? (
                        <span className="inline-flex items-center gap-1 text-xs text-white">
                          <Check className="w-3.5 h-3.5" /> Logged to outreach
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleLogDraftToCampaign()}
                          className="min-h-[38px] px-3.5 rounded-lg btn-primary-aurora text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Log to Campaign Outreach
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </form>
            </div>
          )}

          {/* 4. CONTENT INTELLIGENCE */}
          {subTab === 'content' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <form
                onSubmit={handleContentReview}
                className="lg:col-span-6 glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-white">
                    AI Content Intelligence
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Review an Instagram Reel opening hook, caption, frame screenshot, or short clip before sending to a brand for approval.
                  </p>
                </div>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">Draft title</span>
                  <input
                    type="text"
                    value={contentTitle}
                    onChange={(e) => setContentTitle(e.target.value)}
                    placeholder="e.g., Morning Routine Sponsored Reel"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">Opening hook (first 3 seconds)</span>
                  <input
                    type="text"
                    value={contentHook}
                    onChange={(e) => setContentHook(e.target.value)}
                    placeholder="e.g., Stop buying thick SPF until you try this..."
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">Caption draft</span>
                  <textarea
                    rows={4}
                    value={contentCaption}
                    onChange={(e) => setContentCaption(e.target.value)}
                    placeholder="Paste your caption draft and disclosure tags..."
                    className="w-full p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50 resize-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">
                    Frame image or short video clip (optional, max 8 MB)
                  </span>
                  <input
                    ref={contentInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      setContentFile(e.target.files?.[0] ?? null)
                    }
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => contentInputRef.current?.click()}
                    className="w-full min-h-[52px] rounded-xl border border-dashed border-white/[0.18] bg-white/[0.05] hover:bg-white/[0.05] px-4 text-xs text-zinc-300 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Film className="w-4 h-4 text-zinc-300" />
                    <span className="truncate">
                      {contentFile ? contentFile.name : 'Attach Reel thumbnail or short clip'}
                    </span>
                  </button>
                </label>

                <label className="block">
                  <span className="text-xs text-zinc-400 block mb-1.5">
                    Your recent Reel metrics note (optional)
                  </span>
                  <input
                    type="text"
                    value={contentMetrics}
                    onChange={(e) => setContentMetrics(e.target.value)}
                    placeholder="e.g., Avg 3s hold 62%, 18k views, 4.1% save rate"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
                  />
                </label>

                {contentError && (
                  <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5">
                    {contentError}
                  </p>
                )}
                {contentLoading && <AiLoader label="Reviewing hook strength, pacing, and caption CTA..." />}

                <button
                  type="submit"
                  disabled={contentLoading}
                  className="w-full min-h-[46px] rounded-xl btn-primary-aurora text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {contentLoading ? 'Reviewing...' : 'Run Content Review'}
                </button>
              </form>

              <section className="lg:col-span-6 glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold text-white">Critique &amp; Rewrites</h2>
                {!contentResult ? (
                  <p className="text-xs text-zinc-500 py-10 text-center">
                    Submit a hook, caption, or clip to receive pacing notes, stronger hook rewrites, and brand-readiness checks.
                  </p>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div>
                      <p className="font-medium text-zinc-200 mb-1">Opening hook</p>
                      <p className="text-zinc-200 leading-relaxed">{contentResult.hookAssessment}</p>
                    </div>
                    <div>
                      <p className="font-medium text-zinc-300 mb-1">Pacing &amp; transitions</p>
                      <p className="text-zinc-200 leading-relaxed">{contentResult.pacingNotes}</p>
                    </div>
                    <div>
                      <p className="font-medium text-zinc-300 mb-1">Caption critique</p>
                      <p className="text-zinc-200 leading-relaxed">{contentResult.captionCritique}</p>
                    </div>
                    <div>
                      <p className="font-medium text-zinc-200 mb-1.5">Stronger hook rewrites</p>
                      <div className="space-y-2">
                        {contentResult.improvedHooks.map((h, i) => (
                          <div
                            key={i}
                            className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3 flex items-start justify-between gap-2"
                          >
                            <p className="text-zinc-100 leading-relaxed">{h}</p>
                            <button
                              type="button"
                              onClick={() => copyText(h, 'Hook copied')}
                              aria-label="Copy hook"
                              className="p-1.5 text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                            >
                              <Clipboard className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="font-medium text-white mb-1">CTA suggestion</p>
                      <p className="text-zinc-200 leading-relaxed">{contentResult.ctaSuggestion}</p>
                    </div>
                    {contentResult.brandReadinessNotes.length > 0 && (
                      <div>
                        <p className="font-medium text-zinc-300 mb-1">Brand readiness</p>
                        <ul className="list-disc pl-4 space-y-1 text-zinc-300">
                          {contentResult.brandReadinessNotes.map((n, i) => (
                            <li key={i}>{n}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 5. AUTONOMOUS WORKFLOW ENGINE */}
          {subTab === 'automations' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 space-y-5">
                <form
                  onSubmit={handleCreateAutomation}
                  className="glass-panel rounded-2xl p-5 space-y-4"
                >
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Autonomous Workflow Engine
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      Rules inspect your live PostgreSQL pipeline and automatically create notification reminders with full audit logs.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={autoName}
                      onChange={(e) => setAutoName(e.target.value)}
                      placeholder="e.g., Follow up on stale pitches"
                      className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
                    />
                    <select
                      value={autoTrigger}
                      onChange={(e) =>
                        setAutoTrigger(e.target.value as Automation['triggerType'])
                      }
                      className="min-h-[42px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs text-white"
                    >
                      {(Object.keys(TRIGGER_LABELS) as Array<Automation['triggerType']>).map(
                        (k) => (
                          <option key={k} value={k} className="bg-[#0B0D12]">
                            {TRIGGER_LABELS[k]}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  {autoError && (
                    <p role="alert" className="text-xs text-rose-300">
                      {autoError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={autoBusyId === 'create'}
                    className="min-h-[42px] px-4 rounded-xl btn-primary-aurora text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Automation Rule</span>
                  </button>
                </form>

                <div className="space-y-3">
                  {automations.length === 0 ? (
                    <div className="glass-panel rounded-2xl p-8 text-center text-xs text-zinc-500">
                      No automations configured yet. Add a rule above to start monitoring outreach, deadlines, deliverables, or overdue payments.
                    </div>
                  ) : (
                    automations.map((rule) => (
                      <div
                        key={rule.id}
                        className="glass-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                rule.enabled ? 'bg-white' : 'bg-zinc-600'
                              }`}
                            />
                            <p className="text-sm font-semibold text-white truncate">
                              {rule.name}
                            </p>
                          </div>
                          <p className="text-xs text-zinc-400 mt-1">
                            {TRIGGER_LABELS[rule.triggerType]} · Action: create reminder
                          </p>
                          <p className="text-[11px] text-zinc-500 font-mono mt-0.5 tabular-nums">
                            {rule.runCount} runs
                            {rule.lastRunAt ? ` · Last ${formatTimestamp(rule.lastRunAt)}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={autoBusyId === rule.id}
                            onClick={() => void handleRunAutomation(rule)}
                            className="min-h-[38px] px-3 rounded-lg bg-white/[0.1] border border-white/[0.18] text-xs font-medium text-white inline-flex items-center gap-1.5 hover:bg-white/[0.16] cursor-pointer disabled:opacity-50"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Run
                          </button>
                          <button
                            type="button"
                            disabled={autoBusyId === rule.id}
                            onClick={() => void handleToggleAutomation(rule)}
                            className="min-h-[38px] px-3 rounded-lg bg-white/[0.05] border border-white/[0.1] text-xs text-zinc-300 hover:bg-white/[0.1] cursor-pointer"
                          >
                            {rule.enabled ? 'Pause' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={autoBusyId === rule.id}
                            onClick={() => void handleDeleteAutomation(rule)}
                            aria-label={`Delete ${rule.name}`}
                            className="min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <section className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-zinc-200" />
                  <h2 className="text-sm font-semibold text-white">
                    Recent Activity Audit
                  </h2>
                </div>
                {automationRuns.length === 0 && aiActionLogs.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">
                    No AI or automation runs recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.06] max-h-[460px] overflow-y-auto pr-1">
                    {aiActionLogs.slice(0, 15).map((log) => (
                      <div key={log.id} className="py-2.5 space-y-0.5">
                        <p className="text-xs text-zinc-200 leading-snug">{log.summary}</p>
                        <p className="text-[10px] font-mono text-zinc-500">
                          {log.actionType.replace(/_/g, ' ')} · {formatTimestamp(log.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 6. PREDICTIVE ANALYTICS */}
          {subTab === 'analytics' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <section className="lg:col-span-8 glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        Pipeline value by stage
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Computed directly from your {campaigns.length} saved campaigns ({currency}).
                      </p>
                    </div>
                    <p className="text-lg font-semibold font-mono tabular-nums text-zinc-200">
                      {formatMoney(paymentSummary.total, currency)}
                    </p>
                  </div>

                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stageChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(226,232,240,0.08)" vertical={false} />
                        <XAxis
                          dataKey="stage"
                          stroke="#94A3B8"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          stroke="#94A3B8"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(255,255,255,0.06)' }}
                          contentStyle={{
                            backgroundColor: '#0D1018',
                            border: '1px solid rgba(148,163,184,0.2)',
                            borderRadius: '12px',
                            fontSize: '12px',
                            color: '#F5F7FF',
                          }}
                        />
                        <Bar dataKey="value" radius={[8, 8, 0, 0]} animationDuration={800}>
                          {stageChartData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/[0.07]">
                    <div>
                      <p className="text-[11px] text-zinc-400">Collected</p>
                      <p className="text-sm font-semibold font-mono tabular-nums text-white mt-0.5">
                        {formatMoney(paymentSummary.paid, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-400">Invoiced</p>
                      <p className="text-sm font-semibold font-mono tabular-nums text-zinc-200 mt-0.5">
                        {formatMoney(paymentSummary.invoiced, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-400">Unbilled</p>
                      <p className="text-sm font-semibold font-mono tabular-nums text-zinc-300 mt-0.5">
                        {formatMoney(paymentSummary.unpaid, currency)}
                      </p>
                    </div>
                  </div>
                </section>

                <form
                  onSubmit={handleRunPredictive}
                  className="lg:col-span-4 glass-panel rounded-2xl p-5 space-y-3.5"
                >
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      AI Forecast Inputs
                    </h2>
                    <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                      Optional Instagram Insights numbers (direct Graph API sync requires Meta app review). Forecast combines these with your real DB deals.
                    </p>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={igFollowers}
                    onChange={(e) => setIgFollowers(e.target.value)}
                    placeholder="Followers (optional)"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono text-white placeholder:text-zinc-500"
                  />
                  <input
                    type="number"
                    min="0"
                    value={igReach}
                    onChange={(e) => setIgReach(e.target.value)}
                    placeholder="Avg reach per Reel (optional)"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono text-white placeholder:text-zinc-500"
                  />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={igEngagement}
                    onChange={(e) => setIgEngagement(e.target.value)}
                    placeholder="Engagement rate % (optional)"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono text-white placeholder:text-zinc-500"
                  />
                  <input
                    type="number"
                    min="0"
                    max="200"
                    value={igPostingGoal}
                    onChange={(e) => setIgPostingGoal(e.target.value)}
                    placeholder="Monthly posting goal"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono text-white placeholder:text-zinc-500"
                  />
                  {analyticsError && (
                    <p role="alert" className="text-xs text-rose-300">{analyticsError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={analyticsLoading}
                    className="w-full min-h-[42px] rounded-xl btn-primary-aurora text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{analyticsLoading ? 'Forecasting...' : 'Generate AI Forecast'}</span>
                  </button>
                </form>
              </div>

              {analyticsLoading && <AiLoader label="Analyzing historical deals and revenue bottlenecks..." />}

              {analyticsReport && (
                <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono uppercase text-zinc-200">
                        30-day revenue outlook
                      </p>
                      <h3 className="text-lg font-semibold text-white mt-0.5">
                        {analyticsReport.headline}
                      </h3>
                    </div>
                    <p className="text-base font-semibold font-mono tabular-nums text-zinc-200 shrink-0">
                      {analyticsReport.projected30DayRange}
                    </p>
                  </div>
                  <p className="text-xs text-zinc-400 italic">
                    {analyticsReport.confidenceNote}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/[0.07] text-xs">
                    <div>
                      <p className="font-medium text-zinc-200 mb-1.5">Trends</p>
                      <ul className="list-disc pl-4 space-y-1 text-zinc-300">
                        {analyticsReport.trends.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-medium text-zinc-300 mb-1.5 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" /> Risks
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-zinc-300">
                        {analyticsReport.risks.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-medium text-zinc-200 mb-1.5">Opportunities</p>
                      <ul className="list-disc pl-4 space-y-1 text-zinc-300">
                        {analyticsReport.opportunities.map((o, i) => (
                          <li key={i}>{o}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  {campaigns.length > 0 && (
                    <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-zinc-500">Jump to deal:</span>
                      {campaigns.slice(0, 4).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onOpenCampaign(c.id)}
                          className="text-[11px] text-zinc-200 hover:text-white underline cursor-pointer"
                        >
                          {c.title}
                          {c.deadline ? ` (${formatShortDate(c.deadline)})` : ''}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
