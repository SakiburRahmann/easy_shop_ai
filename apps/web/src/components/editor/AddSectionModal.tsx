'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { SectionType } from '@easyshop/shared';
import { SECTION_LIBRARY_META } from '@/lib/editor-history';

export interface AddSectionModalProps {
  isOpen: boolean;
  pageLabel: string;
  onAddSection: (type: SectionType) => void;
  onClose: () => void;
}

export function AddSectionModal({
  isOpen,
  pageLabel,
  onAddSection,
  onClose,
}: AddSectionModalProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SECTION_LIBRARY_META;
    return SECTION_LIBRARY_META.filter(
      (b) =>
        b.label.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.type.toLowerCase().includes(q)
    );
  }, [query]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-section-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[88vh] flex flex-col bg-white border border-[#E5E4DF] rounded-xl shadow-2xl overflow-hidden text-[#141413]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5E4DF] flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
              Section Library
            </p>
            <h2 id="add-section-modal-title" className="text-base font-semibold mt-0.5">
              Add Section to {pageLabel}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close section library"
            className="p-1.5 rounded-lg text-[#5C5B57] hover:text-[#141413] hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5C5B57] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter section blocks (e.g. Hero, Grid, Video, Reviews, Form)..."
              aria-label="Filter sections"
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filtered.map((block) => (
              <button
                key={block.type}
                type="button"
                onClick={() => {
                  onAddSection(block.type);
                  onClose();
                }}
                className="group p-4 rounded-xl border border-[#E5E4DF] hover:border-[#141413] bg-white hover:bg-[#FAF9F6] text-left transition-all flex items-start justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#141413]">{block.label}</h3>
                  </div>
                  <p className="text-xs text-[#5C5B57] mt-1 leading-relaxed">
                    {block.description}
                  </p>
                </div>
                <span className="p-1.5 rounded-lg border border-[#E5E4DF] group-hover:bg-[#141413] group-hover:text-white group-hover:border-[#141413] transition-colors shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
