#!/usr/bin/env node
/**
 * PATCH label count per codebase area (M3 patch-count gate).
 * Pure exports for unit tests; CLI fetches GitHub when GITHUB_TOKEN is set.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/** @typedef {{ number: number, merged_at: string | null, labels: string[], files?: string[], updated_at?: string }} MergedPrLike */
/** @typedef {{ number?: number, labels?: string[], files: string[] }} CurrentPrLike */

export const PATCH_COUNT_SINCE = '2026-12-16T00:00:00Z';

const CREATOR_SEGMENTS = [
  'power',
  'technique',
  'item',
  'species',
  'creature',
  'empowered-technique',
];

/**
 * Ordered rules — first match wins.
 * @type {{ pattern: string, area: string }[]}
 */
export const AREA_RULES = [
  { pattern: 'supabase/**', area: 'database' },
  { pattern: 'sql/**', area: 'database' },
  { pattern: 'src/types/database.types.ts', area: 'database' },

  { pattern: '.github/**', area: 'ci-tooling' },
  { pattern: 'scripts/**', area: 'ci-tooling' },
  { pattern: '.husky/**', area: 'ci-tooling' },
  { pattern: '.cursor/**', area: 'ci-tooling' },
  { pattern: 'package.json', area: 'ci-tooling' },
  { pattern: 'package-lock.json', area: 'ci-tooling' },
  { pattern: 'next.config.ts', area: 'ci-tooling' },
  { pattern: 'vercel.json', area: 'ci-tooling' },
  { pattern: 'knip.json', area: 'ci-tooling' },
  { pattern: 'playwright*.config.ts', area: 'ci-tooling' },
  { pattern: 'vitest*.ts', area: 'ci-tooling' },
  { pattern: 'eslint*', area: 'ci-tooling' },
  { pattern: 'tsconfig*.json', area: 'ci-tooling' },

  { pattern: 'src/app/(auth)/**', area: 'auth-account' },
  { pattern: 'src/app/auth/**', area: 'auth-account' },
  { pattern: 'src/lib/auth/**', area: 'auth-account' },
  { pattern: 'src/lib/supabase/**', area: 'auth-account' },
  { pattern: 'src/lib/security/**', area: 'auth-account' },
  { pattern: 'src/components/auth/**', area: 'auth-account' },
  { pattern: 'src/app/(main)/my-account/**', area: 'auth-account' },
  { pattern: 'src/proxy.ts', area: 'auth-account' },
  { pattern: 'src/stores/auth-store.ts', area: 'auth-account' },

  { pattern: 'src/app/(main)/admin/**', area: 'admin-codex' },
  { pattern: 'src/app/api/admin/**', area: 'admin-codex' },
  { pattern: 'src/app/(main)/codex/**', area: 'admin-codex' },
  { pattern: 'src/app/api/codex/**', area: 'admin-codex' },
  { pattern: 'src/lib/codex/**', area: 'admin-codex' },
  { pattern: 'src/components/codex/**', area: 'admin-codex' },
  { pattern: 'src/hooks/use-codex*', area: 'admin-codex' },

  { pattern: 'src/rules/**', area: 'rules' },
  { pattern: 'src/lib/game/**', area: 'rules' },
  { pattern: 'src/lib/calculators/**', area: 'rules' },
  { pattern: 'src/lib/rules/**', area: 'rules' },
  { pattern: 'data/**', area: 'rules' },
  { pattern: 'src/content/**', area: 'rules' },
  { pattern: 'src/app/(main)/rules/**', area: 'rules' },
  { pattern: 'src/components/rules/**', area: 'rules' },

  { pattern: 'src/components/character-sheet/**', area: 'character-sheet' },
  { pattern: 'src/components/character/**', area: 'character-sheet' },
  { pattern: 'src/lib/character-sheet/**', area: 'character-sheet' },
  { pattern: 'src/lib/character/**', area: 'character-sheet' },
  { pattern: 'src/app/(main)/characters/**', area: 'character-sheet' },
  { pattern: 'src/app/(detail)/characters/**', area: 'character-sheet' },
  { pattern: 'src/app/api/characters/**', area: 'character-sheet' },
  { pattern: 'src/services/character*', area: 'character-sheet' },
  { pattern: 'src/hooks/use-characters*', area: 'character-sheet' },
  { pattern: 'src/hooks/use-auto-save*', area: 'character-sheet' },

  ...CREATOR_SEGMENTS.map((seg) => ({
    pattern: `src/app/(main)/${seg}-creator/**`,
    area: 'creators',
  })),
  { pattern: 'src/components/creator/**', area: 'creators' },
  { pattern: 'src/components/guided-creator/**', area: 'creators' },
  { pattern: 'src/lib/creator/**', area: 'creators' },
  { pattern: 'src/lib/guided-creator/**', area: 'creators' },
  { pattern: 'src/hooks/use-creator*', area: 'creators' },

  { pattern: 'src/app/(main)/library/**', area: 'library' },
  { pattern: 'src/lib/library/**', area: 'library' },
  { pattern: 'src/app/api/official/**', area: 'library' },
  { pattern: 'src/app/api/user/**', area: 'library' },
  { pattern: 'src/hooks/use-*library*', area: 'library' },
  { pattern: 'src/hooks/add-library-item/**', area: 'library' },

  { pattern: 'src/app/(main)/crafting/**', area: 'crafting' },
  { pattern: 'src/app/api/crafting/**', area: 'crafting' },
  { pattern: 'src/lib/crafting/**', area: 'crafting' },
  { pattern: 'src/components/crafting/**', area: 'crafting' },
  { pattern: 'src/hooks/use-crafting.ts', area: 'crafting' },

  { pattern: 'src/app/(main)/campaigns/**', area: 'campaigns-play' },
  { pattern: 'src/app/(detail)/campaigns/**', area: 'campaigns-play' },
  { pattern: 'src/app/api/campaigns/**', area: 'campaigns-play' },
  { pattern: 'src/app/(main)/encounters/**', area: 'campaigns-play' },
  { pattern: 'src/app/api/encounters/**', area: 'campaigns-play' },
  { pattern: 'src/components/encounters/**', area: 'campaigns-play' },
  { pattern: 'src/lib/encounter/**', area: 'campaigns-play' },
  { pattern: 'src/lib/tabletop/**', area: 'campaigns-play' },
  { pattern: 'src/components/tabletop/**', area: 'campaigns-play' },
  { pattern: 'src/app/api/tabletop/**', area: 'campaigns-play' },
  { pattern: 'src/components/rolls/**', area: 'campaigns-play' },
  { pattern: 'src/lib/rolls/**', area: 'campaigns-play' },

  { pattern: 'src/docs/**', area: 'docs' },
  { pattern: '**/*.md', area: 'docs' },

  { pattern: 'src/**', area: 'shared-ui-site' },
  { pattern: 'public/**', area: 'shared-ui-site' },
];

