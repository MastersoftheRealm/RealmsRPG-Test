# RealmsRPG

**RealmsRPG** — D&D Beyond–like TTRPG app. Stack: Next.js (App Router), React, Tailwind, Supabase (PostgreSQL, Auth, Storage), Vercel. Node **24.x** (`package.json` `engines`). No Prisma.

- **Docs index:** `src/docs/README.md`
- **Engineers:** `src/docs/human/ENGINEERING_ONBOARDING.md`
- **AI agents:** `AGENTS.md`
- **Deploy / secrets:** `src/docs/DEPLOYMENT_AND_SECRETS_SUPABASE.md`

## Getting Started

Install dependencies, then run the development server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The marketing home route is `src/app/(main)/page.tsx`; edits hot-reload through the App Router.

Before pushing, run the same gates CI uses: `npm run typecheck`, `npm run lint`, `npm run tasks:validate`, and `npm run build` (see `AGENTS.md`).

## Pre-commit hooks

After `npm install`, Husky runs `lint-staged` on every commit: staged `*.{js,jsx,mjs,cjs,ts,tsx}` files get ESLint (`--max-warnings 0`) then Prettier; staged CSS/JSON get Prettier (TASK-772). Markdown, SQL dumps, lockfile, and `data/` are ignored.

Nothing runs on **push**: the pre-push hook exits immediately. Whole-project typecheck, the unit suite and the build run in CI (`.github/workflows/`), which is the only gate.

- Bypass pre-commit once (emergency only): `git commit --no-verify`
- Run the checks manually: `npx lint-staged`, `npm run typecheck`, `npm test`

Typography: root `src/app/layout.tsx` loads **Nunito** (local variable font) for headings and brand text via `next/font/local`.

## Deploy on Vercel

Push to the default branch; production promotion and env vars are owner-controlled in the Vercel project. See `src/docs/DEPLOYMENT_AND_SECRETS_SUPABASE.md`.