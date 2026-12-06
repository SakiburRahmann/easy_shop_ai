import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeIlikeSearchTerm } from "./search-query.js";

test("sanitizeIlikeSearchTerm returns null for empty or delimiter-only input", () => {
  assert.equal(sanitizeIlikeSearchTerm(undefined), null);
  assert.equal(sanitizeIlikeSearchTerm(null), null);
  assert.equal(sanitizeIlikeSearchTerm("   "), null);
  assert.equal(sanitizeIlikeSearchTerm(",,,()\\"), null);
});

test("sanitizeIlikeSearchTerm escapes SQL ILIKE wildcards and collapses whitespace", () => {
  assert.equal(sanitizeIlikeSearchTerm("  100%  cotton_shirt "), "100\\% cotton\\_shirt");
  assert.equal(sanitizeIlikeSearchTerm("Atelier, (Kuro)\\"), "Atelier Kuro");
});

test("sanitizeIlikeSearchTerm enforces max length cleanly", () => {
  const longInput = "a".repeat(150);
  const result = sanitizeIlikeSearchTerm(longInput, 60);
  assert.equal(result?.length, 60);
});
