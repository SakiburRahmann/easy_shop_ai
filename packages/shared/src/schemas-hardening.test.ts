import test from "node:test";
import assert from "node:assert/strict";
import {
  CreateDiscountSchema,
  CreateProductSchema,
  CreateQnaQuestionSchema,
  CreateReviewSchema,
  SendChatMessageSchema,
  SubmitLeadFormSchema,
  UpdateDiscountSchema,
  UpdateProductSchema,
} from "./schemas.js";

test("text schemas reject whitespace-only strings and trim surrounding spaces", () => {
  assert.equal(CreateReviewSchema.safeParse({ rating: 5, body: "   " }).success, false);
  const rev = CreateReviewSchema.parse({ rating: 5, title: "  Great  ", body: "  Solid gear  " });
  assert.equal(rev.title, "Great");
  assert.equal(rev.body, "Solid gear");

  assert.equal(CreateQnaQuestionSchema.safeParse({ question: "    " }).success, false);
  assert.equal(SendChatMessageSchema.safeParse({ content: "   " }).success, false);
  assert.equal(
    SubmitLeadFormSchema.safeParse({ name: "  ", email: "a@b.com", message: "hello" }).success,
    false
  );
  assert.equal(
    SubmitLeadFormSchema.safeParse({ name: "Ada", email: "a@b.com", message: "   " }).success,
    false
  );
});

test("CreateDiscountSchema trims code/description and preserves update-schema support", () => {
  const parsed = CreateDiscountSchema.parse({
    code: "  HALF50  ",
    description: "  Half off  ",
    type: "percentage",
    value: 50,
  });
  assert.equal(parsed.code, "HALF50");
  assert.equal(parsed.description, "Half off");
  // CreateDiscountSchema now carries the percentage-bound refinement, so
  // partial() is replaced by the dedicated UpdateDiscountSchema export.
  assert.equal(UpdateDiscountSchema.safeParse({ isActive: false }).success, true);
});

// ---------------------------------------------------------------------------
// maintainer depth probe regressions (production probes 2026-12-07, all previously
// ACCEPTED by the API): unbounded spec/option records, prototype-polluting and
// script keys, free-string product categories, int4-overflow prices, and
// percentage discounts >100.
// ---------------------------------------------------------------------------

const PRODUCT_BASE = {
  title: "Depth Probe Item",
  slug: "depth-probe",
  categoryId: "pets",
  subcategoryId: "pet-store-supplies",
  priceCents: 500,
};

test("CreateProductSchema rejects oversized and dangerous spec records", () => {
  // JSON.parse-style own "__proto__" key: zod v4 record parsing drops it and
  // leaves the object clean — assert the OUTPUT is sanitized, not a rejection.
  const protoParsed = CreateProductSchema.safeParse({ ...PRODUCT_BASE, specs: { ["__proto__"]: "x" } });
  assert.equal(protoParsed.success, true);
  assert.deepEqual(Object.keys(protoParsed.data!.specs), []);
  assert.equal(Object.getPrototypeOf(protoParsed.data!.specs), Object.prototype);

  // keys that survive zod's parse are caught by the key-level deny rules
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, specs: { constructor: "y" } }).success,
    false
  );
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, specs: { prototype: "y" } }).success,
    false
  );
  assert.equal(
    CreateProductSchema.safeParse({
      ...PRODUCT_BASE,
      specs: { "<script>alert(1)</script>": "z" },
    }).success,
    false
  );

  // entry-count cap: 20 ok, 21 rejected
  const twenty = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, "v"]));
  const twentyOne = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, "v"]));
  assert.equal(CreateProductSchema.safeParse({ ...PRODUCT_BASE, specs: twenty }).success, true);
  assert.equal(CreateProductSchema.safeParse({ ...PRODUCT_BASE, specs: twentyOne }).success, false);

  // value length cap: 2000 ok, 2001 rejected (the probe stored 2KB x 2000 keys)
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, specs: { k: "v".repeat(2000) } }).success,
    true
  );
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, specs: { k: "v".repeat(2001) } }).success,
    false
  );

  // key length cap
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, specs: { ["k".repeat(101)]: "v" } }).success,
    false
  );

  // variant options are capped identically
  const varProto = CreateProductSchema.safeParse({
    ...PRODUCT_BASE,
    variants: [{ title: "V", priceCents: 100, options: { ["__proto__"]: "v" } }],
  });
  assert.equal(varProto.success, true);
  assert.deepEqual(Object.keys(varProto.data!.variants[0].options), []);
  assert.equal(
    CreateProductSchema.safeParse({
      ...PRODUCT_BASE,
      variants: [{ title: "V", priceCents: 100, options: { constructor: "v" } }],
    }).success,
    false
  );
  assert.equal(
    CreateProductSchema.safeParse({
      ...PRODUCT_BASE,
      variants: [{ title: "V", priceCents: 100, options: { Color: "Crimson", Size: "US 9" } }],
    }).success,
    true
  );
});

test("CreateProductSchema validates category pairs (partial-safe for updates)", () => {
  const noCategory = { title: PRODUCT_BASE.title, slug: PRODUCT_BASE.slug, priceCents: 500 };
  assert.equal(
    CreateProductSchema.safeParse({ ...noCategory, categoryId: "pets", subcategoryId: "nonexistent" })
      .success,
    false
  );
  assert.equal(
    CreateProductSchema.safeParse({
      ...noCategory,
      categoryId: "fashion-apparel",
      subcategoryId: "pet-store-supplies",
    }).success,
    false
  );
  assert.equal(CreateProductSchema.safeParse(PRODUCT_BASE).success, true);

  // UpdateProductSchema: single-field patches still pass, wrong pair rejected
  assert.equal(UpdateProductSchema.safeParse({ title: "New Title" }).success, true);
  assert.equal(UpdateProductSchema.safeParse({ categoryId: "pets" }).success, true);
  assert.equal(
    UpdateProductSchema.safeParse({ categoryId: "pets", subcategoryId: "nonexistent" }).success,
    false
  );
});

test("CreateProductSchema rejects int4-overflow price/stock fields", () => {
  // the probe's 2^53-1 hit a Postgres int4 range error; now a clean 400
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, priceCents: 9007199254740991 }).success,
    false
  );
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, priceCents: 2_147_483_648 }).success,
    false
  );
  const ok = CreateProductSchema.parse({
    ...PRODUCT_BASE,
    priceCents: 2_147_483_647,
    compareAtPriceCents: 2_147_483_647,
    stockQty: 2_147_483_647,
  });
  assert.equal(ok.priceCents, 2_147_483_647);
});

test("CreateDiscountSchema bounds percentage discounts (partial-safe)", () => {
  assert.equal(
    CreateDiscountSchema.safeParse({ code: "BIG5000", type: "percentage", value: 5000 }).success,
    false
  );
  assert.equal(
    CreateDiscountSchema.safeParse({ code: "MAX100", type: "percentage", value: 100 }).success,
    true
  );
  assert.equal(
    CreateDiscountSchema.safeParse({ code: "FIXED5000", type: "fixed", value: 5000 }).success,
    true
  );
  assert.equal(UpdateDiscountSchema.safeParse({ type: "percentage", value: 5000 }).success, false);
  assert.equal(UpdateDiscountSchema.safeParse({ isActive: false }).success, true);
  assert.equal(UpdateDiscountSchema.safeParse({ type: "percentage", value: 50 }).success, true);
});
