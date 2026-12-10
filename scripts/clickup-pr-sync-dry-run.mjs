#!/usr/bin/env node
/**
 * Dry-run harness for clickup-pr-sync (not shipped to production runtime).
 * Usage: DRY_RUN=1 node scripts/clickup-pr-sync-dry-run.mjs [--extra 706]
 * Fetches merged PRs via `gh` (read-only). ClickUp is stubbed — no API calls.
 */

import { spawnSync } from 'node:child_process';
import { classifyPrBody } from './lib/clickup-pr-sync-parse.mjs';

const LIMIT = 40;

function ghJson(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    process.exit(1);
  }
  return JSON.parse(r.stdout);
}

function main() {
  if (process.env.DRY_RUN !== '1') {
    console.error('Set DRY_RUN=1');
    process.exit(1);
  }

  const extra = [];
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === '--extra' && process.argv[i + 1]) {
      extra.push(Number(process.argv[i + 1]));
    }
  }

  const merged = ghJson([
    'pr',
    'list',
    '--state',
    'merged',
    '--base',
    'master',
    '--limit',
    String(LIMIT),
    '--json',
    'number,title,headRefName,body,url',
  ]);

  const byNumber = new Map(merged.map((p) => [p.number, p]));
  for (const n of extra) {
    if (!byNumber.has(n)) {
      const pr = ghJson([
        'pr',
        'view',
        String(n),
        '--json',
        'number,title,headRefName,body,url,state',
      ]);
      byNumber.set(n, pr);
    }
  }

  const prs = [...byNumber.values()].sort((a, b) => b.number - a.number);

  console.log('| PR | Result |');
  console.log('| ---: | --- |');
  let singles = 0;
  let multi = 0;
  let skips = 0;
  for (const pr of prs) {
    const result = classifyPrBody(pr.body, pr.headRefName, pr.title);
    if (!result.startsWith('skip') && !result.startsWith('multi')) singles += 1;
    else if (result.startsWith('multi')) multi += 1;
    else skips += 1;
    console.log(`| ${pr.number} | ${result} |`);
  }

  console.log('');
  console.log(
    `Summary: ${prs.length} PRs, ${singles} single-id, ${multi} multi-task, ${skips} skipped/unresolved.`,
  );
  console.log(
    'ClickUp stub: no HTTP (DRY_RUN). Production workflow uses CLICKUP_API_TOKEN from repo secrets.',
  );
}

main();
