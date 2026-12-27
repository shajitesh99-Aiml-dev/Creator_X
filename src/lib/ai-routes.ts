import { Router, type Response } from 'express';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { db } from '../db/index.ts';
import {
  aiActionLogs,
  automationRuns,
  automations,
  brands,
  businessDocuments,
  campaigns,
  intelligenceReports,
  reminders,
} from '../db/schema.ts';
import {
  createBrand,
  createCampaign,
  createOutreachMessage,
  createReminder,
  findOwnedBrand,
  findOwnedCampaign,
  getOrCreateUser,
  getWorkspaceForUser,
} from '../db/queries.ts';
import {
  ai,
  audioAi,
  cosineSimilarity,
  embedText,
  FAST_MODEL,
  formatGeminiError,
  parseJsonSafe,
  TEXT_MODEL,
  TRANSCRIBE_MODEL,
  TTS_MODEL,
} from './gemini.ts';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  fetchGmailInboxSnapshot,
  GmailApiFailureError,
  revokeGoogleAccessToken,
  type GmailHeaderMessage,
} from './gmail-server.ts';
import { INTEGRATION_REGISTRY } from './integrations.ts';

const router = Router();

async function resolveUser(req: AuthRequest) {
  const decoded = req.user!;
  return getOrCreateUser(
    decoded.uid,
    decoded.email ?? '',
    typeof decoded.name === 'string' ? decoded.name : undefined,
    typeof decoded.picture === 'string' ? decoded.picture : undefined,
  );
}

async function logAiAction(
  userId: number,
  actionType: string,
  summary: string,
  payload: unknown = {},
  status = 'completed',
) {
  try {
    const [row] = await db
      .insert(aiActionLogs)
      .values({
        userId,
        actionType,
        summary,
        status,
        payloadJson: JSON.stringify(payload),
      })
      .returning();
    return row;
  } catch (err) {
    console.error('Failed to record AI action log:', err);
    return null;
  }
}

function buildWorkspaceSnapshot(
  profile: Awaited<ReturnType<typeof resolveUser>>,
  ws: Awaited<ReturnType<typeof getWorkspaceForUser>>,
) {
  const brandById = new Map(ws.brands.map((b) => [b.id, b]));
  return {
    creator: {
      name: profile.displayName,
      handle: profile.handle,
      niche: profile.niche,
      currency: profile.defaultCurrency,
    },
    brands: ws.brands.map((b) => ({
      id: b.id,
      name: b.name,
      handle: b.handle,
      category: b.category,
      tier: b.tier,
      contactName: b.contactName,
      contactEmail: b.contactEmail,
    })),
    campaigns: ws.campaigns.map((c) => ({
      id: c.id,
      brand: brandById.get(c.brandId)?.name ?? 'Unknown',
      brandId: c.brandId,
      title: c.title,
      stage: c.stage,
      priority: c.priority,
      amount: c.amountCents / 100,
      currency: c.currency,
      paymentStatus: c.paymentStatus,
      paymentDueDate: c.paymentDueDate,
      deadline: c.deadline,
      usageRights: c.usageRights,
      briefSummary: c.briefSummary,
    })),
    deliverables: ws.deliverables.map((d) => ({
      id: d.id,
      campaignId: d.campaignId,
      title: d.title,
      format: d.format,
      dueDate: d.dueDate,
      status: d.status,
    })),
    outreach: ws.outreachMessages.slice(0, 25).map((m) => ({
      id: m.id,
      campaignId: m.campaignId,
      direction: m.direction,
      channel: m.channel,
      subject: m.subject,
      body: m.body.slice(0, 260),
      replyStatus: m.replyStatus,
      followUpDate: m.followUpDate,
    })),
    openReminders: ws.reminders
      .filter((r) => !r.isCompleted)
      .slice(0, 15)
      .map((r) => ({
        id: r.id,
        campaignId: r.campaignId,
        title: r.title,
        category: r.category,
        dueDate: r.dueDate,
        dueTime: r.dueTime,
      })),
    today: new Date().toISOString().slice(0, 10),
  };
}

// 1. Load AI Studio metadata (logs, automations, reports, RAG docs)
router.get('/state', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveUser(req);
    const [logs, autoRows, runRows, reports, docs] = await Promise.all([
      db
        .select()
        .from(aiActionLogs)
        .where(eq(aiActionLogs.userId, user.id))
        .orderBy(desc(aiActionLogs.createdAt))
        .limit(30),
      db
        .select()
        .from(automations)
        .where(eq(automations.userId, user.id))
        .orderBy(desc(automations.createdAt)),
      db
        .select()
        .from(automationRuns)
        .where(eq(automationRuns.userId, user.id))
        .orderBy(desc(automationRuns.createdAt))
        .limit(20),
      db
        .select()
        .from(intelligenceReports)
        .where(eq(intelligenceReports.userId, user.id))
        .orderBy(desc(intelligenceReports.createdAt))
        .limit(20),
      db
        .select({
          id: businessDocuments.id,
          campaignId: businessDocuments.campaignId,
          title: businessDocuments.title,
          sourceType: businessDocuments.sourceType,
          extractedText: businessDocuments.extractedText,
          createdAt: businessDocuments.createdAt,
        })
        .from(businessDocuments)
        .where(eq(businessDocuments.userId, user.id))
        .orderBy(desc(businessDocuments.createdAt))
        .limit(25),
    ]);

    res.json({
      aiActionLogs: logs,
      automations: autoRows,
      automationRuns: runRows,
      intelligenceReports: reports,
      businessDocuments: docs,
    });
  } catch (error) {
    console.error('Failed to load AI state:', error);
    res.status(500).json({ error: 'Could not load AI activity state.' });
  }
});

// 2. Autonomous Creator AI Agent (Business Brain RAG + Tool Proposals)
const agentRequestSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(3000),
      }),
    )
    .max(12)
    .optional(),
});

