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
  UpdateStoreSchema,
  slugifyStorePostTitle,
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

// ---------------------------------------------------------------------------
// Size guide (migration 2018) — structural invariant + sanitize transform.
// ---------------------------------------------------------------------------

const SIZE_GUIDE_BASE = {
  unit: "cm",
  columns: ["Chest", "Waist", "Length"],
  rows: [
    { label: "S", cells: ["92", "74", "68"] },
    { label: "M", cells: ["98", "80", "70"] },
  ],
};

test("SizeGuideSchema accepts a well-formed chart, strips markup, drops nothing structural", () => {
  const parsed = CreateProductSchema.parse({
    ...PRODUCT_BASE,
    sizeGuide: {
      ...SIZE_GUIDE_BASE,
      note: "  <b>Garment-flat</b> measurements  ",
    },
  });
  assert.ok(parsed.sizeGuide, "size guide must survive parse");
  assert.equal(parsed.sizeGuide.unit, "cm");
  assert.equal(parsed.sizeGuide.columns.join(","), "Chest,Waist,Length");
  assert.equal(parsed.sizeGuide.rows.length, 2);
  assert.equal(parsed.sizeGuide.rows[0]!.cells.join(","), "92,74,68");
  // sanitizeText keeps innerText, drops the tags.
  assert.equal(parsed.sizeGuide.note, "Garment-flat measurements");
});

test("SizeGuideSchema rejects rows whose cell count mismatches the columns", () => {
  const bad = {
    ...SIZE_GUIDE_BASE,
    rows: [{ label: "S", cells: ["92", "74"] }],
  };
  assert.equal(CreateProductSchema.safeParse({ ...PRODUCT_BASE, sizeGuide: bad }).success, false);
});

test("SizeGuideSchema enforces its caps (8 columns, 14 rows, string lengths)", () => {
  const nineColumns = {
    ...SIZE_GUIDE_BASE,
    columns: ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
  };
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, sizeGuide: nineColumns }).success,
    false
  );

  const fifteenRows = {
    ...SIZE_GUIDE_BASE,
    rows: Array.from({ length: 15 }, (_, i) => ({ label: `S${i}`, cells: ["1", "2", "3"] })),
  };
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, sizeGuide: fifteenRows }).success,
    false
  );

  const longColumn = { ...SIZE_GUIDE_BASE, columns: ["Chest-and-waist-and-length-x"] };
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, sizeGuide: longColumn }).success,
    false
  );
});

test("sizeGuide is nullable and optional on both create and update paths", () => {
  assert.equal(CreateProductSchema.safeParse(PRODUCT_BASE).success, true);
  assert.equal(
    CreateProductSchema.safeParse({ ...PRODUCT_BASE, sizeGuide: null }).success,
    true
  );
  assert.equal(UpdateProductSchema.safeParse({ sizeGuide: null }).success, true);
  const updated = UpdateProductSchema.parse({ sizeGuide: SIZE_GUIDE_BASE });
  assert.equal(updated.sizeGuide?.unit, "cm");
});

// ============================================================================
// UpdateStoreSchema — business info block (requirement 09:28Z slice).
// The API boundary is the validation boundary (ARCH-02): a hostile or
// pasted-huge payload must be rejected here, never reach the storefront
// renderer or the DB unchecked.
// ============================================================================

test("UpdateStoreSchema accepts a well-formed business info payload", () => {
  const parsed = UpdateStoreSchema.safeParse({
    addressText: "House 12, Road 5, Dhanmondi, Dhaka 1205",
    phone: "+8801712345678",
    openingHours: [
      { day: 1, closed: false, open: "09:00", close: "17:00" },
      { day: 0, closed: true },
    ],
    socialLinks: [
      { platform: "instagram", url: "https://instagram.com/shop" },
      { platform: "x", url: "https://x.com/shop" },
    ],
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.openingHours!.length, 2);
    assert.equal(parsed.data.socialLinks!.length, 2);
  }
});

test("UpdateStoreSchema null clears every business info field (ARCH-05)", () => {
  const parsed = UpdateStoreSchema.safeParse({
    addressText: null,
    phone: null,
    openingHours: null,
    socialLinks: null,
  });
  assert.equal(parsed.success, true);
});

