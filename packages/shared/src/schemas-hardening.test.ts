import test from "node:test";
import assert from "node:assert/strict";
import {
  CreateDiscountSchema,
  CreateQnaQuestionSchema,
  CreateReviewSchema,
  SendChatMessageSchema,
  SubmitLeadFormSchema,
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

test("CreateDiscountSchema trims code/description and preserves .partial() support", () => {
  const parsed = CreateDiscountSchema.parse({
    code: "  HALF50  ",
    description: "  Half off  ",
    type: "percentage",
    value: 50,
  });
  assert.equal(parsed.code, "HALF50");
  assert.equal(parsed.description, "Half off");
  assert.equal(CreateDiscountSchema.partial().safeParse({ isActive: false }).success, true);
});