router.post('/agent', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = agentRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a prompt for the AI assistant.' });
    return;
  }

  try {
    const user = await resolveUser(req);
    const [ws, userDocs] = await Promise.all([
      getWorkspaceForUser(user.id),
      db
        .select()
        .from(businessDocuments)
        .where(eq(businessDocuments.userId, user.id))
        .orderBy(desc(businessDocuments.createdAt))
        .limit(40),
    ]);

    // Real RAG retrieval via embeddings when docs exist
    let ragMatches: Array<{ title: string; sourceType: string; excerpt: string; score: number }> = [];
    if (userDocs.length > 0) {
      const queryVec = await embedText(parsed.data.message);
      ragMatches = userDocs
        .map((doc) => {
          let score = 0;
          try {
            const vec = JSON.parse(doc.embeddingJson) as number[];
            score = queryVec.length && vec.length ? cosineSimilarity(queryVec, vec) : 0;
          } catch {
            score = 0;
          }
          if (score === 0) {
            const q = parsed.data.message.toLowerCase();
            if (doc.title.toLowerCase().includes(q) || doc.extractedText.toLowerCase().includes(q)) {
              score = 0.45;
            }
          }
          return {
            title: doc.title,
            sourceType: doc.sourceType,
            excerpt: doc.extractedText.slice(0, 600),
            score,
          };
        })
        .filter((d) => d.score > 0.15)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);
    }

    const snapshot = buildWorkspaceSnapshot(user, ws);
    const conversationText = (parsed.data.history ?? [])
      .map((h) => `${h.role.toUpperCase()}: ${h.content}`)
      .join('\n');

    const prompt = `
CREATOR BUSINESS SNAPSHOT (verified PostgreSQL state):
${JSON.stringify(snapshot)}

RETRIEVED BUSINESS BRAIN DOCUMENTS (RAG):
${ragMatches.length ? JSON.stringify(ragMatches) : 'None matched.'}

CONVERSATION HISTORY:
${conversationText || 'None.'}

USER REQUEST:
${parsed.data.message}

Respond with JSON matching the schema. Be crisp, strategic, and grounded strictly in the creator's real data above. Never invent brands, metrics, or payments. If the user wants to create a reminder, brand, campaign, or log an outreach message, return it in proposedActions so the user can approve and execute it with one tap.
`.trim();

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction:
        'You are Creator_X Intelligence, an executive AI business agent developed by Tri_X Studios for Instagram creators and micro-influencers. Ground every claim in the provided database snapshot and retrieved documents. Clearly note uncertainty when data is missing. Propose concrete database actions only when helpful or requested.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            reasoningSteps: {
              type: 'array',
              items: { type: 'string' },
            },
            proposedActions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  type: {
                    type: 'string',
                    enum: ['create_reminder', 'create_brand', 'create_campaign', 'log_outreach'],
                  },
                  label: { type: 'string' },
                  summary: { type: 'string' },
                  payloadJson: { type: 'string' },
                },
                required: ['type', 'label', 'summary', 'payloadJson'],
              },
            },
          },
          required: ['reply', 'reasoningSteps', 'proposedActions'],
        },
      },
    });

    const parsedOut = parseJsonSafe<{
      reply: string;
      reasoningSteps: string[];
      proposedActions: Array<{
        type: 'create_reminder' | 'create_brand' | 'create_campaign' | 'log_outreach';
        label: string;
        summary: string;
        payloadJson: string;
      }>;
    }>(interaction.output_text, {
      reply: interaction.output_text || 'I could not generate a structured answer.',
      reasoningSteps: ['Reviewed workspace snapshot'],
      proposedActions: [],
    });

    const actions = (parsedOut.proposedActions ?? []).slice(0, 4).map((act, idx) => ({
      id: `act-${Date.now()}-${idx}`,
      type: act.type,
      label: act.label,
      summary: act.summary,
      payload: parseJsonSafe<Record<string, unknown>>(act.payloadJson, {}),
    }));

    await logAiAction(
      user.id,
      'agent_query',
      `Answered: ${parsed.data.message.slice(0, 80)}`,
      { ragCount: ragMatches.length, proposedCount: actions.length },
    );

    res.json({
      reply: parsedOut.reply,
      steps: parsedOut.reasoningSteps ?? [],
      sources: ragMatches.map((m) => ({ title: m.title, sourceType: m.sourceType, score: Number(m.score.toFixed(2)) })),
      proposedActions: actions,
    });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('AI agent error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 3. Execute an Approved Agent Action
const executeActionSchema = z.object({
  type: z.enum(['create_reminder', 'create_brand', 'create_campaign', 'log_outreach']),
  payload: z.record(z.string(), z.unknown()),
});

router.post('/agent/execute', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = executeActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid action payload.' });
    return;
  }

  try {
    const user = await resolveUser(req);
    const { type, payload } = parsed.data;
    const today = new Date().toISOString().slice(0, 10);

    if (type === 'create_reminder') {
      const title = String(payload['title'] ?? '').trim().slice(0, 180);
      if (!title) {
        res.status(400).json({ error: 'Reminder title is required.' });
        return;
      }
      const rawDate = String(payload['dueDate'] ?? today);
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;
      const rawTime = String(payload['dueTime'] ?? '10:00');
      const dueTime = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : '10:00';
      const rawCat = String(payload['category'] ?? 'follow_up');
      const category = ['deadline', 'follow_up', 'payment', 'deliverable'].includes(rawCat)
        ? rawCat
        : 'follow_up';
      let campaignId: number | null = null;
      const candId = Number(payload['campaignId']);
      if (Number.isInteger(candId) && candId > 0) {
        const owned = await findOwnedCampaign(user.id, candId);
        if (owned) campaignId = owned.id;
      }
      const created = await createReminder(user.id, {
        campaignId,
        title,
        category,
        dueDate,
        dueTime,
      });
      await logAiAction(user.id, 'reminder_created', `Scheduled reminder: ${title}`, created);
      res.status(201).json({ ok: true, kind: 'reminder', record: created });
      return;
    }

    if (type === 'create_brand') {
      const name = String(payload['name'] ?? '').trim().slice(0, 100);
      if (!name) {
        res.status(400).json({ error: 'Brand name is required.' });
        return;
      }
      const created = await createBrand(user.id, {
        name,
        handle: String(payload['handle'] ?? '').slice(0, 60),
        category: String(payload['category'] ?? 'Lifestyle').slice(0, 60),
        website: '',
        contactName: String(payload['contactName'] ?? '').slice(0, 100),
        contactEmail: String(payload['contactEmail'] ?? '').slice(0, 160),
        tier: ['Flagship', 'Partner', 'Prospect'].includes(String(payload['tier']))
          ? String(payload['tier'])
          : 'Partner',
        notes: String(payload['notes'] ?? '').slice(0, 1500),
        coverKey: 'monogram',
      });
      await logAiAction(user.id, 'brand_created', `Added brand profile: ${name}`, created);
      res.status(201).json({ ok: true, kind: 'brand', record: created });
      return;
    }

    if (type === 'create_campaign') {
      const title = String(payload['title'] ?? '').trim().slice(0, 140);
      if (!title) {
        res.status(400).json({ error: 'Campaign title is required.' });
        return;
      }
      let brandId = Number(payload['brandId']);
      if (!Number.isInteger(brandId) || brandId <= 0 || !(await findOwnedBrand(user.id, brandId))) {
        const brandName = String(payload['brandName'] ?? '').trim();
        const existingBrands = await db
          .select()
          .from(brands)
          .where(eq(brands.userId, user.id));
        const match = brandName
          ? existingBrands.find((b) => b.name.toLowerCase() === brandName.toLowerCase())
          : existingBrands[0];
        if (match) {
          brandId = match.id;
        } else {
          const createdBrand = await createBrand(user.id, {
            name: brandName || 'New Brand Partner',
            handle: String(payload['brandHandle'] ?? '').slice(0, 60),
            category: 'Lifestyle',
            website: '',
            contactName: '',
            contactEmail: '',
            tier: 'Prospect',
            notes: '',
            coverKey: 'monogram',
          });
          brandId = createdBrand.id;
        }
      }
      const amount = Number(payload['amount'] ?? 0);
      const amountCents = Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : 0;
      const rawDeadline = payload['deadline'] ? String(payload['deadline']) : null;
      const deadline = rawDeadline && /^\d{4}-\d{2}-\d{2}$/.test(rawDeadline) ? rawDeadline : null;
      const created = await createCampaign(user.id, {
        brandId,
        title,
        stage: ['lead', 'outreach', 'replied', 'negotiating', 'active', 'delivered', 'paid'].includes(
          String(payload['stage']),
        )
          ? String(payload['stage'])
          : 'outreach',
        priority: ['high', 'medium', 'low'].includes(String(payload['priority']))
          ? String(payload['priority'])
          : 'medium',
        amountCents,
        currency: user.defaultCurrency || 'USD',
        paymentStatus: 'unpaid',
        paymentDueDate: null,
        deadline,
        briefSummary: String(payload['briefSummary'] ?? '').slice(0, 2000),
        usageRights: String(payload['usageRights'] ?? '').slice(0, 300),
      });
      await logAiAction(user.id, 'campaign_created', `Created campaign: ${title}`, created);
      res.status(201).json({ ok: true, kind: 'campaign', record: created });
      return;
    }

    if (type === 'log_outreach') {
      const campaignId = Number(payload['campaignId']);
      if (!Number.isInteger(campaignId) || !(await findOwnedCampaign(user.id, campaignId))) {
        res.status(404).json({ error: 'Target campaign not found for outreach log.' });
        return;
      }
      const body = String(payload['body'] ?? '').trim().slice(0, 3000);
      if (!body) {
        res.status(400).json({ error: 'Message body is required.' });
        return;
      }
      const created = await createOutreachMessage(user.id, {
        campaignId,
        direction: payload['direction'] === 'inbound' ? 'inbound' : 'outbound',
        channel: ['Email', 'Instagram DM', 'Agency Portal', 'WhatsApp'].includes(
          String(payload['channel']),
        )
          ? String(payload['channel'])
          : 'Email',
        subject: String(payload['subject'] ?? '').slice(0, 180),
        body,
        replyStatus: payload['direction'] === 'inbound' ? 'replied' : 'awaiting',
        followUpDate: null,
      });
      await logAiAction(user.id, 'outreach_logged', `Logged outreach on campaign #${campaignId}`, created);
      res.status(201).json({ ok: true, kind: 'outreach', record: created });
      return;
    }

    res.status(400).json({ error: 'Unsupported action type.' });
  } catch (error) {
    console.error('Execute AI action error:', error);
    res.status(500).json({ error: 'Failed to execute approved action.' });
  }
});

