import test from 'node:test';
import assert from 'node:assert/strict';
import { extractOrderItemImageUrl, mapOrderItemRow, mapOrderRow } from './mappers.js';

test('extractOrderItemImageUrl prefers explicit image_url, falls back to joined product images', () => {
  assert.equal(
    extractOrderItemImageUrl({
      image_url: 'https://cdn.example.com/explicit.jpg',
      products: { images: ['https://cdn.example.com/product.jpg'] },
    }),
    'https://cdn.example.com/explicit.jpg',
  );
  assert.equal(
    extractOrderItemImageUrl({
      products: { images: ['https://cdn.example.com/product.jpg'] },
    }),
    'https://cdn.example.com/product.jpg',
  );
  assert.equal(
    extractOrderItemImageUrl({
      products: [{ images: ['https://cdn.example.com/array-product.jpg'] }],
    }),
    'https://cdn.example.com/array-product.jpg',
  );
  assert.equal(extractOrderItemImageUrl({ products: { images: [] } }), null);
});

test('mapOrderRow and mapOrderItemRow preserve storeCurrency and item imageUrl', () => {
  const dto = mapOrderRow(
    {
      id: 'ord-1',
      order_number: 'ES-1001',
      customer_id: 'cust-1',
      store_id: 'store-1',
      stores: { name: 'Atelier Kuro', slug: 'atelier-kuro', currency: 'EUR' },
      status: 'paid',
      total_cents: 12500,
    },
    [
      {
        id: 'oi-1',
        product_id: 'prod-1',
        title: 'Wool Coat',
        quantity: 1,
        unit_price_cents: 12500,
        line_total_cents: 12500,
        products: { images: ['https://cdn.example.com/coat.jpg'] },
      },
    ],
  );
  assert.equal(dto.storeCurrency, 'EUR');
  assert.equal(dto.storeName, 'Atelier Kuro');
  assert.equal(dto.items[0]?.imageUrl, 'https://cdn.example.com/coat.jpg');
});
