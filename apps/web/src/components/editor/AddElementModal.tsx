'use client';

import React from 'react';
import { Plus, X } from 'lucide-react';
import type { SectionElementType } from '@easyshop/shared';
import { ELEMENT_LIBRARY_META } from '@/lib/editor-history';

export interface AddElementModalProps {
  isOpen: boolean;
  sectionLabel: string;
  onAddElement: (type: SectionElementType) => void;
  onClose: () => void;
}

export function AddElementModal({
  isOpen,
  sectionLabel,
  onAddElement,
  onClose,
}: AddElementModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-element-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[85vh] flex flex-col bg-white border border-[#E5E4DF] rounded-xl shadow-2xl overflow-hidden text-[#141413]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5E4DF] flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
              Composable Elements
            </p>
            <h2 id="add-element-modal-title" className="text-base font-semibold mt-0.5">
              Insert Element into {sectionLabel}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close element picker"
            className="p-1.5 rounded-lg text-[#5C5B57] hover:text-[#141413] hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ELEMENT_LIBRARY_META.map((item) => (
              <button
                key={item.type}
                type="button"
                onClick={() => {
                  onAddElement(item.type);
                  onClose();
                }}
                className="group p-3.5 rounded-xl border border-[#E5E4DF] hover:border-[#141413] bg-white hover:bg-[#FAF9F6] text-left transition-all flex items-start justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold text-[#141413]">{item.title}</h3>
                  <p className="text-[11px] text-[#5C5B57] mt-1 leading-relaxed">
                    {item.description}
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
