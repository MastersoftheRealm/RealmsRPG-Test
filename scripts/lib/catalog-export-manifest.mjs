/**
 * Checksums for the Dec 15 catalog export.
 *
 * The manifest lists sha256sum of the 22 JSON files (README excluded),
 * file names only, sorted with LC_ALL=C by path. The export hash in the
 * migration headers is the sha256 of that manifest file.
 *
 * Re-verify: cd into the export folder, then
 *   sha256sum -c <repo>/scripts/fixtures/catalog-export-2026-12-15.sha256
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CATALOG_EXPORT_MANIFEST = 'scripts/fixtures/catalog-export-2026-12-15.sha256';

export const REVERIFY_EXPORT =
  'Re-verify the export: cd into the export folder, then sha256sum -c <repo>/scripts/fixtures/catalog-export-2026-12-15.sha256';

export function writeCatalogExportManifest(exportDir, repoRoot) {
  const listing = spawnSync(
    'bash',
    [
      '-c',
      'find . -maxdepth 1 -type f -name \'*.json\' -printf \'%f\\n\' | LC_ALL=C sort | xargs -d \'\\n\' sha256sum | LC_ALL=C sort -k2',
    ],
    { cwd: exportDir, encoding: 'utf8' },
  );
  if ((listing.status ?? 1) !== 0) {
    throw new Error(listing.stderr || 'sha256sum of the catalog export failed');
  }
  const text = listing.stdout.endsWith('\n') ? listing.stdout : `${listing.stdout}\n`;
  const lines = text.trimEnd().split('\n');
  if (lines.length !== 22) {
    throw new Error(`expected 22 catalog JSON files, found ${lines.length}`);
  }
  const manifestPath = path.join(repoRoot, CATALOG_EXPORT_MANIFEST);
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, text);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(manifestPath)).digest('hex');
  return hash;
}

export function migrationProvenance(dumpPath, exportDir, repoRoot) {
  const dumpHash = crypto.createHash('sha256').update(fs.readFileSync(dumpPath)).digest('hex');
  const manifestHash = writeCatalogExportManifest(exportDir, repoRoot);
  return `-- dump sha256: ${dumpHash}
-- sha256 of ${CATALOG_EXPORT_MANIFEST}: ${manifestHash}`;
}
