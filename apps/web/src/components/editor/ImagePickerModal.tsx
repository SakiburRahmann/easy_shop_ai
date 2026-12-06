'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Link2, Search, Upload, X } from 'lucide-react';
import type { PageBuilderAST, ProductDTO } from '@easyshop/shared';
import { CURATED_STUDIO_PHOTOS, extractStoreMediaLibrary } from '@/lib/editor-history';
import { uploadMediaAsset } from '@/lib/studio-api';

export interface ImagePickerModalProps {
  isOpen: boolean;
  storeId: string;
  demoMode?: boolean;
  title: string;
  currentUrl: string;
  ast: PageBuilderAST;
  products: ProductDTO[];
  onSelectImage: (url: string) => void;
  onClose: () => void;
}

async function fileToCompressedDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Select a valid JPG, PNG, or WebP image file.');
  }
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Read failed'));
    reader.onerror = () => reject(new Error('Unable to read image file'));
    reader.readAsDataURL(file);
  });

  if (raw.length <= 350_000) return raw;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(raw);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => resolve(raw);
    img.src = raw;
  });
}

export function ImagePickerModal({
  isOpen,
  storeId,
  demoMode = false,
  title,
  currentUrl,
  ast,
  products,
  onSelectImage,
  onClose,
}: ImagePickerModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [urlInput, setUrlInput] = useState(
    currentUrl.startsWith('https://') || currentUrl.startsWith('http://') ? currentUrl : ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [error, setError] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const storeAssets = useMemo(() => extractStoreMediaLibrary(ast, products), [ast, products]);

  const categories = useMemo(() => {
    const base = ['All', ...(storeAssets.length > 0 ? ['Store & Catalog'] : [])];
    const curatedCats = Array.from(new Set(CURATED_STUDIO_PHOTOS.map((p) => p.category)));
    return [...base, ...curatedCats];
  }, [storeAssets.length]);

  const filteredStoreAssets = useMemo(() => {
    if (categoryFilter !== 'All' && categoryFilter !== 'Store & Catalog') return [];
    const q = searchQuery.trim().toLowerCase();
    return storeAssets.filter((a) => !q || a.label.toLowerCase().includes(q));
  }, [storeAssets, categoryFilter, searchQuery]);

  const filteredCurated = useMemo(() => {
    if (categoryFilter === 'Store & Catalog') return [];
    const q = searchQuery.trim().toLowerCase();
    return CURATED_STUDIO_PHOTOS.filter((photo) => {
      const catOk = categoryFilter === 'All' || photo.category === categoryFilter;
      const qOk =
        !q ||
        photo.label.toLowerCase().includes(q) ||
        photo.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [categoryFilter, searchQuery]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setIsUploading(true);
    try {
      const url = demoMode
        ? await fileToCompressedDataUrl(file)
        : await uploadMediaAsset('store-assets', storeId, file);
      onSelectImage(url);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload image right now.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = urlInput.trim();
    if (!clean.startsWith('https://') && !clean.startsWith('http://') && !clean.startsWith('/')) {
      setError('Enter a valid https:// or relative / image URL.');
      return;
    }
    setError('');
    onSelectImage(clean);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-picker-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[90vh] flex flex-col bg-white border border-[#E5E4DF] rounded-xl shadow-2xl overflow-hidden text-[#141413]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5E4DF] flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
              Media Library &amp; Upload
            </p>
            <h2 id="image-picker-modal-title" className="text-base font-semibold mt-0.5 truncate">
              Choose Image · {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close media library"
            className="p-1.5 rounded-lg text-[#5C5B57] hover:text-[#141413] hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Device Upload */}
          <div className="rounded-xl border border-dashed border-[#D5D3CB] bg-[#FAF9F6] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-xs font-semibold text-[#141413]">Upload from Your Device</h3>
              <p className="text-xs text-[#5C5B57] mt-1">
                {demoMode
                  ? 'Preview optimizes JPG, PNG, or WebP directly in studio.'
                  : 'Uploads securely to your store asset CDN bucket.'}
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Upload image file from device"
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#141413] text-white hover:bg-[#2C2C2A] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isUploading ? 'Uploading...' : 'Upload Image'}</span>
            </button>
          </div>

          {/* Direct URL */}
          <form onSubmit={handleApplyUrl} className="space-y-1.5">
            <label htmlFor="studio-img-url" className="block text-xs font-medium text-[#5C5B57]">
              Or Paste External Image URL
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="w-3.5 h-3.5 text-[#5C5B57] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="studio-img-url"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E5E4DF] focus:border-[#141413] outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E5E4DF] text-[#141413] hover:bg-[#141413] hover:text-white hover:border-[#141413] transition-colors cursor-pointer whitespace-nowrap"
              >
                Apply URL
              </button>
            </div>
            {error ? <p className="text-xs text-rose-600">{error}</p> : null}
          </form>

          {/* Search + Category */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#5C5B57] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search store catalog photos & curated imagery..."
                  aria-label="Search photos"
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E5E4DF] focus:border-[#141413] outline-none"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter media category"
                className="px-3 py-2 text-xs rounded-lg border border-[#E5E4DF] bg-white outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {filteredStoreAssets.length > 0 ? (
              <div>
                <h3 className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57] mb-2.5">
                  Store &amp; Catalog Photos ({filteredStoreAssets.length})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {filteredStoreAssets.map((asset) => (
                    <button
                      key={asset.url}
                      type="button"
                      onClick={() => {
                        onSelectImage(asset.url);
                        onClose();
                      }}
                      className="group relative aspect-square rounded-lg overflow-hidden border border-[#E5E4DF] hover:border-[#141413] cursor-pointer text-left"
                    >
                      <img
                        src={asset.url}
                        alt={asset.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <span className="absolute inset-x-0 bottom-0 px-2 py-1 text-[10px] text-white bg-black/65 truncate">
                        {asset.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {filteredCurated.length > 0 ? (
              <div>
                <h3 className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57] mb-2.5">
                  Curated Photography ({filteredCurated.length})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {filteredCurated.map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => {
                        onSelectImage(photo.url);
                        onClose();
                      }}
                      className="group relative aspect-[4/3] rounded-lg overflow-hidden border border-[#E5E4DF] hover:border-[#141413] cursor-pointer text-left"
                    >
                      <img
                        src={photo.url}
                        alt={photo.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <span className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 text-[10px] text-white bg-gradient-to-t from-black/80 to-transparent truncate">
                        {photo.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
