import { and, desc, eq, asc } from 'drizzle-orm';
import { db } from './index.ts';
import {
  brands,
  campaigns,
  deliverables,
  outreachMessages,
  reminders,
  users,
} from './schema.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('Database operation failed. Please try again later.', {
    cause: error,
  });
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
  avatarUrl?: string,
) {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing[0]) {
      const updates: { email: string; displayName?: string; avatarUrl?: string } = {
        email,
      };
      if (!existing[0].displayName && displayName) {
        updates.displayName = displayName;
      }
      if (!existing[0].avatarUrl && avatarUrl) {
        updates.avatarUrl = avatarUrl;
      }
      const updated = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, existing[0].id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || email.split('@')[0] || 'Creator',
        avatarUrl: avatarUrl || '',
        handle: '',
        niche: 'Lifestyle & Design',
        defaultCurrency: 'USD',
        newDealCurrency: 'USD',
        reportingCurrency: 'USD',
        autoConvertCurrency: true,
        showOriginalCurrencies: true,
        currencyOnboarded: false,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function updateUserProfile(
  userId: number,
  data: {
    displayName?: string;
    handle?: string;
    niche?: string;
    defaultCurrency?: string;
    newDealCurrency?: string;
    reportingCurrency?: string;
    autoConvertCurrency?: boolean;
    showOriginalCurrencies?: boolean;
    currencyOnboarded?: boolean;
  },
) {
  try {
    const [updated] = await db
      .update(users)
      .set(data)
      .where(eq(users.id, userId))
      .returning();
    return updated;
  } catch (error) {
    wrapDbError('updateUserProfile', error);
  }
}

export async function getWorkspaceForUser(userId: number) {
  try {
    const [
      brandRows,
      campaignRows,
      deliverableRows,
      outreachRows,
      reminderRows,
    ] = await Promise.all([
      db
        .select()
        .from(brands)
        .where(eq(brands.userId, userId))
        .orderBy(desc(brands.createdAt)),
      db
        .select()
        .from(campaigns)
        .where(eq(campaigns.userId, userId))
        .orderBy(desc(campaigns.updatedAt)),
      db
        .select()
        .from(deliverables)
        .where(eq(deliverables.userId, userId))
        .orderBy(asc(deliverables.dueDate), desc(deliverables.createdAt)),
      db
        .select()
        .from(outreachMessages)
        .where(eq(outreachMessages.userId, userId))
        .orderBy(desc(outreachMessages.sentAt)),
      db
        .select()
        .from(reminders)
        .where(eq(reminders.userId, userId))
        .orderBy(asc(reminders.isCompleted), asc(reminders.dueDate), asc(reminders.dueTime)),
    ]);

    return {
      brands: brandRows,
      campaigns: campaignRows,
      deliverables: deliverableRows,
      outreachMessages: outreachRows,
      reminders: reminderRows,
    };
  } catch (error) {
    wrapDbError('getWorkspaceForUser', error);
  }
}

export async function createBrand(
  userId: number,
  input: {
    name: string;
    handle: string;
    category: string;
    website: string;
    contactName: string;
    contactEmail: string;
    tier: string;
    notes: string;
    coverKey: string;
  },
) {
  try {
    const [row] = await db
      .insert(brands)
      .values({ ...input, userId })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('createBrand', error);
  }
}

export async function updateBrand(
  userId: number,
  brandId: number,
  input: Partial<{
    name: string;
    handle: string;
    category: string;
    website: string;
    contactName: string;
    contactEmail: string;
    tier: string;
    notes: string;
    coverKey: string;
  }>,
) {
  try {
    const [row] = await db
      .update(brands)
      .set(input)
      .where(and(eq(brands.id, brandId), eq(brands.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateBrand', error);
  }
}

export async function deleteBrand(userId: number, brandId: number) {
  try {
    const [row] = await db
      .delete(brands)
      .where(and(eq(brands.id, brandId), eq(brands.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('deleteBrand', error);
  }
}

export async function findOwnedBrand(userId: number, brandId: number) {
  try {
    const [row] = await db
      .select({ id: brands.id })
      .from(brands)
      .where(and(eq(brands.id, brandId), eq(brands.userId, userId)))
      .limit(1);
    return row ?? null;
  } catch (error) {
    wrapDbError('findOwnedBrand', error);
  }
}

export async function findOwnedCampaign(userId: number, campaignId: number) {
  try {
    const [row] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.userId, userId)))
      .limit(1);
    return row ?? null;
  } catch (error) {
    wrapDbError('findOwnedCampaign', error);
  }
}

export async function createCampaign(
  userId: number,
  input: {
    brandId: number;
    title: string;
    stage: string;
    priority: string;
    amountCents: number;
    currency: string;
    paymentStatus: string;
    paymentDueDate: string | null;
    deadline: string | null;
    briefSummary: string;
    usageRights: string;
  },
) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(campaigns)
      .values({
        ...input,
        userId,
        paidAt: input.paymentStatus === 'paid' ? now : null,
        lastContactAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('createCampaign', error);
  }
}

export async function updateCampaign(
  userId: number,
  campaignId: number,
  input: Partial<{
    brandId: number;
    title: string;
    stage: string;
    priority: string;
    amountCents: number;
    currency: string;
    paymentStatus: string;
    paymentDueDate: string | null;
    deadline: string | null;
    briefSummary: string;
    usageRights: string;
  }>,
) {
  try {
    const now = new Date();
    const patch: Record<string, unknown> = { ...input, updatedAt: now };
    if (input.paymentStatus === 'paid') {
      patch.paidAt = now;
    } else if (input.paymentStatus) {
      patch.paidAt = null;
    }
    const [row] = await db
      .update(campaigns)
      .set(patch)
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateCampaign', error);
  }
}

export async function deleteCampaign(userId: number, campaignId: number) {
  try {
    const [row] = await db
      .delete(campaigns)
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('deleteCampaign', error);
  }
}

export async function createDeliverable(
  userId: number,
  input: {
    campaignId: number;
    title: string;
    format: string;
    dueDate: string | null;
    status: string;
    postUrl: string;
  },
) {
  try {
    const [row] = await db
      .insert(deliverables)
      .values({ ...input, userId })
      .returning();
    await db
      .update(campaigns)
      .set({ updatedAt: new Date() })
      .where(
        and(eq(campaigns.id, input.campaignId), eq(campaigns.userId, userId)),
      );
    return row;
  } catch (error) {
    wrapDbError('createDeliverable', error);
  }
}

export async function updateDeliverable(
  userId: number,
  deliverableId: number,
  input: Partial<{
    title: string;
    format: string;
    dueDate: string | null;
    status: string;
    postUrl: string;
  }>,
) {
  try {
    const [row] = await db
      .update(deliverables)
      .set(input)
      .where(
        and(eq(deliverables.id, deliverableId), eq(deliverables.userId, userId)),
      )
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateDeliverable', error);
  }
}

export async function deleteDeliverable(userId: number, deliverableId: number) {
  try {
    const [row] = await db
      .delete(deliverables)
      .where(
        and(eq(deliverables.id, deliverableId), eq(deliverables.userId, userId)),
      )
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('deleteDeliverable', error);
  }
}

export async function createOutreachMessage(
  userId: number,
  input: {
    campaignId: number;
    direction: string;
    channel: string;
    subject: string;
    body: string;
    replyStatus: string;
    followUpDate: string | null;
  },
) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(outreachMessages)
      .values({ ...input, userId, sentAt: now })
      .returning();

    const campaignUpdate: { lastContactAt: Date; updatedAt: Date; stage?: string } = {
      lastContactAt: now,
      updatedAt: now,
    };
    const current = await findOwnedCampaign(userId, input.campaignId);
    if (current) {
      if (input.direction === 'inbound' && (current.stage === 'lead' || current.stage === 'outreach')) {
        campaignUpdate.stage = 'replied';
      } else if (input.direction === 'outbound' && current.stage === 'lead') {
        campaignUpdate.stage = 'outreach';
      }
    }

    await db
      .update(campaigns)
      .set(campaignUpdate)
      .where(
        and(eq(campaigns.id, input.campaignId), eq(campaigns.userId, userId)),
      );

    return row;
  } catch (error) {
    wrapDbError('createOutreachMessage', error);
  }
}

export async function updateOutreachReplyStatus(
  userId: number,
  messageId: number,
  replyStatus: string,
) {
  try {
    const [row] = await db
      .update(outreachMessages)
      .set({ replyStatus })
      .where(
        and(eq(outreachMessages.id, messageId), eq(outreachMessages.userId, userId)),
      )
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateOutreachReplyStatus', error);
  }
}

export async function deleteOutreachMessage(userId: number, messageId: number) {
  try {
    const [row] = await db
      .delete(outreachMessages)
      .where(
        and(eq(outreachMessages.id, messageId), eq(outreachMessages.userId, userId)),
      )
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('deleteOutreachMessage', error);
  }
}

export async function createReminder(
  userId: number,
  input: {
    campaignId: number | null;
    title: string;
    category: string;
    dueDate: string;
    dueTime: string;
  },
) {
  try {
    const [row] = await db
      .insert(reminders)
      .values({ ...input, userId, isCompleted: false })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('createReminder', error);
  }
}

export async function updateReminder(
  userId: number,
  reminderId: number,
  input: Partial<{
    title: string;
    category: string;
    dueDate: string;
    dueTime: string;
    isCompleted: boolean;
    campaignId: number | null;
  }>,
) {
  try {
    const [row] = await db
      .update(reminders)
      .set(input)
      .where(and(eq(reminders.id, reminderId), eq(reminders.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateReminder', error);
  }
}

export async function deleteReminder(userId: number, reminderId: number) {
  try {
    const [row] = await db
      .delete(reminders)
      .where(and(eq(reminders.id, reminderId), eq(reminders.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('deleteReminder', error);
  }
}

function addDaysIso(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

export async function seedSampleWorkspaceForUser(userId: number, currency: string) {
  try {
    const existingBrands = await db
      .select({ id: brands.id })
      .from(brands)
      .where(eq(brands.userId, userId))
      .limit(1);

    if (existingBrands.length > 0) {
      return { seeded: false };
    }

    const [brandNocturne, brandKov, brandVerve, brandSolstice] = await db
      .insert(brands)
      .values([
        {
          userId,
          name: 'Nocturne Skin',
          handle: '@nocturneskin',
          category: 'Skincare',
          website: 'https://example.com/nocturne',
          contactName: 'Clara Lindqvist',
          contactEmail: 'clara@nocturneskin.example',
          tier: 'Flagship',
          notes: 'Prefers moody natural lighting, amber textures, and calm voiceover pacing.',
          coverKey: 'skincare',
        },
        {
          userId,
          name: 'Kov Audio',
          handle: '@kovaudio',
          category: 'Audio & Tech',
          website: 'https://example.com/kov',
          contactName: 'Marcus Chen',
          contactEmail: 'partnerships@kovaudio.example',
          tier: 'Flagship',
          notes: 'Product launch window next week. Requires 4K horizontal B-roll cutdown.',
          coverKey: 'audio',
        },
        {
          userId,
          name: 'Verve Atelier',
          handle: '@verveatelier',
          category: 'Eyewear & Fashion',
          website: 'https://example.com/verve',
          contactName: 'Nadia Patel',
          contactEmail: 'nadia@verveatelier.example',
          tier: 'Partner',
          notes: 'Quarterly retainer interest. Strong engagement on minimalist styling Reels.',
          coverKey: 'monogram',
        },
        {
          userId,
          name: 'Solstice Roasters',
          handle: '@solsticeroast',
          category: 'Coffee & Lifestyle',
          website: 'https://example.com/solstice',
          contactName: 'Devon Brooks',
          contactEmail: 'devon@solsticeroast.example',
          tier: 'Prospect',
          notes: 'Warm morning desk ritual format performs best for their audience.',
          coverKey: 'monogram',
        },
      ])
      .returning();

    const [campSkincare, campAudio, campVerve, campCoffee, campWinter] = await db
      .insert(campaigns)
      .values([
        {
          userId,
          brandId: brandNocturne.id,
          title: 'Overnight Renewal Serum Launch',
          stage: 'active',
          priority: 'high',
          amountCents: 240000,
          currency,
          paymentStatus: 'invoiced',
          paymentDueDate: addDaysIso(14),
          deadline: addDaysIso(4),
          briefSummary: 'Evening skincare ritual Reel + 3-frame Story sequence with link sticker.',
          usageRights: '60 days paid social whitelisting',
        },
        {
          userId,
          brandId: brandKov.id,
          title: 'Studio One Wireless Debut',
          stage: 'negotiating',
          priority: 'high',
          amountCents: 320000,
          currency,
          paymentStatus: 'unpaid',
          paymentDueDate: addDaysIso(28),
          deadline: addDaysIso(9),
          briefSummary: 'Desk setup soundcheck Reel + 2 UGC studio stills for retail launch.',
          usageRights: '90 days organic + web PDP',
        },
        {
          userId,
          brandId: brandVerve.id,
          title: 'Monolith Frame Capsule',
          stage: 'outreach',
          priority: 'medium',
          amountCents: 165000,
          currency,
          paymentStatus: 'unpaid',
          paymentDueDate: null,
          deadline: addDaysIso(18),
          briefSummary: 'Outreach pitched for two architectural street-style Carousels.',
          usageRights: '30 days organic repost',
        },
        {
          userId,
          brandId: brandSolstice.id,
          title: 'Single Origin Cold Brew Series',
          stage: 'replied',
          priority: 'medium',
          amountCents: 120000,
          currency,
          paymentStatus: 'unpaid',
          paymentDueDate: null,
          deadline: addDaysIso(12),
          briefSummary: 'Brand replied asking for Q1 media kit and Reel engagement rate.',
          usageRights: '30 days organic',
        },
        {
          userId,
          brandId: brandNocturne.id,
          title: 'Barrier Cream Winter Edit',
          stage: 'paid',
          priority: 'low',
          amountCents: 185000,
          currency,
          paymentStatus: 'paid',
          paymentDueDate: addDaysIso(-5),
          paidAt: new Date(),
          deadline: addDaysIso(-12),
          briefSummary: 'Completed winter carousel and Story reminder set.',
          usageRights: '60 days organic',
        },
      ])
      .returning();

    await db.insert(deliverables).values([
      {
        userId,
        campaignId: campSkincare.id,
        title: '45s Evening Ritual Reel',
        format: 'Reel',
        dueDate: addDaysIso(4),
        status: 'in_production',
        postUrl: '',
      },
      {
        userId,
        campaignId: campSkincare.id,
        title: '3-Frame Texture Story Set',
        format: 'Story',
        dueDate: addDaysIso(5),
        status: 'pending',
        postUrl: '',
      },
      {
        userId,
        campaignId: campAudio.id,
        title: 'Studio Desk Reveal Reel',
        format: 'Reel',
        dueDate: addDaysIso(9),
        status: 'pending',
        postUrl: '',
      },
      {
        userId,
        campaignId: campAudio.id,
        title: 'Matte Hardware Stills (2x)',
        format: 'UGC',
        dueDate: addDaysIso(10),
        status: 'pending',
        postUrl: '',
      },
      {
        userId,
        campaignId: campWinter.id,
        title: 'Winter Routine Carousel',
        format: 'Carousel',
        dueDate: addDaysIso(-12),
        status: 'posted',
        postUrl: 'https://instagram.com',
      },
    ]);

    await db.insert(outreachMessages).values([
      {
        userId,
        campaignId: campSkincare.id,
        direction: 'inbound',
        channel: 'Email',
        subject: 'Final brief & invoice details',
        body: 'Loved your rough lighting storyboard. Proceed with filming and send over the Net-14 invoice once draft one is uploaded.',
        replyStatus: 'replied',
        followUpDate: null,
      },
      {
        userId,
        campaignId: campAudio.id,
        direction: 'outbound',
        channel: 'Email',
        subject: 'Re: Studio One rate card & 90-day usage',
        body: 'Shared updated package including the Reel, 2 RAW hardware stills, and 90-day PDP usage rights at $3,200.',
        replyStatus: 'awaiting',
        followUpDate: addDaysIso(2),
      },
      {
        userId,
        campaignId: campVerve.id,
        direction: 'outbound',
        channel: 'Instagram DM',
        subject: 'Monolith Capsule pitch',
        body: 'Hi Nadia — huge fan of the Monolith acetate drop. Would love to pitch a two-part architectural Carousel series for January.',
        replyStatus: 'follow_up_needed',
        followUpDate: addDaysIso(1),
      },
      {
        userId,
        campaignId: campCoffee.id,
        direction: 'inbound',
        channel: 'Email',
        subject: 'Re: Cold brew morning series',
        body: 'This fits our Q1 direction closely. Could you share your latest media kit and Story link-click averages?',
        replyStatus: 'replied',
        followUpDate: addDaysIso(2),
      },
    ]);

    await db.insert(reminders).values([
      {
        userId,
        campaignId: campSkincare.id,
        title: 'Upload Nocturne draft cut for approval',
        category: 'deliverable',
        dueDate: addDaysIso(2),
        dueTime: '14:00',
        isCompleted: false,
      },
      {
        userId,
        campaignId: campVerve.id,
        title: 'Follow up with Nadia on Monolith pitch',
        category: 'follow_up',
        dueDate: addDaysIso(1),
        dueTime: '10:30',
        isCompleted: false,
      },
      {
        userId,
        campaignId: campSkincare.id,
        title: 'Confirm Nocturne invoice payout received',
        category: 'payment',
        dueDate: addDaysIso(14),
        dueTime: '11:00',
        isCompleted: false,
      },
      {
        userId,
        campaignId: campAudio.id,
        title: 'Check Kov Audio response on usage rights',
        category: 'follow_up',
        dueDate: addDaysIso(3),
        dueTime: '09:30',
        isCompleted: false,
      },
    ]);

    return { seeded: true };
  } catch (error) {
    wrapDbError('seedSampleWorkspaceForUser', error);
  }
}
