export type PipelineStage =
  | 'lead'
  | 'outreach'
  | 'replied'
  | 'negotiating'
  | 'active'
  | 'delivered'
  | 'paid';

export type PaymentStatus = 'unpaid' | 'invoiced' | 'partial' | 'paid';

export type PriorityLevel = 'high' | 'medium' | 'low';

export type DeliverableFormat =
  | 'Reel'
  | 'Story'
  | 'Carousel'
  | 'Post'
  | 'UGC'
  | 'Live';

export type DeliverableStatus =
  | 'pending'
  | 'in_production'
  | 'submitted'
  | 'approved'
  | 'posted';

export type OutreachDirection = 'outbound' | 'inbound';

export type OutreachChannel =
  | 'Email'
  | 'Instagram DM'
  | 'Agency Portal'
  | 'WhatsApp';

export type ReplyStatus =
  | 'awaiting'
  | 'replied'
  | 'follow_up_needed'
  | 'closed';

export type ReminderCategory =
  | 'deadline'
  | 'follow_up'
  | 'payment'
  | 'deliverable';

export type BrandTier = 'Flagship' | 'Partner' | 'Prospect';

export type BrandCoverKey = 'skincare' | 'audio' | 'monogram';

export type PrimaryCurrencyCode = 'INR' | 'USD' | 'EUR';
export type SupportedCurrencyCode = PrimaryCurrencyCode | 'GBP' | 'CAD' | 'AUD' | 'SGD';

export interface CurrencyPreferences {
  defaultCurrency: SupportedCurrencyCode;
  newDealCurrency: SupportedCurrencyCode;
  reportingCurrency: SupportedCurrencyCode;
  autoConvertCurrency: boolean;
  showOriginalCurrencies: boolean;
  currencyOnboarded: boolean;
}

export interface ExchangeRateSnapshot {
  base: 'USD';
  rates: Record<string, number>;
  updatedAt: string;
  source: string;
  isLive: boolean;
}

export interface CreatorProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  handle: string;
  niche: string;
  avatarUrl: string;
  defaultCurrency: string;
  newDealCurrency?: string;
  reportingCurrency?: string;
  autoConvertCurrency?: boolean;
  showOriginalCurrencies?: boolean;
  currencyOnboarded?: boolean;
  createdAt: string;
}

export interface Brand {
  id: number;
  name: string;
  handle: string;
  category: string;
  website: string;
  contactName: string;
  contactEmail: string;
  tier: BrandTier;
  notes: string;
  coverKey: BrandCoverKey;
  createdAt: string;
}

export interface Deliverable {
  id: number;
  campaignId: number;
  title: string;
  format: DeliverableFormat;
  dueDate: string | null;
  status: DeliverableStatus;
  postUrl: string;
  createdAt: string;
}

export interface OutreachMessage {
  id: number;
  campaignId: number;
  direction: OutreachDirection;
  channel: OutreachChannel;
  subject: string;
  body: string;
  replyStatus: ReplyStatus;
  followUpDate: string | null;
  sentAt: string;
}

export interface Reminder {
  id: number;
  campaignId: number | null;
  title: string;
  category: ReminderCategory;
  dueDate: string;
  dueTime: string;
  isCompleted: boolean;
  createdAt: string;
}

export interface Campaign {
  id: number;
  brandId: number;
  title: string;
  stage: PipelineStage;
  priority: PriorityLevel;
  amountCents: number;
  currency: string;
  paymentStatus: PaymentStatus;
  paymentDueDate: string | null;
  paidAt: string | null;
  deadline: string | null;
  briefSummary: string;
  usageRights: string;
  lastContactAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiActionLog {
  id: number;
  actionType: string;
  summary: string;
  status: string;
  payloadJson: string;
  createdAt: string;
}

export interface Automation {
  id: number;
  name: string;
  triggerType: 'stale_outreach' | 'upcoming_deadline' | 'overdue_payment' | 'unscheduled_deliverables';
  actionType: 'create_reminder';
  enabled: boolean;
  configJson: string;
  lastRunAt: string | null;
  runCount: number;
  createdAt: string;
}

export interface AutomationRun {
  id: number;
  automationId: number;
  status: string;
  summary: string;
  createdAt: string;
}

export interface IntelligenceReport {
  id: number;
  campaignId: number | null;
  reportType: string;
  title: string;
  contentJson: string;
  createdAt: string;
}

export interface BusinessDocument {
  id: number;
  campaignId: number | null;
  title: string;
  sourceType: string;
  extractedText: string;
  createdAt: string;
}

export interface WorkspacePayload {
  profile: CreatorProfile;
  brands: Brand[];
  campaigns: Campaign[];
  deliverables: Deliverable[];
  outreachMessages: OutreachMessage[];
  reminders: Reminder[];
  aiActionLogs?: AiActionLog[];
  automations?: Automation[];
  automationRuns?: AutomationRun[];
  intelligenceReports?: IntelligenceReport[];
  businessDocuments?: BusinessDocument[];
}

export interface AgentProposedAction {
  id: string;
  type: 'create_reminder' | 'create_brand' | 'create_campaign' | 'log_outreach';
  label: string;
  summary: string;
  payload: Record<string, unknown>;
}

export interface SmartInboxEmailAnalysis {
  messageId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  classification: 'offer' | 'negotiation' | 'payment' | 'follow_up' | 'other';
  brandName: string;
  proposedRate: string;
  deliverables: string;
  deadline: string;
  needsReply: boolean;
  urgency: 'high' | 'medium' | 'low';
  summary: string;
}

export const PIPELINE_STAGES: Array<{
  key: PipelineStage;
  label: string;
  shortLabel: string;
}> = [
  { key: 'lead', label: 'Lead', shortLabel: 'Lead' },
  { key: 'outreach', label: 'Outreach Sent', shortLabel: 'Outreach' },
  { key: 'replied', label: 'Replied', shortLabel: 'Replied' },
  { key: 'negotiating', label: 'Negotiating', shortLabel: 'Negotiating' },
  { key: 'active', label: 'Active Campaign', shortLabel: 'Active' },
  { key: 'delivered', label: 'Delivered', shortLabel: 'Delivered' },
  { key: 'paid', label: 'Paid', shortLabel: 'Paid' },
];

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; textClass: string }
> = {
  unpaid: { label: 'Unpaid', textClass: 'text-zinc-500' },
  invoiced: { label: 'Invoiced', textClass: 'text-zinc-300' },
  partial: { label: 'Partial', textClass: 'text-zinc-200' },
  paid: { label: 'Paid', textClass: 'text-white' },
};

export const DELIVERABLE_STATUS_META: Record<
  DeliverableStatus,
  { label: string; textClass: string }
> = {
  pending: { label: 'Pending', textClass: 'text-zinc-500' },
  in_production: { label: 'In production', textClass: 'text-zinc-300' },
  submitted: { label: 'Submitted', textClass: 'text-zinc-200' },
  approved: { label: 'Approved', textClass: 'text-zinc-100' },
  posted: { label: 'Posted', textClass: 'text-white' },
};
