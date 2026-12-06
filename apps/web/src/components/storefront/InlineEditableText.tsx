'use client';

import React, { type CSSProperties, useEffect, useState } from 'react';

export interface InlineEditableTextProps {
  value: string;
  editable?: boolean;
  multiline?: boolean;
  as?: 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'div';
  className?: string;
  style?: CSSProperties;
  placeholder?: string;
  onCommit: (next: string) => void;
  onFocusSelect?: () => void;
}

export function InlineEditableText({
  value,
  editable = false,
  multiline = false,
  as = 'span',
  className = '',
  style,
  placeholder = 'Click to edit...',
  onCommit,
  onFocusSelect,
}: InlineEditableTextProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (!editable) {
    const Tag = as;
    return (
      <Tag className={className} style={style}>
        {value}
      </Tag>
    );
  }

  const commit = () => {
    setIsEditing(false);
    const trimmed = draft.trim();
    if (trimmed !== value.trim()) {
      onCommit(trimmed.length > 0 ? draft : value);
    }
  };

  if (isEditing) {
    const sharedInputClass =
      'w-full bg-white text-[#141413] border-2 border-[#2563EB] px-2 py-1 outline-none rounded-none shadow-sm font-inherit';

    if (multiline) {
      return (
        <textarea
          autoFocus
          rows={Math.max(2, Math.min(6, Math.ceil(Math.max(1, draft.length) / 55)))}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setDraft(value);
              setIsEditing(false);
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              commit();
            }
          }}
          className={`${sharedInputClass} resize-y ${className}`}
          style={{ ...style, color: '#141413', backgroundColor: '#FFFFFF' }}
          aria-label="Edit text content"
        />
      );
    }

    return (
      <input
        autoFocus
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            setDraft(value);
            setIsEditing(false);
          }
        }}
        className={`${sharedInputClass} ${className}`}
        style={{ ...style, color: '#141413', backgroundColor: '#FFFFFF' }}
        aria-label="Edit text content"
      />
    );
  }

  const Tag = as;
  return (
    <Tag
      role="button"
      tabIndex={0}
      title="Click to edit text inline"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onFocusSelect?.();
        setIsEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onFocusSelect?.();
          setIsEditing(true);
        }
      }}
      className={`${className} cursor-text transition-all hover:outline hover:outline-1 hover:outline-dashed hover:outline-[#2563EB] focus:outline focus:outline-2 focus:outline-[#2563EB]`}
      style={style}
    >
      {value || placeholder}
    </Tag>
  );
}
