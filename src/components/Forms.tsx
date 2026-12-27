import { useEffect, useState, type FormEvent } from 'react';
import {
  PIPELINE_STAGES,
  type Brand,
  type BrandCoverKey,
  type BrandTier,
  type CreatorProfile,
  type PaymentStatus,
  type PipelineStage,
  type PriorityLevel,
} from '../types.ts';
import { SheetModal } from './SheetModal.tsx';
import { CreatorXLogo } from './CreatorXLogo.tsx';

interface BrandFormModalProps {
  open: boolean;
  editingBrand: Brand | null;
  onClose: () => void;
  onSubmit: (input: {
    name: string;
    handle: string;
    category: string;
    website: string;
    contactName: string;
    contactEmail: string;
    tier: BrandTier;
    notes: string;
    coverKey: BrandCoverKey;
  }) => Promise<void>;
}

export function BrandFormModal({
  open,
  editingBrand,
  onClose,
  onSubmit,
}: BrandFormModalProps) {
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [category, setCategory] = useState('Lifestyle');
  const [website, setWebsite] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [tier, setTier] = useState<BrandTier>('Partner');
  const [coverKey, setCoverKey] = useState<BrandCoverKey>('monogram');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingBrand) {
      setName(editingBrand.name);
      setHandle(editingBrand.handle);
      setCategory(editingBrand.category);
      setWebsite(editingBrand.website);
      setContactName(editingBrand.contactName);
      setContactEmail(editingBrand.contactEmail);
      setTier(editingBrand.tier);
      setCoverKey(editingBrand.coverKey);
      setNotes(editingBrand.notes);
    } else {
      setName('');
      setHandle('');
      setCategory('Lifestyle');
      setWebsite('');
      setContactName('');
      setContactEmail('');
      setTier('Partner');
      setCoverKey('monogram');
      setNotes('');
    }
  }, [open, editingBrand]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        handle: handle.trim(),
        category: category.trim() || 'Lifestyle',
        website: website.trim(),
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim(),
        tier,
        notes: notes.trim(),
        coverKey,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={editingBrand ? 'Edit brand profile' : 'Add brand'}
      subtitle="Keep brand contacts, handles, and creative preferences organized."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Brand name *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Nocturne Skin"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
            />
          </label>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Instagram handle</span>
            <input
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@brandhandle"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/50"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Category</span>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Skincare, Tech..."
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Relationship tier</span>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as BrandTier)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
            >
              <option value="Flagship" className="bg-[#0D0E11]">Flagship</option>
              <option value="Partner" className="bg-[#0D0E11]">Partner</option>
              <option value="Prospect" className="bg-[#0D0E11]">Prospect</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Contact name</span>
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Partnership lead"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Contact email</span>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="name@brand.com"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white"
            />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Website</span>
            <input
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://brand.com"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Card visual</span>
            <select
              value={coverKey}
              onChange={(e) => setCoverKey(e.target.value as BrandCoverKey)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
            >
              <option value="monogram" className="bg-[#0D0E11]">Minimal monogram</option>
              <option value="skincare" className="bg-[#0D0E11]">Beauty / Amber glass</option>
              <option value="audio" className="bg-[#0D0E11]">Tech / Matte slate</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className="text-xs text-zinc-400 block mb-1.5">Brand notes</span>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Preferred tone, past results, payment terms..."
            className="w-full p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 resize-none"
          />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[46px] rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
        >
          {saving ? 'Saving...' : editingBrand ? 'Save Brand' : 'Create Brand'}
        </button>
      </form>
    </SheetModal>
  );
}

interface CampaignFormModalProps {
  open: boolean;
  brands: Brand[];
  defaultBrandId: number | null;
  defaultCurrency: string;
  onClose: () => void;
  onOpenNewBrand: () => void;
  onSubmit: (input: {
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
  }) => Promise<void>;
}

