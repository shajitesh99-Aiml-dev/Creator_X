import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { aiRouter } from './src/lib/ai-routes.ts';
import {
  createBrand,
  createCampaign,
  createDeliverable,
  createOutreachMessage,
  createReminder,
  deleteBrand,
  deleteCampaign,
  deleteDeliverable,
  deleteOutreachMessage,
  deleteReminder,
  findOwnedBrand,
  findOwnedCampaign,
  getOrCreateUser,
  getWorkspaceForUser,
  seedSampleWorkspaceForUser,
  updateBrand,
  updateCampaign,
  updateDeliverable,
  updateOutreachReplyStatus,
  updateReminder,
  updateUserProfile,
} from './src/db/queries.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isSafeUrl = (value: string) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
  .nullable()
  .optional();

const currencyCodeEnum = z.enum(['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'SGD']);

const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  handle: z.string().trim().max(60).optional(),
  niche: z.string().trim().max(80).optional(),
  defaultCurrency: currencyCodeEnum.optional(),
  newDealCurrency: currencyCodeEnum.optional(),
  reportingCurrency: currencyCodeEnum.optional(),
  autoConvertCurrency: z.boolean().optional(),
  showOriginalCurrencies: z.boolean().optional(),
  currencyOnboarded: z.boolean().optional(),
});

const brandCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  handle: z.string().trim().max(60).default(''),
  category: z.string().trim().max(60).default('Lifestyle'),
  website: z.string().trim().max(300).default('').refine(isSafeUrl, 'Use an http or https URL'),
  contactName: z.string().trim().max(100).default(''),
  contactEmail: z.string().trim().max(160).default(''),
  tier: z.enum(['Flagship', 'Partner', 'Prospect']).default('Partner'),
  notes: z.string().trim().max(1500).default(''),
  coverKey: z.enum(['skincare', 'audio', 'monogram']).default('monogram'),
});

const brandUpdateSchema = brandCreateSchema.partial();

const stageEnum = z.enum([
  'lead',
  'outreach',
  'replied',
  'negotiating',
  'active',
  'delivered',
  'paid',
]);

const campaignCreateSchema = z.object({
  brandId: z.number().int().positive(),
  title: z.string().trim().min(1).max(140),
  stage: stageEnum.default('outreach'),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
  amountCents: z.number().int().min(0).max(100_000_000).default(0),
  currency: z.enum(['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'SGD']).default('USD'),
  paymentStatus: z.enum(['unpaid', 'invoiced', 'partial', 'paid']).default('unpaid'),
  paymentDueDate: dateStringSchema,
  deadline: dateStringSchema,
  briefSummary: z.string().trim().max(2000).default(''),
  usageRights: z.string().trim().max(300).default(''),
});

const campaignUpdateSchema = campaignCreateSchema.partial();

const deliverableCreateSchema = z.object({
  campaignId: z.number().int().positive(),
  title: z.string().trim().min(1).max(140),
  format: z.enum(['Reel', 'Story', 'Carousel', 'Post', 'UGC', 'Live']).default('Reel'),
  dueDate: dateStringSchema,
  status: z
    .enum(['pending', 'in_production', 'submitted', 'approved', 'posted'])
    .default('pending'),
  postUrl: z.string().trim().max(400).default('').refine(isSafeUrl, 'Use an http or https URL'),
});

const deliverableUpdateSchema = deliverableCreateSchema.omit({ campaignId: true }).partial();

const outreachCreateSchema = z.object({
  campaignId: z.number().int().positive(),
  direction: z.enum(['outbound', 'inbound']).default('outbound'),
  channel: z.enum(['Email', 'Instagram DM', 'Agency Portal', 'WhatsApp']).default('Email'),
  subject: z.string().trim().max(180).default(''),
  body: z.string().trim().min(1).max(3000),
  replyStatus: z.enum(['awaiting', 'replied', 'follow_up_needed', 'closed']).default('awaiting'),
  followUpDate: dateStringSchema,
});

const outreachReplySchema = z.object({
  replyStatus: z.enum(['awaiting', 'replied', 'follow_up_needed', 'closed']),
});

const reminderCreateSchema = z.object({
  campaignId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(1).max(180),
  category: z.enum(['deadline', 'follow_up', 'payment', 'deliverable']).default('deadline'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  dueTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format').default('09:00'),
});

const reminderUpdateSchema = reminderCreateSchema.partial().extend({
  isCompleted: z.boolean().optional(),
});

function parseIdParam(raw: string): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

async function resolveCurrentUser(req: AuthRequest) {
  const decoded = req.user!;
  return getOrCreateUser(
    decoded.uid,
    decoded.email ?? '',
    typeof decoded.name === 'string' ? decoded.name : undefined,
    typeof decoded.picture === 'string' ? decoded.picture : undefined,
  );
}

function handleApiError(res: Response, error: unknown, fallback: string) {
  console.error(fallback, error);
  res.status(500).json({ error: fallback });
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '15mb' }));

// AI Business OS routes (all verified by Firebase Auth ID tokens)
app.use('/api/ai', aiRouter);

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// Workspace bootstrap (private per authenticated Firebase UID)
app.get('/api/workspace', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = await resolveCurrentUser(req);
    const data = await getWorkspaceForUser(profile.id);
    res.json({ profile, ...data });
  } catch (error) {
    handleApiError(res, error, 'Could not load your workspace.');
  }
});