// 4. Daily AI Business Briefing
router.post('/briefing', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveUser(req);
    const ws = await getWorkspaceForUser(user.id);
    const snapshot = buildWorkspaceSnapshot(user, ws);

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction:
        'Generate a concise, high-signal daily executive briefing for an Instagram creator using ONLY the supplied workspace snapshot. Highlight urgent deadlines, unpaid invoices, unanswered outreach, and 3 concrete next actions.',
      input: JSON.stringify(snapshot),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            summary: { type: 'string' },
            priorities: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  detail: { type: 'string' },
                  urgency: { type: 'string', enum: ['high', 'medium', 'low'] },
                },
                required: ['title', 'detail', 'urgency'],
              },
            },
            recommendedActions: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['headline', 'summary', 'priorities', 'recommendedActions'],
        },
      },
    });

    const reportData = parseJsonSafe<Record<string, unknown>>(interaction.output_text, {
      headline: 'Daily creator briefing',
      summary: interaction.output_text || 'Workspace reviewed.',
      priorities: [],
      recommendedActions: [],
    });

    const [saved] = await db
      .insert(intelligenceReports)
      .values({
        userId: user.id,
        reportType: 'daily_briefing',
        title: String(reportData['headline'] ?? 'Daily Briefing'),
        contentJson: JSON.stringify(reportData),
      })
      .returning();

    await logAiAction(user.id, 'briefing_generated', 'Generated daily business briefing', {
      reportId: saved.id,
    });

    res.json({ report: saved, data: reportData });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Briefing error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 5. AI Deal Intelligence
const dealSchema = z.object({
  campaignId: z.number().int().positive().optional(),
  offerText: z.string().trim().max(5000).optional(),
});

