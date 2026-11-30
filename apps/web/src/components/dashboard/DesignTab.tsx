'use client';

/**
 * Studio design tab — the merged website builder.
 *
 * Ported from Mercato Studio's editor model onto EasyShopAI: pages of ordered
 * sections, a section library, per-element styling, theme tokens, undo/redo.
 * The canvas is the real storefront renderer (`StudioSite`) fed by this shop's
 * live catalog, so what the seller edits is exactly what customers see.
 *
 * Saving writes one validated document to `shops.site`; until then the shop
 * keeps rendering its previous site (or theme preset).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SITE_ELEMENT_LIBRARY,
  SITE_PAGE_KEYS,
  SITE_PAGE_LABELS,
  SITE_SECTION_LIBRARY,
  addElement,
  addSection,
  buildTemplateSite,
  deleteElement,
  deleteSection,
  duplicateElement,
  duplicateSection,
  moveElement,
  moveSection,
  newElement,
  newSection,
  parseSiteDocument,
  storefrontSchema,
  updateElement,
  updateSection,
  type Category,
  type ProductPublic,
  type SiteDocument,
  type SiteElement,
  type SiteItem,
  type SiteSection,
  type SiteSectionType,
  orderedTemplates,
  templatePalette,
  type SiteTemplate,
} from '@easyshop/shared';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { Badge, Button, ErrorNote, OkNote, Spinner, inputClass } from '@/components/ui';
import { StudioSite } from '@/components/studio/StudioSite';
import type { Api } from './Dashboard';

const MAX_HISTORY = 30;

/* ─────────────────────────────── small fields ──────────────────────────── */

function Label({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
      {children}
    </span>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  maxLength = 240,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
}) {
  return (
    <label className="flex flex-col gap-1">
      <Label>{label}</Label>
      {multiline ? (
        <textarea
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          rows={3}
          className={`${inputClass} resize-y leading-relaxed`}
        />
      ) : (
        <input
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          className={inputClass}
        />
      )}
    </label>
  );
}

function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <Label>{label}</Label>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className={`${inputClass} cursor-pointer`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2">
      <Label>{label}</Label>
      <span className="flex items-center gap-1.5">
        <span className="font-mono text-[10.5px] text-muted">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={label}
          className="h-7 w-9 cursor-pointer rounded border border-line bg-white p-0.5"
        />
      </span>
    </label>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 96,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label className="flex flex-col gap-1">
      <Label>{label}</Label>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(event) =>
          onChange(Math.max(min, Math.min(max, Number(event.target.value) || 0)))
        }
        className={inputClass}
      />
    </label>
  );
}

function Group({
  title,
  children,
  hint,
}: {
  title: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <section className="rounded-xl border border-line bg-white p-3.5">
      <h3 className="text-[12px] font-bold text-ink">{title}</h3>
      {hint ? <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{hint}</p> : null}
      <div className="mt-3 flex flex-col gap-2.5">{children}</div>
    </section>
  );
}

/* ───────────────────────────── section inspector ───────────────────────── */

const ITEM_SECTIONS: SiteSectionType[] = [
  'testimonials',
  'faq-accordion',
  'feature-highlights',
  'stats-bar',
  'pricing-table',
  'collage-gallery',
  'blog-feed',
  'about-story',
];

const BODY_SECTIONS: SiteSectionType[] = ['editorial-banner', 'rich-text', 'about-story', 'hero'];

const IMAGE_SECTIONS: SiteSectionType[] = [
  'hero',
  'editorial-banner',
  'collage-gallery',
  'about-story',
];

const COLUMN_SECTIONS: SiteSectionType[] = [
  'featured-catalog',
  'shop-catalog',
  'collage-gallery',
  'testimonials',
  'feature-highlights',
  'stats-bar',
  'pricing-table',
  'blog-feed',
  'element-canvas',
];

const PAGE_OPTIONS = [
  ...SITE_PAGE_KEYS.map((key) => ({ value: key as string, label: SITE_PAGE_LABELS[key] })),
];