// Seed sample records into this creator's private database on explicit click
app.post('/api/workspace/seed', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = await resolveCurrentUser(req);
    await seedSampleWorkspaceForUser(profile.id, profile.defaultCurrency || 'USD');
    const data = await getWorkspaceForUser(profile.id);
    res.json({ profile, ...data });
  } catch (error) {
    handleApiError(res, error, 'Could not load example campaigns.');
  }
});

// Live FX rates cache (zero API key required, ECB via Frankfurter)
const EXCHANGE_RATE_CACHE_TTL_MS = 60 * 60 * 1000;
const FALLBACK_FX_RATES: Record<string, number> = {
  USD: 1,
  INR: 84.5,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.38,
  AUD: 1.52,
  SGD: 1.34,
};
let cachedFxSnapshot: {
  base: 'USD';
  rates: Record<string, number>;
  updatedAt: string;
  source: string;
  isLive: boolean;
  cachedAtMs: number;
} | null = null;

app.get('/api/exchange-rates', requireAuth, async (req: AuthRequest, res: Response) => {
  const forceRefresh = req.query.refresh === '1';
  const now = Date.now();
  if (!forceRefresh && cachedFxSnapshot && now - cachedFxSnapshot.cachedAtMs < EXCHANGE_RATE_CACHE_TTL_MS) {
    const { cachedAtMs: _cachedAtMs, ...publicPayload } = cachedFxSnapshot;
    res.json(publicPayload);
    return;
  }

  try {
    const fxRes = await fetch('https://api.frankfurter.app/latest?from=USD&to=INR,EUR,GBP,CAD,AUD,SGD');
    if (!fxRes.ok) {
      throw new Error(`FX API HTTP ${fxRes.status}`);
    }
    const data = (await fxRes.json()) as {
      date?: string;
      rates?: Record<string, number>;
    };
    const mergedRates: Record<string, number> = {
      ...FALLBACK_FX_RATES,
      ...(data.rates ?? {}),
      USD: 1,
    };
    cachedFxSnapshot = {
      base: 'USD',
      rates: mergedRates,
      updatedAt: new Date().toISOString(),
      source: data.date ? `ECB live rates (${data.date})` : 'ECB live rates',
      isLive: true,
      cachedAtMs: now,
    };
    const { cachedAtMs: _cachedAtMs, ...publicPayload } = cachedFxSnapshot;
    res.json(publicPayload);
  } catch (error) {
    console.error('Exchange rate fetch failed, using reference fallback:', error);
    const fallback = cachedFxSnapshot ?? {
      base: 'USD' as const,
      rates: FALLBACK_FX_RATES,
      updatedAt: new Date().toISOString(),
      source: 'Reference rates (offline fallback)',
      isLive: false,
      cachedAtMs: now,
    };
    const { cachedAtMs: _cachedAtMs, ...publicPayload } = fallback;
    res.json(publicPayload);
  }
});