/**
 * @param {string} pattern
 * @returns {string[]}
 */
function expandBracePatterns(pattern) {
  const open = pattern.indexOf('{');
  if (open === -1) return [pattern];
  const close = pattern.indexOf('}', open);
  if (close === -1) return [pattern];
  const prefix = pattern.slice(0, open);
  const suffix = pattern.slice(close + 1);
  const inner = pattern.slice(open + 1, close);
  const alts = inner.split(',').map((s) => s.trim());
  /** @type {string[]} */
  const out = [];
  for (const alt of alts) {
    out.push(...expandBracePatterns(`${prefix}${alt}${suffix}`));
  }
  return out;
}

/**
 * @param {string} glob
 * @returns {RegExp}
 */
function globToRegExp(glob) {
  let re = '^';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i += 1;
        if (glob[i + 1] === '/') {
          i += 1;
          re += '(?:.*/)?';
        } else {
          re += '.*';
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if ('.+^${}()|[]\\'.includes(c)) {
      re += `\\${c}`;
    } else {
      re += c;
    }
  }
  re += '$';
  return new RegExp(re);
}

/** @type {Map<string, RegExp[]>} */
const patternCache = new Map();

/**
 * @param {string} pattern
 * @param {string} filePath
 */
function matchGlob(pattern, filePath) {
  let variants = patternCache.get(pattern);
  if (!variants) {
    variants = expandBracePatterns(pattern).map(globToRegExp);
    patternCache.set(pattern, variants);
  }
  return variants.some((rx) => rx.test(filePath));
}

/**
 * @param {string} filePath
 */
function stripCoLocatedTestSuffix(filePath) {
  return filePath.replace(/\.(test|spec)(\.[^./]+)$/i, '$2');
}

/**
 * Co-located tests map to the area of the code they sit beside.
 * @param {string} filePath
 */
function pathForAreaLookup(filePath) {
  const p = normalizeRelPath(filePath);
  if (/^src\//.test(p) && /\.(test|spec)\./i.test(p)) {
    return stripCoLocatedTestSuffix(p);
  }
  return p;
}

/**
 * @param {string} filePath
 */
