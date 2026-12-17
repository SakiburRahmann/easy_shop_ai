/**
 * Seller packing slip — the printable "what goes in this box" sheet for one
 * order, reachable from the seller order card.
 *
 * The slip's anatomy follows Shopify's default packing slip (store header,
 * ship-to block, order number + date, item table with per-line quantities, a
 * total unit count the packer can check against, optional order note) minus
 * everything our order data does not actually carry: there are no SKUs on
 * order items and no per-item images in the list payload, so the slip prints
 * neither instead of inventing placeholders.
 *
 * Every user-derived value is HTML-escaped before it lands in the document —
 * the shipping address is buyer input and the print target is a real browser
 * document, so it is treated like any other rendering surface.
 *
 * Only physical line items belong on a packing slip: digital downloads and
 * booked service slots are not boxed. The model filters them out and the
 * renderer states that honestly when nothing physical remains.
 */

import type { OrderDTO } from '@easyshop/shared';
import { formatDateTime } from '../features/commerce/format';

export interface PackingSlipLine {
  title: string;
  variantTitle: string | null;
  quantity: number;
}

export interface PackingSlipModel {
  storeName: string;
  orderNumber: string;
  placedAt: string;
  statusLabel: string;
  /** Formatted address lines, or null when the order has no usable address. */
  shipTo: string[] | null;
  /** Phone from the shipping address, or null. Rendered under the address. */
  phone: string | null;
  /** Physical items only, in order-list order. */
  items: PackingSlipLine[];
  /** Sum of physical item quantities — the number the packer verifies. */
  totalUnits: number;
  note: string | null;
}

type AddressField =
  | 'recipientName'
  | 'line1'
  | 'line2'
  | 'city'
  | 'state'
  | 'postalCode'
  | 'country'
  | 'phone';

function addressPart(address: Record<string, unknown>, field: AddressField): string {
  const value = address[field];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Formats the shipping address the way a courier sheet reads it: recipient,
 * street lines, "City, State ZIP", country, then the phone. Returns null when
 * the order carries no usable address at all — the renderer prints an honest
 * "no address on file" line rather than an empty block.
 */
export function formatPackingSlipAddress(address: Record<string, unknown> | null): { lines: string[]; phone: string | null } | null {
  if (!address || typeof address !== 'object') return null;
  const recipient = addressPart(address, 'recipientName');
  const line1 = addressPart(address, 'line1');
  const line2 = addressPart(address, 'line2');
  const city = addressPart(address, 'city');
  const state = addressPart(address, 'state');
  const postalCode = addressPart(address, 'postalCode');
  const country = addressPart(address, 'country');
  const phone = addressPart(address, 'phone') || null;

  const localityParts = [city, state].filter((part) => part.length > 0);
  const locality = localityParts.join(', ');
  const localityLine = [locality, postalCode].filter((part) => part.length > 0).join(' ');

  const lines = [recipient, line1, line2, localityLine, country].filter((line) => line.length > 0);
  if (lines.length === 0) return null;
  return { lines, phone };
}

function physicalLines(order: OrderDTO): PackingSlipLine[] {
  return order.items
    .filter((item) => item.fulfillmentType === 'physical')
    .map((item) => ({
      title: item.title,
      variantTitle: item.variantTitle && item.variantTitle.trim().length > 0 ? item.variantTitle : null,
      quantity: item.quantity,
    }));
}

/** Capitalizes the wire status without inventing display logic per state. */
function statusLabelOf(order: OrderDTO): string {
  const status = order.status;
  if (!status) return 'Pending';
  return status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, ' ');
}

