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
  Layers,
  LayoutTemplate,
  Monitor,
  Palette,
  PanelTop,
  Plus,
  Redo2,
  Rocket,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
} from 'lucide-react';
import type {
  PageBuilderAST,
  PageSection,
  ProductDTO,
  SectionType,
  StoreDTO,
  StoreTheme,
} from '@easyshop/shared';
import { getPageBySlug } from '@easyshop/shared';
import {
  addPageToAst,
  addSectionToPage,
  createDefaultSectionForType,
  createHistoryState,
  duplicateSectionOnPage,
  moveSectionOnPage,
  pushHistoryState,
  redoHistory,
  removePageFromAst,
  removeSectionFromPage,
  SECTION_LIBRARY_META,
  undoHistory,
  updateFooterOnAst,
  updateHeaderOnAst,
  updatePageSeoOnAst,
  updateSectionOnPage,
  updateThemeOnAst,
  validateAst,
  type HistoryState,
} from '@/lib/editor-history';
import { AGENCY_TEMPLATES, instantiateTemplateAst } from '@/lib/templates';
import { sellerApi, type CollectionDTO } from '@/lib/studio-api';
import { StorefrontRenderer } from '@/components/storefront/StorefrontRenderer';
import { SectionInspector } from './SectionInspector';

const FONT_CHOICES = [
  'Playfair Display',
  'Fraunces',
  'Cormorant Garamond',
  'Instrument Serif',
  'Space Grotesk',
  'Syne',
  'Plus Jakarta Sans',
  'DM Sans',
  'IBM Plex Sans',
];

