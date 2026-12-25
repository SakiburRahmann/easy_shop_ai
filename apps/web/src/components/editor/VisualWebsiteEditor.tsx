'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Monitor,
  MousePointerClick,
  Package,
  Palette,
  PanelTop,
  Plus,
  Redo2,
  Rocket,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Undo2,
} from 'lucide-react';
import type {
  ElementStyle,
  PageBuilderAST,
  PageSection,
  ProductDTO,
  SectionElement,
  SectionElementType,
  SectionType,
  StoreDTO,
  StoreTheme,
} from '@easyshop/shared';
import { getPageBySlug } from '@easyshop/shared';
import {
  addElementToSection,
  addPageToAst,
  addSectionToPage,
  createDefaultElementForType,
  createDefaultSectionForType,
  createHistoryState,
  duplicateElementInSection,
  duplicateSectionOnPage,
  moveElementInSection,
  moveSectionOnPage,
  pushHistoryState,
  redoHistory,
  removeElementFromSection,
  removePageFromAst,
  removeSectionFromPage,
  SECTION_LIBRARY_META,
  STUDIO_THEME_PRESETS,
  undoHistory,
  updateElementInSection,
  updateFooterOnAst,
  updateHeaderOnAst,
  updatePageSeoOnAst,
  updateSectionOnPage,
  updateThemeOnAst,
  validateAst,
  type HistoryState,
} from '@/lib/editor-history';
import { instantiateTemplateAst, type AgencyTemplate } from '@/lib/templates';
import { formatMoneyCents, sellerApi, type CollectionDTO } from '@/lib/studio-api';
import {
  filterStudioCatalogProducts,
  filterStudioCollections,
  formatCatalogCounter,
  pageHasSectionType,
} from '@/lib/studio-catalog-helpers';
import {
  buildSellerAiApplyPayload,
  pluralizePlannedChanges,
  type SellerAiPendingPlan,
} from '../seller/seller-ai-confirm-helpers';
import { SellerAiPlannedMutationList } from '../seller/SellerAiPlannedMutationList';
import { resolveAiDraftAst } from '../seller/seller-ai-editor-helpers';
import { StorefrontRenderer } from '@/components/storefront/StorefrontRenderer';
import { AddElementModal } from './AddElementModal';
import { AddSectionModal } from './AddSectionModal';
import { ImagePickerModal } from './ImagePickerModal';
import { SectionInspector } from './SectionInspector';
import { TemplateGalleryModal } from './TemplateGalleryModal';

const FONT_CHOICES = [
  'Fraunces',
  'Playfair Display',
  'Cormorant Garamond',
  'Instrument Serif',
  'Space Grotesk',
  'Plus Jakarta Sans',
  'DM Sans',
  'Inter',
];

export interface VisualWebsiteEditorProps {
  store: StoreDTO;
  initialAst: PageBuilderAST;
  initialTemplateId: string;
  publishedAt: string | null;
  products: ProductDTO[];
  collections: CollectionDTO[];
  demoMode?: boolean;
  onAstSaved?: (nextAst: PageBuilderAST, publishedAt: string | null) => void;
  /** AI-06 slice 3: catalog upserts from confirmed AI plans (editor page owns the list). */
  onProductUpsertFromAi?: (product: ProductDTO, created: boolean) => void;
}

