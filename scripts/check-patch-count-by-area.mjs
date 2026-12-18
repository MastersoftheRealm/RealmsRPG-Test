#!/usr/bin/env node
/** PATCH per-area gate — pure exports for unit tests; CLI uses GITHUB_TOKEN or --fixture. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PATCH_COUNT_SINCE = '2026-12-16T00:00:00Z';

/** `area|comma-separated prefixes or re:regex` — first matching row wins in `areaForPath`. */
const AREA_HINT_ROWS = `database|supabase/,sql/,src/types/database.types.ts
ci-tooling|.github/,scripts/,.husky/,.cursor/,package.json,package-lock.json,next.config.ts,vercel.json,knip.json,re:^playwright.*\\.config\\.ts$,re:^vitest.*\\.ts$,re:^eslint,re:^tsconfig.*\\.json$
auth-account|src/app/(auth)/,src/app/auth/,src/lib/auth/,src/lib/supabase/,src/lib/security/,src/components/auth/,src/app/(main)/my-account/,src/proxy.ts,src/stores/auth-store.ts
admin-codex|src/app/(main)/admin/,src/app/api/admin/,src/app/(main)/codex/,src/app/api/codex/,src/lib/codex/,src/components/codex/,re:^src/hooks/use-codex
rules|src/rules/,src/lib/game/,src/lib/calculators/,src/lib/rules/,data/,src/content/,src/app/(main)/rules/,src/components/rules/
character-sheet|src/components/character-sheet/,src/components/character/,src/lib/character-sheet/,src/lib/character/,src/app/(main)/characters/,src/app/(detail)/characters/,src/app/api/characters/,re:^src/services/character,re:^src/hooks/use-characters,re:^src/hooks/use-auto-save
creators|src/app/(main)/power-creator/,src/app/(main)/technique-creator/,src/app/(main)/item-creator/,src/app/(main)/species-creator/,src/app/(main)/creature-creator/,src/app/(main)/empowered-technique-creator/,src/components/creator/,src/components/guided-creator/,src/lib/creator/,src/lib/guided-creator/,re:^src/hooks/use-creator
library|src/app/(main)/library/,src/lib/library/,src/app/api/official/,src/app/api/user/,src/hooks/add-library-item/,re:^src/hooks/use-[^/]*library
crafting|src/app/(main)/crafting/,src/app/api/crafting/,src/lib/crafting/,src/components/crafting/,src/hooks/use-crafting.ts
campaigns-play|src/app/(main)/campaigns/,src/app/(detail)/campaigns/,src/app/api/campaigns/,src/app/(main)/encounters/,src/app/api/encounters/,src/components/encounters/,src/lib/encounter/,src/lib/tabletop/,src/components/tabletop/,src/app/api/tabletop/,src/components/rolls/,src/lib/rolls/
docs|src/docs/,re:\\.md$
shared-ui-site|src/,public/`.trim().split('\n');

function parseHint(tok) {
  return tok.startsWith('re:') ? new RegExp(tok.slice(3), /\.md/.test(tok) ? 'i' : '') : tok;
}

export const AREA_RULES = Object.fromEntries(
  AREA_HINT_ROWS.map((row) => {
    const pipe = row.indexOf('|');
    const area = row.slice(0, pipe);
    const hints = row.slice(pipe + 1).split(',').filter(Boolean);
    return [area, hints];
  }),
);

const AREA_ORDER = AREA_HINT_ROWS.map((row) => row.slice(0, row.indexOf('|')));
const RULE_RX = new Map(AREA_ORDER.map((area) => [area, AREA_RULES[area].map(parseHint)]));

function matchesHints(p, hints) {
  for (const h of hints) {
    if (h instanceof RegExp) {
      if (h.test(p)) return true;
    } else if (p === h || p.startsWith(h)) return true;
  }
  return false;
}