interface VisualWebsiteEditorProps {
  store: StoreDTO;
  initialAst: PageBuilderAST;
  initialTemplateId: string;
  publishedAt: string | null;
  products: ProductDTO[];
  collections: CollectionDTO[];
  demoMode?: boolean;
  onAstSaved?: (nextAst: PageBuilderAST, publishedAt: string | null) => void;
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
  const [leftTab, setLeftTab] = useState<'sections' | 'theme' | 'chrome' | 'templates'>('sections');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [mobilePane, setMobilePane] = useState<'canvas' | 'layers' | 'inspector'>('canvas');
  const [showAddPalette, setShowAddPalette] = useState(false);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [addingPage, setAddingPage] = useState(false);
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);

  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(initialPublishedAt);
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);

  const ast = history.present;
  const activePage = getPageBySlug(ast, activePageSlug);
  const selectedSection: PageSection | null =
    activePage.sections.find((s) => s.id === selectedSectionId) ??
    activePage.sections[0] ??
    null;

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
        setStatusMessage(publish ? 'Published to demo storefront!' : 'Draft saved locally.');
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
      setStatusMessage(publish ? 'Published live to your storefront!' : 'Draft saved.');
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
    setShowAddPalette(false);
  };

  const handleDuplicateSection = (sectionId: string) => {
    const res = duplicateSectionOnPage(ast, activePage.slug, sectionId);
    commitAst(res.ast);
    if (res.duplicatedId) setSelectedSectionId(res.duplicatedId);
  };

  const handleDeleteSection = (sectionId: string) => {
    const nextAst = removeSectionFromPage(ast, activePage.slug, sectionId);
    commitAst(nextAst);
    if (selectedSectionId === sectionId) {
      setSelectedSectionId(null);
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

  const handleCreatePage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPageTitle.trim()) return;
    const next = addPageToAst(ast, { slug: newPageTitle, title: newPageTitle });
    commitAst(next);
    const added = next.pages[next.pages.length - 1];
    if (added) {
      setActivePageSlug(added.slug);
      setSelectedSectionId(added.sections[0]?.id ?? null);
    }
    setNewPageTitle('');
    setAddingPage(false);
  };

  const canvasMaxWidth =
    viewport === 'mobile' ? 'max-w-[390px]' : viewport === 'tablet' ? 'max-w-[768px]' : 'max-w-full';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-stone-100 text-stone-900">
      {/* Top 3-Zone Studio Toolbar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4">
        <div className="flex items-center gap-3 min-w-0">
          <a
            href={`/seller?storeId=${store.id}${demoMode ? '&demo=1' : ''}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dashboard</span>
          </a>

          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate text-sm font-semibold">{store.name}</span>
            <select
              aria-label="Select storefront page"
              value={activePage.slug}
              onChange={(e) => {
                setActivePageSlug(e.target.value);
                const nextP = getPageBySlug(ast, e.target.value);
                setSelectedSectionId(nextP.sections[0]?.id ?? null);
              }}
              className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium outline-none"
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
              className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-50 cursor-pointer"
              title="Add new page"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            {activePage.slug !== 'home' ? (
              <button
                type="button"
                onClick={() => {
                  commitAst(removePageFromAst(ast, activePage.slug));
                  setActivePageSlug('home');
                }}
                className="rounded-lg border border-stone-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                title="Delete current page"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Center Undo/Redo & Responsive Viewport */}
        <div className="hidden lg:flex items-center gap-3">
          <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50 p-0.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.past.length === 0}
              className="rounded-md p-1.5 text-stone-700 hover:bg-white disabled:opacity-35 cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={history.future.length === 0}
              className="rounded-md p-1.5 text-stone-700 hover:bg-white disabled:opacity-35 cursor-pointer"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50 p-0.5">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`rounded-md p-1.5 cursor-pointer ${
                viewport === 'desktop' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
              }`}
              title="Desktop preview"
            >
              <Monitor className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              className={`rounded-md p-1.5 cursor-pointer ${
                viewport === 'tablet' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
              }`}
              title="Tablet preview"
            >
              <Tablet className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`rounded-md p-1.5 cursor-pointer ${
                viewport === 'mobile' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
              }`}
              title="Mobile preview"
            >
              <Smartphone className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right Draft / Publish Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden xl:inline text-[11px] text-stone-500">
            {hasUnsavedDraft
              ? 'Unsaved draft edits'
              : publishedAt
                ? `Published ${new Date(publishedAt).toLocaleDateString()}`
                : 'Draft only'}
          </span>

          <button
            type="button"
            disabled={savingState === 'saving'}
            onClick={() => void handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="sm:hidden">Save</span>
            <span className="hidden sm:inline">Save Draft</span>
          </button>

          <button
            type="button"
            disabled={savingState === 'saving'}
            onClick={() => void handleSave(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-950 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span className="sm:hidden">{savingState === 'saving' ? '...' : 'Publish'}</span>
            <span className="hidden sm:inline">{savingState === 'saving' ? 'Publishing...' : 'Publish Live'}</span>
          </button>

          <a
            href={`/store/${store.slug}${demoMode ? '?demo=1' : ''}`}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <span>Storefront</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </header>

      {/* Optional Add Page Inline Strip */}
      {addingPage ? (
        <form
          onSubmit={handleCreatePage}
          className="flex items-center gap-2 border-b border-stone-200 bg-amber-50/70 px-4 py-2 text-xs"
        >
          <span className="font-medium text-stone-700">New Storefront Page Title:</span>
          <input
            autoFocus
            value={newPageTitle}
            onChange={(e) => setNewPageTitle(e.target.value)}
            placeholder="e.g. Lookbook, Wholesale, Sizing Guide"
            className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs outline-none"
          />
          <button
            type="submit"
            className="rounded-md bg-stone-900 px-3 py-1 font-medium text-white cursor-pointer"
          >
            Create Page
          </button>
          <button
            type="button"
            onClick={() => setAddingPage(false)}
            className="text-stone-500 hover:text-stone-800"
          >
            Cancel
          </button>
        </form>
      ) : null}

      {statusMessage ? (
        <div
          className={`flex items-center justify-between px-4 py-1.5 text-xs ${
            savingState === 'error'
              ? 'bg-rose-50 text-rose-700 border-b border-rose-200'
              : 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {savingState === 'saved' ? <Check className="h-3.5 w-3.5" /> : null}
            {statusMessage}
          </span>
          <button type="button" onClick={() => setStatusMessage(null)} className="underline">
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Mobile Pane Switcher (< md) */}
      <div className="flex md:hidden items-center justify-around border-b border-stone-200 bg-stone-50 px-2 py-1.5 text-xs font-medium">
        {(['canvas', 'layers', 'inspector'] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            onClick={() => setMobilePane(pane)}
            className={`flex-1 rounded-lg py-1.5 capitalize ${
              mobilePane === pane ? 'bg-stone-900 text-white' : 'text-stone-600'
            }`}
          >
            {pane === 'layers' ? 'Layers & Theme' : pane}
          </button>
        ))}
      </div>

      {/* 3-Column Odoo Studio Workspace */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Rail: Sections / Theme / Header+Footer / Templates */}
        <aside
          className={`${
            mobilePane === 'layers' ? 'flex w-full' : 'hidden'
          } md:flex md:w-72 shrink-0 flex-col border-r border-stone-200 bg-white`}
        >
          <div className="grid grid-cols-4 border-b border-stone-200 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setLeftTab('sections')}
              className={`flex flex-col items-center gap-1 py-2.5 cursor-pointer ${
                leftTab === 'sections' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-50'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Sections</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('theme')}
              className={`flex flex-col items-center gap-1 py-2.5 cursor-pointer ${
                leftTab === 'theme' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-50'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>Theme</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('chrome')}
              className={`flex flex-col items-center gap-1 py-2.5 cursor-pointer ${
                leftTab === 'chrome' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-50'
              }`}
            >
              <PanelTop className="h-3.5 w-3.5" />
              <span>Nav</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('templates')}
              className={`flex flex-col items-center gap-1 py-2.5 cursor-pointer ${
                leftTab === 'templates' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-50'
              }`}
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
              <span>Presets</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            {leftTab === 'sections' ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setShowAddPalette((v) => !v)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 bg-stone-50 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showAddPalette ? 'Close Section Library' : 'Add Building Block'}</span>
                </button>

                {showAddPalette ? (
                  <div className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50 p-2">
                    <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Click to Insert Section
                    </div>
                    {SECTION_LIBRARY_META.map((item) => (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => handleAddSection(item.type)}
                        className="w-full rounded-lg border border-stone-200 bg-white p-2 text-left hover:border-stone-900 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-stone-900">{item.label}</div>
                        <div className="text-[10px] text-stone-500 line-clamp-2">{item.description}</div>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                    Page Sections ({activePage.sections.length})
                  </div>
                  {activePage.sections.map((sec, idx) => {
                    const active = selectedSection?.id === sec.id;
                    const meta = SECTION_LIBRARY_META.find((m) => m.type === sec.type);
                    return (
                      <div
                        key={sec.id}
                        draggable
                        onDragStart={() => setDraggedSectionId(sec.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (draggedSectionId && draggedSectionId !== sec.id) {
                            handleMoveSection(draggedSectionId, idx);
                          }
                          setDraggedSectionId(null);
                        }}
                        onClick={() => setSelectedSectionId(sec.id)}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-2 text-xs transition-colors cursor-pointer ${
                          active
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-200 bg-white text-stone-800 hover:bg-stone-50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <GripVertical className="h-3.5 w-3.5 opacity-45 shrink-0" />
                          <span className="truncate font-medium">
                            {meta?.label ?? sec.type}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleToggleVisibility(sec.id)}
                            className="p-1 opacity-75 hover:opacity-100"
                            title="Toggle visibility"
                          >
                            {sec.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateSection(sec.id)}
                            className="p-1 opacity-75 hover:opacity-100"
                            title="Duplicate"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSection(sec.id)}
                            className="p-1 opacity-75 hover:text-rose-400"
                            title="Delete"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Per-Page SEO & OpenGraph */}
                <div className="mt-4 space-y-2 border-t border-stone-200 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Page SEO ({activePage.title})
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="text-stone-600">SEO Title</span>
                    <input
                      value={activePage.seo.title}
                      onChange={(e) =>
                        commitAst(
                          updatePageSeoOnAst(ast, activePage.slug, { title: e.target.value })
                        )
                      }
                      placeholder={`${store.name} — ${activePage.title}`}
                      className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-stone-600">Meta Description</span>
                    <textarea
                      rows={2}
                      value={activePage.seo.description}
                      onChange={(e) =>
                        commitAst(
                          updatePageSeoOnAst(ast, activePage.slug, { description: e.target.value })
                        )
                      }
                      placeholder="Short search & social share summary..."
                      className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-stone-600">Social Share Image URL</span>
                    <input
                      value={activePage.seo.ogImage ?? ''}
                      onChange={(e) =>
                        commitAst(
                          updatePageSeoOnAst(ast, activePage.slug, {
                            ogImage: e.target.value.trim() || undefined,
                          })
                        )
                      }
                      placeholder="https://..."
                      className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-mono"
                    />
                  </label>
                </div>
              </div>
            ) : null}

            {leftTab === 'theme' ? (
              <div className="space-y-4 text-xs">
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Color Palette
                  </div>
                  {(
                    [
                      ['primary', 'Primary Brand'],
                      ['accent', 'Accent / CTA'],
                      ['background', 'Page Background'],
                      ['secondary', 'Secondary'],
                      ['surface', 'Card Surface'],
                      ['text', 'Body Ink'],
                      ['muted', 'Muted Text'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between gap-2">
                      <span className="text-stone-600">{label}</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={ast.theme.palette[key]}
                          onChange={(e) =>
                            commitAst(updateThemeOnAst(ast, { palette: { [key]: e.target.value } }))
                          }
                          className="h-6 w-8 cursor-pointer rounded border border-stone-200 bg-white p-0.5"
                        />
                        <span className="w-16 font-mono text-[10px] text-stone-500">
                          {ast.theme.palette[key]}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>

                <div className="space-y-2 border-t border-stone-200 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Typography
                  </div>
                  <label className="block space-y-1">
                    <span className="text-stone-600">Display Font</span>
                    <select
                      value={ast.theme.typography.displayFont}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, {
                            typography: { displayFont: e.target.value },
                          })
                        )
                      }
                      className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5"
                    >
                      {FONT_CHOICES.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-stone-600">Body Font</span>
                    <select
                      value={ast.theme.typography.bodyFont}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, {
                            typography: { bodyFont: e.target.value },
                          })
                        )
                      }
                      className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5"
                    >
                      {FONT_CHOICES.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="space-y-2 border-t border-stone-200 pt-3">
                  <label className="block space-y-1">
                    <span className="text-stone-600">Corner Radius</span>
                    <select
                      value={ast.theme.radius}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, { radius: e.target.value as StoreTheme['radius'] })
                        )
                      }
                      className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="none">Sharp (0px)</option>
                      <option value="sm">Subtle</option>
                      <option value="md">Balanced</option>
                      <option value="lg">Rounded</option>
                      <option value="full">Pill-Soft</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-stone-600">Motion Preset</span>
                    <select
                      value={ast.theme.animationPreset}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, {
                            animationPreset: e.target.value as StoreTheme['animationPreset'],
                          })
                        )
                      }
                      className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="editorial">Editorial Reveal</option>
                      <option value="subtle">Subtle Fade</option>
                      <option value="playful">Playful Spring</option>
                      <option value="bold">Bold Velocity</option>
                      <option value="none">Reduced / Off</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-stone-600">Layout Spacing</span>
                    <select
                      value={ast.theme.spacing}
                      onChange={(e) =>
                        commitAst(
                          updateThemeOnAst(ast, {
                            spacing: e.target.value as StoreTheme['spacing'],
                          })
                        )
                      }
                      className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="compact">Compact</option>
                      <option value="comfortable">Comfortable</option>
                      <option value="editorial">Editorial Airy</option>
                    </select>
                  </label>
                </div>
              </div>
            ) : null}

            {leftTab === 'chrome' ? (
              <div className="space-y-4 text-xs">
                <label className="block space-y-1">
                  <span className="text-stone-600 font-medium">Header Brand Text</span>
                  <input
                    value={ast.header.logoText}
                    onChange={(e) => commitAst(updateHeaderOnAst(ast, { logoText: e.target.value }))}
                    className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-stone-600 font-medium">Header Logo Image URL (optional)</span>
                  <input
                    value={ast.header.logoUrl ?? ''}
                    onChange={(e) =>
                      commitAst(
                        updateHeaderOnAst(ast, {
                          logoUrl: e.target.value.trim() || undefined,
                        })
                      )
                    }
                    placeholder="https://..."
                    className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 font-mono text-[11px]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-stone-600 font-medium">Header Layout</span>
                  <select
                    value={ast.header.variant}
                    onChange={(e) =>
                      commitAst(
                        updateHeaderOnAst(ast, {
                          variant: e.target.value as PageBuilderAST['header']['variant'],
                        })
                      )
                    }
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5"
                  >
                    <option value="minimal">Minimal</option>
                    <option value="centered">Centered</option>
                    <option value="split">Split</option>
                    <option value="editorial">Editorial</option>
                  </select>
                </label>

                <div className="space-y-2">
                  <span className="text-stone-600 font-medium">Header Features</span>
                  {(
                    [
                      ['sticky', 'Sticky Header'],
                      ['showSearch', 'Catalog Search Icon'],
                      ['showCart', 'Cart Counter'],
                      ['showChat', 'Store AI Chat Button'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="flex items-center justify-between">
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={ast.header[field]}
                        onChange={(e) =>
                          commitAst(updateHeaderOnAst(ast, { [field]: e.target.checked }))
                        }
                      />
                    </label>
                  ))}
                </div>

                {/* Header Navigation Links */}
                <div className="space-y-2 border-t border-stone-200 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-stone-600 font-medium">Navigation Links</span>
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
                        className="inline-flex items-center gap-1 rounded border border-stone-200 px-1.5 py-0.5 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    {ast.header.navItems.map((nav, idx) => (
                      <div key={nav.id} className="rounded-lg border border-stone-200 bg-stone-50/70 p-2 space-y-1.5">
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
                            className="flex-1 min-w-0 rounded border border-stone-200 bg-white px-2 py-1 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = ast.header.navItems.filter((_, i) => i !== idx);
                              commitAst(updateHeaderOnAst(ast, { navItems: next }));
                            }}
                            title="Remove navigation link"
                            className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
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
                          className="w-full rounded border border-stone-200 bg-white px-2 py-1 text-[11px] font-mono text-stone-600"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Footer Configuration */}
                <div className="space-y-3 border-t border-stone-200 pt-3">
                  <label className="block space-y-1">
                    <span className="text-stone-600 font-medium">Footer Copyright</span>
                    <input
                      value={ast.footer.copyrightText}
                      onChange={(e) =>
                        commitAst(updateFooterOnAst(ast, { copyrightText: e.target.value }))
                      }
                      className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5"
                    />
                  </label>

                  <label className="flex items-center justify-between">
                    <span className="text-stone-700">Show Footer Newsletter</span>
                    <input
                      type="checkbox"
                      checked={ast.footer.newsletterEnabled}
                      onChange={(e) =>
                        commitAst(
                          updateFooterOnAst(ast, { newsletterEnabled: e.target.checked })
                        )
                      }
                    />
                  </label>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-stone-600 font-medium">Footer Columns</span>
                      {ast.footer.columns.length < 5 ? (
                        <button
                          type="button"
                          onClick={() => {
                            const nextCols = [
                              ...ast.footer.columns,
                              {
                                id: `col-${Date.now().toString(36)}`,
                                title: 'Explore',
                                links: [{ label: 'Catalog', href: '#featured-products' }],
                              },
                            ];
                            commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                          }}
                          className="inline-flex items-center gap-1 rounded border border-stone-200 px-1.5 py-0.5 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Column
                        </button>
                      ) : null}
                    </div>

                    {ast.footer.columns.map((col, colIdx) => (
                      <div key={col.id} className="rounded-lg border border-stone-200 bg-stone-50/70 p-2 space-y-2">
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
                            placeholder="Column Title"
                            className="flex-1 min-w-0 rounded border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextCols = ast.footer.columns.filter((_, i) => i !== colIdx);
                              commitAst(updateFooterOnAst(ast, { columns: nextCols }));
                            }}
                            title="Remove column"
                            className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="space-y-1.5 pl-1.5 border-l border-stone-200">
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
                                className="w-1/2 rounded border border-stone-200 bg-white px-1.5 py-1 text-[11px]"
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
                                className="w-1/2 rounded border border-stone-200 bg-white px-1.5 py-1 text-[11px] font-mono text-stone-600"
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
                                className="p-0.5 text-stone-400 hover:text-rose-600 cursor-pointer"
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
                              className="text-[10px] font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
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

            {leftTab === 'templates' ? (
              <div className="space-y-2.5 text-xs">
                <p className="text-[11px] text-stone-500">
                  Switch your storefront design across any of 26 curated agency templates:
                </p>
                {AGENCY_TEMPLATES.map((tpl) => {
                  const active = ast.templateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const fresh = instantiateTemplateAst(tpl, {
                          storeName: store.name,
                          tagline: store.tagline,
                        });
                        commitAst(fresh);
                        setActivePageSlug('home');
                        setSelectedSectionId(fresh.pages[0]?.sections[0]?.id ?? null);
                      }}
                      className={`w-full rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                        active ? 'border-stone-900 bg-stone-50' : 'border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-stone-900">{tpl.name}</span>
                        <span className="text-[10px] text-stone-500">{tpl.badge}</span>
                      </div>
                      <p className="mt-1 text-[10px] text-stone-500 line-clamp-2">
                        {tpl.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </aside>

        {/* Center Live Interactive Canvas */}
        <main className={`${mobilePane === 'canvas' ? 'block' : 'hidden'} md:block flex-1 overflow-y-auto p-3 sm:p-4 md:p-6`}>
          <div
            className={`mx-auto transition-all duration-200 overflow-hidden rounded-2xl border border-stone-300 bg-white shadow-lg ${canvasMaxWidth}`}
          >
            <StorefrontRenderer
              store={store}
              ast={ast}
              products={products}
              collections={collections}
              activePageSlug={activePage.slug}
              onChangePage={(slug) => {
                setActivePageSlug(slug);
                const p = getPageBySlug(ast, slug);
                setSelectedSectionId(p.sections[0]?.id ?? null);
              }}
              demoMode={demoMode}
              interactiveEditorMode={true}
              selectedSectionId={selectedSection?.id ?? null}
              onSelectSection={(id) => setSelectedSectionId(id)}
              onMoveSection={(id, dir) => handleMoveSection(id, dir)}
              onDuplicateSection={(id) => handleDuplicateSection(id)}
              onDeleteSection={(id) => handleDeleteSection(id)}
              onToggleSectionVisibility={(id) => handleToggleVisibility(id)}
            />
          </div>
          {selectedSection ? (
            <div className="sticky bottom-3 mt-3 flex justify-center md:hidden">
              <button
                type="button"
                onClick={() => setMobilePane('inspector')}
                className="inline-flex items-center gap-1.5 rounded-full bg-stone-950 px-4 py-2 text-xs font-semibold text-white shadow-lg cursor-pointer"
              >
                <Palette className="h-3.5 w-3.5" />
                <span>
                  Edit {SECTION_LIBRARY_META.find((m) => m.type === selectedSection.type)?.label ?? selectedSection.type}
                </span>
              </button>
            </div>
          ) : null}
        </main>

        {/* Right Inspector Panel */}
        <aside className={`${mobilePane === 'inspector' ? 'flex w-full' : 'hidden'} md:flex md:w-80 shrink-0 flex-col border-l border-stone-200 bg-white overflow-y-auto`}>
          <SectionInspector
            storeId={store.id}
            section={selectedSection}
            demoMode={demoMode}
            onChange={(updated) =>
              commitAst(updateSectionOnPage(ast, activePage.slug, updated.id, () => updated))
            }
          />
        </aside>
      </div>
    </div>
  );
}
