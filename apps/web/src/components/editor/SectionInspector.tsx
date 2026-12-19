'use client';

import React from 'react';
import { ArrowLeft, Image as ImageIcon, Layers, Plus, Trash2 } from 'lucide-react';
import type { ElementStyle, PageSection, SectionElement } from '@easyshop/shared';
import { SECTION_LIBRARY_META } from '@/lib/editor-history';

export interface SectionInspectorProps {
  section: PageSection | null;
  selectedElement?: SectionElement | null;
  onChange: (updated: PageSection) => void;
  onClearElementSelection?: () => void;
  onUpdateElement?: (elementId: string, patch: Omit<Partial<SectionElement>, 'style'> & { style?: Partial<ElementStyle> }) => void;
  onDeleteElement?: (elementId: string) => void;
  onRequestAddElement?: (sectionId: string) => void;
  onRequestImagePicker: (title: string, currentUrl: string, onApply: (url: string) => void) => void;
}

export function SectionInspector({
  section,
  selectedElement = null,
  onChange,
  onClearElementSelection,
  onUpdateElement,
  onDeleteElement,
  onRequestAddElement,
  onRequestImagePicker,
}: SectionInspectorProps) {
  if (!section) {
    return (
      <div className="p-6 text-center text-xs text-[#5C5B57] space-y-2">
        <Layers className="w-5 h-5 mx-auto opacity-40" />
        <p>Click any section or element on the canvas to inspect and customize it.</p>
      </div>
    );
  }

  // Contextual Element Inspector when an element block is active
  if (selectedElement && onUpdateElement) {
    const style = selectedElement.style ?? {};
    const updateElStyle = (stylePatch: Partial<ElementStyle>) =>
      onUpdateElement(selectedElement.id, { style: stylePatch });

    return (
      <div className="space-y-5 p-4 text-xs text-[#141413]">
        <div className="border-b border-[#E5E4DF] pb-3 space-y-2">
          {onClearElementSelection ? (
            <button
              type="button"
              onClick={onClearElementSelection}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C5B57] hover:text-[#141413] cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back to {section.label || section.type.replace(/_/g, ' ')}</span>
            </button>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                Selected Element
              </div>
              <div className="mt-0.5 text-sm font-semibold capitalize">
                {selectedElement.type.replace(/_/g, ' ')}
              </div>
            </div>
            {onDeleteElement ? (
              <button
                type="button"
                onClick={() => onDeleteElement(selectedElement.id)}
                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                title="Delete element"
                aria-label="Delete element"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Content Controls */}
        <div className="space-y-3">
          {selectedElement.type !== 'divider' && selectedElement.type !== 'spacer' ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5C5B57]">
                {selectedElement.type === 'image' ? 'Alt Text / Caption' : 'Primary Content'}
              </span>
              {selectedElement.type === 'text' ? (
                <textarea
                  rows={4}
                  value={selectedElement.content ?? ''}
                  onChange={(e) => onUpdateElement(selectedElement.id, { content: e.target.value })}
                  className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
                />
              ) : (
                <input
                  value={selectedElement.content ?? ''}
                  onChange={(e) => onUpdateElement(selectedElement.id, { content: e.target.value })}
                  className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
                />
              )}
            </label>
          ) : null}

          {selectedElement.type === 'feature_card' || selectedElement.type === 'pricing_tier' ? (
            <>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#5C5B57]">
                  {selectedElement.type === 'pricing_tier' ? 'Price / Rate Tag' : 'Eyebrow / Label'}
                </span>
                <input
                  value={selectedElement.badgeText ?? ''}
                  onChange={(e) => onUpdateElement(selectedElement.id, { badgeText: e.target.value })}
                  className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#5C5B57]">Summary Description</span>
                <textarea
                  rows={3}
                  value={selectedElement.subContent ?? ''}
                  onChange={(e) => onUpdateElement(selectedElement.id, { subContent: e.target.value })}
                  className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
                />
              </label>
            </>
          ) : null}

          {selectedElement.type === 'button' ||
          selectedElement.type === 'pricing_tier' ||
          selectedElement.type === 'video_embed' ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5C5B57]">
                {selectedElement.type === 'video_embed' ? 'YouTube / Vimeo URL' : 'Target Link (#section or URL)'}
              </span>
              <input
                value={selectedElement.href ?? ''}
                onChange={(e) => onUpdateElement(selectedElement.id, { href: e.target.value })}
                placeholder="#featured-products"
                className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs font-mono outline-none focus:border-[#141413]"
              />
            </label>
          ) : null}

          {selectedElement.type === 'button' ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5C5B57]">Button Style</span>
              <select
                value={selectedElement.buttonVariant ?? 'solid'}
                onChange={(e) =>
                  onUpdateElement(selectedElement.id, {
                    buttonVariant: e.target.value as SectionElement['buttonVariant'],
                  })
                }
                className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="solid">Solid Primary</option>
                <option value="outline">Architectural Outline</option>
                <option value="ghost">Minimal Text</option>
              </select>
            </label>
          ) : null}

          {selectedElement.type === 'image' ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  onRequestImagePicker(
                    selectedElement.content || 'Element Image',
                    selectedElement.imageUrl || '',
                    (url) => onUpdateElement(selectedElement.id, { imageUrl: url })
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2 text-xs font-medium hover:border-[#141413] cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Choose / Upload Image</span>
              </button>
            </div>
          ) : null}

          {selectedElement.type === 'spacer' ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5C5B57]">
                Spacer Height ({selectedElement.spacerHeightPx ?? 32}px)
              </span>
              <input
                type="range"
                min={8}
                max={160}
                step={4}
                value={selectedElement.spacerHeightPx ?? 32}
                onChange={(e) =>
                  onUpdateElement(selectedElement.id, { spacerHeightPx: Number(e.target.value) })
                }
                className="w-full accent-[#141413]"
              />
            </label>
          ) : null}
        </div>

        {/* Typography & Spacing Overrides */}
        <div className="space-y-3 border-t border-[#E5E4DF] pt-4">
          <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
            Element Styling
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] text-[#5C5B57]">Font Size (px)</span>
              <input
                type="number"
                min={10}
                max={72}
                value={style.fontSizePx ?? ''}
                placeholder="Auto"
                onChange={(e) =>
                  updateElStyle({
                    fontSizePx: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
                className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2 py-1 text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] text-[#5C5B57]">Alignment</span>
              <select
                value={style.textAlign ?? 'left'}
                onChange={(e) =>
                  updateElStyle({ textAlign: e.target.value as ElementStyle['textAlign'] })
                }
                className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2 py-1 text-xs"
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between rounded-lg border border-[#E5E4DF] px-2 py-1.5">
              <span className="text-[10px] text-[#5C5B57]">Text Color</span>
              <input
                type="color"
                value={style.textColor || '#141413'}
                onChange={(e) => updateElStyle({ textColor: e.target.value })}
                className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-[#E5E4DF] px-2 py-1.5">
              <span className="text-[10px] text-[#5C5B57]">Background</span>
              <input
                type="color"
                value={style.backgroundColor || '#ffffff'}
                onChange={(e) => updateElStyle({ backgroundColor: e.target.value })}
                className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>

          <div className="space-y-1.5 pt-1">
            <label className="flex items-center justify-between text-[11px] text-[#5C5B57]">
              <span>Hide on Mobile</span>
              <input
                type="checkbox"
                checked={Boolean(style.hideOnMobile)}
                onChange={(e) => updateElStyle({ hideOnMobile: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between text-[11px] text-[#5C5B57]">
              <span>Hide on Desktop</span>
              <input
                type="checkbox"
                checked={Boolean(style.hideOnDesktop)}
                onChange={(e) => updateElStyle({ hideOnDesktop: e.target.checked })}
              />
            </label>
          </div>
        </div>
      </div>
    );
  }

  // Section Inspector
  const meta = SECTION_LIBRARY_META.find((m) => m.type === section.type);
  const props = section.props as Record<string, unknown>;

  const updateProp = (key: string, value: unknown) => {
    onChange({
      ...section,
      props: {
        ...section.props,
        [key]: value,
      },
    });
  };

  const renderTextField = (key: string, label: string, multiline = false) => {
    const val = typeof props[key] === 'string' ? (props[key] as string) : '';
    return (
      <label key={key} className="block space-y-1">
        <span className="text-[11px] font-medium text-[#5C5B57]">{label}</span>
        {multiline ? (
          <textarea
            rows={3}
            value={val}
            onChange={(e) => updateProp(key, e.target.value)}
            className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs text-[#141413] outline-none focus:border-[#141413]"
          />
        ) : (
          <input
            value={val}
            onChange={(e) => updateProp(key, e.target.value)}
            className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs text-[#141413] outline-none focus:border-[#141413]"
          />
        )}
      </label>
    );
  };

  return (
    <div className="space-y-5 p-4 text-xs text-[#141413]">
      <div className="border-b border-[#E5E4DF] pb-3 flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
            Selected Section
          </div>
          <div className="mt-0.5 text-sm font-semibold">
            {section.label || meta?.label || section.type}
          </div>
        </div>
        {onRequestAddElement ? (
          <button
            type="button"
            onClick={() => onRequestAddElement(section.id)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium hover:border-[#141413] cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Element</span>
          </button>
        ) : null}
      </div>

      {/* Layout Variant & Element Grid Columns */}
      <div className="space-y-3">
        {meta && meta.variants.length > 0 ? (
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#5C5B57]">Layout Variant</span>
            <select
              value={section.variant}
              onChange={(e) => onChange({ ...section, variant: e.target.value })}
              className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
            >
              {meta.variants.map((v) => (
                <option key={v} value={v}>
                  {v.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {section.type === 'element_canvas' || (section.elements && section.elements.length > 0) ? (
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#5C5B57]">Element Grid Columns</span>
            <select
              value={section.columns ?? 2}
              onChange={(e) =>
                onChange({
                  ...section,
                  columns: Number(e.target.value) as PageSection['columns'],
                })
              }
              className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
            >
              <option value={1}>1 Column (Stacked)</option>
              <option value={2}>2 Columns</option>
              <option value={3}>3 Columns</option>
              <option value={4}>4 Columns</option>
            </select>
          </label>
        ) : null}
      </div>

      {/* Section Content Fields */}
      <div className="space-y-3">
        {'badge' in props || section.type === 'hero' || section.type === 'countdown_promo'
          ? renderTextField('badge', 'Eyebrow Badge')
          : null}
        {'eyebrow' in props ||
        section.type === 'editorial_story' ||
        section.type === 'service_booking_cta' ||
        section.type === 'element_canvas' ||
        section.type === 'video_showcase'
          ? renderTextField('eyebrow', 'Eyebrow')
          : null}
        {section.type === 'hero' ? renderTextField('headline', 'Headline', true) : null}
        {section.type === 'hero' ? renderTextField('subheadline', 'Subheadline', true) : null}
        {section.type !== 'hero' && section.type !== 'announcement_bar' && section.type !== 'stats_proof'
          ? renderTextField('title', 'Section Title')
          : null}
        {'subtitle' in props ||
        section.type === 'featured_products' ||
        section.type === 'collections_grid' ||
        section.type === 'lead_contact_form' ||
        section.type === 'newsletter_banner' ||
        section.type === 'element_canvas' ||
        section.type === 'video_showcase' ||
        section.type === 'size_guide' ||
        section.type === 'social_wall'
          ? renderTextField('subtitle', 'Subtitle', true)
          : null}
        {section.type === 'announcement_bar' ? renderTextField('text', 'Announcement Text', true) : null}
        {'body' in props || section.type === 'editorial_story' || section.type === 'service_booking_cta'
          ? renderTextField('body', 'Body Copy', true)
          : null}
        {section.type === 'video_showcase' ? renderTextField('videoUrl', 'YouTube / Vimeo URL') : null}

        {section.type === 'size_guide' ? (
          <>
            {renderTextField('unit', 'Unit Label (cm, in, …)')}
            {renderTextField(
              'table',
              'Table — one row per line, cells separated by | (first line = header)',
              true
            )}
            {renderTextField('note', 'Fit Note', true)}
          </>
        ) : null}

        {section.type === 'social_wall' ? (
          <>
            {renderTextField(
              'posts',
              'Posts — one per line: image URL | caption | credit | link (only the URL is required)',
              true
            )}
            {renderTextField('links', 'Social profiles — one per line: label | https:// URL (empty = no rail)', true)}
          </>
        ) : null}

        {section.type === 'hero' ? (
          <>
            {renderTextField('ctaPrimaryLabel', 'Primary Button Label')}
            {renderTextField('ctaPrimaryHref', 'Primary Button Link')}
            {renderTextField('ctaSecondaryLabel', 'Secondary Button Label')}
            {renderTextField('ctaSecondaryHref', 'Secondary Button Link')}
          </>
        ) : null}

        {section.type === 'announcement_bar' ||
        section.type === 'editorial_story' ||
        section.type === 'service_booking_cta' ||
        section.type === 'countdown_promo' ? (
          <>
            {renderTextField('ctaLabel', 'CTA Button Label')}
            {renderTextField('ctaHref', 'CTA Target (#featured-products, #contact)')}
          </>
        ) : null}

        {section.type === 'countdown_promo' ? (
          <>
            {renderTextField('code', 'Promo Code')}
            {renderTextField('endsAtText', 'Countdown Label')}
          </>
        ) : null}
      </div>

      {/* Section Image via Unified Media Picker Modal */}
      {section.type === 'hero' || section.type === 'editorial_story' ? (
        <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
          <span className="text-[11px] font-medium text-[#5C5B57] block">Cover Image</span>
          {typeof props.imageUrl === 'string' && props.imageUrl ? (
            <div className="aspect-[16/9] overflow-hidden rounded-lg border border-[#E5E4DF] bg-zinc-100">
              <img
                src={props.imageUrl}
                alt="Section preview"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          ) : null}
          <button
            type="button"
            onClick={() =>
              onRequestImagePicker(
                meta?.label ?? 'Section Image',
                typeof props.imageUrl === 'string' ? props.imageUrl : '',
                (url) => updateProp('imageUrl', url)
              )
            }
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2 text-xs font-medium hover:border-[#141413] cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Open Media Library / Upload</span>
          </button>
        </div>
      ) : null}

      {/* FAQ Items Editor */}
      {section.type === 'faq_accordion' ? (
        <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#141413]">FAQ Items</span>
            <button
              type="button"
              onClick={() => {
                const items = Array.isArray(props.items)
                  ? [...(props.items as Array<{ question: string; answer: string }>)]
                  : [];
                items.push({ question: 'New question?', answer: 'Clear answer for shoppers.' });
                updateProp('items', items);
              }}
              className="inline-flex items-center gap-1 rounded bg-[#141413] px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add
            </button>
          </div>
          {(Array.isArray(props.items) ? (props.items as Array<{ question: string; answer: string }>) : []).map(
            (item, idx, arr) => (
              <div key={idx} className="space-y-1.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold text-[#5C5B57]">Item {idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => updateProp('items', arr.filter((_, i) => i !== idx))}
                    className="text-rose-600 hover:opacity-75 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <input
                  value={item.question}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, question: e.target.value };
                    updateProp('items', next);
                  }}
                  className="w-full rounded border border-[#E5E4DF] bg-white px-2 py-1 text-xs"
                />
                <textarea
                  rows={2}
                  value={item.answer}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, answer: e.target.value };
                    updateProp('items', next);
                  }}
                  className="w-full rounded border border-[#E5E4DF] bg-white px-2 py-1 text-xs"
                />
              </div>
            )
          )}
        </div>
      ) : null}

      {/* Testimonials Editor */}
      {section.type === 'testimonials' ? (
        <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#141413]">Customer Quotes</span>
            <button
              type="button"
              onClick={() => {
                const items = Array.isArray(props.items)
                  ? [...(props.items as Array<{ quote: string; author: string; role?: string }>)]
                  : [];
                items.push({ quote: 'Loved the craftsmanship and fast delivery.', author: 'Alex M.', role: 'Verified Buyer' });
                updateProp('items', items);
              }}
              className="inline-flex items-center gap-1 rounded bg-[#141413] px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add
            </button>
          </div>
          {(Array.isArray(props.items)
            ? (props.items as Array<{ quote: string; author: string; role?: string }>)
            : []
          ).map((item, idx, arr) => (
            <div key={idx} className="space-y-1.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold text-[#5C5B57]">Quote {idx + 1}</span>
                <button
                  type="button"
                  onClick={() => updateProp('items', arr.filter((_, i) => i !== idx))}
                  className="text-rose-600 hover:opacity-75 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <textarea
                rows={2}
                value={item.quote}
                onChange={(e) => {
                  const next = [...arr];
                  next[idx] = { ...item, quote: e.target.value };
                  updateProp('items', next);
                }}
                placeholder="Quote text"
                className="w-full rounded border border-[#E5E4DF] bg-white px-2 py-1 text-xs"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  value={item.author}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, author: e.target.value };
                    updateProp('items', next);
                  }}
                  placeholder="Author"
                  className="rounded border border-[#E5E4DF] bg-white px-2 py-1 text-xs"
                />
                <input
                  value={item.role ?? ''}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, role: e.target.value };
                    updateProp('items', next);
                  }}
                  placeholder="Role"
                  className="rounded border border-[#E5E4DF] bg-white px-2 py-1 text-xs"
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Stats Editor */}
      {section.type === 'stats_proof' ? (
        <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#141413]">Proof Metrics</span>
            <button
              type="button"
              onClick={() => {
                const items = Array.isArray(props.items)
                  ? [...(props.items as Array<{ value: string; label: string }>)]
                  : [];
                items.push({ value: '99%', label: 'Satisfaction' });
                updateProp('items', items);
              }}
              className="inline-flex items-center gap-1 rounded bg-[#141413] px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add
            </button>
          </div>
          {(Array.isArray(props.items) ? (props.items as Array<{ value: string; label: string }>) : []).map(
            (item, idx, arr) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  value={item.value}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, value: e.target.value };
                    updateProp('items', next);
                  }}
                  className="w-20 rounded border border-[#E5E4DF] bg-white px-2 py-1 text-xs font-semibold"
                />
                <input
                  value={item.label}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, label: e.target.value };
                    updateProp('items', next);
                  }}
                  className="flex-1 rounded border border-[#E5E4DF] bg-white px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => updateProp('items', arr.filter((_, i) => i !== idx))}
                  className="text-rose-600 hover:opacity-75 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )
          )}
        </div>
      ) : null}

      {/* Gallery Images Editor */}
      {section.type === 'image_gallery' ? (
        <div className="space-y-2 border-t border-[#E5E4DF] pt-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#141413]">Gallery Tiles</span>
            <button
              type="button"
              onClick={() => {
                onRequestImagePicker('Add Gallery Photo', '', (url) => {
                  const imgs = Array.isArray(props.images) ? [...(props.images as string[])] : [];
                  imgs.push(url);
                  updateProp('images', imgs);
                });
              }}
              className="inline-flex items-center gap-1 rounded bg-[#141413] px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Photo
            </button>
          </div>
          {(Array.isArray(props.images) ? (props.images as string[]) : []).map((url, idx, arr) => (
            <div key={`${url}-${idx}`} className="flex items-center gap-2">
              <img
                src={url}
                alt={`Tile ${idx + 1}`}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded object-cover border border-[#E5E4DF] shrink-0"
              />
              <button
                type="button"
                onClick={() =>
                  onRequestImagePicker(`Replace Tile ${idx + 1}`, url, (nextUrl) => {
                    const next = [...arr];
                    next[idx] = nextUrl;
                    updateProp('images', next);
                  })
                }
                className="flex-1 text-left px-2 py-1.5 rounded border border-[#E5E4DF] bg-[#FAF9F6] text-[11px] hover:border-[#141413] cursor-pointer truncate"
              >
                Replace Tile {idx + 1}
              </button>
              <button
                type="button"
                onClick={() => updateProp('images', arr.filter((_, i) => i !== idx))}
                className="text-rose-600 hover:opacity-75 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Rich Text Paragraphs */}
      {section.type === 'rich_text' ? (
        <div className="space-y-1.5 border-t border-[#E5E4DF] pt-4">
          <span className="text-[11px] font-medium text-[#5C5B57]">Paragraphs (one per line)</span>
          <textarea
            rows={5}
            value={(Array.isArray(props.paragraphs) ? (props.paragraphs as string[]) : []).join('\n')}
            onChange={(e) =>
              updateProp(
                'paragraphs',
                e.target.value.split('\n').filter((line) => line.trim().length > 0)
              )
            }
            className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#141413]"
          />
        </div>
      ) : null}

      {/* Section Style, Motion & Colors */}
      <div className="space-y-3 border-t border-[#E5E4DF] pt-4">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
          Spacing, Motion &amp; Palette
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="text-[10px] text-[#5C5B57]">Padding Y</span>
            <select
              value={section.style.paddingY}
              onChange={(e) =>
                onChange({
                  ...section,
                  style: { ...section.style, paddingY: e.target.value as PageSection['style']['paddingY'] },
                })
              }
              className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2 py-1.5 text-xs"
            >
              <option value="none">None</option>
              <option value="sm">Small</option>
              <option value="md">Medium</option>
              <option value="lg">Large</option>
              <option value="xl">Extra Large</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] text-[#5C5B57]">Alignment</span>
            <select
              value={section.style.align}
              onChange={(e) =>
                onChange({
                  ...section,
                  style: { ...section.style, align: e.target.value as PageSection['style']['align'] },
                })
              }
              className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2 py-1.5 text-xs"
            >
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="text-[10px] text-[#5C5B57]">Entrance Motion</span>
            <select
              value={section.animation.entrance}
              onChange={(e) =>
                onChange({
                  ...section,
                  animation: {
                    ...section.animation,
                    entrance: e.target.value as PageSection['animation']['entrance'],
                  },
                })
              }
              className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2 py-1.5 text-xs"
            >
              <option value="fade">Fade</option>
              <option value="slide_up">Slide Up</option>
              <option value="slide_left">Slide Left</option>
              <option value="zoom">Zoom</option>
              <option value="stagger">Stagger</option>
              <option value="none">None</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] text-[#5C5B57]">Duration (ms)</span>
            <input
              type="number"
              min={100}
              max={2000}
              step={50}
              value={section.animation.durationMs}
              onChange={(e) =>
                onChange({
                  ...section,
                  animation: { ...section.animation, durationMs: Number(e.target.value) || 450 },
                })
              }
              className="w-full rounded-lg border border-[#E5E4DF] bg-white px-2 py-1.5 text-xs"
            />
          </label>
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-[#5C5B57]">Section Color Overrides</span>
            {section.style.backgroundColor || section.style.textColor ? (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...section,
                    style: { ...section.style, backgroundColor: undefined, textColor: undefined },
                  })
                }
                className="text-[10px] font-medium text-[#141413] underline cursor-pointer"
              >
                Reset to Theme
              </button>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between rounded-lg border border-[#E5E4DF] px-2 py-1">
              <span className="text-[10px] text-[#5C5B57]">Background</span>
              <input
                type="color"
                value={section.style.backgroundColor || '#ffffff'}
                onChange={(e) =>
                  onChange({
                    ...section,
                    style: { ...section.style, backgroundColor: e.target.value },
                  })
                }
                className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-[#E5E4DF] px-2 py-1">
              <span className="text-[10px] text-[#5C5B57]">Text Color</span>
              <input
                type="color"
                value={section.style.textColor || '#141413'}
                onChange={(e) =>
                  onChange({
                    ...section,
                    style: { ...section.style, textColor: e.target.value },
                  })
                }
                className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
