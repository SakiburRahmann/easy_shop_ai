/**
 * Global declarations for the Cloudflare Pages Functions runtime surface that
 * is NOT part of the DOM lib used by the web app tsconfig.
 *
 * Why this file exists (2026-12-08, maintainer): the functions directory was
 * excluded from `tsc --noEmit` entirely, so a Pages Function that called a
 * helper it never imported (functions/compare.ts + functions/app.ts calling
 * fetchFirstAsset) type-checked clean, passed CI, merged, and then 500'd in
 * production (Cloudflare error 1101). The functions directory is now included
 * in the web tsconfig; this declaration provides the one runtime global the
 * functions use that the DOM lib does not define, so the gate can run without
 * pulling in @cloudflare/workers-types (which conflicts with DOM lib).
 *
 * The minimal structural typing mirrors the module-scoped declaration in
 * src/lib/serving-seo.ts. It is erased at runtime — `wrangler pages build`
 * compiles the functions with esbuild and binds the real global.
 */

type SeoRewriterElement = {
  remove(): void;
  append(content: string, options?: { html?: boolean }): void;
  setInnerContent(content: string, options?: { html?: boolean }): void;
};

type SeoRewriter = {
  on(selector: string, handlers: { element(el: SeoRewriterElement): void }): SeoRewriter;
  transform(response: Response): Response;
};

declare const HTMLRewriter: new () => SeoRewriter;