router.post('/deal-intelligence', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = dealSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a campaign or offer text to analyze.' });
    return;
  }

  try {
    const user = await resolveUser(req);
    const ws = await getWorkspaceForUser(user.id);
    const camp = parsed.data.campaignId
      ? ws.campaigns.find((c) => c.id === parsed.data.campaignId)
      : undefined;
    if (parsed.data.campaignId && !camp) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const brand = camp ? ws.brands.find((b) => b.id === camp.brandId) : undefined;
    const deliverables = camp ? ws.deliverables.filter((d) => d.campaignId === camp.id) : [];

    const context = {
      creatorCurrency: user.defaultCurrency,
      campaign: camp
        ? {
            title: camp.title,
            brand: brand?.name ?? 'Unknown',
            rate: camp.amountCents / 100,
            currency: camp.currency,
            stage: camp.stage,
            deadline: camp.deadline,
            paymentStatus: camp.paymentStatus,
            paymentDueDate: camp.paymentDueDate,
            usageRights: camp.usageRights,
            briefSummary: camp.briefSummary,
            deliverables: deliverables.map((d) => `${d.format}: ${d.title}`),
          }
        : null,
      offerText: parsed.data.offerText ?? '',
      historicalAverageRate:
        ws.campaigns.length > 0
          ? Math.round(
              ws.campaigns.reduce((s, c) => s + c.amountCents, 0) / ws.campaigns.length / 100,
            )
          : 0,
    };

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction:
        'You are a talent manager analyzing an Instagram creator sponsorship deal. Identify missing contract clauses, payment risk, usage rights gaps, and practical counter-offer levers. Never fabricate industry benchmarks as exact creator facts.',
      input: JSON.stringify(context),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            riskLevel: { type: 'string', enum: ['low', 'moderate', 'high'] },
            dealScore: { type: 'number' },
            verdict: { type: 'string' },
            missingTerms: { type: 'array', items: { type: 'string' } },
            paymentNotes: { type: 'array', items: { type: 'string' } },
            negotiationRecommendations: { type: 'array', items: { type: 'string' } },
            suggestedCounterOffer: { type: 'string' },
          },
          required: [
            'riskLevel',
            'dealScore',
            'verdict',
            'missingTerms',
            'paymentNotes',
            'negotiationRecommendations',
            'suggestedCounterOffer',
          ],
        },
      },
    });

    const data = parseJsonSafe<Record<string, unknown>>(interaction.output_text, {
      riskLevel: 'moderate',
      dealScore: 60,
      verdict: interaction.output_text || 'Analysis completed.',
      missingTerms: [],
      paymentNotes: [],
      negotiationRecommendations: [],
      suggestedCounterOffer: '',
    });

    const [saved] = await db
      .insert(intelligenceReports)
      .values({
        userId: user.id,
        campaignId: camp?.id ?? null,
        reportType: 'deal_intelligence',
        title: camp ? `Deal check: ${camp.title}` : 'Offer review',
        contentJson: JSON.stringify(data),
      })
      .returning();

    await logAiAction(
      user.id,
      'deal_analyzed',
      camp ? `Analyzed deal terms for ${camp.title}` : 'Analyzed pasted brand offer',
      { reportId: saved.id },
    );

    res.json({ report: saved, data });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Deal intelligence error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 6. AI Negotiation Copilot
const copilotSchema = z.object({
  campaignId: z.number().int().positive(),
  intent: z.enum(['pitch', 'follow_up', 'counter_offer', 'accept', 'invoice_reminder']),
  tone: z.enum(['executive', 'warm', 'concise', 'firm']).default('executive'),
  customNote: z.string().trim().max(1000).default(''),
});

router.post('/negotiation-copilot', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = copilotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a valid campaign and draft intent.' });
    return;
  }

  try {
    const user = await resolveUser(req);
    const ws = await getWorkspaceForUser(user.id);
    const camp = ws.campaigns.find((c) => c.id === parsed.data.campaignId);
    if (!camp) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const brand = ws.brands.find((b) => b.id === camp.brandId);
    const thread = ws.outreachMessages.filter((m) => m.campaignId === camp.id).slice(0, 6);
    const dels = ws.deliverables.filter((d) => d.campaignId === camp.id);

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction:
        'Draft a ready-to-send email/DM for an Instagram creator using the exact campaign context, contact name, deliverables, rate, and usage rights. Keep it natural, human, and free of placeholder brackets where real data exists.',
      input: JSON.stringify({
        creator: { name: user.displayName, handle: user.handle, niche: user.niche },
        brand: {
          name: brand?.name,
          contactName: brand?.contactName,
          contactEmail: brand?.contactEmail,
        },
        campaign: {
          title: camp.title,
          stage: camp.stage,
          rate: `${camp.currency} ${camp.amountCents / 100}`,
          deadline: camp.deadline,
          paymentStatus: camp.paymentStatus,
          paymentDueDate: camp.paymentDueDate,
          usageRights: camp.usageRights,
          briefSummary: camp.briefSummary,
        },
        deliverables: dels.map((d) => `${d.format}: ${d.title}`),
        recentMessages: thread.map((m) => ({
          direction: m.direction,
          channel: m.channel,
          subject: m.subject,
          body: m.body.slice(0, 300),
        })),
        intent: parsed.data.intent,
        tone: parsed.data.tone,
        customNote: parsed.data.customNote,
      }),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            subject: { type: 'string' },
            body: { type: 'string' },
            talkingPoints: { type: 'array', items: { type: 'string' } },
          },
          required: ['subject', 'body', 'talkingPoints'],
        },
      },
    });

    const draft = parseJsonSafe<{ subject: string; body: string; talkingPoints: string[] }>(
      interaction.output_text,
      {
        subject: `Re: ${camp.title}`,
        body: interaction.output_text || '',
        talkingPoints: [],
      },
    );

    await logAiAction(
      user.id,
      'negotiation_draft',
      `Drafted ${parsed.data.intent.replace('_', ' ')} for ${camp.title}`,
      { campaignId: camp.id },
    );

    res.json({ draft });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Negotiation copilot error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 7. Multimodal AI Extraction (Screenshots, PDFs, Images, Audio, Pasted Email)
const ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/m4a',
  'audio/ogg',
];

const extractSchema = z.object({
  title: z.string().trim().max(140).default('Uploaded brief'),
  text: z.string().trim().max(8000).optional(),
  fileBase64: z.string().max(12_000_000).optional(),
  mimeType: z.string().optional(),
});