export function VisualWebsiteEditor({
  store,
  initialAst,
  initialTemplateId,
  publishedAt: initialPublishedAt,
  products,
  collections,
  demoMode = false,
  onAstSaved,
  onProductUpsertFromAi,
}: VisualWebsiteEditorProps) {
  const [history, setHistory] = useState<HistoryState<PageBuilderAST>>(() =>
    createHistoryState(initialAst)
  );
  const [activePageSlug, setActivePageSlug] = useState<string>(
    initialAst.pages[0]?.slug ?? 'home'
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    initialAst.pages[0]?.sections[0]?.id ?? null
  );
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<'sections' | 'design' | 'chrome' | 'catalog'>('sections');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [canvasEditMode, setCanvasEditMode] = useState(true);
  const [mobilePane, setMobilePane] = useState<'canvas' | 'layers' | 'inspector'>('canvas');

  // Studio Modals
  const [isAddSectionOpen, setIsAddSectionOpen] = useState(false);
  const [elementModalSectionId, setElementModalSectionId] = useState<string | null>(null);
  const [isTemplateGalleryOpen, setIsTemplateGalleryOpen] = useState(false);
  const [imagePickerState, setImagePickerState] = useState<{
    title: string;
    currentUrl: string;
    onApply: (url: string) => void;
  } | null>(null);

  // Page creation & drag state
  const [newPageTitle, setNewPageTitle] = useState('');
  const [addingPage, setAddingPage] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);

  // Persistence status
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(initialPublishedAt);
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);

  // AI Assist (AI-06 slice 3): an inline entry to the same gated Seller
  // Assistant the studio chat uses — dry-run first (applyMutations: false),
  // explicit review, apply ONLY on confirm. Site edits land in THIS editor
  // draft (canvas + undo history, still requiring Save/Publish); catalog
  // upserts flow to the page through onProductUpsertFromAi. Cancel discards.
  const [aiAssistOpen, setAiAssistOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiRunning, setAiRunning] = useState(false);
  const [aiPendingPlan, setAiPendingPlan] = useState<SellerAiPendingPlan | null>(null);
  const [aiApplying, setAiApplying] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);

  const ast = history.present;
  const activePage = getPageBySlug(ast, activePageSlug);
  const selectedSection: PageSection | null =
    activePage.sections.find((s) => s.id === selectedSectionId) ??
    activePage.sections[0] ??
    null;

  const selectedElement: SectionElement | null =
    selectedSection && selectedElementId
      ? selectedSection.elements?.find((el) => el.id === selectedElementId) ?? null
      : null;

  const commitAst = useCallback((nextAst: PageBuilderAST) => {
    setHistory((prev) => pushHistoryState(prev, nextAst));
    setHasUnsavedDraft(true);
    setSavingState('idle');
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoHistory(prev));
    setHasUnsavedDraft(true);
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoHistory(prev));
    setHasUnsavedDraft(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Dry-run step of the editor's gated AI flow — mirrors the studio chat's
  // submitPrompt, including the pendingPlan guard: Chrome Enter-key implicit
  // submission bypasses a disabled button, and a second dry-run must never
  // silently overwrite a plan the seller has not reviewed.
  const submitAiPrompt = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || aiRunning || aiPendingPlan) return;
      setAiPrompt('');
      setAiRunning(true);
      setAiFeedback(null);
      try {
        if (demoMode) {
          setAiFeedback(`Applied your requested update for ${store.name} in studio draft mode.`);
          return;
        }
        const res = await sellerApi.runSellerAi(store.id, {
          message: text,
          applyMutations: false,
        });
        if (res.plannedMutations && res.plannedMutations.length > 0) {
          setAiPendingPlan({ message: text, planned: res.plannedMutations, history: [] });
        }
        setAiFeedback(res.reply);
      } catch (err) {
        setAiFeedback(err instanceof Error ? err.message : 'Seller AI encountered an error.');
      } finally {
        setAiRunning(false);
      }
    },
    [aiRunning, aiPendingPlan, demoMode, store.id, store.name]
  );

  // Apply step: re-sends the EXACT reviewed message with applyMutations:true
  // (buildSellerAiApplyPayload). An ast_update enters the canvas ONLY after
  // validateAst — the AI gets no weaker draft entry than a manual edit — and
  // through commitAst so the change is undoable. On failure the plan is KEPT.
  const confirmAiApply = useCallback(async () => {
    if (!aiPendingPlan || aiApplying) return;
    setAiApplying(true);
    try {
      const res = await sellerApi.runSellerAi(store.id, buildSellerAiApplyPayload(aiPendingPlan));
      if (res.updatedDraftAst) {
        const resolved = resolveAiDraftAst(res.updatedDraftAst);
        if (!resolved.ok) {
          setAiFeedback(
            `The AI draft could not be validated (${resolved.error}) — the plan is kept below; retry or cancel.`
          );
          return;
        }
        commitAst(resolved.ast);
      }
      let upserts = 0;
      for (const change of res.appliedChanges ?? []) {
        if (
          (change.kind === 'product_created' || change.kind === 'product_updated') &&
          change.data
        ) {
          const product = change.data as unknown as ProductDTO;
          if (product && typeof product.id === 'string' && product.id) {
            onProductUpsertFromAi?.(product, change.kind === 'product_created');
            upserts += 1;
          }
        }
      }
      const notes = (res.appliedChanges ?? []).map((c) => c.summary);
      const parts = [res.reply];
      if (upserts > 0) {
        parts.push(`Catalog updated (${upserts} product ${upserts === 1 ? 'entry' : 'entries'}).`);
      }
      if (notes.length > 0) {
        parts.push(`Applied: ${notes.join('; ')}`);
      }
      setAiFeedback(parts.join(' '));
      setAiPendingPlan(null);
    } catch (err) {
      setAiFeedback(
        err instanceof Error
          ? `${err.message} — the plan is kept below; retry when ready.`
          : 'Seller AI could not apply the plan — it is kept below; retry when ready.'
      );
    } finally {
      setAiApplying(false);
    }
  }, [aiPendingPlan, aiApplying, store.id, commitAst, onProductUpsertFromAi]);

  const cancelAiPlan = useCallback(() => {
    setAiPendingPlan(null);
    setAiFeedback('Cancelled — no changes applied.');
  }, []);

  const handleSave = async (publish: boolean) => {
    const check = validateAst(ast);
    if (!check.ok) {
      setSavingState('error');
      setStatusMessage(check.error);
      return;
    }
    setSavingState('saving');
    setStatusMessage(null);
    try {
      if (demoMode) {
        const now = publish ? new Date().toISOString() : publishedAt;
        if (publish) setPublishedAt(now);
        setHasUnsavedDraft(false);
        setSavingState('saved');
        setStatusMessage(publish ? 'Published to preview storefront.' : 'Draft saved in session.');
        onAstSaved?.(check.data, now);
        return;
      }
      const saved = await sellerApi.saveWebsite(store.id, {
        templateId: check.data.templateId || initialTemplateId,
        draftAst: check.data,
        publish,
      });
      if (saved.publishedAt) setPublishedAt(saved.publishedAt);
      setHasUnsavedDraft(false);
      setSavingState('saved');
      setStatusMessage(publish ? 'Published live to your storefront.' : 'Draft saved to cloud.');
      onAstSaved?.(check.data, saved.publishedAt);
    } catch (err) {
      setSavingState('error');
      setStatusMessage(err instanceof Error ? err.message : 'Failed to save website');
    }
  };

  const handleAddSection = (type: SectionType) => {
    const sec = createDefaultSectionForType(type);
    const nextAst = addSectionToPage(ast, activePage.slug, sec);
    commitAst(nextAst);
    setSelectedSectionId(sec.id);
    setSelectedElementId(null);
  };

  const handleDuplicateSection = (sectionId: string) => {
    const res = duplicateSectionOnPage(ast, activePage.slug, sectionId);
    commitAst(res.ast);
    if (res.duplicatedId) {
      setSelectedSectionId(res.duplicatedId);
      setSelectedElementId(null);
    }
  };

  const handleDeleteSection = (sectionId: string) => {
    const nextAst = removeSectionFromPage(ast, activePage.slug, sectionId);
    commitAst(nextAst);
    if (selectedSectionId === sectionId) {
      setSelectedSectionId(null);
      setSelectedElementId(null);
    }
  };

  const handleMoveSection = (sectionId: string, dir: 'up' | 'down' | number) => {
    commitAst(moveSectionOnPage(ast, activePage.slug, sectionId, dir));
  };

  const handleToggleVisibility = (sectionId: string) => {
    commitAst(
      updateSectionOnPage(ast, activePage.slug, sectionId, (s) => ({
        ...s,
        visible: !s.visible,
      }))
    );
  };

  const handleUpdateSectionProps = (sectionId: string, propPatch: Record<string, unknown>) => {
    commitAst(
      updateSectionOnPage(ast, activePage.slug, sectionId, (s) => ({
        ...s,
        props: {
          ...s.props,
          ...propPatch,
        },
      }))
    );
  };

  const handleAddElementToSection = (sectionId: string, type: SectionElementType) => {
    const el = createDefaultElementForType(type);
    const nextAst = addElementToSection(ast, activePage.slug, sectionId, el);
    commitAst(nextAst);
    setSelectedSectionId(sectionId);
    setSelectedElementId(el.id);
    setMobilePane('inspector');
  };

  const handleUpdateElement = (
    sectionId: string,
    elementId: string,
    patch: Omit<Partial<SectionElement>, 'style'> & { style?: Partial<ElementStyle> }
  ) => {
    commitAst(updateElementInSection(ast, activePage.slug, sectionId, elementId, patch));
  };

  const handleMoveElement = (sectionId: string, elementId: string, dir: 'up' | 'down') => {
    commitAst(moveElementInSection(ast, activePage.slug, sectionId, elementId, dir));
  };

  const handleDuplicateElement = (sectionId: string, elementId: string) => {
    const res = duplicateElementInSection(ast, activePage.slug, sectionId, elementId);
    commitAst(res.ast);
    if (res.duplicatedId) setSelectedElementId(res.duplicatedId);
  };

  const handleDeleteElement = (sectionId: string, elementId: string) => {
    commitAst(removeElementFromSection(ast, activePage.slug, sectionId, elementId));
    if (selectedElementId === elementId) setSelectedElementId(null);
  };

  const handleCreatePage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPageTitle.trim()) return;
    const nextAst = addPageToAst(ast, { slug: newPageTitle, title: newPageTitle });
    commitAst(nextAst);
    const created = nextAst.pages[nextAst.pages.length - 1];
    if (created) {
      setActivePageSlug(created.slug);
      setSelectedSectionId(created.sections[0]?.id ?? null);
      setSelectedElementId(null);
    }
    setNewPageTitle('');
    setAddingPage(false);
  };

  const handleApplyTemplate = (tpl: AgencyTemplate) => {
    const fresh = instantiateTemplateAst(tpl, {
      storeName: store.name,
      tagline: store.tagline,
    });
    commitAst(fresh);
    setActivePageSlug('home');
    setSelectedSectionId(fresh.pages[0]?.sections[0]?.id ?? null);
    setSelectedElementId(null);
  };

  const requestImagePicker = (title: string, currentUrl: string, onApply: (url: string) => void) => {
    setImagePickerState({ title, currentUrl, onApply });
  };

  const canvasMaxWidth =
    viewport === 'mobile' ? 'max-w-[390px]' : viewport === 'tablet' ? 'max-w-[780px]' : 'max-w-full';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#FAF9F6] text-[#141413]">
      {/* Zone-Based Studio Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#E5E4DF] bg-white px-3 sm:px-5">
        {/* Zone 1: Back, Store Context & Page Switcher */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <a
            href={demoMode ? '/seller?demo=1' : '/seller'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E4DF] px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6] shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dashboard</span>
          </a>

          <div className="hidden sm:flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold truncate">{store.name}</span>
            <span className="text-[#D5D3CB]" aria-hidden="true">
              /
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Active storefront page"
              value={activePage.slug}
              onChange={(e) => {
                const nextSlug = e.target.value;
                setActivePageSlug(nextSlug);
                const nextPage = getPageBySlug(ast, nextSlug);
                setSelectedSectionId(nextPage.sections[0]?.id ?? null);
                setSelectedElementId(null);
              }}
              className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-2 sm:px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[#141413]"
            >
              {ast.pages.map((p) => (
                <option key={p.slug} value={p.slug}>
                  Page: {p.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setAddingPage((v) => !v)}
              title="Add storefront page"
              aria-label="Add storefront page"
              className="rounded-lg border border-[#E5E4DF] p-1.5 text-[#141413] hover:bg-[#FAF9F6] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Zone 2: Undo/Redo, Responsive Frames, Edit Canvas & Blueprints */}
        <div className="hidden lg:flex items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] divide-x divide-[#E5E4DF]">
            <button
              type="button"
              disabled={history.past.length === 0}
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="p-1.5 hover:bg-white disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={history.future.length === 0}
              onClick={handleRedo}
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
              className="p-1.5 hover:bg-white disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-0.5">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`rounded-md p-1.5 cursor-pointer ${
                viewport === 'desktop' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#5C5B57]'
              }`}
              title="Desktop preview"
              aria-label="Desktop preview"
            >
              <Monitor className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              className={`rounded-md p-1.5 cursor-pointer ${
                viewport === 'tablet' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#5C5B57]'
              }`}
              title="Tablet preview"
              aria-label="Tablet preview"
            >
              <Tablet className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`rounded-md p-1.5 cursor-pointer ${
                viewport === 'mobile' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#5C5B57]'
              }`}
              title="Mobile preview"
              aria-label="Mobile preview"
            >
              <Smartphone className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCanvasEditMode((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              canvasEditMode
                ? 'border-ink bg-ink text-white'
                : 'border-zinc-200 bg-white text-ink hover:bg-zinc-50'
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            <span>{canvasEditMode ? 'Editing Canvas' : 'Preview Clicks'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsTemplateGalleryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6] cursor-pointer"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            <span>Templates</span>
          </button>

          <button
            type="button"
            onClick={() => setAiAssistOpen((v) => !v)}
            aria-expanded={aiAssistOpen}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              aiAssistOpen
                ? 'border-ink bg-ink text-white'
                : 'border-zinc-200 bg-white text-ink hover:bg-zinc-50'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Assist</span>
          </button>
        </div>

        {/* Zone 3: Persistence & Storefront Link */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden xl:inline text-[11px] text-[#5C5B57]">
            {hasUnsavedDraft
              ? 'Unsaved edits'
              : publishedAt
                ? `Published ${new Date(publishedAt).toLocaleDateString()}`
                : 'Draft only'}
          </span>

          <button
            type="button"
            disabled={savingState === 'saving'}
            onClick={() => void handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E4DF] bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="sm:hidden">Save</span>
            <span className="hidden sm:inline">Save Draft</span>
          </button>

          <button
            type="button"
            disabled={savingState === 'saving'}
            onClick={() => void handleSave(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span className="sm:hidden">{savingState === 'saving' ? '...' : 'Publish'}</span>
            <span className="hidden sm:inline">
              {savingState === 'saving' ? 'Publishing...' : 'Publish Live'}
            </span>
          </button>

          <a
            href={`/store?slug=${encodeURIComponent(store.slug)}${demoMode ? '&demo=1' : ''}`}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-[#E5E4DF] px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6]"
          >
            <span>Storefront</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </header>

      {/* AI Assist (AI-06 slice 3) — same gated flow as the studio chat:
          dry-run -> review -> apply on confirm, cancel discards. */}
      {aiAssistOpen ? (
        <section
          aria-label="AI Assist"
          className="space-y-2.5 border-b border-zinc-200 bg-white px-4 py-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Assist — {store.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiAssistOpen(false)}
              aria-label="Close AI Assist"
              className="text-xs text-zinc-500 hover:text-ink cursor-pointer"
            >
              Close
            </button>
          </div>

          {aiFeedback ? (
            <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-zinc-500">
              {aiFeedback}
            </p>
          ) : null}

          {aiPendingPlan ? (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-zinc-900">Review AI changes</div>
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-800">
                  {pluralizePlannedChanges(aiPendingPlan.planned.length)} proposed
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-600">
                Nothing is applied yet — confirm before these touch your store.
              </p>
              <SellerAiPlannedMutationList planned={aiPendingPlan.planned} />
              <p className="text-[10px] leading-relaxed text-zinc-500">
                Website edits land in this editor draft — review on canvas, then Save or Publish.
                Promo codes and product changes apply immediately on confirm.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={cancelAiPlan}
                  disabled={aiApplying}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void confirmAiApply()}
                  disabled={aiApplying}
                  className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-40 cursor-pointer"
                >
                  {aiApplying
                    ? 'Applying...'
                    : `Apply ${pluralizePlannedChanges(aiPendingPlan.planned.length)}`}
                </button>
              </div>
            </div>
          ) : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitAiPrompt(aiPrompt);
            }}
            className="flex items-center gap-2"
          >
            <input
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="e.g. Rewrite my hero headline for the holidays..."
              aria-label="Ask the Seller AI"
              className="flex-1 rounded-lg border border-zinc-200 px-3 py-2 text-xs text-ink outline-none focus:border-ink"
            />
            <button
              type="submit"
              disabled={aiRunning || !!aiPendingPlan || !aiPrompt.trim()}
              className="rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-40 cursor-pointer"
            >
              {aiRunning ? 'Running...' : 'Ask AI'}
            </button>
          </form>
        </section>
      ) : null}

      {/* Add Page Inline Form */}
      {addingPage ? (
        <form
          onSubmit={handleCreatePage}
          className="flex flex-wrap items-center gap-2 border-b border-[#E5E4DF] bg-amber-50/60 px-4 py-2 text-xs"
        >
          <span className="font-medium text-[#141413]">New Storefront Page Title:</span>
          <input
            autoFocus
            value={newPageTitle}
            onChange={(e) => setNewPageTitle(e.target.value)}
            placeholder="e.g. Lookbook, Wholesale, Sizing Guide"
            className="rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1 text-xs outline-none focus:border-[#141413]"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#141413] px-3 py-1 font-medium text-white cursor-pointer"
          >
            Create Page
          </button>
          <button
            type="button"
            onClick={() => setAddingPage(false)}
            className="text-[#5C5B57] hover:text-[#141413] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      ) : null}

      {statusMessage ? (
        <div
          className={`flex items-center justify-between px-4 py-1.5 text-xs ${
            savingState === 'error'
              ? 'bg-rose-50 text-rose-800 border-b border-rose-200'
              : 'bg-emerald-50 text-emerald-900 border-b border-emerald-200'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {savingState === 'saved' ? <Check className="h-3.5 w-3.5" /> : null}
            {statusMessage}
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Mobile Workspace Pane Switcher (< md) */}
      <div className="flex md:hidden items-center justify-between gap-1.5 border-b border-[#E5E4DF] bg-white px-3 py-1.5 text-xs font-medium">
        {(['canvas', 'layers', 'inspector'] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            onClick={() => setMobilePane(pane)}
            className={`flex-1 rounded-lg py-1.5 capitalize cursor-pointer ${
              mobilePane === pane ? 'bg-[#141413] text-white' : 'text-[#5C5B57]'
            }`}
          >
            {pane === 'layers' ? 'Layers & Design' : pane}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setIsTemplateGalleryOpen(true)}
          className="rounded-lg border border-[#E5E4DF] px-2.5 py-1.5 text-[#141413]"
          aria-label="Open templates"
        >
          <LayoutTemplate className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main 3-Column Architectural Studio */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Studio Rail */}
        <aside
          className={`${
            mobilePane === 'layers' ? 'flex w-full' : 'hidden'
          } md:flex md:w-76 shrink-0 flex-col border-r border-[#E5E4DF] bg-white`}
        >
          <div className="grid grid-cols-4 border-b border-[#E5E4DF] text-[11px] font-medium" role="tablist" aria-label="Studio sidebar panels">
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'sections'}
              aria-label="Sections panel"
              onClick={() => setLeftTab('sections')}
              className={`flex flex-col items-center gap-1 py-2.5 cursor-pointer ${
                leftTab === 'sections'
                  ? 'border-b-2 border-[#141413] text-[#141413]'
                  : 'text-[#5C5B57] hover:text-[#141413]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Sections</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'design'}
              aria-label="Design panel"
              onClick={() => setLeftTab('design')}
              className={`flex flex-col items-center gap-1 py-2.5 cursor-pointer ${
                leftTab === 'design'
                  ? 'border-b-2 border-[#141413] text-[#141413]'
                  : 'text-[#5C5B57] hover:text-[#141413]'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>Design</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'chrome'}
              aria-label="Header and footer panel"
              onClick={() => setLeftTab('chrome')}
              className={`flex flex-col items-center gap-1 py-2.5 cursor-pointer ${
                leftTab === 'chrome'
                  ? 'border-b-2 border-[#141413] text-[#141413]'
                  : 'text-[#5C5B57] hover:text-[#141413]'
              }`}
            >
              <PanelTop className="h-3.5 w-3.5" />
              <span>Header</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'catalog'}
              aria-label="Catalog and collections panel"
              onClick={() => setLeftTab('catalog')}
              className={`flex flex-col items-center gap-1 py-2.5 cursor-pointer ${
                leftTab === 'catalog'
                  ? 'border-b-2 border-[#141413] text-[#141413]'
                  : 'text-[#5C5B57] hover:text-[#141413]'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span>Catalog</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5">
            {leftTab === 'sections' ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddSectionOpen(true)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#141413] py-2 text-xs font-semibold text-white hover:bg-[#2C2C2A] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Section</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsTemplateGalleryOpen(true)}
                    className="rounded-lg border border-[#E5E4DF] px-2.5 py-2 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6] cursor-pointer"
                    title="Browse storefront blueprints"
                  >
                    <LayoutTemplate className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Page Sections Tree + Nested Elements */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                      {activePage.title} Sections ({activePage.sections.length})
                    </span>
                    {activePage.slug !== 'home' ? (
                      <button
                        type="button"
                        onClick={() => {
                          const nextAst = removePageFromAst(ast, activePage.slug);
                          commitAst(nextAst);
                          setActivePageSlug('home');
                          setSelectedSectionId(nextAst.pages[0]?.sections[0]?.id ?? null);
                          setSelectedElementId(null);
                        }}
                        className="text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
                      >
                        Delete Page
                      </button>
                    ) : null}
                  </div>

                  {activePage.sections.map((sec) => {
                    const meta = SECTION_LIBRARY_META.find((m) => m.type === sec.type);
                    const isSecSelected = selectedSection?.id === sec.id;
                    const secElements = sec.elements ?? [];
                    return (
                      <div
                        key={sec.id}
                        draggable
                        onDragStart={() => setDraggedSectionId(sec.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (!draggedSectionId || draggedSectionId === sec.id) return;
                          const targetIdx = activePage.sections.findIndex((s) => s.id === sec.id);
                          if (targetIdx >= 0) handleMoveSection(draggedSectionId, targetIdx);
                          setDraggedSectionId(null);
                        }}
                        className={`rounded-xl border transition-colors ${
                          isSecSelected
                            ? 'border-[#141413] bg-[#FAF9F6]'
                            : 'border-[#E5E4DF] bg-white hover:border-[#C5C3BA]'
                        }`}
                      >
                        <div
                          onClick={() => {
                            setSelectedSectionId(sec.id);
                            setSelectedElementId(null);
                          }}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#8A8882]" />
                            <span
                              className={`truncate font-medium ${
                                !sec.visible ? 'opacity-45 line-through' : 'text-[#141413]'
                              }`}
                            >
                              {sec.label || meta?.label || sec.type}
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setElementModalSectionId(sec.id)}
                              title="Add element to section"
                              aria-label="Add element to section"
                              className="rounded p-1 text-[#5C5B57] hover:bg-black/5 hover:text-[#141413] cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleVisibility(sec.id)}
                              title={sec.visible ? 'Hide section' : 'Show section'}
                              aria-label={sec.visible ? 'Hide section' : 'Show section'}
                              className="rounded p-1 text-[#5C5B57] hover:bg-black/5 cursor-pointer"
                            >
                              {sec.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateSection(sec.id)}
                              title="Duplicate section"
                              aria-label="Duplicate section"
                              className="rounded p-1 text-[#5C5B57] hover:bg-black/5 cursor-pointer"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSection(sec.id)}
                              title="Delete section"
                              aria-label="Delete section"
                              className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {secElements.length > 0 ? (
                          <div className="border-t border-[#E5E4DF] px-2.5 py-1.5 space-y-1">
                            {secElements.map((el) => {
                              const activeEl = isSecSelected && selectedElementId === el.id;
                              return (
                                <button
                                  key={el.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedSectionId(sec.id);
                                    setSelectedElementId(el.id);
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[11px] text-left cursor-pointer ${
                                    activeEl
                                      ? 'bg-[#141413] text-white'
                                      : 'text-[#5C5B57] hover:bg-zinc-100 hover:text-[#141413]'
                                  }`}
                                >
                                  <span className="truncate">
                                    <span className="font-mono uppercase text-[9px] opacity-70 mr-1.5">
                                      {el.type.replace(/_/g, ' ')}
                                    </span>
                                    {el.content || el.badgeText || ''}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                {/* Page SEO Metadata */}
                <div className="space-y-2.5 border-t border-[#E5E4DF] pt-4">
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                    Page SEO ({activePage.title})
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[11px] font-medium text-[#5C5B57]">SEO Title</span>
                    <input
                      value={activePage.seo.title}
                      onChange={(e) =>
                        commitAst(updatePageSeoOnAst(ast, activePage.slug, { title: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E5E4DF] px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[11px] font-medium text-[#5C5B57]">Meta Description</span>
                    <textarea
                      rows={2}
                      value={activePage.seo.description}
                      onChange={(e) =>
                        commitAst(
                          updatePageSeoOnAst(ast, activePage.slug, { description: e.target.value })
                        )
                      }
                      className="w-full rounded-lg border border-[#E5E4DF] px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
                    />
                  </label>
                </div>
              </div>
            ) : null}

            {leftTab === 'design' ? (
              <div className="space-y-5 text-xs">
                {/* Curated Studio Presets */}
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                    Editorial Palettes
                  </div>
                  <div className="space-y-1.5">
                    {STUDIO_THEME_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          commitAst(
                            updateThemeOnAst(ast, {
                              palette: preset.palette,
                              typography: {
                                displayFont: preset.displayFont,
                                bodyFont: preset.bodyFont,
                              },
                            })
                          )
                        }
                        className="w-full flex items-center justify-between gap-2 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-2.5 py-2 text-left hover:border-[#141413] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#141413]">{preset.name}</div>
                          <div className="text-[10px] text-[#5C5B57] truncate">{preset.note}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15"
                            style={{ backgroundColor: preset.palette.primary }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15"
                            style={{ backgroundColor: preset.palette.accent }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15"
                            style={{ backgroundColor: preset.palette.background }}
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Pickers */}
                <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                    Color Tokens
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['primary', 'Primary'],
                        ['accent', 'Accent'],
                        ['background', 'Canvas'],
                        ['surface', 'Surface'],
                        ['text', 'Ink'],
                        ['secondary', 'Secondary'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center justify-between rounded-lg border border-[#E5E4DF] px-2 py-1.5"
                      >
                        <span className="text-[11px] font-medium text-[#5C5B57]">{label}</span>
                        <input
                          type="color"
                          value={ast.theme.palette[key]}
                          onChange={(e) =>
                            commitAst(updateThemeOnAst(ast, { palette: { [key]: e.target.value } }))
                          }
                          className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Typography */}
                <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                    Typography
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[#5C5B57]">Display Font</span>
                    <select
                      value={ast.theme.typography.displayFont}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, { typography: { displayFont: e.target.value } })
                        )
                      }
                      className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5"
                    >
                      {FONT_CHOICES.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[#5C5B57]">Body Font</span>
                    <select
                      value={ast.theme.typography.bodyFont}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, { typography: { bodyFont: e.target.value } })
                        )
                      }
                      className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5"
                    >
                      {FONT_CHOICES.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Geometry & Motion */}
                <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                    Geometry &amp; Motion
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[#5C5B57]">Corner Radius</span>
                    <select
                      value={ast.theme.radius}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, {
                            radius: e.target.value as StoreTheme['radius'],
                          })
                        )
                      }
                      className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5"
                    >
                      <option value="none">Sharp (0px)</option>
                      <option value="sm">Architectural Subtle (4px)</option>
                      <option value="md">Editorial Rounded (12px)</option>
                      <option value="lg">Soft Cards (16px)</option>
                      <option value="full">Pill &amp; Organic (24px)</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[#5C5B57]">Animation Preset</span>
                    <select
                      value={ast.theme.animationPreset}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, {
                            animationPreset: e.target.value as StoreTheme['animationPreset'],
                          })
                        )
                      }
                      className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5"
                    >
                      <option value="editorial">Editorial Smooth</option>
                      <option value="subtle">Subtle Calm</option>
                      <option value="playful">Playful Elastic</option>
                      <option value="bold">Bold Dramatic</option>
                      <option value="none">Reduced / Instant</option>
                    </select>
                  </label>
                </div>
              </div>
            ) : null}

            {leftTab === 'chrome' ? (
              <div className="space-y-4 text-xs">
                <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                  Storefront Header
                </div>
                <label className="block space-y-1">
                  <span className="font-medium text-[#5C5B57]">Logo Brand Text</span>
                  <input
                    value={ast.header.logoText}
                    onChange={(e) => commitAst(updateHeaderOnAst(ast, { logoText: e.target.value }))}
                    className="w-full rounded-lg border border-[#E5E4DF] px-2.5 py-1.5 outline-none focus:border-[#141413]"
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    requestImagePicker('Store Logo', ast.header.logoUrl || store.logoUrl || '', (url) =>
                      commitAst(updateHeaderOnAst(ast, { logoUrl: url }))
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2 text-xs font-medium hover:border-[#141413] cursor-pointer"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Change Header Logo Image</span>
                </button>

                <div className="space-y-1.5 pt-1">
                  <label className="flex items-center justify-between text-[#5C5B57]">
                    <span>Sticky Navigation</span>
                    <input
                      type="checkbox"
                      checked={ast.header.sticky}
                      onChange={(e) => commitAst(updateHeaderOnAst(ast, { sticky: e.target.checked }))}
                    />
                  </label>
                  <label className="flex items-center justify-between text-[#5C5B57]">
                    <span>Show Search Trigger</span>
                    <input
                      type="checkbox"
                      checked={ast.header.showSearch}
                      onChange={(e) =>
                        commitAst(updateHeaderOnAst(ast, { showSearch: e.target.checked }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between text-[#5C5B57]">
                    <span>Show Cart Counter</span>
                    <input
                      type="checkbox"
                      checked={ast.header.showCart}
                      onChange={(e) =>
                        commitAst(updateHeaderOnAst(ast, { showCart: e.target.checked }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between text-[#5C5B57]">
                    <span>Show Store AI Button</span>
                    <input
                      type="checkbox"
                      checked={ast.header.showChat}
                      onChange={(e) =>
                        commitAst(updateHeaderOnAst(ast, { showChat: e.target.checked }))
                      }
                    />
                  </label>
                </div>

                {/* Top Nav Links */}
                <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                      Header Links ({ast.header.navItems.length}/10)
                    </span>
                    {ast.header.navItems.length < 10 ? (
                      <button
                        type="button"
                        onClick={() => {
                          const nextItems = [
                            ...ast.header.navItems,
                            {
                              id: `nav-${Date.now().toString(36)}`,
                              label: 'Shop',
                              href: '#featured-products',
                            },
                          ];
                          commitAst(updateHeaderOnAst(ast, { navItems: nextItems }));
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#E5E4DF] px-2 py-0.5 text-[11px] font-medium hover:border-[#141413] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    {ast.header.navItems.map((nav, idx) => (
                      <div key={nav.id} className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-2 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            aria-label={`Nav link ${idx + 1} label`}
                            value={nav.label}
                            onChange={(e) => {
                              const next = ast.header.navItems.map((item, i) =>
                                i === idx ? { ...item, label: e.target.value } : item
                              );
                              commitAst(updateHeaderOnAst(ast, { navItems: next }));
                            }}
                            placeholder="Label"
                            className="flex-1 min-w-0 rounded border border-[#E5E4DF] bg-white px-2 py-1 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = ast.header.navItems.filter((_, i) => i !== idx);
                              commitAst(updateHeaderOnAst(ast, { navItems: next }));
                            }}
                            title="Remove link"
                            className="p-1 text-[#5C5B57] hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                        <input
                          aria-label={`Nav link ${idx + 1} URL`}
                          value={nav.href}
                          onChange={(e) => {
                            const next = ast.header.navItems.map((item, i) =>
                              i === idx ? { ...item, href: e.target.value } : item
                            );
                            commitAst(updateHeaderOnAst(ast, { navItems: next }));
                          }}
                          placeholder="#page-slug or /path"
                          className="w-full rounded border border-[#E5E4DF] bg-white px-2 py-1 text-[11px] font-mono text-[#5C5B57]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Footer Configuration */}
                <div className="space-y-3 border-t border-[#E5E4DF] pt-4">
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                    Storefront Footer
                  </div>
                  <label className="block space-y-1">
                    <span className="font-medium text-[#5C5B57]">Footer Copyright</span>
                    <input
                      value={ast.footer.copyrightText}
                      onChange={(e) =>
                        commitAst(updateFooterOnAst(ast, { copyrightText: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E5E4DF] px-2.5 py-1.5 outline-none focus:border-[#141413]"
                    />
                  </label>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#5C5B57]">
                      Columns ({ast.footer.columns.length}/5)
                    </span>
                    {ast.footer.columns.length < 5 ? (
                      <button
                        type="button"
                        onClick={() => {
                          const nextCols = [
                            ...ast.footer.columns,
                            {
                              id: `fcol-${Date.now().toString(36)}`,
                              title: 'Explore',
                              links: [{ label: 'Contact', href: '#contact' }],
                            },
                          ];
                          commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#E5E4DF] px-2 py-0.5 text-[11px] font-medium hover:border-[#141413] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Column
                      </button>
                    ) : null}
                  </div>
                  <div className="space-y-2.5">
                    {ast.footer.columns.map((col, colIdx) => (
                      <div key={col.id} className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-2 space-y-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            aria-label={`Footer column ${colIdx + 1} title`}
                            value={col.title}
                            onChange={(e) => {
                              const nextCols = ast.footer.columns.map((c, i) =>
                                i === colIdx ? { ...c, title: e.target.value } : c
                              );
                              commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                            }}
                            className="flex-1 min-w-0 rounded border border-[#E5E4DF] bg-white px-2 py-1 text-[11px] font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextCols = ast.footer.columns.filter((_, i) => i !== colIdx);
                              commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                            }}
                            title="Remove column"
                            className="p-1 text-[#5C5B57] hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="space-y-1.5 pl-1.5 border-l border-[#E5E4DF]">
                          {col.links.map((lnk, lnkIdx) => (
                            <div key={`${col.id}-${lnkIdx}`} className="flex items-center gap-1">
                              <input
                                value={lnk.label}
                                onChange={(e) => {
                                  const nextCols = ast.footer.columns.map((c, i) =>
                                    i === colIdx
                                      ? {
                                          ...c,
                                          links: c.links.map((l, j) =>
                                            j === lnkIdx ? { ...l, label: e.target.value } : l
                                          ),
                                        }
                                      : c
                                  );
                                  commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                                }}
                                placeholder="Label"
                                className="w-1/2 rounded border border-[#E5E4DF] bg-white px-1.5 py-1 text-[11px]"
                              />
                              <input
                                value={lnk.href}
                                onChange={(e) => {
                                  const nextCols = ast.footer.columns.map((c, i) =>
                                    i === colIdx
                                      ? {
                                          ...c,
                                          links: c.links.map((l, j) =>
                                            j === lnkIdx ? { ...l, href: e.target.value } : l
                                          ),
                                        }
                                      : c
                                  );
                                  commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                                }}
                                placeholder="#href"
                                className="w-1/2 rounded border border-[#E5E4DF] bg-white px-1.5 py-1 text-[11px] font-mono text-[#5C5B57]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const nextCols = ast.footer.columns.map((c, i) =>
                                    i === colIdx
                                      ? { ...c, links: c.links.filter((_, j) => j !== lnkIdx) }
                                      : c
                                  );
                                  commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                                }}
                                title="Remove link"
                                className="p-0.5 text-[#5C5B57] hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                          {col.links.length < 10 ? (
                            <button
                              type="button"
                              onClick={() => {
                                const nextCols = ast.footer.columns.map((c, i) =>
                                  i === colIdx
                                    ? {
                                        ...c,
                                        links: [...c.links, { label: 'Link', href: '#home' }],
                                      }
                                    : c
                                );
                                commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                              }}
                              className="text-[10px] font-medium text-[#5C5B57] hover:text-[#141413] cursor-pointer"
                            >
                              + Add link
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {leftTab === 'catalog' ? (() => {
              const filteredProducts = filterStudioCatalogProducts(products, catalogQuery);
              const filteredCollections = filterStudioCollections(collections, catalogQuery);
              const hasFeatured = pageHasSectionType(activePage, 'featured_products');
              const hasCollections = pageHasSectionType(activePage, 'collections_grid');
              return (
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                      Catalog · {formatCatalogCounter(filteredProducts.length, products.length, catalogQuery)}
                    </span>
                    <a
                      href={demoMode ? '/seller?demo=1' : '/seller'}
                      className="text-[11px] font-medium underline underline-offset-4 text-[#141413] shrink-0"
                    >
                      Manage SKUs
                    </a>
                  </div>

                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-[#5C5B57] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={catalogQuery}
                      onChange={(e) => setCatalogQuery(e.target.value)}
                      placeholder="Filter SKUs or collections..."
                      aria-label="Filter store catalog and collections"
                      className="w-full rounded-lg border border-[#E5E4DF] bg-white pl-8 pr-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAddSection('featured_products')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-2 py-1.5 text-[11px] font-medium text-[#141413] hover:border-[#141413] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{hasFeatured ? 'Add Products' : 'Insert Products'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddSection('collections_grid')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-2 py-1.5 text-[11px] font-medium text-[#141413] hover:border-[#141413] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{hasCollections ? 'Add Collections' : 'Insert Collections'}</span>
                    </button>
                  </div>

                  {products.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#E5E4DF] p-5 text-center text-[#5C5B57]">
                      No products published yet. Add products in Seller Studio to sync them directly into your storefront sections.
                    </div>
                  ) : filteredProducts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#E5E4DF] p-4 text-center text-[#5C5B57]">
                      No products match &ldquo;{catalogQuery.trim()}&rdquo;.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredProducts.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center gap-2.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-2"
                        >
                          {p.images[0] ? (
                            <img
                              src={p.images[0]}
                              alt={p.title}
                              referrerPolicy="no-referrer"
                              className="h-10 w-10 rounded object-cover border border-[#E5E4DF] shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded bg-zinc-200 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold text-[#141413]">{p.title}</div>
                            <div className="text-[11px] text-[#5C5B57] tabular-nums">
                              {formatMoneyCents(p.priceCents, store.currency)} · {p.stockQty} in stock
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="border-t border-[#E5E4DF] pt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                        Collections ({filteredCollections.length})
                      </span>
                    </div>
                    {filteredCollections.length === 0 ? (
                      <p className="text-[11px] text-[#5C5B57]">
                        {collections.length === 0
                          ? 'No collections created yet. Group products into collections in Seller Studio.'
                          : 'No collections match your filter.'}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {filteredCollections.map((col) => (
                          <div
                            key={col.id}
                            className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-2.5 py-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#141413] truncate">{col.title}</span>
                              <span className="text-[10px] font-mono text-[#5C5B57] shrink-0">
                                {col.productIds?.length ?? 0} SKUs
                              </span>
                            </div>
                            {col.description ? (
                              <p className="mt-0.5 text-[11px] text-[#5C5B57] line-clamp-1">{col.description}</p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })() : null}
          </div>
        </aside>

        {/* Center Live Storefront Canvas */}
        <main className={`${mobilePane === 'canvas' ? 'flex' : 'hidden'} md:flex flex-1 flex-col overflow-hidden bg-[#F3F2EE]`}>
          <div className="flex items-center justify-between border-b border-[#E5E4DF] bg-white/80 px-4 py-1.5 text-[11px] text-[#5C5B57]">
            <span className="truncate">
              {canvasEditMode
                ? 'Click any headline, paragraph, or photograph directly on the canvas to edit inline.'
                : 'Interactive navigation preview active. Switch back to Editing Canvas to edit text or swap photos.'}
            </span>
            <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-wider">
              {viewport} · {activePage.slug}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 sm:p-5">
            <div
              className={`mx-auto transition-all duration-200 overflow-hidden rounded-xl border border-[#D5D3CB] bg-white shadow-lg ${canvasMaxWidth}`}
            >
              <StorefrontRenderer
                store={store}
                ast={ast}
                products={products}
                collections={collections}
                activePageSlug={activePage.slug}
                onChangePage={(slug) => {
                  setActivePageSlug(slug);
                  const nextPage = getPageBySlug(ast, slug);
                  setSelectedSectionId(nextPage.sections[0]?.id ?? null);
                  setSelectedElementId(null);
                }}
                demoMode={demoMode}
                interactiveEditorMode={canvasEditMode}
                isMobilePreview={viewport === 'mobile'}
                selectedSectionId={selectedSection?.id ?? null}
                selectedElementId={selectedElement?.id ?? null}
                onSelectSection={(secId) => {
                  setSelectedSectionId(secId);
                  setSelectedElementId(null);
                }}
                onSelectElement={(secId, elId) => {
                  setSelectedSectionId(secId);
                  setSelectedElementId(elId);
                }}
                onMoveSection={(secId, dir) => handleMoveSection(secId, dir)}
                onDuplicateSection={handleDuplicateSection}
                onDeleteSection={handleDeleteSection}
                onToggleSectionVisibility={handleToggleVisibility}
                onUpdateSectionProps={handleUpdateSectionProps}
                onUpdateHeader={(patch) => commitAst(updateHeaderOnAst(ast, patch))}
                onUpdateFooter={(patch) => commitAst(updateFooterOnAst(ast, patch))}
                onUpdateElement={handleUpdateElement}
                onMoveElement={handleMoveElement}
                onDuplicateElement={handleDuplicateElement}
                onDeleteElement={handleDeleteElement}
                onRequestAddElement={(secId) => setElementModalSectionId(secId)}
                onRequestAddSection={() => setIsAddSectionOpen(true)}
                onRequestImageEdit={requestImagePicker}
              />
            </div>
          </div>
        </main>

        {/* Right Contextual Inspector */}
        <aside
          className={`${
            mobilePane === 'inspector' ? 'block w-full' : 'hidden'
          } lg:block lg:w-80 shrink-0 overflow-y-auto border-l border-[#E5E4DF] bg-white`}
        >
          <SectionInspector
            section={selectedSection}
            selectedElement={selectedElement}
            onChange={(updated) => {
              commitAst(
                updateSectionOnPage(ast, activePage.slug, updated.id, () => updated)
              );
            }}
            onClearElementSelection={() => setSelectedElementId(null)}
            onUpdateElement={(elId, patch) => {
              if (!selectedSection) return;
              handleUpdateElement(selectedSection.id, elId, patch);
            }}
            onDeleteElement={(elId) => {
              if (!selectedSection) return;
              handleDeleteElement(selectedSection.id, elId);
            }}
            onRequestAddElement={(secId) => setElementModalSectionId(secId)}
            onRequestImagePicker={requestImagePicker}
          />
        </aside>
      </div>

      {/* Studio Modals */}
      <AddSectionModal
        isOpen={isAddSectionOpen}
        pageLabel={activePage.title}
        onAddSection={handleAddSection}
        onClose={() => setIsAddSectionOpen(false)}
      />

      <AddElementModal
        isOpen={Boolean(elementModalSectionId)}
        sectionLabel={
          activePage.sections.find((s) => s.id === elementModalSectionId)?.label ??
          activePage.sections.find((s) => s.id === elementModalSectionId)?.type ??
          'Section'
        }
        onAddElement={(type) => {
          if (elementModalSectionId) handleAddElementToSection(elementModalSectionId, type);
        }}
        onClose={() => setElementModalSectionId(null)}
      />

      <ImagePickerModal
        isOpen={Boolean(imagePickerState)}
        storeId={store.id}
        demoMode={demoMode}
        title={imagePickerState?.title ?? 'Image'}
        currentUrl={imagePickerState?.currentUrl ?? ''}
        ast={ast}
        products={products}
        onSelectImage={(url) => {
          imagePickerState?.onApply(url);
        }}
        onClose={() => setImagePickerState(null)}
      />

      <TemplateGalleryModal
        isOpen={isTemplateGalleryOpen}
        activeTemplateId={ast.templateId}
        onApplyTemplate={handleApplyTemplate}
        onClose={() => setIsTemplateGalleryOpen(false)}
      />
    </div>
  );
}