export function normalizeRelPath(relPath) {
  return relPath.replace(/\\/g, '/').replace(/^\.\//, '');
}

function pathForAreaLookup(filePath) {
  const p = normalizeRelPath(filePath);
  return /^src\//.test(p) && /\.(test|spec)\./i.test(p)
    ? p.replace(/\.(test|spec)(\.[^./]+)$/i, '$2')
    : p;
}

function areaForTestTreePath(p) {
  const lower = p.toLowerCase();
  if (/helpers?\/|fixtures?\/|utils\/|setup\//i.test(lower)) return 'ci-tooling';
  if (/(^|\/)playwright[^/]*\.config\.|(^|\/)vitest[^/]*\.|(^|\/)eslint|^tsconfig[^/]*\.json$/i.test(p))
    return 'ci-tooling';
  if (/auth/.test(lower)) return 'auth-account';
  if (/character|sheet/.test(lower)) return 'character-sheet';
  if (/creator|guided/.test(lower)) return 'creators';
  if (/codex|admin/.test(lower)) return 'admin-codex';
  if (/library/.test(lower)) return 'library';
  if (/crafting/.test(lower)) return 'crafting';
  if (/campaign|encounter|roll/.test(lower)) return 'campaigns-play';
  if (/rules/.test(lower)) return 'rules';
  return 'shared-ui-site';
}

export function areaForPath(filePath) {
  const p = pathForAreaLookup(filePath);
  if (p.startsWith('tests/')) return areaForTestTreePath(p);
  for (const area of AREA_ORDER) {
    if (matchesHints(p, RULE_RX.get(area))) return area;
  }
  return 'shared-ui-site';
}

export function areasForFiles(paths) {
  const raw = new Set(paths.map(areaForPath));
  const nonDoc = [...raw].filter((a) => a !== 'docs');
  if (nonDoc.length) return new Set(nonDoc);
  return raw.has('docs') ? new Set(['docs']) : new Set();
}

export function normalizeLabel(label) {
  return label.trim().toLowerCase();
}
export function prHasLabel(pr, name) {
  return (pr.labels ?? []).some((l) => normalizeLabel(l) === normalizeLabel(name));
}

const isoAfter = (a, b) => new Date(a) > new Date(b);
const isoOnOrAfter = (a, b) => new Date(a) >= new Date(b);

export function lastRootCauseRefactorMergedAt(mergedPrs, area, since) {
  let latest = null;
  for (const pr of mergedPrs) {
    if (!pr.merged_at || !isoOnOrAfter(pr.merged_at, since)) continue;
    if (!prHasLabel(pr, 'root-cause-refactor') || !areasForFiles(pr.files ?? []).has(area)) continue;
    if (!latest || isoAfter(pr.merged_at, latest)) latest = pr.merged_at;
  }
  return latest;
}

function countsInArea(pr, area, since, resetAt) {
  if (!pr.merged_at || !isoOnOrAfter(pr.merged_at, since) || !prHasLabel(pr, 'PATCH')) return false;
  const areas = areasForFiles(pr.files ?? []);
  if ((areas.size === 1 && areas.has('docs')) || !areas.has(area)) return false;
  return !(resetAt && !isoAfter(pr.merged_at, resetAt));
}

export function countPatchPrsByArea(mergedPrs, options = {}) {
  const since = options.since ?? PATCH_COUNT_SINCE;
  const allAreas = new Set();
  for (const pr of mergedPrs) {
    if (!pr.merged_at || !isoOnOrAfter(pr.merged_at, since)) continue;
    for (const a of areasForFiles(pr.files ?? [])) if (a !== 'docs') allAreas.add(a);
  }
  const counts = {};
  for (const area of allAreas) {
    const resetAt = lastRootCauseRefactorMergedAt(mergedPrs, area, since);
    const prNumbers = mergedPrs.filter((pr) => countsInArea(pr, area, since, resetAt)).map((pr) => pr.number);
    prNumbers.sort((a, b) => a - b);
    counts[area] = { count: prNumbers.length, prNumbers };
  }
  return counts;
}

function blockMsg(area, count, prNumbers) {
  const nums = prNumbers.join(', #');
  const ref = nums ? ` (#${nums})` : '';
  if (count === 2) {
    return `Area "${area}" already has 2 merged PATCH PR(s)${ref}: merging another PATCH would be the 3rd — open a root-cause refactor task in ClickUp AI Dev Pipeline.`;
  }
  return `Area "${area}" already has ${count} merged PATCH PR(s)${ref}: open a root-cause refactor task in ClickUp AI Dev Pipeline before more patches.`;
}

export function evaluatePatchGate({ currentPr, mergedPrs, since: sinceOpt }) {
  const since = sinceOpt ?? PATCH_COUNT_SINCE;
  const countsByArea = countPatchPrsByArea(mergedPrs, { since });
  const hasPatch = prHasLabel(currentPr, 'PATCH');
  const hasRealFix = prHasLabel(currentPr, 'REAL FIX');
  const hasRefactor = prHasLabel(currentPr, 'root-cause-refactor');
  const touched = areasForFiles(currentPr.files ?? []);
  if (touched.size === 1 && touched.has('docs')) {
    return { ok: true, areas: [...touched], counts: countsByArea, failures: [], notes: ['docs-only PR: patch-count gate does not apply'] };
  }
  const relevantAreas = [...touched].filter((a) => a !== 'docs');
  const notes = [];
  if (relevantAreas.length && !hasRealFix && !hasRefactor && !hasPatch) {
    notes.push('Current PR has no REAL FIX, PATCH, or root-cause-refactor label (allowed when area PATCH count < 3)');
  }
  const failures = [];
  for (const area of relevantAreas) {
    const { count, prNumbers } = countsByArea[area] ?? { count: 0, prNumbers: [] };
    if (hasPatch && count >= 2) failures.push(blockMsg(area, count, prNumbers));
    else if (count >= 3 && !hasRealFix && !hasRefactor) failures.push(blockMsg(area, count, prNumbers));
  }
  return { ok: !failures.length, areas: relevantAreas, counts: countsByArea, failures, notes };
}

export function parseLinkNextUrl(linkHeader) {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(',')) {
    if (!/rel="next"/i.test(part)) continue;
    const m = part.match(/<([^>]+)>/);
    if (m) return m[1];
  }
  return null;
}

async function ghGet(url, token) {
  const res = await fetch(url, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${(await res.text().catch(() => '')).slice(0, 500)}`);
  return { data: await res.json(), link: res.headers.get('link') };
}

export async function fetchMergedPatchHistory(owner, repo, token, sinceIso) {
  const sinceMs = Date.parse(sinceIso);
  const merged = [];
  let url = `https://api.github.com/repos/${owner}/${repo}/pulls?state=closed&base=master&sort=updated&direction=desc&per_page=100`;
  while (url) {
    const { data, link } = await ghGet(url, token);
    if (!Array.isArray(data)) throw new Error('Unexpected pulls response');
    let stop = false;
    for (const pr of data) {
      if (pr.updated_at && Date.parse(pr.updated_at) < sinceMs) { stop = true; break; }
      if (!pr.merged_at) continue;
      const labels = (pr.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name));
      if (!labels.some((l) => ['patch', 'root-cause-refactor'].includes(normalizeLabel(l)))) continue;
      const files = [];
      let filesUrl = `https://api.github.com/repos/${owner}/${repo}/pulls/${pr.number}/files?per_page=100`;
      while (filesUrl) {
        const page = await ghGet(filesUrl, token);
        if (!Array.isArray(page.data)) throw new Error('Unexpected files response');
        for (const f of page.data) if (f.filename) files.push(f.filename);
        filesUrl = parseLinkNextUrl(page.link) ?? '';
      }
      merged.push({ number: pr.number, merged_at: pr.merged_at, labels, files, updated_at: pr.updated_at });
    }
    if (stop) break;
    url = parseLinkNextUrl(link) ?? '';
  }
  return merged;
}

export function gitDiffNameOnly(baseSha, root = repoRoot) {
  return execFileSync('git', ['diff', '--name-only', `${baseSha}...HEAD`], { encoding: 'utf8', cwd: root })
    .split('\n').map((l) => l.trim()).filter(Boolean);
}

export function parseOwnerRepo(remoteUrl) {
  const m = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
  if (!m) throw new Error(`Cannot parse GitHub owner/repo from ${remoteUrl}`);
  return { owner: m[1], repo: m[2] };
}

async function runCli() {
  const fixtureIdx = process.argv.indexOf('--fixture');
  const since = PATCH_COUNT_SINCE;
  let currentPr, mergedPrs;
  if (fixtureIdx !== -1) {
    const fp = process.argv[fixtureIdx + 1];
    if (!fp) { console.error('--fixture requires a path'); process.exit(2); }
    const fixture = JSON.parse(fs.readFileSync(path.resolve(fp), 'utf8'));
    currentPr = fixture.currentPr;
    mergedPrs = fixture.mergedPrs ?? [];
  } else {
    if (!process.env.GITHUB_TOKEN) { console.error('GITHUB_TOKEN is required (or pass --fixture)'); process.exit(2); }
    const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')) : null;
    const baseSha = event?.pull_request?.base?.sha ?? process.env.GITHUB_BASE_SHA ?? process.env.BASE_SHA;
    if (!baseSha) { console.error('Missing base SHA for git diff'); process.exit(2); }
    currentPr = {
      number: event?.pull_request?.number,
      labels: (event?.pull_request?.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name)),
      files: gitDiffNameOnly(baseSha),
    };
    let [owner, repo] = (process.env.GITHUB_REPOSITORY ?? '').split('/');
    if (!owner || !repo) {
      ({ owner, repo } = parseOwnerRepo(execFileSync('git', ['config', '--get', 'remote.origin.url'], { encoding: 'utf8' }).trim()));
    }
    try { mergedPrs = await fetchMergedPatchHistory(owner, repo, process.env.GITHUB_TOKEN, since); }
    catch (e) { console.error(String(e?.message ?? e)); process.exit(2); }
  }
  const result = evaluatePatchGate({ currentPr, mergedPrs, since });
  for (const n of result.notes) console.log(`note: ${n}`);
  if (result.ok) {
    console.log('patch-count gate: OK');
    for (const area of result.areas) console.log(`  ${area}: ${result.counts[area]?.count ?? 0} merged PATCH PR(s) since last root-cause-refactor (window since ${since})`);
    process.exit(0);
  }
  console.error('patch-count gate: FAILED');
  for (const f of result.failures) console.error(`  • ${f}`);
  process.exit(1);
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  runCli().catch((e) => { console.error(e); process.exit(2); });
}