// Creator profile & per-user currency preferences
app.patch('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile fields.' });
    return;
  }
  const updates = Object.fromEntries(
    Object.entries(parsed.data).filter(([, value]) => value !== undefined),
  );
  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: 'No profile fields provided to update.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const updated = await updateUserProfile(user.id, updates);
    res.json({ profile: updated });
  } catch (error) {
    handleApiError(res, error, 'Could not update your profile.');
  }
});

// Brands
app.post('/api/brands', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = brandCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid brand data.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const brand = await createBrand(user.id, parsed.data);
    res.status(201).json({ brand });
  } catch (error) {
    handleApiError(res, error, 'Could not create brand.');
  }
});

app.patch('/api/brands/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const brandId = parseIdParam(req.params.id);
  if (!brandId) {
    res.status(400).json({ error: 'Invalid brand ID.' });
    return;
  }
  const parsed = brandUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid brand update.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const updated = await updateBrand(user.id, brandId, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Brand not found.' });
      return;
    }
    res.json({ brand: updated });
  } catch (error) {
    handleApiError(res, error, 'Could not update brand.');
  }
});

app.delete('/api/brands/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const brandId = parseIdParam(req.params.id);
  if (!brandId) {
    res.status(400).json({ error: 'Invalid brand ID.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const deleted = await deleteBrand(user.id, brandId);
    if (!deleted) {
      res.status(404).json({ error: 'Brand not found.' });
      return;
    }
    res.json({ deletedId: brandId });
  } catch (error) {
    handleApiError(res, error, 'Could not delete brand.');
  }
});

// Campaigns
app.post('/api/campaigns', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = campaignCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid campaign data.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const ownedBrand = await findOwnedBrand(user.id, parsed.data.brandId);
    if (!ownedBrand) {
      res.status(404).json({ error: 'Selected brand not found.' });
      return;
    }
    const campaign = await createCampaign(user.id, {
      ...parsed.data,
      paymentDueDate: parsed.data.paymentDueDate ?? null,
      deadline: parsed.data.deadline ?? null,
    });
    res.status(201).json({ campaign });
  } catch (error) {
    handleApiError(res, error, 'Could not create campaign.');
  }
});

app.patch('/api/campaigns/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const campaignId = parseIdParam(req.params.id);
  if (!campaignId) {
    res.status(400).json({ error: 'Invalid campaign ID.' });
    return;
  }
  const parsed = campaignUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid campaign update.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    if (parsed.data.brandId !== undefined) {
      const ownedBrand = await findOwnedBrand(user.id, parsed.data.brandId);
      if (!ownedBrand) {
        res.status(404).json({ error: 'Selected brand not found.' });
        return;
      }
    }
    const updated = await updateCampaign(user.id, campaignId, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    res.json({ campaign: updated });
  } catch (error) {
    handleApiError(res, error, 'Could not update campaign.');
  }
});

app.delete('/api/campaigns/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const campaignId = parseIdParam(req.params.id);
  if (!campaignId) {
    res.status(400).json({ error: 'Invalid campaign ID.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const deleted = await deleteCampaign(user.id, campaignId);
    if (!deleted) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    res.json({ deletedId: campaignId });
  } catch (error) {
    handleApiError(res, error, 'Could not delete campaign.');
  }
});

// Deliverables
app.post('/api/deliverables', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = deliverableCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid deliverable data.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const ownedCampaign = await findOwnedCampaign(user.id, parsed.data.campaignId);
    if (!ownedCampaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const deliverable = await createDeliverable(user.id, {
      ...parsed.data,
      dueDate: parsed.data.dueDate ?? null,
    });
    res.status(201).json({ deliverable });
  } catch (error) {
    handleApiError(res, error, 'Could not add deliverable.');
  }
});

app.patch('/api/deliverables/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const deliverableId = parseIdParam(req.params.id);
  if (!deliverableId) {
    res.status(400).json({ error: 'Invalid deliverable ID.' });
    return;
  }
  const parsed = deliverableUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid deliverable update.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const updated = await updateDeliverable(user.id, deliverableId, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Deliverable not found.' });
      return;
    }
    res.json({ deliverable: updated });
  } catch (error) {
    handleApiError(res, error, 'Could not update deliverable.');
  }
});

