import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  handle: text('handle').notNull().default(''),
  niche: text('niche').notNull().default('Lifestyle & Design'),
  avatarUrl: text('avatar_url').notNull().default(''),
  defaultCurrency: text('default_currency').notNull().default('USD'),
  newDealCurrency: text('new_deal_currency').notNull().default('USD'),
  reportingCurrency: text('reporting_currency').notNull().default('USD'),
  autoConvertCurrency: boolean('auto_convert_currency').notNull().default(true),
  showOriginalCurrencies: boolean('show_original_currencies').notNull().default(true),
  currencyOnboarded: boolean('currency_onboarded').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const brands = pgTable(
  'brands',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    handle: text('handle').notNull().default(''),
    category: text('category').notNull().default('Lifestyle'),
    website: text('website').notNull().default(''),
    contactName: text('contact_name').notNull().default(''),
    contactEmail: text('contact_email').notNull().default(''),
    tier: text('tier').notNull().default('Partner'),
    notes: text('notes').notNull().default(''),
    coverKey: text('cover_key').notNull().default('monogram'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('brands_user_id_idx').on(table.userId)],
);

export const campaigns = pgTable(
  'campaigns',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    brandId: integer('brand_id')
      .references(() => brands.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    stage: text('stage').notNull().default('outreach'),
    priority: text('priority').notNull().default('medium'),
    amountCents: integer('amount_cents').notNull().default(0),
    currency: text('currency').notNull().default('USD'),
    paymentStatus: text('payment_status').notNull().default('unpaid'),
    paymentDueDate: text('payment_due_date'),
    paidAt: timestamp('paid_at'),
    deadline: text('deadline'),
    briefSummary: text('brief_summary').notNull().default(''),
    usageRights: text('usage_rights').notNull().default(''),
    lastContactAt: timestamp('last_contact_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('campaigns_user_id_idx').on(table.userId),
    index('campaigns_brand_id_idx').on(table.brandId),
  ],
);

export const deliverables = pgTable(
  'deliverables',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    campaignId: integer('campaign_id')
      .references(() => campaigns.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    format: text('format').notNull().default('Reel'),
    dueDate: text('due_date'),
    status: text('status').notNull().default('pending'),
    postUrl: text('post_url').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('deliverables_user_id_idx').on(table.userId),
    index('deliverables_campaign_id_idx').on(table.campaignId),
  ],
);

export const outreachMessages = pgTable(
  'outreach_messages',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    campaignId: integer('campaign_id')
      .references(() => campaigns.id, { onDelete: 'cascade' })
      .notNull(),
    direction: text('direction').notNull().default('outbound'),
    channel: text('channel').notNull().default('Email'),
    subject: text('subject').notNull().default(''),
    body: text('body').notNull(),
    replyStatus: text('reply_status').notNull().default('awaiting'),
    followUpDate: text('follow_up_date'),
    sentAt: timestamp('sent_at').defaultNow().notNull(),
  },
  (table) => [
    index('outreach_user_id_idx').on(table.userId),
    index('outreach_campaign_id_idx').on(table.campaignId),
  ],
);

export const reminders = pgTable(
  'reminders',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    campaignId: integer('campaign_id').references(() => campaigns.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    category: text('category').notNull().default('deadline'),
    dueDate: text('due_date').notNull(),
    dueTime: text('due_time').notNull().default('09:00'),
    isCompleted: boolean('is_completed').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reminders_user_id_idx').on(table.userId)],
);

// --- AI Business Operating System Tables ---

export const aiActionLogs = pgTable(
  'ai_action_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    actionType: text('action_type').notNull(),
    summary: text('summary').notNull(),
    status: text('status').notNull().default('completed'),
    payloadJson: text('payload_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ai_action_logs_user_id_idx').on(table.userId)],
);

export const automations = pgTable(
  'automations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    triggerType: text('trigger_type').notNull(),
    actionType: text('action_type').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    configJson: text('config_json').notNull().default('{}'),
    lastRunAt: timestamp('last_run_at'),
    runCount: integer('run_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('automations_user_id_idx').on(table.userId)],
);

export const automationRuns = pgTable(
  'automation_runs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    automationId: integer('automation_id')
      .references(() => automations.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('completed'),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('automation_runs_user_id_idx').on(table.userId),
    index('automation_runs_automation_id_idx').on(table.automationId),
  ],
);

export const businessDocuments = pgTable(
  'business_documents',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    campaignId: integer('campaign_id').references(() => campaigns.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    sourceType: text('source_type').notNull().default('note'),
    extractedText: text('extracted_text').notNull(),
    embeddingJson: text('embedding_json').notNull().default('[]'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('business_documents_user_id_idx').on(table.userId)],
);

export const intelligenceReports = pgTable(
  'intelligence_reports',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    campaignId: integer('campaign_id').references(() => campaigns.id, {
      onDelete: 'set null',
    }),
    reportType: text('report_type').notNull(),
    title: text('title').notNull(),
    contentJson: text('content_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('intelligence_reports_user_id_idx').on(table.userId)],
);

export const usersRelations = relations(users, ({ many }) => ({
  brands: many(brands),
  campaigns: many(campaigns),
  deliverables: many(deliverables),
  outreachMessages: many(outreachMessages),
  reminders: many(reminders),
  aiActionLogs: many(aiActionLogs),
  automations: many(automations),
  businessDocuments: many(businessDocuments),
  intelligenceReports: many(intelligenceReports),
}));

export const brandsRelations = relations(brands, ({ one, many }) => ({
  owner: one(users, { fields: [brands.userId], references: [users.id] }),
  campaigns: many(campaigns),
}));

export const campaignsRelations = relations(campaigns, ({ one, many }) => ({
  owner: one(users, { fields: [campaigns.userId], references: [users.id] }),
  brand: one(brands, { fields: [campaigns.brandId], references: [brands.id] }),
  deliverables: many(deliverables),
  outreachMessages: many(outreachMessages),
  reminders: many(reminders),
}));

export const deliverablesRelations = relations(deliverables, ({ one }) => ({
  owner: one(users, { fields: [deliverables.userId], references: [users.id] }),
  campaign: one(campaigns, {
    fields: [deliverables.campaignId],
    references: [campaigns.id],
  }),
}));

export const outreachMessagesRelations = relations(outreachMessages, ({ one }) => ({
  owner: one(users, {
    fields: [outreachMessages.userId],
    references: [users.id],
  }),
  campaign: one(campaigns, {
    fields: [outreachMessages.campaignId],
    references: [campaigns.id],
  }),
}));

export const remindersRelations = relations(reminders, ({ one }) => ({
  owner: one(users, { fields: [reminders.userId], references: [users.id] }),
  campaign: one(campaigns, {
    fields: [reminders.campaignId],
    references: [campaigns.id],
  }),
}));

export const automationsRelations = relations(automations, ({ one, many }) => ({
  owner: one(users, { fields: [automations.userId], references: [users.id] }),
  runs: many(automationRuns),
}));

export const automationRunsRelations = relations(automationRuns, ({ one }) => ({
  owner: one(users, { fields: [automationRuns.userId], references: [users.id] }),
  automation: one(automations, {
    fields: [automationRuns.automationId],
    references: [automations.id],
  }),
}));