function ItemsEditor({
  items,
  onChange,
  title,
}: {
  items: SiteItem[];
  onChange: (items: SiteItem[]) => void;
  title: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Label>{title}</Label>
        <button
          type="button"
          onClick={() =>
            onChange([
              ...items,
              { id: `item_${Date.now().toString(36)}`, title: 'New item', subtitle: '', body: '' },
            ])
          }
          className="flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
        >
          <Icon.Plus size={11} /> Add
        </button>
      </div>
      {items.map((item, index) => (
        <details key={item.id} className="rounded-lg border border-line bg-[#fafbfc] px-2.5 py-2">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11.5px] font-semibold text-ink">
            <span className="truncate">{item.title || `Item ${index + 1}`}</span>
            <span className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Move item up"
                disabled={index === 0}
                onClick={(event) => {
                  event.preventDefault();
                  if (index === 0) return;
                  const next = [...items];
                  const current = next[index];
                  const previous = next[index - 1];
                  if (!current || !previous) return;
                  next[index - 1] = current;
                  next[index] = previous;
                  onChange(next);
                }}
                className="rounded p-0.5 text-muted disabled:opacity-30"
              >
                <Icon.ArrowLeft size={11} className="rotate-90" />
              </button>
              <button
                type="button"
                aria-label="Delete item"
                onClick={(event) => {
                  event.preventDefault();
                  onChange(items.filter((entry) => entry.id !== item.id));
                }}
                className="rounded p-0.5 text-muted hover:text-red-600"
              >
                <Icon.X size={11} />
              </button>
            </span>
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            <TextField
              label="Title"
              value={item.title}
              maxLength={120}
              onChange={(value) =>
                onChange(
                  items.map((entry) => (entry.id === item.id ? { ...entry, title: value } : entry)),
                )
              }
            />
            <TextField
              label="Subtitle"
              value={item.subtitle}
              maxLength={120}
              onChange={(value) =>
                onChange(
                  items.map((entry) =>
                    entry.id === item.id ? { ...entry, subtitle: value } : entry,
                  ),
                )
              }
            />
            <TextField
              label="Body"
              value={item.body}
              multiline
              maxLength={1200}
              onChange={(value) =>
                onChange(
                  items.map((entry) => (entry.id === item.id ? { ...entry, body: value } : entry)),
                )
              }
            />
            <TextField
              label="Image URL"
              value={item.imageUrl}
              maxLength={700}
              onChange={(value) =>
                onChange(
                  items.map((entry) =>
                    entry.id === item.id ? { ...entry, imageUrl: value || undefined } : entry,
                  ),
                )
              }
            />
            <TextField
              label="Badge"
              value={item.badge}
              maxLength={32}
              onChange={(value) =>
                onChange(
                  items.map((entry) =>
                    entry.id === item.id ? { ...entry, badge: value || undefined } : entry,
                  ),
                )
              }
            />
          </div>
        </details>
      ))}
    </div>
  );
}