app.delete('/api/deliverables/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const deliverableId = parseIdParam(req.params.id);
  if (!deliverableId) {
    res.status(400).json({ error: 'Invalid deliverable ID.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const deleted = await deleteDeliverable(user.id, deliverableId);
    if (!deleted) {
      res.status(404).json({ error: 'Deliverable not found.' });
      return;
    }
    res.json({ deletedId: deliverableId });
  } catch (error) {
    handleApiError(res, error, 'Could not delete deliverable.');
  }
});

// Outreach messages
app.post('/api/outreach', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = outreachCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid outreach message.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const ownedCampaign = await findOwnedCampaign(user.id, parsed.data.campaignId);
    if (!ownedCampaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const message = await createOutreachMessage(user.id, {
      ...parsed.data,
      followUpDate: parsed.data.followUpDate ?? null,
    });
    const updatedCampaign = await findOwnedCampaign(user.id, parsed.data.campaignId);
    res.status(201).json({ message, campaign: updatedCampaign });
  } catch (error) {
    handleApiError(res, error, 'Could not log outreach message.');
  }
});

app.patch('/api/outreach/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const messageId = parseIdParam(req.params.id);
  if (!messageId) {
    res.status(400).json({ error: 'Invalid message ID.' });
    return;
  }
  const parsed = outreachReplySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid reply status.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const updated = await updateOutreachReplyStatus(
      user.id,
      messageId,
      parsed.data.replyStatus,
    );
    if (!updated) {
      res.status(404).json({ error: 'Outreach message not found.' });
      return;
    }
    res.json({ message: updated });
  } catch (error) {
    handleApiError(res, error, 'Could not update outreach status.');
  }
});

app.delete('/api/outreach/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const messageId = parseIdParam(req.params.id);
  if (!messageId) {
    res.status(400).json({ error: 'Invalid message ID.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const deleted = await deleteOutreachMessage(user.id, messageId);
    if (!deleted) {
      res.status(404).json({ error: 'Outreach message not found.' });
      return;
    }
    res.json({ deletedId: messageId });
  } catch (error) {
    handleApiError(res, error, 'Could not delete message.');
  }
});

// Notification reminders
app.post('/api/reminders', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = reminderCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reminder data.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    if (parsed.data.campaignId) {
      const ownedCampaign = await findOwnedCampaign(user.id, parsed.data.campaignId);
      if (!ownedCampaign) {
        res.status(404).json({ error: 'Linked campaign not found.' });
        return;
      }
    }
    const reminder = await createReminder(user.id, {
      ...parsed.data,
      campaignId: parsed.data.campaignId ?? null,
    });
    res.status(201).json({ reminder });
  } catch (error) {
    handleApiError(res, error, 'Could not create reminder.');
  }
});

app.patch('/api/reminders/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const reminderId = parseIdParam(req.params.id);
  if (!reminderId) {
    res.status(400).json({ error: 'Invalid reminder ID.' });
    return;
  }
  const parsed = reminderUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reminder update.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    if (parsed.data.campaignId) {
      const ownedCampaign = await findOwnedCampaign(user.id, parsed.data.campaignId);
      if (!ownedCampaign) {
        res.status(404).json({ error: 'Linked campaign not found.' });
        return;
      }
    }
    const updated = await updateReminder(user.id, reminderId, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    res.json({ reminder: updated });
  } catch (error) {
    handleApiError(res, error, 'Could not update reminder.');
  }
});

app.delete('/api/reminders/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const reminderId = parseIdParam(req.params.id);
  if (!reminderId) {
    res.status(400).json({ error: 'Invalid reminder ID.' });
    return;
  }
  try {
    const user = await resolveCurrentUser(req);
    const deleted = await deleteReminder(user.id, reminderId);
    if (!deleted) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    res.json({ deletedId: reminderId });
  } catch (error) {
    handleApiError(res, error, 'Could not delete reminder.');
  }
});

// Unknown API routes return JSON 404
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Creator_X (Tri_X Studios) server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
