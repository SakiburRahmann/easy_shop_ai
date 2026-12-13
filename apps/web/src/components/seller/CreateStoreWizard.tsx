'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, Loader2, X } from 'lucide-react';
import { BUSINESS_TAXONOMY, type StoreDTO } from '@easyshop/shared';
import { slugifyText } from '@/lib/editor-history';
import { anyFieldDirty, guardUnsavedNavigation } from '@/lib/unsaved-guard';
import { getTemplatesForCategory, instantiateTemplateAst, type AgencyTemplate } from '@/lib/templates';
import { TemplatePreviewModal } from '@/components/editor/TemplatePreviewModal';
import { TemplatePreviewCard } from '@/components/templates/TemplatePreview';
import { sellerApi } from '@/lib/studio-api';

interface CreateStoreWizardProps {
  isOpen: boolean;
  onClose: () => void;
  demoMode?: boolean;
  onCreated: (store: StoreDTO, templateId: string) => void;
}

export function CreateStoreWizard({
  isOpen,
  onClose,
  demoMode = false,
  onCreated,
}: CreateStoreWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState('USD');

  const [categoryId, setCategoryId] = useState<string>(BUSINESS_TAXONOMY[0]!.id);
  const selectedCategory = useMemo(
    () => BUSINESS_TAXONOMY.find((c) => c.id === categoryId) ?? BUSINESS_TAXONOMY[0]!,
    [categoryId]
  );
  const [subcategoryId, setSubcategoryId] = useState<string>(
    BUSINESS_TAXONOMY[0]!.subcategories[0]!.id
  );

  const matchingTemplates = useMemo(
    () => getTemplatesForCategory(categoryId, subcategoryId),
    [categoryId, subcategoryId]
  );
  const [templateId, setTemplateId] = useState<string>(matchingTemplates[0]?.id ?? 'fashion-obsidian-editorial');
  const [previewedTpl, setPreviewedTpl] = useState<AgencyTemplate | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Unsaved-changes protection (audit S2-C): the wizard collects name, slug,
  // tagline, description, currency and category before anything exists on the
  // server (the create itself is non-atomic — see audit S2-B); losing a typed
  // draft to a stray click on the backdrop-close is exactly the class of
  // silent discard this guard exists for. Baseline = mount-time defaults.
  const initialWizardRef = useRef({
    name: '',
    slug: '',
    tagline: '',
    description: '',
    currency: 'USD',
    categoryId: BUSINESS_TAXONOMY[0]!.id,
    subcategoryId: BUSINESS_TAXONOMY[0]!.subcategories[0]!.id,
  });
  const wizardDirty = anyFieldDirty(initialWizardRef.current, {
    name,
    slug,
    tagline,
    description,
    currency,
    categoryId,
    subcategoryId,
  });

  // Browser-level guard while the wizard holds unsaved input and the create
  // is not already in flight.
  useEffect(() => {
    if (!isOpen || !wizardDirty || submitting) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isOpen, wizardDirty, submitting]);

  /** User-initiated close (X button, Cancel): ask before discarding input. */
  const requestClose = () => {
    const mayProceed = guardUnsavedNavigation(wizardDirty && !submitting, () =>
      window.confirm('You have unsaved store details. Close and discard them?'),
    );
    if (!mayProceed) return;
    onClose();
  };

  if (!isOpen) return null;

  const handleCategoryChange = (nextCatId: string) => {
    setCategoryId(nextCatId);
    const cat = BUSINESS_TAXONOMY.find((c) => c.id === nextCatId);
    const nextSub = cat?.subcategories[0]?.id ?? 'general-store';
    setSubcategoryId(nextSub);
    const templates = getTemplatesForCategory(nextCatId, nextSub);
    if (templates[0]) setTemplateId(templates[0].id);
  };

  const handleFinish = async () => {
    setError(null);
    const cleanName = name.trim();
    const cleanSlug = slugifyText(slug || cleanName);
    if (cleanName.length < 2 || cleanSlug.length < 2) {
      setError('Store name and slug must be at least 2 characters.');
      setStep(1);
      return;
    }

    const chosenTpl =
      matchingTemplates.find((t) => t.id === templateId) ?? matchingTemplates[0]!;
    const initialAst = instantiateTemplateAst(chosenTpl, {
      storeName: cleanName,
      tagline: tagline.trim() || chosenTpl.heroSubheadline,
    });

    setSubmitting(true);
    try {
      if (demoMode) {
        const created: StoreDTO = {
          id: `demo-store-${Date.now()}`,
          ownerId: 'demo-owner',
          slug: cleanSlug,
          name: cleanName,
          tagline: tagline.trim(),
          description: description.trim(),
          categoryId,
          subcategoryId,
          logoUrl: chosenTpl.previewImageUrl,
          coverUrl: chosenTpl.previewImageUrl,
          currency,
          status: 'active',
          isFeatured: false,
          ratingAvg: 5.0,
          ratingCount: 0,
          followerCount: 0,
          salesCount: 0,
          productCount: 0,
          seoTitle: cleanName,
          seoDescription: tagline.trim() || chosenTpl.heroSubheadline,
          ogImageUrl: chosenTpl.previewImageUrl,
          createdAt: new Date().toISOString(),
        };
        onCreated(created, chosenTpl.id);
        // Reset the draft so a reopen starts clean and the dirty guard does
        // not fire for the store that was just created.
        setName('');
        setSlug('');
        setSlugTouched(false);
        setTagline('');
        setDescription('');
        setStep(1);
        onClose();
        return;
      }

      const res = await sellerApi.createStore({
        name: cleanName,
        slug: cleanSlug,
        tagline: tagline.trim(),
        description: description.trim(),
        categoryId,
        subcategoryId,
        templateId: chosenTpl.id,
        currency,
        coverUrl: chosenTpl.previewImageUrl,
      });

      await sellerApi.saveWebsite(res.store.id, {
        templateId: chosenTpl.id,
        draftAst: initialAst,
        publish: true,
      });

      setStep(1);
      setName('');
      setSlug('');
      setSlugTouched(false);
      setTagline('');
      setDescription('');
      onCreated(res.store, chosenTpl.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create store');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-store-wizard-title"
      >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Step {step} of 3
            </p>
            <h2 id="create-store-wizard-title" className="text-lg font-semibold text-stone-900">
              {step === 1
                ? 'Launch New Storefront'
                : step === 2
                  ? 'Select Business Category & Niche'
                  : 'Choose Agency Storefront Template'}
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close store wizard"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {step === 1 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-medium">
                <span className="text-stone-700">Store Name *</span>
                <input
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slugTouched) setSlug(slugifyText(e.target.value));
                  }}
                  placeholder="e.g. Kyoto Ceramic Atelier"
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-stone-900"
                />
              </label>

              <label className="space-y-1 text-xs font-medium">
                <span className="text-stone-700">Storefront URL Slug *</span>
                <div className="flex items-center rounded-xl border border-stone-300 px-3 py-2.5 text-sm">
                  <span className="text-stone-500 mr-1">/store/</span>
                  <input
                    required
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(slugifyText(e.target.value));
                    }}
                    placeholder="kyoto-ceramic-atelier"
                    className="w-full bg-transparent outline-none"
                  />
                </div>
              </label>

              <label className="space-y-1 text-xs font-medium">
                <span className="text-stone-700">Brand Tagline</span>
                <input
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Wheel-thrown stoneware & calm table objects"
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-stone-900"
                />
              </label>

              <label className="space-y-1 text-xs font-medium">
                <span className="text-stone-700">Primary Currency</span>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none"
                >
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium sm:col-span-2">
                <span className="text-stone-700">Store Description</span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell buyers what makes your products, digital assets, or services unique..."
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-stone-900"
                />
              </label>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-5">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {BUSINESS_TAXONOMY.map((cat) => {
                  const selected = cat.id === categoryId;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleCategoryChange(cat.id)}
                      className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      <div className="text-xs font-semibold">{cat.name}</div>
                      <div
                        className={`mt-1 text-[11px] line-clamp-2 ${
                          selected ? 'text-white/75' : 'text-stone-500'
                        }`}
                      >
                        {cat.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-2">
                <div className="text-xs font-semibold text-stone-700">
                  Subcategory inside {selectedCategory.name}
                </div>
                <div className="flex flex-wrap gap-2">
                  {selectedCategory.subcategories.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        setSubcategoryId(sub.id);
                        const nextTpls = getTemplatesForCategory(categoryId, sub.id);
                        if (nextTpls[0]) setTemplateId(nextTpls[0].id);
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        subcategoryId === sub.id
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      {sub.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {matchingTemplates.map((tpl) => {
                const active = tpl.id === templateId;
                return (
                  <div
                    key={tpl.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setTemplateId(tpl.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setTemplateId(tpl.id);
                      }
                    }}
                    className={`group overflow-hidden rounded-2xl border text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-xl cursor-pointer ${
                      active ? 'border-stone-900 ring-2 ring-stone-900' : 'border-stone-200 hover:border-stone-400'
                    }`}
                  >
                    <div className="relative aspect-[16/9] overflow-hidden bg-stone-100">
                      <TemplatePreviewCard
                        template={tpl}
                        className="h-full w-full transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewedTpl(tpl);
                        }}
                        className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-stone-900 shadow-sm backdrop-blur transition-all duration-200 hover:bg-white group-hover:shadow-md cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </button>
                    </div>
                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-stone-900">{tpl.name}</span>
                        <span className="text-[11px] font-medium text-stone-500">{tpl.badge}</span>
                      </div>
                      <p className="text-xs text-stone-600 line-clamp-2">{tpl.description}</p>
                      <div className="flex items-center gap-1.5 pt-1">
                        <span
                          className="h-4 w-4 rounded border border-black/10"
                          style={{ backgroundColor: tpl.theme.palette.primary }}
                        />
                        <span
                          className="h-4 w-4 rounded border border-black/10"
                          style={{ backgroundColor: tpl.theme.palette.accent }}
                        />
                        <span
                          className="h-4 w-4 rounded border border-black/10"
                          style={{ backgroundColor: tpl.theme.palette.background }}
                        />
                        <span className="ml-auto text-[11px] text-stone-500">
                          {tpl.theme.typography.displayFont}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {error ? <p className="mt-4 text-xs font-medium text-rose-600">{error}</p> : null}
        </div>

        <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-6 py-4">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep((s) => (s - 1) as 1 | 2 | 3) : requestClose())}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            {step > 1 ? 'Back' : 'Cancel'}
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => {
                if (step === 1) {
                  const cleanName = name.trim();
                  const cleanSlug = slugifyText(slug || cleanName);
                  if (cleanName.length < 2 || cleanSlug.length < 2) {
                    setError('Store name and URL slug must be at least 2 characters.');
                    return;
                  }
                }
                setError(null);
                setStep((s) => (s + 1) as 1 | 2 | 3);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-5 py-2 text-xs font-semibold text-white hover:bg-stone-800 cursor-pointer"
            >
              <span>Continue</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleFinish()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-stone-950 px-5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>{submitting ? 'Creating Storefront...' : 'Create Store & Publish'}</span>
            </button>
          )}
        </div>
      </div>
      </div>

      {previewedTpl ? (
        <TemplatePreviewModal
          template={previewedTpl}
          storeName={name}
          applyLabel="Use This Template"
          onApply={(tpl) => setTemplateId(tpl.id)}
          onClose={() => setPreviewedTpl(null)}
        />
      ) : null}
    </>
  );
}