function areaForTestTreePath(filePath) {
  const p = normalizeRelPath(filePath);
  const lower = p.toLowerCase();
  if (
    /(^|\/)playwright[^/]*\.config\.|(^|\/)vitest[^/]*\.|(^|\/)eslint|^tsconfig[^/]*\.json$/i.test(
      p,
    )
  ) {
    return 'ci-tooling';
  }
  if (/helpers?\/|fixtures?\/|utils\/|setup\//i.test(lower)) {
    return 'ci-tooling';
  }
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

/**
 * @param {string} relPath
 */
export function normalizeRelPath(relPath) {
  return relPath.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * @param {string} filePath
 * @returns {string}
 */
export function areaForPath(filePath) {
  const normalized = pathForAreaLookup(filePath);
  if (normalized.startsWith('tests/')) {
    return areaForTestTreePath(normalized);
  }
  for (const { pattern, area } of AREA_RULES) {
    if (matchGlob(pattern, normalized)) return area;
  }
  return 'shared-ui-site';
}

/**
 * Docs paths are ignored for counting unless the PR touches only docs.
 * @param {string[]} paths
 * @returns {Set<string>}
 */
export function areasForFiles(paths) {
  /** @type {Set<string>} */
  const raw = new Set();
  for (const p of paths) {
    raw.add(areaForPath(p));
  }
  const nonDoc = [...raw].filter((a) => a !== 'docs');
  if (nonDoc.length > 0) {
    return new Set(nonDoc);
  }
  if (raw.has('docs')) {
    return new Set(['docs']);
  }
  return new Set();
}

/**
 * @param {string} label
 */
export function normalizeLabel(label) {
  return label.trim().toLowerCase();
}

/**
 * @param {MergedPrLike | CurrentPrLike} pr
 * @param {string} name
 */
export function prHasLabel(pr, name) {
  const target = normalizeLabel(name);
  return (pr.labels ?? []).some((l) => normalizeLabel(l) === target);
}

/**
 * @param {string} iso
 * @param {string} otherIso
 */
function isoAfter(iso, otherIso) {
  return new Date(iso).getTime() > new Date(otherIso).getTime();
}

/**
 * @param {string} iso
 * @param {string} otherIso
 */
function isoOnOrAfter(iso, otherIso) {
  return new Date(iso).getTime() >= new Date(otherIso).getTime();
}

/**
 * @param {MergedPrLike[]} mergedPrs
 * @param {string} area
 * @param {string} since
 */
export function lastRootCauseRefactorMergedAt(mergedPrs, area, since) {
  /** @type {string | null} */
  let latest = null;
  for (const pr of mergedPrs) {
    if (!pr.merged_at) continue;
    if (!isoOnOrAfter(pr.merged_at, since)) continue;
    if (!prHasLabel(pr, 'root-cause-refactor')) continue;
    const areas = areasForFiles(pr.files ?? []);
    if (!areas.has(area)) continue;
    if (latest === null || isoAfter(pr.merged_at, latest)) {
      latest = pr.merged_at;
    }
  }
  return latest;
}

/**
 * @param {MergedPrLike} pr
 * @param {string} area
 * @param {string} since
 * @param {string | null} resetAt
 */
function patchCountsForArea(pr, area, since, resetAt) {
  if (!pr.merged_at || !isoOnOrAfter(pr.merged_at, since)) return false;
  if (!prHasLabel(pr, 'PATCH')) return false;
  const areas = areasForFiles(pr.files ?? []);
  if (areas.size === 1 && areas.has('docs')) return false;
  if (!areas.has(area)) return false;
  if (resetAt && !isoAfter(pr.merged_at, resetAt)) return false;
  return true;
}

/**
 * @param {MergedPrLike[]} mergedPrs
 * @param {{ since?: string }} [options]
 */
export function countPatchPrsByArea(mergedPrs, options = {}) {
  const since = options.since ?? PATCH_COUNT_SINCE;
  /** @type {Record<string, { count: number, prNumbers: number[] }>} */
  const counts = {};

  /** @type {Set<string>} */
  const allAreas = new Set();
  for (const pr of mergedPrs) {
    if (!pr.merged_at || !isoOnOrAfter(pr.merged_at, since)) continue;
    for (const a of areasForFiles(pr.files ?? [])) {
      if (a === 'docs') continue;
      allAreas.add(a);
    }
  }

  for (const area of allAreas) {
    const resetAt = lastRootCauseRefactorMergedAt(mergedPrs, area, since);
    /** @type {number[]} */
    const prNumbers = [];
    for (const pr of mergedPrs) {
      if (patchCountsForArea(pr, area, since, resetAt)) {
        prNumbers.push(pr.number);
      }
    }
    prNumbers.sort((a, b) => a - b);
    counts[area] = { count: prNumbers.length, prNumbers };
  }

  return counts;
}

/**
 * @param {{
 *   currentPr: CurrentPrLike,
 *   mergedPrs: MergedPrLike[],
 *   since?: string,
 * }} params
 */
export function evaluatePatchGate({ currentPr, mergedPrs, since: sinceOpt }) {
  const since = sinceOpt ?? PATCH_COUNT_SINCE;
  const countsByArea = countPatchPrsByArea(mergedPrs, { since });
  const hasRealFix = prHasLabel(currentPr, 'REAL FIX');
  const hasRefactor = prHasLabel(currentPr, 'root-cause-refactor');
  const hasPatch = prHasLabel(currentPr, 'PATCH');

  const touched = areasForFiles(currentPr.files ?? []);
  /** @type {string[]} */
  const failures = [];
  /** @type {string[]} */
  const notes = [];

  if (touched.size === 1 && touched.has('docs')) {
    return {
      ok: true,
      areas: [...touched],
      counts: countsByArea,
      failures: [],
      notes: ['docs-only PR: patch-count gate does not apply'],
    };
  }

  const relevantAreas = [...touched].filter((a) => a !== 'docs');

  if (relevantAreas.length === 0) {
    return { ok: true, areas: [], counts: countsByArea, failures: [], notes };
  }

  if (!hasRealFix && !hasRefactor && !hasPatch) {
    notes.push(
      'Current PR has no REAL FIX, PATCH, or root-cause-refactor label (allowed when area PATCH count < 3)',
    );
  }

  for (const area of relevantAreas) {
    const entry = countsByArea[area] ?? { count: 0, prNumbers: [] };
    const { count, prNumbers } = entry;

    if (count >= 3) {
      if (hasRealFix || hasRefactor) {
        continue;
      }
      failures.push(
        `Area "${area}" already has ${count} merged PATCH PR(s) (#${prNumbers.join(', #')}): open a root-cause refactor task in ClickUp AI Dev Pipeline before more patches.`,
      );
      continue;
    }

    if (count === 2 && hasPatch) {
      failures.push(
        `Area "${area}" already has 2 merged PATCH PR(s) (#${prNumbers.join(', #')}): merging another PATCH would be the 3rd — open a root-cause refactor task in ClickUp AI Dev Pipeline.`,
      );
    }
  }

  return {
    ok: failures.length === 0,
    areas: relevantAreas,
    counts: countsByArea,
    failures,
    notes,
  };
}

/**
 * @param {string} linkHeader
 * @returns {string | null}
 */
export function parseLinkNextUrl(linkHeader) {
  if (!linkHeader) return null;
  const parts = linkHeader.split(',');
  for (const part of parts) {
    const section = part.trim();
    if (!/rel="next"/i.test(section)) continue;
    const m = section.match(/<([^>]+)>/);
    if (m) return m[1];
  }
  return null;
}

/**
 * @param {Response} res
 */
async function throwIfNotOk(res) {
  if (res.ok) return;
  const body = await res.text().catch(() => '');
  throw new Error(`GitHub API ${res.status}: ${body.slice(0, 500)}`);
}

/**
 * @param {string} url
 * @param {string} token
 */
export async function githubGetJson(url, token) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  await throwIfNotOk(res);
  const link = res.headers.get('link');
  const data = await res.json();
  return { data, link };
}

/**
 * @param {string} owner
 * @param {string} repo
 * @param {string} token
 * @param {string} sinceIso
 */
export async function fetchMergedPatchHistory(owner, repo, token, sinceIso) {
  const sinceMs = new Date(sinceIso).getTime();
  /** @type {MergedPrLike[]} */
  const merged = [];
  let url = `https://api.github.com/repos/${owner}/${repo}/pulls?state=closed&base=master&sort=updated&direction=desc&per_page=100`;

  while (url) {
    const { data, link } = await githubGetJson(url, token);
    if (!Array.isArray(data)) {
      throw new Error('Unexpected pulls response');
    }
    let stop = false;
    for (const pr of data) {
      const updatedAt = pr.updated_at;
      if (updatedAt && new Date(updatedAt).getTime() < sinceMs) {
        stop = true;
        break;
      }
      if (!pr.merged_at) continue;
      const labels = (pr.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name));
      const hasPatch = labels.some((l) => normalizeLabel(l) === 'patch');
      const hasRefactor = labels.some((l) => normalizeLabel(l) === 'root-cause-refactor');
      if (!hasPatch && !hasRefactor) continue;

      /** @type {string[]} */
      let files = [];
      let filePageUrl = `https://api.github.com/repos/${owner}/${repo}/pulls/${pr.number}/files?per_page=100`;
      while (filePageUrl) {
        const fileRes = await githubGetJson(filePageUrl, token);
        const pageFiles = fileRes.data;
        if (!Array.isArray(pageFiles)) throw new Error('Unexpected files response');
        for (const f of pageFiles) {
          if (f.filename) files.push(f.filename);
        }
        filePageUrl = parseLinkNextUrl(fileRes.link) ?? '';
        if (!filePageUrl) break;
      }

      merged.push({
        number: pr.number,
        merged_at: pr.merged_at,
        labels,
        files,
        updated_at: pr.updated_at,
      });
    }
    if (stop) break;
    url = parseLinkNextUrl(link) ?? '';
  }

  return merged;
}

