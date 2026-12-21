'use client';

import React from 'react';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import type { StoreDTO } from '@easyshop/shared';
import type { StorePostDTO } from '@/lib/studio-api';

/**
 * The storefront blog/news page class (migration 2026 — the 09:28Z directive's
 * "blog or news" core-page bullet). Presentational only: the storefront route
 * owns the data fetches and the SEO head (title / canonical / BlogPosting
 * JSON-LD) so exactly ONE useSeoHead instance governs the document at any
 * time; this component never touches document.head.
 *
 * Honesty rules (same class as the 2022/2023 business-info work):
 *  - the component only ever renders when real posts exist or were fetched;
 *    an empty store blog renders the honest "no posts yet" state.
 *  - body text renders as PLAIN paragraphs — the API sanitizeText's every
 *    string and no HTML is ever interpreted, so the XSS surface is empty.
 *  - dates render from published_at only; a post without a valid date simply
 *    shows no date line (never a fabricated one).
 */

const POST_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

function formatPostDate(raw?: string | null): string | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  return POST_DATE_FORMAT.format(ms);
}

function PostBody({ body }: { body: string }) {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <div className="space-y-4">
      {paragraphs.map((p, idx) => (
        <p key={idx} className="text-[15px] leading-7 text-zinc-700">
          {p.replace(/\n/g, ' ')}
        </p>
      ))}
    </div>
  );
}

export function StoreBlogView({
  store,
  posts,
  post,
  postNotFound,
  postLoading,
  loading,
  cursor,
  loadingMore,
  accentColor,
  displayFont,
  onLoadMore,
  onOpenPost,
  onClosePost,
}: {
  store: StoreDTO;
  posts: StorePostDTO[];
  /** Open post (listing when null). */
  post: StorePostDTO | null;
  postNotFound: boolean;
  postLoading: boolean;
  loading: boolean;
  cursor: string | null;
  loadingMore: boolean;
  accentColor: string;
  displayFont: string;
  onLoadMore: () => void;
  onOpenPost: (postSlug: string) => void;
  onClosePost: () => void;
}) {
  // ---- Single post view -------------------------------------------------
  if (post || postNotFound) {
    if (postNotFound) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
          <h1
            className="text-2xl font-semibold text-zinc-900"
            style={{ fontFamily: `"${displayFont}", Georgia, serif` }}
          >
            Post not found
          </h1>
          <p className="mt-3 text-sm text-zinc-600">
            This post does not exist or is not published anymore.
          </p>
          <button
            type="button"
            onClick={onClosePost}
            className="mt-6 inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {store.name}
          </button>
        </div>
      );
    }

    const openPost = post!;
    const dateLabel = formatPostDate(openPost.publishedAt ?? openPost.createdAt);
    return (
      <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <button
          type="button"
          onClick={onClosePost}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-800 cursor-pointer"
          style={{ color: accentColor }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All posts
        </button>
        <header className="mt-4">
          <h1
            className="text-3xl font-semibold tracking-tight text-zinc-900"
            style={{ fontFamily: `"${displayFont}", Georgia, serif` }}
          >
            {openPost.title}
          </h1>
          {dateLabel ? (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-zinc-500">
              <CalendarDays className="h-3.5 w-3.5" />
              <time dateTime={openPost.publishedAt ?? openPost.createdAt}>{dateLabel}</time>
            </p>
          ) : null}
        </header>
        {openPost.coverUrl ? (
          <img
            src={openPost.coverUrl}
            alt={openPost.title}
            className="mt-6 w-full rounded-xl border border-zinc-200 object-cover"
          />
        ) : null}
        <div className="mt-6">
          <PostBody body={openPost.body} />
        </div>
        <div className="mt-10 border-t border-zinc-200 pt-6">
          <button
            type="button"
            onClick={onClosePost}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to all posts
          </button>
        </div>
      </article>
    );
  }

  // A post URL is resolving (never render the listing underneath — the
  // visitor asked for one specific post).
  if (postLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6" role="status" aria-label="Loading post">
        <div className="h-8 w-2/3 animate-pulse rounded bg-zinc-200" />
        <div className="mt-6 h-64 w-full animate-pulse rounded-xl bg-zinc-100" />
      </div>
    );
  }

  // ---- Listing view ------------------------------------------------------
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header>
        <h1
          className="text-3xl font-semibold tracking-tight text-zinc-900"
          style={{ fontFamily: `"${displayFont}", Georgia, serif` }}
        >
          Blog
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          News, guides and behind-the-scenes notes from {store.name}.
        </p>
      </header>

      {loading ? (
        <div className="mt-8 space-y-4" role="status" aria-label="Loading posts">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="mt-8 rounded-xl border border-zinc-200 bg-white px-6 py-10 text-center">
          <p className="text-sm text-zinc-600">
            This store has not published any posts yet.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            {posts.map((p) => {
              const dateLabel = formatPostDate(p.publishedAt ?? p.createdAt);
              return (
                <article
                  key={p.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white transition-shadow hover:shadow-md"
                >
                  {p.coverUrl ? (
                    <img
                      src={p.coverUrl}
                      alt={p.title}
                      loading="lazy"
                      className="h-44 w-full border-b border-zinc-200 object-cover"
                    />
                  ) : null}
                  <div className="flex flex-1 flex-col p-5">
                    {dateLabel ? (
                      <p className="text-xs text-zinc-500">
                        <time dateTime={p.publishedAt ?? p.createdAt}>{dateLabel}</time>
                      </p>
                    ) : null}
                    <h2
                      className="mt-1.5 text-lg font-semibold leading-snug text-zinc-900"
                      style={{ fontFamily: `"${displayFont}", Georgia, serif` }}
                    >
                      {p.title}
                    </h2>
                    {p.excerpt ? (
                      <p className="mt-2 flex-1 text-sm leading-6 text-zinc-600">{p.excerpt}</p>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onOpenPost(p.slug)}
                      className="mt-4 inline-flex w-fit items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline cursor-pointer"
                      style={{ color: accentColor }}
                      aria-label={`Read post: ${p.title}`}
                    >
                      Read post
                      <ArrowLeft className="h-3.5 w-3.5 rotate-180" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          {cursor ? (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer"
              >
                {loadingMore ? 'Loading…' : 'Load more posts'}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
