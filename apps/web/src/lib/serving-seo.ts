/**
 * Serving-layer SEO helpers shared by the Pages Functions (Cloudflare
 * Workers runtime — HTMLRewriter). Kept OUT of pages-routing.ts because that
 * module is also imported by client bundles; this one is functions-only.
 *
 * HTMLRewriter is typed here with a minimal module-scoped declaration (the
 * global exists only in the Workers runtime; the real @cloudflare/workers-types
 * package intentionally conflicts with the DOM lib in the web tsconfig).
 * The declaration is erased at runtime — `wrangler pages build` compiles the
 * functions with esbuild and binds the real global.
 */

type SeoRewriterElement = {
  remove(): void;
  append(content: string, options?: { html?: boolean }): void;
};

type SeoRewriter = {
  on(selector: string, handlers: { element(el: SeoRewriterElement): void }): SeoRewriter;
  transform(response: Response): Response;
};

declare const HTMLRewriter: new () => SeoRewriter;

/** Private/authenticated surfaces ship this so crawlers never index them. */
export const NOINDEX_ROBOTS_META = '<meta name="robots" content="noindex, follow" />';

/**
 * Force `noindex, follow` on an HTML response: every `meta[name="robots"]`
 * already in the shell is removed and exactly one noindex meta is appended
 * (remove-then-append — the established pattern in functions/product and
 * functions/store — guarantees a single tag regardless of what the shell had).
 */
export function withNoindexRobots(response: Response): Response {
  return new HTMLRewriter()
    .on('meta[name="robots"]', {
      element(el) {
        el.remove();
      },
    })
    .on('head', {
      element(el) {
        el.append(NOINDEX_ROBOTS_META, { html: true });
      },
    })
    .transform(response);
}