/**
 * @param {string} baseSha
 * @param {string} [root]
 */
export function gitDiffNameOnly(baseSha, root = repoRoot) {
  const out = execFileSync('git', ['diff', '--name-only', `${baseSha}...HEAD`], {
    cwd: root,
    encoding: 'utf8',
  });
  return out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * @param {string} remoteUrl
 */
export function parseOwnerRepo(remoteUrl) {
  const m = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
  if (!m) throw new Error(`Cannot parse GitHub owner/repo from ${remoteUrl}`);
  return { owner: m[1], repo: m[2] };
}

function readGithubEvent() {
  const p = process.env.GITHUB_EVENT_PATH;
  if (!p || !fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function loadFixture(fixturePath) {
  const raw = fs.readFileSync(fixturePath, 'utf8');
  return JSON.parse(raw);
}

async function runCli() {
  const args = process.argv.slice(2);
  const fixtureIdx = args.indexOf('--fixture');
  const since = PATCH_COUNT_SINCE;

  /** @type {CurrentPrLike} */
  let currentPr;
  /** @type {MergedPrLike[]} */
  let mergedPrs;

  if (fixtureIdx !== -1) {
    const fixturePath = args[fixtureIdx + 1];
    if (!fixturePath) {
      console.error('--fixture requires a path');
      process.exit(2);
    }
    const fixture = loadFixture(path.resolve(fixturePath));
    currentPr = fixture.currentPr;
    mergedPrs = fixture.mergedPrs ?? [];
  } else {
    const token = process.env.GITHUB_TOKEN;
    if (!token) {
      console.error('GITHUB_TOKEN is required (or pass --fixture)');
      process.exit(2);
    }
    const event = readGithubEvent();
    const prNumber = event?.pull_request?.number ?? process.env.PR_NUMBER;
    const baseSha =
      event?.pull_request?.base?.sha ?? process.env.GITHUB_BASE_SHA ?? process.env.BASE_SHA;

    if (!baseSha) {
      console.error('Missing base SHA for git diff (pull_request.base.sha)');
      process.exit(2);
    }

    const files = gitDiffNameOnly(baseSha);
    const labels = (event?.pull_request?.labels ?? []).map((l) =>
      typeof l === 'string' ? l : l.name,
    );
    currentPr = { number: prNumber, labels, files };

    let owner = process.env.GITHUB_REPOSITORY?.split('/')[0];
    let repo = process.env.GITHUB_REPOSITORY?.split('/')[1];
    if (!owner || !repo) {
      const remote = execFileSync('git', ['config', '--get', 'remote.origin.url'], {
        encoding: 'utf8',
      }).trim();
      ({ owner, repo } = parseOwnerRepo(remote));
    }

    try {
      mergedPrs = await fetchMergedPatchHistory(owner, repo, token, since);
    } catch (err) {
      console.error(String(err?.message ?? err));
      process.exit(2);
    }
  }

  const result = evaluatePatchGate({ currentPr, mergedPrs, since });
  for (const note of result.notes) {
    console.log(`note: ${note}`);
  }
  if (result.ok) {
    console.log('patch-count gate: OK');
    for (const area of result.areas) {
      const c = result.counts[area]?.count ?? 0;
      console.log(
        `  ${area}: ${c} merged PATCH PR(s) since last root-cause-refactor (window since ${since})`,
      );
    }
    process.exit(0);
  }
  console.error('patch-count gate: FAILED');
  for (const f of result.failures) {
    console.error(`  • ${f}`);
  }
  process.exit(1);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(2);
  });
}