router.post('/multimodal-extract', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = extractSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid upload payload.' });
    return;
  }

  try {
    const user = await resolveUser(req);
    const { title, text, fileBase64, mimeType } = parsed.data;
    if (!text && !fileBase64) {
      res.status(400).json({ error: 'Upload a screenshot, PDF, voice clip, or paste text.' });
      return;
    }

    let sourceType = 'note';
    let transcriptText = text ?? '';
    const blocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string }
    > = [];

    if (fileBase64 && mimeType) {
      const normalizedMime = mimeType === 'audio/mp3' ? 'audio/mpeg' : mimeType;
      if (!ALLOWED_MIME_TYPES.includes(normalizedMime) && !ALLOWED_MIME_TYPES.includes(mimeType)) {
        res.status(400).json({ error: 'Unsupported file type. Use PNG, JPG, WebP, PDF, or audio.' });
        return;
      }

      if (normalizedMime.startsWith('audio/')) {
        sourceType = 'voice_note';
        const trans = await audioAi.interactions.create({
          model: TRANSCRIBE_MODEL,
          input: [
            { type: 'audio', mime_type: normalizedMime, data: fileBase64 },
            { type: 'text', text: 'Transcribe this creator voice note or brand call recording accurately.' },
          ],
          store: false,
        });
        transcriptText = [transcriptText, trans.output_text ?? ''].filter(Boolean).join('\n\n');
      } else if (normalizedMime === 'application/pdf') {
        sourceType = 'pdf';
        blocks.push({ type: 'document', mime_type: 'application/pdf', data: fileBase64 });
      } else {
        sourceType = 'image';
        blocks.push({ type: 'image', mime_type: normalizedMime, data: fileBase64 });
      }
    }

    blocks.push({
      type: 'text',
      text: `Extract structured brand collaboration details from this input (${sourceType}). ${
        transcriptText ? `\n\nText/Transcript:\n${transcriptText}` : ''
      }\nReturn clean extracted fields and a plain text summary for the creator's Business Brain. Do not invent numbers not present in the source.`,
    });

    const extraction = await ai.interactions.create({
      model: TEXT_MODEL,
      input: blocks,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            brandName: { type: 'string' },
            campaignTitle: { type: 'string' },
            contactName: { type: 'string' },
            contactEmail: { type: 'string' },
            proposedAmount: { type: 'number' },
            currency: { type: 'string' },
            deliverables: { type: 'array', items: { type: 'string' } },
            deadline: { type: 'string' },
            usageRights: { type: 'string' },
            paymentTerms: { type: 'string' },
            summary: { type: 'string' },
            rawExtractedText: { type: 'string' },
          },
          required: ['brandName', 'campaignTitle', 'summary', 'rawExtractedText'],
        },
      },
    });

    const extracted = parseJsonSafe<Record<string, unknown>>(extraction.output_text, {
      brandName: '',
      campaignTitle: title,
      summary: extraction.output_text || 'Extraction completed.',
      rawExtractedText: transcriptText,
    });

    const docBody = String(extracted['rawExtractedText'] || transcriptText || extracted['summary'] || '').slice(
      0,
      10000,
    );
    const embedding = await embedText(`${title}\n${docBody}`);

    const [savedDoc] = await db
      .insert(businessDocuments)
      .values({
        userId: user.id,
        title: String(extracted['campaignTitle'] || title).slice(0, 140),
        sourceType,
        extractedText: docBody,
        embeddingJson: JSON.stringify(embedding),
      })
      .returning({
        id: businessDocuments.id,
        campaignId: businessDocuments.campaignId,
        title: businessDocuments.title,
        sourceType: businessDocuments.sourceType,
        extractedText: businessDocuments.extractedText,
        createdAt: businessDocuments.createdAt,
      });

    await logAiAction(
      user.id,
      'multimodal_extracted',
      `Extracted ${sourceType}: ${savedDoc.title}`,
      { documentId: savedDoc.id },
    );

    res.json({ extracted, document: savedDoc, transcript: transcriptText });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Multimodal extract error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 8. AI Content Intelligence (Reel frame/clip or script + caption)
const contentIntelSchema = z.object({
  title: z.string().trim().max(140).default('Reel review'),
  hook: z.string().trim().max(500).default(''),
  caption: z.string().trim().max(2500).default(''),
  metricsNote: z.string().trim().max(600).default(''),
  fileBase64: z.string().max(12_000_000).optional(),
  mimeType: z.string().optional(),
});

router.post('/content-intelligence', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = contentIntelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a caption, hook, or media clip to review.' });
    return;
  }

  try {
    const user = await resolveUser(req);
    const { title, hook, caption, metricsNote, fileBase64, mimeType } = parsed.data;
    if (!hook && !caption && !fileBase64) {
      res.status(400).json({ error: 'Add a hook, caption, screenshot, or short video clip.' });
      return;
    }

    const input: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'video'; mime_type: string; data: string }
    > = [];

    if (fileBase64 && mimeType) {
      if (mimeType.startsWith('image/')) {
        input.push({ type: 'image', mime_type: mimeType, data: fileBase64 });
      } else if (mimeType.startsWith('video/')) {
        input.push({ type: 'video', mime_type: mimeType, data: fileBase64 });
      }
    }

    input.push({
      type: 'text',
      text: `Analyze this Instagram Reel / content draft.\nTitle: ${title}\nOpening Hook: ${hook}\nCaption: ${caption}\nCreator-Provided Performance Context: ${metricsNote || 'None supplied'}\nProvide specific, actionable critique on opening hook, pacing/scene transitions, caption CTA, and 3 concrete rewrites. Never invent performance metrics.`,
    });

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      input,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            hookAssessment: { type: 'string' },
            pacingNotes: { type: 'string' },
            captionCritique: { type: 'string' },
            improvedHooks: { type: 'array', items: { type: 'string' } },
            ctaSuggestion: { type: 'string' },
            brandReadinessNotes: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'hookAssessment',
            'pacingNotes',
            'captionCritique',
            'improvedHooks',
            'ctaSuggestion',
            'brandReadinessNotes',
          ],
        },
      },
    });

    const analysis = parseJsonSafe<Record<string, unknown>>(interaction.output_text, {
      hookAssessment: interaction.output_text || '',
      pacingNotes: '',
      captionCritique: '',
      improvedHooks: [],
      ctaSuggestion: '',
      brandReadinessNotes: [],
    });

    await logAiAction(user.id, 'content_analyzed', `Reviewed content: ${title}`, {});
    res.json({ analysis });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Content intelligence error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 9. Voice Assistant (Speech -> Transcribe -> Business Brain -> TTS WAV)
const voiceSchema = z.object({
  audioBase64: z.string().min(16).max(12_000_000),
  mimeType: z.string().default('audio/webm'),
});

