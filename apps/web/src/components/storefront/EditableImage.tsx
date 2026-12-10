'use client';

import React, { useState } from 'react';
import { Camera, Package } from 'lucide-react';
import { sanitizeStorefrontImageUrl } from '@/lib/storefront-helpers';

export interface EditableImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  editable?: boolean;
  priority?: boolean;
  onRequestChange?: () => void;
}

export function EditableImage({
  src,
  alt,
  className = '',
  wrapperClassName = 'relative w-full h-full',
  editable = false,
  priority = false,
  onRequestChange,
}: EditableImageProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeStorefrontImageUrl(src);

  const imgEl =
    !safeSrc || failed ? (
      <div
        className={`flex items-center justify-center bg-black/5 text-current/40 ${className}`}
        aria-label={alt}
      >
        <Package className="h-7 w-7 opacity-40" />
      </div>
    ) : (
      <img
        src={safeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : undefined}
        onError={() => setFailed(true)}
        className={className}
      />
    );

  if (!editable || !onRequestChange) {
    return <div className={wrapperClassName}>{imgEl}</div>;
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onRequestChange();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onRequestChange();
        }
      }}
      aria-label={`Change photo: ${alt}`}
      className={`group/img cursor-pointer ${wrapperClassName}`}
    >
      {imgEl}
      <div className="pointer-events-none absolute inset-0 bg-black/0 group-hover/img:bg-black/30 transition-colors flex items-center justify-center">
        <span className="opacity-0 group-hover/img:opacity-100 translate-y-1 group-hover/img:translate-y-0 transition-all duration-150 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium bg-[#141413]/90 text-white border border-white/15 shadow-lg">
          <Camera className="w-3.5 h-3.5" />
          <span>Change Photo</span>
        </span>
      </div>
    </div>
  );
}