export function CampaignFormModal({
  open,
  brands,
  defaultBrandId,
  defaultCurrency,
  onClose,
  onOpenNewBrand,
  onSubmit,
}: CampaignFormModalProps) {
  const [brandId, setBrandId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [stage, setStage] = useState<PipelineStage>('outreach');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [rateDollars, setRateDollars] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency || 'USD');
  const [deadline, setDeadline] = useState('');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [usageRights, setUsageRights] = useState('');
  const [briefSummary, setBriefSummary] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBrandId(
      defaultBrandId ? String(defaultBrandId) : brands[0] ? String(brands[0].id) : '',
    );
    setTitle('');
    setStage('outreach');
    setPriority('medium');
    setRateDollars('');
    setCurrency(defaultCurrency || 'USD');
    setDeadline('');
    setPaymentDueDate('');
    setUsageRights('');
    setBriefSummary('');
  }, [open, defaultBrandId, brands, defaultCurrency]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!brandId || !title.trim()) return;
    setSaving(true);
    try {
      await onSubmit({
        brandId: Number(brandId),
        title: title.trim(),
        stage,
        priority,
        amountCents: Math.max(0, Math.round((Number(rateDollars) || 0) * 100)),
        currency,
        paymentStatus: 'unpaid',
        paymentDueDate: paymentDueDate || null,
        deadline: deadline || null,
        briefSummary: briefSummary.trim(),
        usageRights: usageRights.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="New collaboration"
      subtitle="Add a brand campaign or cold pitch into your pipeline."
    >
      {brands.length === 0 ? (
        <div className="py-6 text-center space-y-4">
          <p className="text-sm text-zinc-300">
            Add a brand profile first before creating a collaboration.
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenNewBrand();
            }}
            className="min-h-[44px] px-5 rounded-xl bg-white text-black text-sm font-semibold cursor-pointer"
          >
            Add First Brand
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Brand *</span>
            <select
              required
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
            >
              {brands.map((b) => (
                <option key={b.id} value={String(b.id)} className="bg-[#0D0E11]">
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Campaign title *</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Spring Serum Launch Reel"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Stage</span>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as PipelineStage)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
              >
                {PIPELINE_STAGES.map((s) => (
                  <option key={s.key} value={s.key} className="bg-[#0D0E11]">
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Priority</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
              >
                <option value="high" className="bg-[#0D0E11]">High</option>
                <option value="medium" className="bg-[#0D0E11]">Medium</option>
                <option value="low" className="bg-[#0D0E11]">Low</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block col-span-2">
              <span className="text-xs text-zinc-400 block mb-1.5">Proposed / agreed rate</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={rateDollars}
                onChange={(e) => setRateDollars(e.target.value)}
                placeholder="1500"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm font-mono tabular-nums text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Currency</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
              >
                {[
                  { code: 'INR', label: 'INR ₹' },
                  { code: 'USD', label: 'USD $' },
                  { code: 'EUR', label: 'EUR €' },
                  { code: 'GBP', label: 'GBP' },
                  { code: 'CAD', label: 'CAD' },
                  { code: 'AUD', label: 'AUD' },
                  { code: 'SGD', label: 'SGD' },
                ].map((c) => (
                  <option key={c.code} value={c.code} className="bg-[#0D0E11]">
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Deadline</span>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono tabular-nums text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs text-zinc-400 block mb-1.5">Payment due</span>
              <input
                type="date"
                value={paymentDueDate}
                onChange={(e) => setPaymentDueDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono tabular-nums text-white"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Usage rights</span>
            <input
              type="text"
              value={usageRights}
              onChange={(e) => setUsageRights(e.target.value)}
              placeholder="30 days organic repost"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Brief summary</span>
            <textarea
              rows={2}
              value={briefSummary}
              onChange={(e) => setBriefSummary(e.target.value)}
              placeholder="Deliverable concepts, key talking points..."
              className="w-full p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white resize-none"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
          >
            {saving ? 'Adding...' : 'Add to Pipeline'}
          </button>
        </form>
      )}
    </SheetModal>
  );
}

interface ProfileModalProps {
  open: boolean;
  profile: CreatorProfile;
  onClose: () => void;
  onSave: (input: {
    displayName: string;
    handle: string;
    niche: string;
    defaultCurrency: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function ProfileModal({
  open,
  profile,
  onClose,
  onSave,
  onSignOut,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [niche, setNiche] = useState(profile.niche);
  const [defaultCurrency, setDefaultCurrency] = useState(profile.defaultCurrency || 'USD');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDisplayName(profile.displayName);
    setHandle(profile.handle);
    setNiche(profile.niche);
    setDefaultCurrency(profile.defaultCurrency || 'USD');
  }, [open, profile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    try {
      await onSave({
        displayName: displayName.trim(),
        handle: handle.trim(),
        niche: niche.trim() || 'Lifestyle & Design',
        defaultCurrency,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="Creator profile"
      subtitle={profile.email}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="text-xs text-zinc-400 block mb-1.5">Display name</span>
          <input
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Instagram handle</span>
            <input
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@yourhandle"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs text-zinc-400 block mb-1.5">Default currency</span>
            <select
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] text-sm text-white"
            >
              {['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'SGD'].map((c) => (
                <option key={c} value={c} className="bg-[#0D0E11]">
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="text-xs text-zinc-400 block mb-1.5">Content niche</span>
          <input
            type="text"
            value={niche}
            onChange={(e) => setNiche(e.target.value)}
            placeholder="Minimalist Design, Tech, Beauty..."
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-sm text-white"
          />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[46px] rounded-xl btn-primary-aurora text-sm font-semibold cursor-pointer disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
        <div className="pt-3 border-t border-white/[0.07] space-y-3">
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[44px] rounded-xl bg-white/[0.04] border border-white/[0.08] text-sm font-medium text-zinc-300 hover:text-rose-300 hover:border-rose-500/30 transition-colors cursor-pointer"
          >
            Sign Out
          </button>
          <div className="rounded-2xl bg-black border border-white/[0.1] px-5 py-5 flex flex-col items-center justify-center">
            <CreatorXLogo
              variant="full"
              className="w-44 h-auto"
              alt="Creator_X — A Tri_X Studios Product"
            />
          </div>
        </div>
      </form>
    </SheetModal>
  );
}