router.post('/voice-turn', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = voiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid voice recording payload.' });
    return;
  }

  try {
    const user = await resolveUser(req);
    const normalizedMime =
      parsed.data.mimeType === 'audio/mp3' ? 'audio/mpeg' : parsed.data.mimeType.split(';')[0];

    const trans = await audioAi.interactions.create({
      model: TRANSCRIBE_MODEL,
      input: [
        { type: 'audio', mime_type: normalizedMime, data: parsed.data.audioBase64 },
        { type: 'text', text: 'Transcribe this spoken question verbatim.' },
      ],
      store: false,
    });
    const transcript = (trans.output_text ?? '').trim();
    if (!transcript) {
      res.status(400).json({ error: 'No speech detected in the recording.' });
      return;
    }

    const ws = await getWorkspaceForUser(user.id);
    const snapshot = buildWorkspaceSnapshot(user, ws);

    const answer = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction:
        'Answer the creator concisely in 2 to 4 crisp spoken sentences based strictly on their live business snapshot. No markdown symbols or bullet characters.',
      input: `BUSINESS SNAPSHOT:\n${JSON.stringify(snapshot)}\n\nQUESTION: ${transcript}`,
      store: false,
    });

    const replyText = (answer.output_text ?? 'I reviewed your workspace and did not find matching details.').trim();

    let audioBase64: string | null = null;
    try {
      const tts = await audioAi.interactions.create({
        model: TTS_MODEL,
        input: [
          {
            type: 'text',
            text: replyText.slice(0, 800),
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Calm, confident, executive assistant tone',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language: 'en-US', voice: 'Kore' }],
        },
        store: false,
      });
      audioBase64 = tts.output_audio?.data ?? null;
    } catch (ttsErr) {
      console.warn('TTS synthesis skipped:', ttsErr);
    }

    await logAiAction(user.id, 'voice_query', `Voice query: ${transcript.slice(0, 80)}`, {});
    res.json({ transcript, replyText, audioWavBase64: audioBase64 });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Voice assistant error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 10. Text-to-Speech endpoint (briefings/replies)
router.post('/tts', requireAuth, async (req: AuthRequest, res: Response) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1200) : '';
  if (!text) {
    res.status(400).json({ error: 'Text is required for speech playback.' });
    return;
  }
  try {
    await resolveUser(req);
    const tts = await audioAi.interactions.create({
      model: TTS_MODEL,
      input: [
        {
          type: 'text',
          text,
          annotations: [
            { type: 'speech_metadata', style: 'Clear, calm, modern studio briefing' },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ language: 'en-US', voice: 'Kore' }],
      },
      store: false,
    });
    const data = tts.output_audio?.data;
    if (!data) {
      res.status(502).json({ error: 'Audio synthesis did not return audio data.' });
      return;
    }
    res.json({ audioWavBase64: data });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('TTS error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 11. Predictive Creator Analytics (Real PostgreSQL history + optional IG Insights input)
const analyticsSchema = z.object({
  followers: z.number().min(0).optional(),
  avgReach: z.number().min(0).optional(),
  avgEngagementRate: z.number().min(0).max(100).optional(),
  monthlyPostingGoal: z.number().min(0).max(200).optional(),
});

router.post('/predictive-analytics', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = analyticsSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid analytics input values.' });
    return;
  }
  try {
    const user = await resolveUser(req);
    const ws = await getWorkspaceForUser(user.id);
    const snapshot = buildWorkspaceSnapshot(user, ws);

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction:
        'Analyze this creator’s REAL historical pipeline and payment data plus any supplied Instagram Insights numbers. Identify trends, revenue concentration, cash-flow bottlenecks, and forecast ranges with explicit uncertainty notes. Never invent fake metrics.',
      input: JSON.stringify({
        workspace: snapshot,
        creatorEnteredInsights: parsed.data,
      }),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            confidenceNote: { type: 'string' },
            projected30DayRange: { type: 'string' },
            trends: { type: 'array', items: { type: 'string' } },
            risks: { type: 'array', items: { type: 'string' } },
            opportunities: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'headline',
            'confidenceNote',
            'projected30DayRange',
            'trends',
            'risks',
            'opportunities',
          ],
        },
      },
    });

    const data = parseJsonSafe<Record<string, unknown>>(interaction.output_text, {
      headline: 'Revenue & pipeline forecast',
      confidenceNote: 'Based on your current PostgreSQL pipeline records.',
      projected30DayRange: 'Insufficient closed history for range',
      trends: [],
      risks: [],
      opportunities: [],
    });

    const [saved] = await db
      .insert(intelligenceReports)
      .values({
        userId: user.id,
        reportType: 'predictive_analytics',
        title: String(data['headline'] ?? 'Predictive Analytics'),
        contentJson: JSON.stringify(data),
      })
      .returning();

    await logAiAction(user.id, 'analytics_generated', 'Generated predictive pipeline forecast', {
      reportId: saved.id,
    });

    res.json({ report: saved, data });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Predictive analytics error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 12. Smart Inbox Intelligence (classifies real Gmail messages fetched with user OAuth token)
const inboxSchema = z.object({
  messages: z
    .array(
      z.object({
        id: z.string().max(120),
        from: z.string().max(240),
        subject: z.string().max(300),
        date: z.string().max(100),
        snippet: z.string().max(2000),
      }),
    )
    .max(25),
});

async function classifyInboxMessagesWithGemini(messages: Array<{
  id: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  isUnread?: boolean;
}>) {
  if (messages.length === 0) return [];

  const interaction = await ai.interactions.create({
    model: FAST_MODEL,
    system_instruction:
      'Classify each email for an Instagram creator. Detect brand collaboration offers, sponsorship opportunities, negotiation conversations, payment updates, and unanswered collaboration follow-ups. Extract brand name, rate, deliverables, and deadline only if explicitly mentioned. Mark needsReply=true for active brand inquiries, negotiations, or unread follow-ups.',
    input: JSON.stringify(messages),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            messageId: { type: 'string' },
            classification: {
              type: 'string',
              enum: ['offer', 'negotiation', 'payment', 'follow_up', 'other'],
            },
            brandName: { type: 'string' },
            proposedRate: { type: 'string' },
            deliverables: { type: 'string' },
            deadline: { type: 'string' },
            needsReply: { type: 'boolean' },
            urgency: { type: 'string', enum: ['high', 'medium', 'low'] },
            summary: { type: 'string' },
          },
          required: [
            'messageId',
            'classification',
            'brandName',
            'needsReply',
            'urgency',
            'summary',
          ],
        },
      },
    },
  });

  const classified = parseJsonSafe<
    Array<{
      messageId: string;
      classification: 'offer' | 'negotiation' | 'payment' | 'follow_up' | 'other';
      brandName: string;
      proposedRate?: string;
      deliverables?: string;
      deadline?: string;
      needsReply: boolean;
      urgency: 'high' | 'medium' | 'low';
      summary: string;
    }>
  >(interaction.output_text, []);

  const byId = new Map(messages.map((m) => [m.id, m]));
  return classified.map((item) => {
    const orig = byId.get(item.messageId);
    return {
      messageId: item.messageId,
      from: orig?.from ?? '',
      subject: orig?.subject ?? '',
      date: orig?.date ?? '',
      snippet: orig?.snippet ?? '',
      classification: item.classification,
      brandName: item.brandName || '',
      proposedRate: item.proposedRate || '',
      deliverables: item.deliverables || '',
      deadline: item.deadline || '',
      needsReply: Boolean(item.needsReply),
      urgency: item.urgency,
      summary: item.summary,
    };
  });
}

