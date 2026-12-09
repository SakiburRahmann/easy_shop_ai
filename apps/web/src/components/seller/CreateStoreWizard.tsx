'use client';

import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Loader2, X } from 'lucide-react';
import { BUSINESS_TAXONOMY, type StoreDTO } from '@easyshop/shared';
import { slugifyText } from '@/lib/editor-history';
import { getTemplatesForCategory, instantiateTemplateAst, type AgencyTemplate } from '@/lib/templates';
import { sellerApi } from '@/lib/studio-api';
import { TemplatePreview } from '@/components/editor/TemplatePreview';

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

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<AgencyTemplate | null>(null);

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
            onClick={onClose}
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
                    className={`overflow-hidden rounded-2xl border text-left transition-all ${
                      active ? 'border-stone-900 ring-2 ring-stone-900' : 'border-stone-200 hover:border-stone-400'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setTemplateId(tpl.id)}
                      aria-label={`Select ${tpl.name} template`}
                      className="block w-full cursor-pointer text-left"
                    >
                      <div className="aspect-[16/9] overflow-hidden bg-stone-100">
                        <img
                          src={tpl.previewImageUrl}
                          alt={tpl.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    </button>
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
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewTemplate(tpl)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-800 hover:border-stone-500 transition-colors cursor-pointer"
                        >
                          Live Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => setTemplateId(tpl.id)}
                          aria-pressed={active}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-stone-900 text-white'
                              : 'bg-stone-900 text-white hover:bg-stone-800'
                          }`}
                        >
                          {active ? 'Selected' : 'Use This Theme'}
                        </button>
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
            onClick={() => (step > 1 ? setStep((s) => (s - 1) as 1 | 2 | 3) : onClose())}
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

      {previewTemplate ? (
        <TemplatePreview
          template={previewTemplate}
          storeName={name.trim()}
          tagline={tagline.trim()}
          isActive={previewTemplate.id === templateId}
          activeLabel="Selected theme"
          onApply={(tpl) => {
            setTemplateId(tpl.id);
            setPreviewTemplate(null);
          }}
          onClose={() => setPreviewTemplate(null)}
        />
      ) : null}
    </div>
  );
}