function ElementEditor({
  element,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
}: {
  element: SiteElement;
  onChange: (patch: Partial<SiteElement>) => void;
  onMove: (direction: 'up' | 'down') => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const style = element.style ?? {};
  const patchStyle = (patch: Record<string, unknown>) =>
    onChange({ style: { ...style, ...patch } });
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-[#fafbfc] p-2.5">
      <div className="flex items-center justify-between gap-1">
        <Badge>{element.type}</Badge>
        <span className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Move element up"
            onClick={() => onMove('up')}
            className="rounded p-1 text-muted hover:text-ink"
          >
            <Icon.ArrowLeft size={11} className="rotate-90" />
          </button>
          <button
            type="button"
            aria-label="Move element down"
            onClick={() => onMove('down')}
            className="rounded p-1 text-muted hover:text-ink"
          >
            <Icon.ArrowLeft size={11} className="-rotate-90" />
          </button>
          <button
            type="button"
            aria-label="Duplicate element"
            onClick={onDuplicate}
            className="rounded p-1 text-muted hover:text-ink"
          >
            <Icon.Copy size={11} />
          </button>
          <button
            type="button"
            aria-label="Delete element"
            onClick={onDelete}
            className="rounded p-1 text-muted hover:text-red-600"
          >
            <Icon.X size={11} />
          </button>
        </span>
      </div>

      <TextField
        label="Content"
        value={element.content}
        multiline
        maxLength={600}
        onChange={(value) => onChange({ content: value })}
      />
      {element.type === 'feature-card' || element.type === 'pricing-tier' ? (
        <TextField
          label="Supporting line"
          value={element.subContent}
          multiline
          maxLength={600}
          onChange={(value) => onChange({ subContent: value })}
        />
      ) : null}
      {element.type === 'image' || element.type === 'video-embed' ? (
        <TextField
          label={element.type === 'video-embed' ? 'Video URL' : 'Image URL'}
          value={element.imageUrl}
          maxLength={700}
          onChange={(value) => onChange({ imageUrl: value || undefined })}
        />
      ) : null}
      {element.type === 'button' ? (
        <SelectField
          label="Links to"
          value={(element.ctaPage ?? 'shop') as string}
          options={PAGE_OPTIONS}
          onChange={(value) => onChange({ ctaPage: value })}
        />
      ) : null}
      {element.type === 'spacer' ? (
        <NumberField
          label="Height (px)"
          value={element.spacerHeightPx ?? 48}
          max={240}
          onChange={(value) => onChange({ spacerHeightPx: value })}
        />
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Font size"
          value={style.fontSizePx ?? 14}
          max={96}
          onChange={(value) => patchStyle({ fontSizePx: value })}
        />
        <SelectField
          label="Weight"
          value={(style.fontWeight ?? '400') as string}
          options={[
            { value: '400', label: 'Regular' },
            { value: '500', label: 'Medium' },
            { value: '600', label: 'Semibold' },
            { value: '700', label: 'Bold' },
          ]}
          onChange={(value) => patchStyle({ fontWeight: value })}
        />
        <SelectField
          label="Align"
          value={(style.textAlign ?? 'left') as string}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Centre' },
            { value: 'right', label: 'Right' },
          ]}
          onChange={(value) => patchStyle({ textAlign: value })}
        />
        <SelectField
          label="Font"
          value={(style.fontFamily ?? 'sans') as string}
          options={[
            { value: 'sans', label: 'Sans' },
            { value: 'serif', label: 'Serif' },
            { value: 'mono', label: 'Mono' },
          ]}
          onChange={(value) => patchStyle({ fontFamily: value })}
        />
        <NumberField
          label="Pad top"
          value={style.paddingTopPx ?? 0}
          max={160}
          onChange={(value) => patchStyle({ paddingTopPx: value })}
        />
        <NumberField
          label="Pad bottom"
          value={style.paddingBottomPx ?? 0}
          max={160}
          onChange={(value) => patchStyle({ paddingBottomPx: value })}
        />
        <NumberField
          label="Radius"
          value={style.borderRadiusPx ?? 0}
          max={48}
          onChange={(value) => patchStyle({ borderRadiusPx: value })}
        />
        <NumberField
          label="Spacing"
          value={style.marginBottomPx ?? 0}
          max={160}
          onChange={(value) => patchStyle({ marginBottomPx: value })}
        />
      </div>
      <div className="flex flex-col gap-2 rounded-lg bg-white p-2">
        <ColorField
          label="Text colour"
          value={style.textColor ?? '#111214'}
          onChange={(value) => patchStyle({ textColor: value })}
        />
        <ColorField
          label="Background"
          value={style.backgroundColor ?? '#ffffff'}
          onChange={(value) => patchStyle({ backgroundColor: value })}
        />
        <label className="flex items-center gap-2 text-[11px] text-ink">
          <input
            type="checkbox"
            checked={Boolean(style.hideOnMobile)}
            onChange={(event) => patchStyle({ hideOnMobile: event.target.checked })}
          />
          Hide on mobile
        </label>
      </div>
    </div>
  );
}

/* ──────────────────────────────── the tab ──────────────────────────────── */

export default function DesignTab({
  auth,
  shop,
}: {
  auth: Api;
  shop: import('@easyshop/shared').Shop;
}) {
  const [document, setDocument] = useState<SiteDocument | null>(null);
  const [saved, setSaved] = useState<SiteDocument | null>(null);
  const [past, setPast] = useState<SiteDocument[]>([]);
  const [future, setFuture] = useState<SiteDocument[]>([]);
  const [page, setPage] = useState<string>('home');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<'sections' | 'inspect' | 'design'>('sections');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [products, setProducts] = useState<ProductPublic[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const load = useCallback(() => {
    // Loading starts from the initial state: setting it synchronously inside the
    // effect body would cascade renders (react-hooks rule), so only async
    // callbacks touch state here.
    auth<{ site: SiteDocument | null; starter: SiteDocument }>(`/shops/${shop.id}/site`)
      .then((response) => {
        const stored = response.site ? (parseSiteDocument(response.site) ?? response.site) : null;
        const starter = parseSiteDocument(response.starter) ?? response.starter;
        // Editing always starts from what customers actually see: the saved
        // document when there is one, otherwise the house starter.
        const document = stored ?? starter;
        setDocument(document);
        setSaved(stored);
        setPast([]);
        setFuture([]);
        setSelectedId(document.pages.home?.[0]?.id ?? null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Could not load the site');
        setLoading(false);
      });
  }, [auth, shop.id]);

  useEffect(load, [load]);

  useEffect(() => {
    let cancelled = false;
    api<unknown>(`/s/${shop.slug}`)
      .then((raw) => {
        if (cancelled) return;
        const parsed = storefrontSchema.safeParse(raw);
        if (parsed.success) {
          setProducts(parsed.data.products);
          setCategories(parsed.data.categories);
        }
      })
      .catch(() => {
        /* the canvas still renders; sections that need catalog data show a hint */
      });
    return () => {
      cancelled = true;
    };
  }, [shop.slug]);

  const commit = useCallback((next: SiteDocument) => {
    setDocument((current) => {
      if (current) {
        setPast((history) => [...history.slice(-(MAX_HISTORY - 1)), current]);
        setFuture([]);
      }
      return next;
    });
  }, []);

  const undo = () => {
    setPast((history) => {
      const previous = history[history.length - 1];
      if (!previous) return history;
      setDocument((current) => {
        if (current) setFuture((next) => [current, ...next].slice(0, MAX_HISTORY));
        return previous;
      });
      return history.slice(0, -1);
    });
  };

  const redo = () => {
    setFuture((history) => {
      const next = history[0];
      if (!next) return history;
      setDocument((current) => {
        if (current) setPast((previous) => [...previous.slice(-(MAX_HISTORY - 1)), current]);
        return next;
      });
      return history.slice(1);
    });
  };

  const sections = document?.pages[page] ?? [];
  const selected = sections.find((section) => section.id === selectedId) ?? null;

  const save = async () => {
    if (!document) return;
    setSaving(true);
    setError(null);
    try {
      const result = await auth<{ site: SiteDocument }>(`/shops/${shop.id}/site`, {
        method: 'PATCH',
        body: document,
      });
      const stored = parseSiteDocument(result.site) ?? result.site;
      setDocument(stored);
      setSaved(stored);
      setPast([]);
      setFuture([]);
      setNotice('Site saved — customers see it now.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the site');
    } finally {
      setSaving(false);
    }
  };

  const revertToPreset = async () => {
    if (!window.confirm('Remove the designed site and go back to the theme preset?')) return;
    setSaving(true);
    try {
      await auth(`/shops/${shop.id}/site`, { method: 'DELETE' });
      setSaved(null);
      setNotice('Reverted to the theme preset.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revert');
    } finally {
      setSaving(false);
    }
  };

  const applyTemplate = (template: SiteTemplate) => {
    if (
      document &&
      !window.confirm(
        `Start a new design from “${template.name}”? Your current draft is replaced (Undo brings it back).`,
      )
    )
      return;
    const starter = buildTemplateSite(template.id, {
      name: shop.name,
      description: shop.description,
      businessType: shop.businessType,
      templateId: shop.templateId,
      contact: shop.contact,
      policies: shop.policies,
      deliveryZones: shop.deliveryRules.zones,
    });
    commit(starter);
    setPage('home');
    setSelectedId(starter.pages.home?.[0]?.id ?? null);
    setPanel('sections');
    setNotice(`“${template.name}” loaded — edit it, then Save site to publish.`);
  };

  /** Adds a custom page (slug + one starter section + nav link). */
  const addPage = () => {
    if (!document) return;
    const label = window.prompt('Page name (for example "Lookbook")')?.trim();
    if (!label) return;
    const slug = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    if (!slug) return;
    if (document.pages[slug] || (SITE_PAGE_KEYS as readonly string[]).includes(slug)) {
      setError(`A page called "${slug}" already exists`);
      return;
    }
    const section = newSection('rich-text', {
      heading: label.slice(0, 120),
      body: 'Write this page in the inspector.',
    });
    commit({
      ...document,
      pages: { ...document.pages, [slug]: [section] },
      customPages: [...document.customPages, { slug, label: label.slice(0, 40) }],
      header: {
        ...document.header,
        nav: [...document.header.nav, { label: label.slice(0, 24), page: slug }].slice(0, 8),
      },
    });
    setPage(slug);
    setSelectedId(section.id);
  };

  const removePage = () => {
    if (!document) return;
    const custom = document.customPages.find((entry) => entry.slug === page);
    if (!custom || !window.confirm(`Remove the "${custom.label}" page?`)) return;
    const { [page]: _removed, ...pages } = document.pages;
    void _removed;
    commit({
      ...document,
      pages,
      customPages: document.customPages.filter((entry) => entry.slug !== page),
      header: {
        ...document.header,
        nav: document.header.nav.filter((link) => link.page !== page),
      },
    });
    setPage('home');
    setSelectedId(pages.home?.[0]?.id ?? null);
  };

  const addNewSection = (type: SiteSectionType) => {
    if (!document) return;
    const section = newSection(type);
    commit(addSection(document, page, section));
    setSelectedId(section.id);
    setPanel('inspect');
  };

  const patchSection = (patch: Partial<SiteSection>) => {
    if (!document || !selected) return;
    commit(updateSection(document, page, selected.id, patch));
  };

  const design = document
    ? {
        tokens: document.tokens,
        header: document.header,
        footer: document.footer,
        announcement: document.announcement ?? { enabled: false, text: '' },
      }
    : null;

  const dirty = useMemo(() => {
    if (!document) return false;
    if (!saved) return true;
    return (
      JSON.stringify({ ...document, updatedAt: '' }) !== JSON.stringify({ ...saved, updatedAt: '' })
    );
  }, [document, saved]);

  // Closing the tab with unsaved edits would silently discard the draft.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (loading) return <Spinner label="Loading your site…" />;
  if (!document) return <ErrorNote message={error ?? 'Could not load the site'} />;

  const pageKeys = [...SITE_PAGE_KEYS, ...document.customPages.map((entry) => entry.slug)];

  return (
    <div className="flex flex-col gap-3">
      {error ? <ErrorNote message={error} /> : null}
      {notice ? <OkNote message={notice} /> : null}

      {/* ── toolbar ─────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={undo}
            disabled={!past.length}
            className="flex h-8 items-center gap-1 rounded-lg border border-line px-2 text-[11.5px] font-semibold text-ink disabled:opacity-35"
            aria-label="Undo"
          >
            <Icon.ArrowLeft size={12} /> Undo
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!future.length}
            className="flex h-8 items-center gap-1 rounded-lg border border-line px-2 text-[11.5px] font-semibold text-ink disabled:opacity-35"
            aria-label="Redo"
          >
            <Icon.ArrowRight size={12} /> Redo
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPreview((value) => !value)}
          className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-semibold ${
            preview ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-line text-ink'
          }`}
        >
          <Icon.Eye size={12} /> {preview ? 'Editing off' : 'Preview'}
        </button>

        <span className="mx-auto text-[11px] text-muted">
          {saved
            ? dirty
              ? 'Unsaved changes'
              : 'All changes saved'
            : 'Not published yet — the theme preset is live'}
        </span>

        <a
          href={`/s?shop=${shop.slug}`}
          target="_blank"
          rel="noopener"
          className="flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[11.5px] font-semibold text-ink"
        >
          <Icon.Eye size={12} /> Storefront
        </a>
        <Button onClick={save} disabled={saving || !dirty}>
          {saving ? 'Saving…' : 'Save site'}
        </Button>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row">
        {/* ── canvas ────────────────────────────────────────────────────── */}
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1.5 [scrollbar-width:none]">
            {pageKeys.map((key) => {
              const custom = document.customPages.find((entry) => entry.slug === key);
              const label =
                custom?.label ?? SITE_PAGE_LABELS[key as keyof typeof SITE_PAGE_LABELS] ?? key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setPage(key);
                    setSelectedId(document.pages[key]?.[0]?.id ?? null);
                  }}
                  className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition ${
                    page === key
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-muted hover:bg-wash hover:text-ink'
                  }`}
                >
                  {label}
                  {document.pages[key]?.length ? '' : ' ＋'}
                </button>
              );
            })}
            <button
              type="button"
              onClick={addPage}
              className="shrink-0 rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold text-brand-700 hover:bg-brand-50"
            >
              + Page
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
            <StudioSite
              shop={shop}
              products={products}
              categories={categories}
              doc={document}
              page={page}
              onNavigate={setPage}
              editable={!preview}
              selectedSectionId={selectedId}
              onSelectSection={(id) => {
                setSelectedId(id);
                setPanel('inspect');
              }}
            />
          </div>

          {!document.pages[page]?.length ? (
            <div className="mt-2 rounded-xl border border-dashed border-line bg-white p-4 text-center">
              <p className="text-[12.5px] font-semibold text-ink">This page is empty</p>
              <p className="mt-0.5 text-[11.5px] text-muted">
                Add a section from the panel to start it.
              </p>
            </div>
          ) : null}
        </div>

        {/* ── inspector ─────────────────────────────────────────────────── */}
        <aside className="flex w-full shrink-0 flex-col gap-2.5 lg:w-[336px]">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-white p-1">
            {(['sections', 'inspect', 'design'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setPanel(key)}
                className={`rounded-lg py-1.5 text-[11.5px] font-semibold capitalize ${
                  panel === key ? 'bg-brand-50 text-brand-700' : 'text-muted hover:text-ink'
                }`}
              >
                {key}
              </button>
            ))}
          </div>

          {panel === 'sections' ? (
            <>
              <Group
                title="Section library"
                hint="Sections read your live catalog or the copy you type."
              >
                <div className="grid grid-cols-2 gap-1.5">
                  {SITE_SECTION_LIBRARY.map((entry) => (
                    <button
                      key={entry.type}
                      type="button"
                      title={entry.description}
                      onClick={() => addNewSection(entry.type)}
                      className="flex flex-col gap-0.5 rounded-lg border border-line p-2 text-left transition hover:border-brand-300 hover:bg-brand-50/40"
                    >
                      <span className="text-[11px] font-semibold text-ink">{entry.title}</span>
                    </button>
                  ))}
                </div>
              </Group>

              <Group
                title={`Sections on ${SITE_PAGE_LABELS[page as keyof typeof SITE_PAGE_LABELS] ?? page}`}
              >
                {sections.length === 0 ? (
                  <p className="text-[11.5px] text-muted">No sections yet.</p>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {sections.map((section, index) => (
                      <li
                        key={section.id}
                        className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 ${
                          section.id === selectedId
                            ? 'border-brand-300 bg-brand-50/50'
                            : 'border-line'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(section.id);
                            setPanel('inspect');
                          }}
                          className="min-w-0 flex-1 truncate text-left text-[11.5px] font-medium text-ink"
                        >
                          {section.label}
                          {!section.visible ? (
                            <span className="ml-1 text-muted">(hidden)</span>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          aria-label="Move up"
                          disabled={index === 0}
                          onClick={() => commit(moveSection(document, page, section.id, 'up'))}
                          className="p-0.5 text-muted disabled:opacity-25"
                        >
                          <Icon.ArrowLeft size={11} className="rotate-90" />
                        </button>
                        <button
                          type="button"
                          aria-label="Move down"
                          disabled={index === sections.length - 1}
                          onClick={() => commit(moveSection(document, page, section.id, 'down'))}
                          className="p-0.5 text-muted disabled:opacity-25"
                        >
                          <Icon.ArrowLeft size={11} className="-rotate-90" />
                        </button>
                        <button
                          type="button"
                          aria-label="Duplicate"
                          onClick={() => commit(duplicateSection(document, page, section.id))}
                          className="p-0.5 text-muted"
                        >
                          <Icon.Copy size={11} />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete"
                          onClick={() => commit(deleteSection(document, page, section.id))}
                          className="p-0.5 text-muted hover:text-red-600"
                        >
                          <Icon.X size={11} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Group>
            </>
          ) : null}

          {panel === 'inspect' ? (
            selected ? (
              <>
                <Group title="Section">
                  <TextField
                    label="Label"
                    value={selected.label}
                    maxLength={60}
                    onChange={(value) => patchSection({ label: value })}
                  />
                  <SelectField
                    label="Background"
                    value={selected.background}
                    options={[
                      { value: 'canvas', label: 'Page colour' },
                      { value: 'surface', label: 'Soft panel' },
                      { value: 'accent', label: 'Accent' },
                      { value: 'ink', label: 'Dark' },
                    ]}
                    onChange={(value) => patchSection({ background: value })}
                  />
                  <label className="flex items-center gap-2 text-[11.5px] text-ink">
                    <input
                      type="checkbox"
                      checked={selected.visible}
                      onChange={(event) => patchSection({ visible: event.target.checked })}
                    />
                    Visible on the storefront
                  </label>
                </Group>

                <Group title="Copy">
                  <TextField
                    label="Eyebrow"
                    value={selected.eyebrow}
                    maxLength={120}
                    onChange={(value) => patchSection({ eyebrow: value })}
                  />
                  <TextField
                    label="Heading"
                    value={selected.heading}
                    maxLength={120}
                    onChange={(value) => patchSection({ heading: value })}
                  />
                  <TextField
                    label="Subheading"
                    value={selected.subheading}
                    maxLength={240}
                    onChange={(value) => patchSection({ subheading: value })}
                  />
                  {BODY_SECTIONS.includes(selected.type) ? (
                    <TextField
                      label="Body"
                      value={selected.body}
                      multiline
                      maxLength={1200}
                      onChange={(value) => patchSection({ body: value })}
                    />
                  ) : null}
                  {IMAGE_SECTIONS.includes(selected.type) ? (
                    <TextField
                      label="Image URL"
                      value={selected.imageUrl}
                      maxLength={700}
                      onChange={(value) => patchSection({ imageUrl: value || undefined })}
                    />
                  ) : null}
                  {selected.type === 'video-showcase' ? (
                    <TextField
                      label="Video URL"
                      value={selected.videoUrl}
                      maxLength={700}
                      onChange={(value) => patchSection({ videoUrl: value || undefined })}
                    />
                  ) : null}
                </Group>

                <Group title="Buttons">
                  <TextField
                    label="Primary label"
                    value={selected.ctaLabel}
                    maxLength={32}
                    onChange={(value) => patchSection({ ctaLabel: value })}
                  />
                  <SelectField
                    label="Primary links to"
                    value={selected.ctaPage ?? 'shop'}
                    options={PAGE_OPTIONS}
                    onChange={(value) => patchSection({ ctaPage: value })}
                  />
                  <TextField
                    label="Secondary label"
                    value={selected.secondaryCtaLabel}
                    maxLength={32}
                    onChange={(value) => patchSection({ secondaryCtaLabel: value || undefined })}
                  />
                  <SelectField
                    label="Secondary links to"
                    value={selected.secondaryCtaPage ?? 'about'}
                    options={PAGE_OPTIONS}
                    onChange={(value) => patchSection({ secondaryCtaPage: value })}
                  />
                </Group>

                {COLUMN_SECTIONS.includes(selected.type) ? (
                  <Group title="Layout">
                    <SelectField
                      label="Columns"
                      value={String(selected.columns ?? 3)}
                      options={[
                        { value: '2', label: 'Two' },
                        { value: '3', label: 'Three' },
                        { value: '4', label: 'Four' },
                      ]}
                      onChange={(value) => patchSection({ columns: Number(value) as 2 | 3 | 4 })}
                    />
                  </Group>
                ) : null}

                {ITEM_SECTIONS.includes(selected.type) ? (
                  <Group
                    title="Cards"
                    hint={
                      selected.type === 'collage-gallery'
                        ? 'Images only; empty cards fall back to catalog photos.'
                        : undefined
                    }
                  >
                    <ItemsEditor
                      items={selected.items ?? []}
                      title="Items"
                      onChange={(items: SiteItem[]) => patchSection({ items })}
                    />
                  </Group>
                ) : null}

                {selected.type === 'element-canvas' ? (
                  <Group title="Elements" hint="Mix headings, text, images, buttons and cards.">
                    <div className="flex flex-wrap gap-1">
                      {SITE_ELEMENT_LIBRARY.map((entry) => (
                        <button
                          key={entry.type}
                          type="button"
                          onClick={() => {
                            if (!document || !selected) return;
                            commit(addElement(document, page, selected.id, newElement(entry.type)));
                          }}
                          className="rounded-md border border-line px-1.5 py-1 text-[10.5px] font-semibold text-ink hover:border-brand-300 hover:bg-brand-50/40"
                        >
                          + {entry.title}
                        </button>
                      ))}
                    </div>
                    {(selected.elements ?? []).map((element) => (
                      <ElementEditor
                        key={element.id}
                        element={element}
                        onChange={(patch) => {
                          if (!document || !selected) return;
                          commit(updateElement(document, page, selected.id, element.id, patch));
                        }}
                        onMove={(direction) => {
                          if (!document || !selected) return;
                          commit(moveElement(document, page, selected.id, element.id, direction));
                        }}
                        onDuplicate={() => {
                          if (!document || !selected) return;
                          commit(duplicateElement(document, page, selected.id, element.id));
                        }}
                        onDelete={() => {
                          if (!document || !selected) return;
                          commit(deleteElement(document, page, selected.id, element.id));
                        }}
                      />
                    ))}
                    {!(selected.elements ?? []).length ? (
                      <p className="text-[11.5px] text-muted">No elements yet — add one above.</p>
                    ) : null}
                  </Group>
                ) : null}
              </>
            ) : (
              <Group title="Section">
                <p className="text-[11.5px] text-muted">
                  Click a section on the canvas or in the list to edit it.
                </p>
              </Group>
            )
          ) : null}

          {panel === 'design' && design ? (
            <>
              <Group title="Palette" hint="Text contrast is repaired automatically when you save.">
                <ColorField
                  label="Accent / buttons"
                  value={design.tokens.primary}
                  onChange={(value) =>
                    commit({ ...document, tokens: { ...document.tokens, primary: value } })
                  }
                />
                <ColorField
                  label="Accent 2"
                  value={design.tokens.accent}
                  onChange={(value) =>
                    commit({ ...document, tokens: { ...document.tokens, accent: value } })
                  }
                />
                <ColorField
                  label="Page"
                  value={design.tokens.surface}
                  onChange={(value) =>
                    commit({ ...document, tokens: { ...document.tokens, surface: value } })
                  }
                />
                <ColorField
                  label="Text"
                  value={design.tokens.ink}
                  onChange={(value) =>
                    commit({ ...document, tokens: { ...document.tokens, ink: value } })
                  }
                />
                <ColorField
                  label="Muted text"
                  value={design.tokens.muted}
                  onChange={(value) =>
                    commit({ ...document, tokens: { ...document.tokens, muted: value } })
                  }
                />
                <SelectField
                  label="Typeface"
                  value={design.tokens.font}
                  options={[
                    { value: 'sans', label: 'Sans' },
                    { value: 'serif', label: 'Serif' },
                  ]}
                  onChange={(value) =>
                    commit({ ...document, tokens: { ...document.tokens, font: value } })
                  }
                />
                <SelectField
                  label="Corners"
                  value={design.tokens.radius}
                  options={[
                    { value: 'sharp', label: 'Sharp' },
                    { value: 'soft', label: 'Soft' },
                    { value: 'round', label: 'Round' },
                  ]}
                  onChange={(value) =>
                    commit({ ...document, tokens: { ...document.tokens, radius: value } })
                  }
                />
              </Group>

              <Group title="Announcement">
                <label className="flex items-center gap-2 text-[11.5px] text-ink">
                  <input
                    type="checkbox"
                    checked={design.announcement.enabled}
                    onChange={(event) =>
                      commit({
                        ...document,
                        announcement: { ...design.announcement, enabled: event.target.checked },
                      })
                    }
                  />
                  Show the bar
                </label>
                <TextField
                  label="Text"
                  value={design.announcement.text}
                  maxLength={120}
                  onChange={(value) =>
                    commit({ ...document, announcement: { ...design.announcement, text: value } })
                  }
                />
              </Group>

              <Group title="Header">
                <SelectField
                  label="Layout"
                  value={design.header.layout}
                  options={[
                    { value: 'compact', label: 'Compact' },
                    { value: 'centered', label: 'Centred' },
                    { value: 'minimal', label: 'Minimal' },
                  ]}
                  onChange={(value) =>
                    commit({ ...document, header: { ...design.header, layout: value } })
                  }
                />
                <label className="flex items-center gap-2 text-[11.5px] text-ink">
                  <input
                    type="checkbox"
                    checked={design.header.sticky}
                    onChange={(event) =>
                      commit({
                        ...document,
                        header: { ...design.header, sticky: event.target.checked },
                      })
                    }
                  />
                  Sticky header
                </label>
                <label className="flex items-center gap-2 text-[11.5px] text-ink">
                  <input
                    type="checkbox"
                    checked={design.header.showCart}
                    onChange={(event) =>
                      commit({
                        ...document,
                        header: { ...design.header, showCart: event.target.checked },
                      })
                    }
                  />
                  Cart button
                </label>
                <label className="flex items-center gap-2 text-[11.5px] text-ink">
                  <input
                    type="checkbox"
                    checked={design.header.showAi}
                    onChange={(event) =>
                      commit({
                        ...document,
                        header: { ...design.header, showAi: event.target.checked },
                      })
                    }
                  />
                  AI assistant button
                </label>

                <div className="flex items-center justify-between">
                  <Label>Navigation</Label>
                  <button
                    type="button"
                    onClick={() =>
                      commit({
                        ...document,
                        header: {
                          ...design.header,
                          nav: [...design.header.nav, { label: 'New link', page: 'shop' }].slice(
                            0,
                            8,
                          ),
                        },
                      })
                    }
                    className="text-[11px] font-semibold text-brand-700 hover:underline"
                  >
                    + Add link
                  </button>
                </div>
                {design.header.nav.map((link, index) => (
                  <div key={`${link.page}-${index}`} className="flex items-end gap-1">
                    <input
                      value={link.label}
                      maxLength={24}
                      aria-label="Link label"
                      onChange={(event) => {
                        const nav = design.header.nav.map((entry, entryIndex) =>
                          entryIndex === index ? { ...entry, label: event.target.value } : entry,
                        );
                        commit({ ...document, header: { ...design.header, nav } });
                      }}
                      className={`${inputClass} h-8`}
                    />
                    <select
                      value={link.page}
                      aria-label="Link page"
                      onChange={(event) => {
                        const nav = design.header.nav.map((entry, entryIndex) =>
                          entryIndex === index ? { ...entry, page: event.target.value } : entry,
                        );
                        commit({ ...document, header: { ...design.header, nav } });
                      }}
                      className={`${inputClass} h-8 w-[92px] cursor-pointer`}
                    >
                      {PAGE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label="Remove link"
                      onClick={() =>
                        commit({
                          ...document,
                          header: {
                            ...design.header,
                            nav: design.header.nav.filter((_, entryIndex) => entryIndex !== index),
                          },
                        })
                      }
                      className="p-1 text-muted hover:text-red-600"
                    >
                      <Icon.X size={12} />
                    </button>
                  </div>
                ))}
              </Group>

              {document.customPages.some((entry) => entry.slug === page) ? (
                <Group title="This page">
                  <button
                    type="button"
                    onClick={removePage}
                    className="text-left text-[11px] font-semibold text-red-600 hover:underline"
                  >
                    Remove this custom page
                  </button>
                </Group>
              ) : null}

              <Group title="Footer">
                <SelectField
                  label="Layout"
                  value={design.footer.layout}
                  options={[
                    { value: 'columns', label: 'Columns' },
                    { value: 'minimal', label: 'Minimal' },
                  ]}
                  onChange={(value) =>
                    commit({ ...document, footer: { ...design.footer, layout: value } })
                  }
                />
                <TextField
                  label="Note"
                  value={design.footer.note}
                  multiline
                  maxLength={300}
                  onChange={(value) =>
                    commit({ ...document, footer: { ...design.footer, note: value } })
                  }
                />
                <TextField
                  label="Copyright"
                  value={design.footer.copyright}
                  maxLength={160}
                  onChange={(value) =>
                    commit({ ...document, footer: { ...design.footer, copyright: value } })
                  }
                />
              </Group>

              <Group
                title="Templates"
                hint="Each template seeds a full multi-page site from your shop details. Everything stays editable."
              >
                <div className="grid grid-cols-2 gap-2">
                  {orderedTemplates(shop.businessType).map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => applyTemplate(template)}
                      title={template.tagline}
                      className="overflow-hidden rounded-lg border border-line text-left transition hover:border-brand-300 hover:shadow-sm"
                    >
                      <img
                        src={template.heroImage}
                        alt=""
                        loading="lazy"
                        className="h-16 w-full object-cover"
                      />
                      <div className="p-1.5">
                        <div className="text-[11px] font-semibold text-ink">{template.name}</div>
                        <div className="mt-1 flex items-center gap-1">
                          {templatePalette(template).map((color, index) => (
                            <span
                              key={`${color}-${index}`}
                              className="h-2.5 w-2.5 rounded-full border border-black/10"
                              style={{ backgroundColor: color }}
                            />
                          ))}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
                {saved ? (
                  <button
                    type="button"
                    onClick={revertToPreset}
                    className="mt-1 text-left text-[11px] font-semibold text-red-600 hover:underline"
                  >
                    Remove site, use theme preset
                  </button>
                ) : null}
              </Group>
            </>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