router.post('/inbox-analyze', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = inboxSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid inbox message list.' });
    return;
  }

  try {
    const user = await resolveUser(req);
    const analyzed = await classifyInboxMessagesWithGemini(parsed.data.messages);

    await logAiAction(
      user.id,
      'inbox_classified',
      `Scanned ${parsed.data.messages.length} Gmail threads (${analyzed.filter((a) => a.classification === 'offer').length} offers found)`,
      {},
    );

    res.json({ analyzed });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Inbox analysis error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 12b. Server-side Gmail Smart Inbox Scan (receives short-lived access token via header, never persists or logs it)
router.post('/inbox-scan', requireAuth, async (req: AuthRequest, res: Response) => {
  const gmailToken = String(req.headers['x-gmail-access-token'] ?? '').trim();
  if (!gmailToken) {
    res.status(401).json({
      errorCode: 'token_expired',
      errorTitle: 'Gmail permission required',
      error: 'No active Gmail access token was provided. Click Connect Gmail & Scan to authorize read-only access.',
    });
    return;
  }

  try {
    const user = await resolveUser(req);
    let snapshot: { connectedEmail: string; messages: GmailHeaderMessage[] };
    try {
      snapshot = await fetchGmailInboxSnapshot(gmailToken);
    } catch (err) {
      if (err instanceof GmailApiFailureError) {
        console.error('Gmail API scan error:', {
          userId: user.id,
          code: err.parsed.errorCode,
          reason: err.parsed.googleReason,
          status: err.parsed.httpStatus,
        });
        res.status(err.parsed.httpStatus).json({
          errorCode: err.parsed.errorCode,
          errorTitle: err.parsed.errorTitle,
          error: err.parsed.message,
          googleReason: err.parsed.googleReason,
        });
        return;
      }
      throw err;
    }

    const analyzed = await classifyInboxMessagesWithGemini(snapshot.messages);
    const scannedAt = new Date().toISOString();
    const offerCount = analyzed.filter((a) => a.classification === 'offer').length;
    const relevantCount = analyzed.filter((a) => a.classification !== 'other').length;

    // Persist scan results per authenticated Creator_X user (never store OAuth tokens)
    const [scanReport] = await db
      .insert(intelligenceReports)
      .values({
        userId: user.id,
        reportType: 'smart_inbox_scan',
        title: `Inbox Scan · ${snapshot.connectedEmail || 'Gmail'}`,
        contentJson: JSON.stringify({
          connectedEmail: snapshot.connectedEmail,
          totalScanned: snapshot.messages.length,
          offerCount,
          relevantCount,
          scannedAt,
          analyzed,
        }),
      })
      .returning();

    await logAiAction(
      user.id,
      'inbox_classified',
      `Scanned ${snapshot.messages.length} Gmail messages from ${snapshot.connectedEmail || 'Gmail'} (${offerCount} offers, ${relevantCount} relevant)`,
      { reportId: scanReport?.id ?? null, totalScanned: snapshot.messages.length },
    );

    res.json({
      connectedEmail: snapshot.connectedEmail,
      totalScanned: snapshot.messages.length,
      offerCount,
      relevantCount,
      scannedAt,
      analyzed,
      reportId: scanReport?.id ?? null,
    });
  } catch (error) {
    const mapped = formatGeminiError(error);
    console.error('Inbox scan error:', error);
    res.status(mapped.status).json({
      errorCode: 'gmail_api_error',
      errorTitle: 'Smart Inbox scan failed',
      error: mapped.message,
    });
  }
});

// 12c. Persistent per-user Smart Inbox scan history (strictly isolated by userId)
router.get('/inbox-history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveUser(req);
    const rows = await db
      .select()
      .from(intelligenceReports)
      .where(
        and(
          eq(intelligenceReports.userId, user.id),
          eq(intelligenceReports.reportType, 'smart_inbox_scan'),
        ),
      )
      .orderBy(desc(intelligenceReports.createdAt))
      .limit(10);

    const history = rows.map((row) => {
      const data = parseJsonSafe<{
        connectedEmail?: string;
        totalScanned?: number;
        offerCount?: number;
        relevantCount?: number;
        scannedAt?: string;
        analyzed?: unknown[];
      }>(row.contentJson, {});
      return {
        id: row.id,
        title: row.title,
        connectedEmail: data.connectedEmail ?? '',
        totalScanned: data.totalScanned ?? 0,
        offerCount: data.offerCount ?? 0,
        relevantCount: data.relevantCount ?? 0,
        scannedAt: data.scannedAt ?? row.createdAt.toISOString(),
        analyzed: Array.isArray(data.analyzed) ? data.analyzed : [],
      };
    });

    res.json({ history });
  } catch (error) {
    console.error('Failed to load inbox history:', error);
    res.status(500).json({ error: 'Could not load scan history.' });
  }
});

// 12d. Server-side Gmail token revocation (never stores or logs the token)
router.post('/inbox-revoke', requireAuth, async (req: AuthRequest, res: Response) => {
  const gmailToken = String(req.headers['x-gmail-access-token'] ?? '').trim();
  try {
    const user = await resolveUser(req);
    const revoked = gmailToken ? await revokeGoogleAccessToken(gmailToken) : false;
    await logAiAction(
      user.id,
      'gmail_disconnected',
      revoked
        ? 'Disconnected Gmail and revoked OAuth session token with Google'
        : 'Cleared active Gmail session in Creator_X',
      { revoked },
    );
    res.json({ ok: true, revoked });
  } catch (error) {
    console.error('Gmail revoke error:', error);
    res.status(500).json({ error: 'Could not revoke Gmail session.' });
  }
});

// 12e. Non-secret OAuth diagnostics (helps verify project/client/domain alignment)
router.get('/oauth-diagnostics', requireAuth, (req: AuthRequest, res: Response) => {
  const requestHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '').split(',')[0].trim();
  res.json({
    projectId: firebaseConfig.projectId,
    projectNumber: firebaseConfig.messagingSenderId,
    authDomain: firebaseConfig.authDomain,
    oauthClientId: firebaseConfig.oAuthClientId,
    expectedFirebaseRedirectUri: `https://${firebaseConfig.authDomain}/__/auth/handler`,
    currentHost: requestHost,
    gmailScope: INTEGRATION_REGISTRY.gmail.scopes[0],
    gmailScopeTier: INTEGRATION_REGISTRY.gmail.verificationTier,
    tokenStorageMode: 'client_in_memory_transient',
    serverOfflineOAuthConfigured: Boolean(process.env.GOOGLE_OAUTH_CLIENT_SECRET),
    publishingStatus: 'external_console_verification_required',
  });
});

// 13. Autonomous Workflow Engine CRUD + Manual/Event Runner
const automationCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  triggerType: z.enum([
    'stale_outreach',
    'upcoming_deadline',
    'overdue_payment',
    'unscheduled_deliverables',
  ]),
  enabled: z.boolean().default(true),
});