test("UpdateStoreSchema rejects out-of-bound business info shapes", () => {
  // phone / address bounds
  assert.equal(UpdateStoreSchema.safeParse({ phone: "01712345678" }).success, false); // no country code
  assert.equal(UpdateStoreSchema.safeParse({ phone: "+0123456789" }).success, false); // bad country code
  assert.equal(UpdateStoreSchema.safeParse({ addressText: "x".repeat(281) }).success, false);

  // opening hours bounds
  const eight = Array.from({ length: 8 }, (_, i) => ({ day: Math.min(i, 6), closed: true }));
  assert.equal(UpdateStoreSchema.safeParse({ openingHours: eight }).success, false); // > 7 rows
  assert.equal(UpdateStoreSchema.safeParse({ openingHours: [{ day: 7, closed: true }] }).success, false); // day out of range
  assert.equal(UpdateStoreSchema.safeParse({ openingHours: [{ day: 1.5, closed: true }] }).success, false); // non-integer
  assert.equal(
    UpdateStoreSchema.safeParse({ openingHours: [{ day: 1, closed: true }, { day: 1, closed: true }] }).success,
    false
  ); // duplicate day
  assert.equal(UpdateStoreSchema.safeParse({ openingHours: [{ day: 1, closed: false }] }).success, false); // open day without times
  assert.equal(
    UpdateStoreSchema.safeParse({ openingHours: [{ day: 1, closed: false, open: "18:00", close: "09:00" }] }).success,
    false
  ); // close before open
  assert.equal(
    UpdateStoreSchema.safeParse({ openingHours: [{ day: 1, closed: false, open: "9am", close: "5pm" }] }).success,
    false
  ); // bad format
  assert.equal(
    UpdateStoreSchema.safeParse({ openingHours: [{ day: 1, closed: false, open: "24:00", close: "25:00" }] }).success,
    false
  ); // out-of-range clock

  // social links bounds
  const six = ["instagram", "facebook", "x", "youtube", "linkedin"].map((p) => ({ platform: p, url: `https://${p}.example/1` }));
  assert.equal(UpdateStoreSchema.safeParse({ socialLinks: six }).success, true);
  const seven = [...six, { platform: "instagram", url: "https://instagram.com/2" }];
  assert.equal(UpdateStoreSchema.safeParse({ socialLinks: seven }).success, false); // > 6 links
  assert.equal(UpdateStoreSchema.safeParse({ socialLinks: [{ platform: "myspace", url: "https://myspace.example/1" }] }).success, false); // unknown platform
  assert.equal(UpdateStoreSchema.safeParse({ socialLinks: [{ platform: "instagram", url: "http://instagram.com/shop" }] }).success, false); // non-https
  assert.equal(UpdateStoreSchema.safeParse({ socialLinks: [{ platform: "instagram", url: "javascript:alert(1)" }] }).success, false); // scheme trick
  assert.equal(
    UpdateStoreSchema.safeParse({ socialLinks: [{ platform: "instagram", url: "https://instagram.com/1" }, { platform: "instagram", url: "https://instagram.com/2" }] }).success,
    false
  ); // duplicate platform
});

test("UpdateStoreSchema map coordinates are WGS-84 bounds-checked, nullable-optional (migration 2024)", () => {
  assert.equal(UpdateStoreSchema.safeParse({ name: "Shop" }).success, true, "omit = unchanged");
  assert.equal(UpdateStoreSchema.safeParse({ addressLat: 23.810332, addressLng: 90.412518 }).success, true);
  assert.equal(UpdateStoreSchema.safeParse({ addressLat: null, addressLng: null }).success, true, "null clears");
  assert.equal(UpdateStoreSchema.safeParse({ addressLat: 95, addressLng: 90 }).success, false);
  assert.equal(UpdateStoreSchema.safeParse({ addressLat: -95, addressLng: 0 }).success, false);
  assert.equal(UpdateStoreSchema.safeParse({ addressLat: 23, addressLng: -181 }).success, false);
  assert.equal(UpdateStoreSchema.safeParse({ addressLat: 23, addressLng: 181 }).success, false);
  assert.equal(UpdateStoreSchema.safeParse({ addressLat: "north", addressLng: 90 }).success, false);
});

test('slugifyStorePostTitle derives deterministic, charset-safe post slugs', () => {
  assert.equal(slugifyStorePostTitle('Studio Notes: Fall Release!'), 'studio-notes-fall-release');
  assert.equal(slugifyStorePostTitle('  --Weird   Spacing--  '), 'weird-spacing');
  assert.equal(slugifyStorePostTitle('Café Résumé — 2026'), 'cafe-resume-2026', 'diacritics fold to ASCII');
  assert.equal(slugifyStorePostTitle('***'), 'post', 'a title with no slug-able characters still yields a valid slug');
  const long = slugifyStorePostTitle('a'.repeat(200));
  assert.ok(long.length <= 80, 'slugs clamp to the 80-char schema cap');
  assert.ok(!/^-|-$/.test(long), 'no leading/trailing hyphens survive the clamp');
});
