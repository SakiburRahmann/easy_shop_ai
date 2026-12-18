'use client';

/**
 * S3-B: dense sortable products table for md+ screens — the audit's
 * "single highest seller-time reducer" (glm-3-audit S3-B). The mobile card
 * list stays untouched below the md breakpoint; this component owns only
 * view state (column sort + one inline edit at a time) and delegates every
 * mutation to the parent through two callbacks:
 *
 * - onPatchProduct(productId, patch) — a SINGLE-FIELD partial patch
 *   ({priceCents} or {stockQty}); the API schema is partial-safe
 *   (UpdateProductSchema = CreateProductObjectSchema.partial()) and the
 *   demo mode patches local state there. Returns success so the cell can
 *   show an honest error and keep the previous value on failure.
 * - row actions (edit form / archive / restore / purge) — same handlers
 *   the card list uses, so behavior cannot diverge between the two views.
 *
 * Invalid inline input is rejected client-side (parseInlinePriceCents /
 * parseInlineStockQty enforce the API's exact contract) and never reaches
 * the wire.
 */
import { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { ProductDTO, StoreDTO } from '@easyshop/shared';
import { formatMoneyCents } from '@/lib/studio-api';
import { LOW_STOCK_THRESHOLD } from '@/lib/seller-dashboard-helpers';
import {
  formatAddedCell,
  nextSortDirection,
  parseInlinePriceCents,
  parseInlineStockQty,
  sortProductsForTable,
  type ProductsTableSort,
  type ProductsTableSortColumn,
} from '@/lib/products-table-helpers';

type InlineField = 'price' | 'stock';

interface InlineEditState {
  productId: string;
  field: InlineField;
  raw: string;
}

const COLUMNS: Array<{ id: ProductsTableSortColumn; label: string; numeric: boolean }> = [
  { id: 'title', label: 'Product', numeric: false },
  { id: 'price', label: 'Price', numeric: true },
  { id: 'stock', label: 'Stock', numeric: true },
  { id: 'sales', label: 'Sales', numeric: true },
  { id: 'created', label: 'Added', numeric: true },
];

function stockCellTone(prod: ProductDTO): string {
  if (prod.fulfillmentType !== 'physical' || !prod.trackInventory) return '';
  if (prod.stockQty <= 0) return 'font-semibold text-rose-600';
  if (prod.stockQty <= LOW_STOCK_THRESHOLD) return 'font-semibold text-amber-700';
  return '';
}

export function ProductsTable({
  store,
  products,
  selectedProductIds,
  onToggleSelected,
  allVisibleSelected,
  someVisibleSelected,
  onToggleSelectAll,
  onPatchProduct,
  onEditProduct,
  onArchiveProduct,
  onRestoreProduct,
  onPurgeProduct,
}: {
  store: StoreDTO;
  products: ProductDTO[];
  selectedProductIds: Set<string>;
  onToggleSelected: (productId: string) => void;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  onToggleSelectAll: () => void;
  onPatchProduct: (
    productId: string,
    patch: { priceCents?: number; stockQty?: number },
  ) => Promise<boolean>;
  onEditProduct: (prod: ProductDTO) => void;
  onArchiveProduct: (prod: ProductDTO) => void;
  onRestoreProduct: (prod: ProductDTO) => void;
  onPurgeProduct: (prod: ProductDTO) => void;
}) {
  const [sort, setSort] = useState<ProductsTableSort | null>(null);
  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
  const [inlineBusy, setInlineBusy] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  // Escape must cancel WITHOUT the blur handler committing on the way out.
  const cancelNextBlurRef = useRef(false);

  const rows = useMemo(() => sortProductsForTable(products, sort), [products, sort]);

  if (selectAllRef.current) {
    selectAllRef.current.indeterminate = !allVisibleSelected && someVisibleSelected;
  }

  const beginEdit = (productId: string, field: InlineField, raw: string) => {
    if (inlineBusy) return;
    cancelNextBlurRef.current = false;
    setInlineError(null);
    setInlineEdit({ productId, field, raw });
  };

  const cancelEdit = () => {
    cancelNextBlurRef.current = true;
    setInlineEdit(null);
  };

  const commitEdit = () => {
    if (cancelNextBlurRef.current) {
      cancelNextBlurRef.current = false;
      return;
    }
    if (!inlineEdit || inlineBusy) return;
    const prod = products.find((p) => p.id === inlineEdit.productId);
    if (!prod) {
      setInlineEdit(null);
      return;
    }
    const key = `${inlineEdit.productId}:${inlineEdit.field}`;
    if (inlineEdit.field === 'price') {
      const cents = parseInlinePriceCents(inlineEdit.raw);
      if (cents === null) {
        setInlineError('Enter a price as a plain amount like 12.99 — nothing was changed.');
        setInlineEdit(null);
        return;
      }
      if (cents === prod.priceCents) {
        setInlineEdit(null);
        return;
      }
      setInlineBusy(key);
      void (async () => {
        const ok = await onPatchProduct(prod.id, { priceCents: cents });
        setInlineBusy(null);
        setInlineEdit(null);
        if (!ok) {
          setInlineError(`Price change for "${prod.title}" failed — the previous price is still live.`);
        }
      })();
      return;
    }
    const qty = parseInlineStockQty(inlineEdit.raw);
    if (qty === null) {
      setInlineError('Enter stock as a whole number like 25 — nothing was changed.');
      setInlineEdit(null);
      return;
    }
    if (qty === prod.stockQty) {
      setInlineEdit(null);
      return;
    }
    setInlineBusy(key);
    void (async () => {
      const ok = await onPatchProduct(prod.id, { stockQty: qty });
      setInlineBusy(null);
      setInlineEdit(null);
      if (!ok) {
        setInlineError(`Stock change for "${prod.title}" failed — the previous count is still live.`);
      }
    })();
  };

  const ariaSortFor = (column: ProductsTableSortColumn) => {
    if (!sort || sort.column !== column) return undefined;
    return sort.direction === 'asc' ? 'ascending' : 'descending';
  };

  const renderInlineCell = (prod: ProductDTO, field: InlineField) => {
    const editing = inlineEdit && inlineEdit.productId === prod.id && inlineEdit.field === field;
    const busy = inlineBusy === `${prod.id}:${field}`;
    if (editing && inlineEdit) {
      return (
        <input
          autoFocus
          type="text"
          value={inlineEdit.raw}
          disabled={busy}
          inputMode={field === 'price' ? 'decimal' : 'numeric'}
          onChange={(e) => setInlineEdit({ ...inlineEdit, raw: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              cancelEdit();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              commitEdit();
            }
          }}
          onBlur={() => commitEdit()}
          aria-label={field === 'price' ? `Edit price for ${prod.title}` : `Edit stock for ${prod.title}`}
          className="w-24 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs tabular-nums text-zinc-900 focus:border-zinc-500 focus:outline-none disabled:opacity-50"
          data-testid={`inline-${field}-${prod.id}`}
        />
      );
    }
    const display =
      field === 'price'
        ? formatMoneyCents(prod.priceCents, store.currency)
        : String(prod.stockQty);
    return (
      <button
        type="button"
        disabled={inlineBusy !== null}
        onClick={() => beginEdit(prod.id, field, field === 'price' ? (prod.priceCents / 100).toFixed(2) : String(prod.stockQty))}
        className={`-mx-1.5 cursor-pointer rounded px-1.5 py-0.5 tabular-nums text-zinc-900 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 ${stockCellTone(prod) || ''}`}
        title={field === 'price' ? 'Click to edit price' : 'Click to edit stock'}
        aria-label={`Edit ${field} for ${prod.title}`}
        data-testid={`edit-${field}-${prod.id}`}
      >
        {display}
      </button>
    );
  };

  return (
    <div className="hidden md:block" data-testid="products-table">
      {inlineError ? (
        <p
          className="mb-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          role="status"
          data-testid="products-table-error"
        >
          {inlineError}
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="bg-zinc-50">
              <th scope="col" className="w-10 px-3 py-2">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={onToggleSelectAll}
                  aria-label="Select all filtered products"
                  className="h-3.5 w-3.5 cursor-pointer accent-zinc-900"
                />
              </th>
              {COLUMNS.map((col) => {
                const active = sort?.column === col.id;
                const Icon = active && sort?.direction === 'desc' ? ChevronDown : ChevronUp;
                return (
                  <th
                    key={col.id}
                    scope="col"
                    aria-sort={ariaSortFor(col.id)}
                    className={`px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 ${col.numeric ? 'text-right' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => setSort(nextSortDirection(sort, col.id))}
                      aria-label={`Sort by ${col.label}`}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 hover:text-zinc-900 ${active ? 'text-zinc-900' : ''}`}
                      data-testid={`sort-${col.id}`}
                    >
                      {col.label}
                      {active ? <Icon className="h-3 w-3" aria-hidden /> : null}
                    </button>
                  </th>
                );
              })}
              <th scope="col" className="px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((prod) => (
              <tr key={prod.id} className="group">
                <td className="border-t border-zinc-100 px-3 py-2.5 align-middle">
                  <input
                    type="checkbox"
                    checked={selectedProductIds.has(prod.id)}
                    onChange={() => onToggleSelected(prod.id)}
                    aria-label={`Select ${prod.title}`}
                    className="h-3.5 w-3.5 cursor-pointer accent-zinc-900"
                  />
                </td>
                <td className="border-t border-zinc-100 px-3 py-2.5 align-middle">
                  <div className="flex min-w-0 items-center gap-3">
                    {prod.images[0] || store.coverUrl ? (
                      <img
                        src={prod.images[0] || store.coverUrl || ''}
                        alt={prod.title}
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 shrink-0 rounded-lg border border-zinc-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100 text-[10px] font-semibold text-zinc-500">
                        {prod.title.slice(0, 2).toUpperCase() || 'PR'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-semibold text-zinc-900">{prod.title}</span>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-zinc-600">
                          {prod.fulfillmentType}
                        </span>
                        {prod.status !== 'active' ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-amber-800">
                            {prod.status}
                          </span>
                        ) : null}
                        {prod.fulfillmentType === 'physical' && prod.trackInventory && prod.stockQty <= 0 ? (
                          <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                            Out of stock
                          </span>
                        ) : prod.fulfillmentType === 'physical' && prod.trackInventory && prod.stockQty <= LOW_STOCK_THRESHOLD ? (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            Low stock ({prod.stockQty})
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-[11px] text-zinc-500">{prod.subtitle}</p>
                    </div>
                  </div>
                </td>
                <td className="border-t border-zinc-100 px-3 py-2.5 text-right align-middle">
                  {renderInlineCell(prod, 'price')}
                </td>
                <td className="border-t border-zinc-100 px-3 py-2.5 text-right align-middle">
                  {renderInlineCell(prod, 'stock')}
                </td>
                <td className="border-t border-zinc-100 px-3 py-2.5 text-right align-middle tabular-nums text-zinc-600">
                  {prod.salesCount}
                </td>
                <td className="border-t border-zinc-100 px-3 py-2.5 text-right align-middle tabular-nums text-zinc-600">
                  {formatAddedCell(prod.createdAt)}
                </td>
                <td className="border-t border-zinc-100 px-3 py-2.5 text-right align-middle">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onEditProduct(prod)}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
                      title="Edit product"
                      aria-label={`Edit ${prod.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onArchiveProduct(prod)}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      title={prod.status === 'archived' ? 'Product is archived' : 'Archive product (restore anytime)'}
                      aria-label={`Archive ${prod.title}`}
                      disabled={prod.status === 'archived'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    {prod.status === 'archived' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onRestoreProduct(prod)}
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-emerald-50 hover:text-emerald-600 cursor-pointer"
                          title="Restore to active"
                          aria-label={`Restore ${prod.title}`}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPurgeProduct(prod)}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          title="Permanently delete (irreversible)"
                          aria-label={`Permanently delete ${prod.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