router.post('/automations', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = automationCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid automation name and trigger.' });
    return;
  }
  try {
    const user = await resolveUser(req);
    const [row] = await db
      .insert(automations)
      .values({
        userId: user.id,
        name: parsed.data.name,
        triggerType: parsed.data.triggerType,
        actionType: 'create_reminder',
        enabled: parsed.data.enabled,
        configJson: '{}',
      })
      .returning();
    await logAiAction(user.id, 'automation_created', `Created workflow: ${row.name}`, {
      automationId: row.id,
    });
    res.status(201).json({ automation: row });
  } catch (error) {
    console.error('Create automation error:', error);
    res.status(500).json({ error: 'Could not create automation.' });
  }
});

router.patch('/automations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid automation ID.' });
    return;
  }
  const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined;
  if (enabled === undefined) {
    res.status(400).json({ error: 'Provide enabled boolean.' });
    return;
  }
  try {
    const user = await resolveUser(req);
    const [row] = await db
      .update(automations)
      .set({ enabled })
      .where(and(eq(automations.id, id), eq(automations.userId, user.id)))
      .returning();
    if (!row) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }
    res.json({ automation: row });
  } catch (error) {
    console.error('Update automation error:', error);
    res.status(500).json({ error: 'Could not update automation.' });
  }
});

router.delete('/automations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid automation ID.' });
    return;
  }
  try {
    const user = await resolveUser(req);
    const [row] = await db
      .delete(automations)
      .where(and(eq(automations.id, id), eq(automations.userId, user.id)))
      .returning();
    if (!row) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }
    res.json({ deletedId: id });
  } catch (error) {
    console.error('Delete automation error:', error);
    res.status(500).json({ error: 'Could not delete automation.' });
  }
});

router.post('/automations/:id/run', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid automation ID.' });
    return;
  }
  try {
    const user = await resolveUser(req);
    const [rule] = await db
      .select()
      .from(automations)
      .where(and(eq(automations.id, id), eq(automations.userId, user.id)))
      .limit(1);
    if (!rule) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }

    const ws = await getWorkspaceForUser(user.id);
    const today = new Date().toISOString().slice(0, 10);
    const existingReminderTitles = new Set(
      ws.reminders.filter((r) => !r.isCompleted).map((r) => r.title.toLowerCase()),
    );

    const createdReminders: Array<typeof reminders.$inferSelect> = [];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

    if (rule.triggerType === 'stale_outreach') {
      const stale = ws.outreachMessages.filter(
        (m) => m.replyStatus === 'awaiting' || m.replyStatus === 'follow_up_needed',
      );
      for (const msg of stale.slice(0, 5)) {
        const camp = ws.campaigns.find((c) => c.id === msg.campaignId);
        const title = `Follow up on ${camp?.title ?? 'brand pitch'}`;
        if (existingReminderTitles.has(title.toLowerCase())) continue;
        const r = await createReminder(user.id, {
          campaignId: camp?.id ?? null,
          title,
          category: 'follow_up',
          dueDate: msg.followUpDate || tomorrow,
          dueTime: '10:00',
        });
        createdReminders.push(r);
        existingReminderTitles.add(title.toLowerCase());
      }
    } else if (rule.triggerType === 'upcoming_deadline') {
      const soonLimit = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const due = ws.campaigns.filter(
        (c) => c.deadline && c.deadline >= today && c.deadline <= soonLimit && c.stage !== 'paid',
      );
      for (const camp of due.slice(0, 5)) {
        const title = `Deadline check: ${camp.title}`;
        if (existingReminderTitles.has(title.toLowerCase())) continue;
        const r = await createReminder(user.id, {
          campaignId: camp.id,
          title,
          category: 'deadline',
          dueDate: camp.deadline!,
          dueTime: '09:00',
        });
        createdReminders.push(r);
        existingReminderTitles.add(title.toLowerCase());
      }
    } else if (rule.triggerType === 'overdue_payment') {
      const unpaid = ws.campaigns.filter(
        (c) =>
          (c.paymentStatus === 'invoiced' || c.paymentStatus === 'partial') &&
          c.paymentDueDate &&
          c.paymentDueDate <= today,
      );
      for (const camp of unpaid.slice(0, 5)) {
        const title = `Payment follow-up: ${camp.title}`;
        if (existingReminderTitles.has(title.toLowerCase())) continue;
        const r = await createReminder(user.id, {
          campaignId: camp.id,
          title,
          category: 'payment',
          dueDate: tomorrow,
          dueTime: '11:00',
        });
        createdReminders.push(r);
        existingReminderTitles.add(title.toLowerCase());
      }
    } else if (rule.triggerType === 'unscheduled_deliverables') {
      const open = ws.deliverables.filter((d) => d.status !== 'posted' && !d.dueDate);
      for (const d of open.slice(0, 5)) {
        const title = `Schedule due date: ${d.title}`;
        if (existingReminderTitles.has(title.toLowerCase())) continue;
        const r = await createReminder(user.id, {
          campaignId: d.campaignId,
          title,
          category: 'deliverable',
          dueDate: tomorrow,
          dueTime: '10:30',
        });
        createdReminders.push(r);
        existingReminderTitles.add(title.toLowerCase());
      }
    }

    const summary =
      createdReminders.length > 0
        ? `Created ${createdReminders.length} reminder${createdReminders.length === 1 ? '' : 's'} automatically.`
        : 'Checked workspace — no new reminders needed.';

    const now = new Date();
    const [updatedRule] = await db
      .update(automations)
      .set({ lastRunAt: now, runCount: rule.runCount + 1 })
      .where(eq(automations.id, rule.id))
      .returning();

    const [runRecord] = await db
      .insert(automationRuns)
      .values({
        userId: user.id,
        automationId: rule.id,
        status: 'completed',
        summary,
      })
      .returning();

    await logAiAction(user.id, 'automation_run', `${rule.name}: ${summary}`, {
      automationId: rule.id,
      createdCount: createdReminders.length,
    });

    res.json({
      automation: updatedRule,
      run: runRecord,
      createdReminders,
    });
  } catch (error) {
    console.error('Run automation error:', error);
    res.status(500).json({ error: 'Could not run automation.' });
  }
});

// Status note for paid video model capability
router.get('/video-status', requireAuth, (_req: AuthRequest, res: Response) => {
  res.json({
    promoVideoUrl: null,
    posterUrl: null,
    cloudVideoModelAvailable: false,
    note: 'Replaced with the monochrome Creator_X product architecture scene.',
  });
});

export { router as aiRouter };
