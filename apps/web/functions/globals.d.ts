/**
 * Minimal Workers-runtime type surface for the Pages Functions program
 * (tsconfig.functions.json). functions/*.ts are NOT part of the web tsconfig
 * program (#230 incident: they were never type-checked at all, and a missing
 * import shipped as a runtime ReferenceError 500 on /compare + /app).
 *
 * This file deliberately declares ONLY what the functions actually use, and
 * deliberately does NOT use @cloudflare/workers-types: that package conflicts
 * with the DOM lib the web program needs (documented 2026-12-08, GLM_4 +
 * GLM_2). serving-seo.ts carries the same minimal rewriter typing at module
 * scope for the web program; this global declaration covers the functions
 * program. Both are erased at runtime — esbuild binds the real global.
 */

interface SeoRewriterElement {
  remove(): void;
  append(content: string, options?: { html?: boolean }): void;
  setInnerContent(content: string, options?: { html?: boolean }): void;
}

interface SeoRewriterHandler {
  element(el: SeoRewriterElement): void;
}

interface SeoRewriter {
  on(selector: string, handlers: SeoRewriterHandler): SeoRewriter;
  transform(response: Response): Response;
}

declare const HTMLRewriter: { new (): SeoRewriter };