/** Builds the print view model from the order the seller already has. */
export function buildPackingSlipModel(order: OrderDTO, storeName: string): PackingSlipModel {
  const items = physicalLines(order);
  const address = formatPackingSlipAddress(order.shippingAddress);
  const note = typeof order.notes === 'string' && order.notes.trim().length > 0 ? order.notes.trim() : null;
  const orderNumber = order.orderNumber.trim() || order.id.trim();
  return {
    storeName: storeName.trim() || 'Store',
    orderNumber,
    placedAt: formatDateTime(order.createdAt),
    statusLabel: statusLabelOf(order),
    shipTo: address?.lines ?? null,
    phone: address?.phone ?? null,
    items,
    totalUnits: items.reduce((sum, item) => sum + item.quantity, 0),
    note,
  };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function lineListHtml(lines: string[], phone: string | null): string {
  const body = lines.map((line) => `<p class="addr-line">${escapeHtml(line)}</p>`).join('');
  const phoneHtml = phone ? `<p class="addr-line addr-phone">Phone: ${escapeHtml(phone)}</p>` : '';
  return body + phoneHtml;
}

function itemsTableHtml(model: PackingSlipModel): string {
  if (model.items.length === 0) {
    return '<p class="slip-empty">No physical items on this order — nothing to pack.</p>';
  }
  const rows = model.items
    .map((item) => {
      const variant = item.variantTitle
        ? `<span class="item-variant">${escapeHtml(item.variantTitle)}</span>`
        : '';
      return `<tr><td class="cell-qty">${item.quantity}</td><td class="cell-item"><span class="item-title">${escapeHtml(item.title)}</span>${variant}</td></tr>`;
    })
    .join('');
  return `<table class="slip-table"><thead><tr><th class="cell-qty">Qty</th><th>Item</th></tr></thead><tbody>${rows}</tbody></table><p class="slip-total"><strong>${model.totalUnits}</strong> unit${model.totalUnits === 1 ? '' : 's'} to pack</p>`;
}

/** Renders the full standalone print document. Pure: no DOM access. */
export function renderPackingSlipHtml(model: PackingSlipModel): string {
  const shipTo = model.shipTo
    ? lineListHtml(model.shipTo, model.phone)
    : '<p class="slip-empty">No shipping address on file for this order.</p>';
  const note = model.note ? `<div class="slip-note"><h2>Note</h2><p>${escapeHtml(model.note)}</p></div>` : '';
  const store = escapeHtml(model.storeName);
  const orderNumber = escapeHtml(model.orderNumber);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Packing slip ${orderNumber}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px 40px;
    font-family: -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    color: black;
    font-size: 14px;
    line-height: 1.5;
  }
  /* Grayscale with CSS named colors, deliberately: a packing slip is a mono
     courier document (Shopify's own prints black on white), it survives
     black-and-white printing, and it keeps the web app's raw-hex ratchet
     untouched. */
  .slip-header { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; border-bottom: 2px solid black; padding-bottom: 12px; }
  .slip-store { font-size: 20px; font-weight: 700; letter-spacing: -0.01em; margin: 0; }
  .slip-title { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: dimgray; margin: 0; white-space: nowrap; }
  .slip-meta { margin: 16px 0 24px; font-size: 13px; color: dimgray; }
  .slip-meta strong { color: black; }
  .slip-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 24px; }
  .slip-section h2 { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: dimgray; margin: 0 0 8px; }
  .addr-line { margin: 0; }
  .addr-phone { margin-top: 4px; color: dimgray; }
  .slip-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  .slip-table th { text-align: left; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: dimgray; border-bottom: 1px solid silver; padding: 8px 0; }
  .slip-table td { border-bottom: 1px solid lightgray; padding: 10px 0; vertical-align: top; }
  .cell-qty { width: 64px; font-variant-numeric: tabular-nums; font-weight: 600; }
  .item-title { display: block; }
  .item-variant { display: block; font-size: 12px; color: dimgray; }
  .slip-total { margin: 12px 0 0; font-size: 13px; color: dimgray; }
  .slip-note { margin-top: 24px; border-top: 1px solid silver; padding-top: 16px; max-width: 60ch; }
  .slip-note p { margin: 0; white-space: pre-wrap; }
  .slip-empty { margin: 0; color: dimgray; font-style: italic; }
  .slip-footer { margin-top: 40px; border-top: 1px solid silver; padding-top: 12px; font-size: 11px; color: gray; display: flex; justify-content: space-between; gap: 16px; }
  @media print {
    body { padding: 0; }
    .no-print { display: none; }
  }
</style>
</head>
<body>
  <header class="slip-header">
    <h1 class="slip-store">${store}</h1>
    <p class="slip-title">Packing slip</p>
  </header>
  <p class="slip-meta">Order <strong>${orderNumber}</strong> &middot; Placed ${escapeHtml(model.placedAt)} &middot; ${escapeHtml(model.statusLabel)}</p>
  <div class="slip-grid">
    <section class="slip-section">
      <h2>Ship to</h2>
      ${shipTo}
    </section>
  </div>
  ${itemsTableHtml(model)}
  ${note}
  <footer class="slip-footer">
    <span>${store}</span>
    <span>Packing slip &mdash; verify quantities against the box before sealing.</span>
  </footer>
</body>
</html>`;
}

/**
 * Opens the slip in a fresh same-origin document and hands it to the browser's
 * print dialog — the CSP has no script in the printed document at all, so it
 * passes regardless of how strict the page CSP stays.
 */
export function openPackingSlipPrintWindow(model: PackingSlipModel): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(renderPackingSlipHtml(model));
  win.document.close();
  win.focus();
  win.print();
  return true;
}
