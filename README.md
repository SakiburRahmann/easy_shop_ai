# EasyShop AI — Hybrid Marketplace, Visual Storefront Builder & Agentic Commerce

Unified Web (Next.js + Cloudflare Pages), API & AI Proxy (Cloudflare Workers), Database/Auth/Realtime/Storage (Supabase), and Mobile (Expo React Native) monorepo.

## Workspace Structure
- `packages/shared` (`@easyshop/shared`): Business taxonomy (13 categories), Zod API contracts, `PageBuilderAST`, AI schemas, pricing engine.
- `apps/api`: Cloudflare Workers REST API & Gemini AI proxy (`Platform AI`, `Store AI`, `Seller AI`).
- `apps/web`: Next.js 15 App Router Web Frontend (Marketplace, Stores Directory, PDP, Cart/Checkout, `/store/[slug]` Renderer, Odoo-style Visual Editor, Seller Dashboard, Super-Admin Console).
- `apps/mobile`: Expo React Native cross-platform iOS & Android app.
- `supabase/migrations`: PostgreSQL schema, RLS policies, atomic RPCs, triggers, and seed data.

## Local Setup
1. Copy `.env.example` to `.env.local` and fill in your Supabase, Cloudflare, and Google AI Studio (`GEMINI_API_KEY`) values. Never commit `.env.local`.
2. Install dependencies: `npm install`
3. Build shared contracts & run tests: `npm run build --workspace=@easyshop/shared && npm test`
4. Run API locally: `npm run dev --workspace=@easyshop/api`
5. Run Web locally: `npm run dev --workspace=@easyshop/web`
6. Run Mobile locally: `npm run start --workspace=@easyshop/mobile`

## Free-Tier Deployment
- **API**: Cloudflare Workers (`easyshop-api`) via Wrangler & GitHub Actions (`GEMINI_API_KEY` and `SUPABASE_SECRET_KEY` stored as Worker secrets).
- **Web**: Cloudflare Pages (`easyshopai`) via static export + Pages Functions for Open Graph tags.
- **Database/Auth/Realtime/Storage**: Supabase free tier + scheduled GitHub Actions keep-alive ping.
- **Mobile**: Expo Go & GitHub Actions EAS/Gradle Android APK builds.
