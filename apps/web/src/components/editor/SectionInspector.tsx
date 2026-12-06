'use client';

import React, { useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import type { PageSection } from '@easyshop/shared';
import { SECTION_LIBRARY_META } from '@/lib/editor-history';
import { uploadMediaAsset } from '@/lib/studio-api';

const QUICK_UNSPLASH_IMAGES = [
  {
    label: 'Tailored Apparel',
    url: 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1400&q=80',
  },
  {
    label: 'Studio Audio',
    url: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1400&q=80',
  },
  {
    label: 'Nordic Interior',
    url: 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1400&q=80',
  },
  {
    label: 'Digital Workspace',
    url: 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=80',
  },
  {
    label: 'Botanical Beauty',
    url: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1400&q=80',
  },
  {
    label: 'Bakery & Cafe',
    url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1400&q=80',
  },
];

interface SectionInspectorProps {
  storeId: string;
  section: PageSection | null;
  demoMode?: boolean;
  onChange: (updated: PageSection) => void;
}

export function SectionInspector({ storeId, section, demoMode = false, onChange }: SectionInspectorProps) {
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);

  if (!section) {
    return (
      <div className="p-5 text-center text-xs text-stone-500">
        Select any section on the canvas or left outline to inspect and edit its properties.
      </div>
    );
  }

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

  const handleImageUpload = async (field: string, file: File | undefined) => {
    if (!file) return;
    setUploadErr(null);
    setUploadingField(field);
    try {
      if (demoMode) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            updateProp(field, reader.result);
          }
          setUploadingField(null);
        };
        reader.readAsDataURL(file);
        return;
      }
      const url = await uploadMediaAsset('store-assets', storeId, file);
      updateProp(field, url);
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingField(null);
    }
  };

  const renderTextField = (key: string, label: string, multiline = false) => {
    const val = typeof props[key] === 'string' ? (props[key] as string) : '';
    return (
      <label key={key} className="block space-y-1">
        <span className="text-[11px] font-medium text-stone-600">{label}</span>
        {multiline ? (
          <textarea
            rows={3}
            value={val}
            onChange={(e) => updateProp(key, e.target.value)}
            className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 outline-none focus:border-stone-900"
          />
        ) : (
          <input
            value={val}
            onChange={(e) => updateProp(key, e.target.value)}
            className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 outline-none focus:border-stone-900"
          />
        )}
      </label>
    );
  };

  return (
    <div className="space-y-5 p-4 text-xs">
      <div className="border-b border-stone-200 pb-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
          Selected Block
        </div>
        <div className="mt-0.5 text-sm font-semibold text-stone-900">
          {meta?.label ?? section.type}
        </div>
      </div>

      {/* Layout Variant */}
      {meta && meta.variants.length > 0 ? (
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-stone-600">Layout Variant</span>
          <select
            value={section.variant}
            onChange={(e) => onChange({ ...section, variant: e.target.value })}
            className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 outline-none focus:border-stone-900"
          >
            {meta.variants.map((v) => (
              <option key={v} value={v}>
                {v.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {/* Content Fields per Section Type */}
      <div className="space-y-3">
        {'badge' in props || section.type === 'hero' || section.type === 'countdown_promo'
          ? renderTextField('badge', 'Eyebrow Badge')
          : null}
        {'eyebrow' in props || section.type === 'editorial_story' || section.type === 'service_booking_cta'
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
        section.type === 'newsletter_banner'
          ? renderTextField('subtitle', 'Subtitle', true)
          : null}
        {section.type === 'announcement_bar' ? renderTextField('text', 'Announcement Text', true) : null}
        {'body' in props || section.type === 'editorial_story' || section.type === 'service_booking_cta'
          ? renderTextField('body', 'Body Copy', true)
          : null}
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
            {renderTextField('endsAtText', 'Urgency Label')}
          </>
        ) : null}
        {section.type === 'lead_contact_form' ? (
          <>
            {renderTextField('submitLabel', 'Submit Button Label')}
            {renderTextField('successMessage', 'Confirmation Message', true)}
          </>
        ) : null}
        {section.type === 'newsletter_banner' ? renderTextField('ctaLabel', 'Subscribe Button Label') : null}
        {section.type === 'featured_products' ? (
          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-stone-600">Products Limit</span>
              <input
                type="number"
                min={1}
                max={24}
                value={Number(props.limit ?? 8)}
                onChange={(e) => updateProp('limit', Math.max(1, Number(e.target.value) || 8))}
                className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="flex items-center justify-between text-[11px] font-medium text-stone-600">
              <span>Show Prices</span>
              <input
                type="checkbox"
                checked={props.showPrice !== false}
                onChange={(e) => updateProp('showPrice', e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between text-[11px] font-medium text-stone-600">
              <span>Show Quick Add Button</span>
              <input
                type="checkbox"
                checked={props.showQuickAdd !== false}
                onChange={(e) => updateProp('showQuickAdd', e.target.checked)}
              />
            </label>
          </div>
        ) : null}
      </div>

      {/* Image Field + Upload + Unsplash Presets */}
      {section.type === 'hero' || section.type === 'editorial_story' ? (
        <div className="space-y-2 border-t border-stone-200 pt-3">
          {renderTextField('imageUrl', 'Hero / Story Image URL')}
          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-stone-700 hover:bg-stone-50">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadingField === 'imageUrl' ? 'Uploading...' : 'Upload Image'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleImageUpload('imageUrl', e.target.files?.[0])}
              />
            </label>
          </div>
          {uploadErr ? <p className="text-[11px] text-rose-600">{uploadErr}</p> : null}
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            {QUICK_UNSPLASH_IMAGES.map((img) => (
              <button
                key={img.label}
                type="button"
                onClick={() => updateProp('imageUrl', img.url)}
                className="truncate rounded border border-stone-200 bg-stone-50 px-1.5 py-1 text-[10px] text-stone-700 hover:bg-stone-100 cursor-pointer"
                title={img.label}
              >
                {img.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* FAQ Items Editor */}
      {section.type === 'faq_accordion' ? (
        <div className="space-y-2 border-t border-stone-200 pt-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-700">FAQ Items</span>
            <button
              type="button"
              onClick={() => {
                const items = Array.isArray(props.items) ? [...(props.items as Array<{ question: string; answer: string }>)] : [];
                items.push({ question: 'New question?', answer: 'Clear answer for shoppers.' });
                updateProp('items', items);
              }}
              className="inline-flex items-center gap-1 rounded bg-stone-900 px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </div>
          {(Array.isArray(props.items) ? (props.items as Array<{ question: string; answer: string }>) : []).map(
            (item, idx, arr) => (
              <div key={idx} className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold text-stone-500">Item {idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => updateProp('items', arr.filter((_, i) => i !== idx))}
                    className="text-rose-600 hover:opacity-75 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                <input
                  value={item.question}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, question: e.target.value };
                    updateProp('items', next);
                  }}
                  className="w-full rounded border border-stone-200 bg-white px-2 py-1 text-xs"
                />
                <textarea
                  rows={2}
                  value={item.answer}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, answer: e.target.value };
                    updateProp('items', next);
                  }}
                  className="w-full rounded border border-stone-200 bg-white px-2 py-1 text-xs"
                />
              </div>
            )
          )}
        </div>
      ) : null}

      {/* Testimonials Editor */}
      {section.type === 'testimonials' ? (
        <div className="space-y-2 border-t border-stone-200 pt-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-700">Customer Quotes</span>
            <button
              type="button"
              onClick={() => {
                const items = Array.isArray(props.items)
                  ? [...(props.items as Array<{ quote: string; author: string; role?: string }>)]
                  : [];
                items.push({ quote: 'Loved the craftsmanship and fast delivery.', author: 'Alex M.', role: 'Verified Buyer' });
                updateProp('items', items);
              }}
              className="inline-flex items-center gap-1 rounded bg-stone-900 px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </div>
          {(Array.isArray(props.items)
            ? (props.items as Array<{ quote: string; author: string; role?: string }>)
            : []
          ).map((item, idx, arr) => (
            <div key={idx} className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold text-stone-500">Quote {idx + 1}</span>
                <button
                  type="button"
                  onClick={() => updateProp('items', arr.filter((_, i) => i !== idx))}
                  className="text-rose-600 hover:opacity-75 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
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
                className="w-full rounded border border-stone-200 bg-white px-2 py-1 text-xs"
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
                  className="rounded border border-stone-200 bg-white px-2 py-1 text-xs"
                />
                <input
                  value={item.role ?? ''}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, role: e.target.value };
                    updateProp('items', next);
                  }}
                  placeholder="Role"
                  className="rounded border border-stone-200 bg-white px-2 py-1 text-xs"
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Stats & Metrics Editor */}
      {section.type === 'stats_proof' ? (
        <div className="space-y-2 border-t border-stone-200 pt-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-700">Proof Metrics</span>
            <button
              type="button"
              onClick={() => {
                const items = Array.isArray(props.items)
                  ? [...(props.items as Array<{ value: string; label: string }>)]
                  : [];
                items.push({ value: '99%', label: 'Satisfaction' });
                updateProp('items', items);
              }}
              className="inline-flex items-center gap-1 rounded bg-stone-900 px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </div>
          {(Array.isArray(props.items)
            ? (props.items as Array<{ value: string; label: string }>)
            : []
          ).map((item, idx, arr) => (
            <div key={idx} className="flex items-center gap-1.5">
              <input
                value={item.value}
                onChange={(e) => {
                  const next = [...arr];
                  next[idx] = { ...item, value: e.target.value };
                  updateProp('items', next);
                }}
                placeholder="4.9/5"
                className="w-20 rounded border border-stone-200 bg-white px-2 py-1 text-xs font-semibold"
              />
              <input
                value={item.label}
                onChange={(e) => {
                  const next = [...arr];
                  next[idx] = { ...item, label: e.target.value };
                  updateProp('items', next);
                }}
                placeholder="Metric label"
                className="flex-1 rounded border border-stone-200 bg-white px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => updateProp('items', arr.filter((_, i) => i !== idx))}
                className="text-rose-600 hover:opacity-75 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Lookbook Gallery Images Editor */}
      {section.type === 'image_gallery' ? (
        <div className="space-y-2 border-t border-stone-200 pt-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-700">Gallery Images</span>
            <button
              type="button"
              onClick={() => {
                const imgs = Array.isArray(props.images) ? [...(props.images as string[])] : [];
                imgs.push(QUICK_UNSPLASH_IMAGES[imgs.length % QUICK_UNSPLASH_IMAGES.length]!.url);
                updateProp('images', imgs);
              }}
              className="inline-flex items-center gap-1 rounded bg-stone-900 px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </div>
          {(Array.isArray(props.images) ? (props.images as string[]) : []).map((url, idx, arr) => (
            <div key={idx} className="flex items-center gap-1.5">
              <input
                value={url}
                onChange={(e) => {
                  const next = [...arr];
                  next[idx] = e.target.value;
                  updateProp('images', next);
                }}
                className="flex-1 rounded border border-stone-200 bg-white px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => updateProp('images', arr.filter((_, i) => i !== idx))}
                className="text-rose-600 hover:opacity-75 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Rich Text Paragraphs */}
      {section.type === 'rich_text' ? (
        <div className="space-y-1.5 border-t border-stone-200 pt-3">
          <span className="text-[11px] font-medium text-stone-600">Paragraphs (one per line)</span>
          <textarea
            rows={5}
            value={(Array.isArray(props.paragraphs) ? (props.paragraphs as string[]) : []).join('\n')}
            onChange={(e) =>
              updateProp(
                'paragraphs',
                e.target.value.split('\n').filter((line) => line.trim().length > 0)
              )
            }
            className="w-full rounded-lg border border-stone-200 bg-white p-2 text-xs"
          />
        </div>
      ) : null}

      {/* Section Style & Motion Controls */}
      <div className="space-y-3 border-t border-stone-200 pt-3">
        <div className="font-semibold text-stone-700">Spacing, Colors & Animation</div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[10px] text-stone-500">Padding Y</span>
            <select
              value={section.style.paddingY}
              onChange={(e) =>
                onChange({
                  ...section,
                  style: { ...section.style, paddingY: e.target.value as PageSection['style']['paddingY'] },
                })
              }
              className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs"
            >
              <option value="none">None</option>
              <option value="sm">Small</option>
              <option value="md">Medium</option>
              <option value="lg">Large</option>
              <option value="xl">Extra Large</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-stone-500">Alignment</span>
            <select
              value={section.style.align}
              onChange={(e) =>
                onChange({
                  ...section,
                  style: { ...section.style, align: e.target.value as PageSection['style']['align'] },
                })
              }
              className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs"
            >
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[10px] text-stone-500">Entrance Motion</span>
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
              className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs"
            >
              <option value="fade">Fade</option>
              <option value="slide_up">Slide Up</option>
              <option value="slide_left">Slide Left</option>
              <option value="zoom">Zoom</option>
              <option value="stagger">Stagger</option>
              <option value="none">None</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] text-stone-500">Duration (ms)</span>
            <input
              type="number"
              min={100}
              max={1500}
              step={50}
              value={section.animation.durationMs}
              onChange={(e) =>
                onChange({
                  ...section,
                  animation: {
                    ...section.animation,
                    durationMs: Math.min(1500, Math.max(100, Number(e.target.value) || 450)),
                  },
                })
              }
              className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs tabular-nums"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[10px] text-stone-500">Card Hover Micro-Animation</span>
          <select
            value={section.animation.hoverEffect}
            onChange={(e) =>
              onChange({
                ...section,
                animation: {
                  ...section.animation,
                  hoverEffect: e.target.value as PageSection['animation']['hoverEffect'],
                },
              })
            }
            className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs"
          >
            <option value="lift">Card Lift</option>
            <option value="scale">Subtle Scale</option>
            <option value="glow">Soft Glow</option>
              <option value="underline">Underline</option>
            <option value="none">None</option>
          </select>
        </label>

        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-stone-500">Section Color Overrides</span>
            {section.style.backgroundColor || section.style.textColor ? (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...section,
                    style: { ...section.style, backgroundColor: undefined, textColor: undefined },
                  })
                }
                className="text-[10px] font-medium text-stone-600 underline cursor-pointer"
              >
                Reset to Theme
              </button>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between rounded-lg border border-stone-200 px-2 py-1">
              <span className="text-[10px] text-stone-600">Background</span>
              <input
                type="color"
                value={section.style.backgroundColor || '#ffffff'}
                onChange={(e) =>
                  onChange({
                    ...section,
                    style: { ...section.style, backgroundColor: e.target.value },
                  })
                }
                className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-stone-200 px-2 py-1">
              <span className="text-[10px] text-stone-600">Text Color</span>
              <input
                type="color"
                value={section.style.textColor || '#111827'}
                onChange={(e) =>
                  onChange({
                    ...section,
                    style: { ...section.style, textColor: e.target.value },
                  })
                }
                className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
