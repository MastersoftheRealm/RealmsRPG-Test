/**
 * Cached, mapped official-library GET payloads (mapping, image enrich, sort).
 */

import { officialLibraryCacheTag, OFFICIAL_LIBRARY_CACHE_TAG } from '@/lib/codex/cache-tags';
import { enrichRowsWithBankImageUrls } from '@/lib/entity-image-enrich-server';
import { rowToItem, rowToItemSpecies, type ColumnarLibraryType } from '@/lib/library-columnar';
import { parseCatalogListing } from '@/lib/library/catalog-listing';
import {
  CODEX_PUBLIC_ISR_SECONDS,
  readCachedPublicDataWhenValid,
} from '@/lib/supabase/cached-public-read';
import type { TypedSupabaseClient } from '@/lib/supabase/database';
import { OFFICIAL_LIBRARY_COLUMNAR_TABLES } from '@/lib/library-columnar-keys';
import { fetchOfficialColumnarRows, fetchOfficialSpeciesRows } from '@/lib/official-library-server';
import { attachDraftMeta, fetchRulesReleaseAdminRows } from '@/lib/rules-release';
import { createServiceRoleClient } from '@/lib/supabase/server';

function sortLibraryItemsByName(items: Record<string, unknown>[]): void {
  items.sort((a, b) => {
    const na = String(a.name ?? '');
    const nb = String(b.name ?? '');
    return na.localeCompare(nb);
  });
}

function officialPayloadCacheTags(table: string, listedOnly: boolean): string[] {
  return [OFFICIAL_LIBRARY_CACHE_TAG, officialLibraryCacheTag(table, listedOnly)];
}

async function buildOfficialSpeciesItems(
  supabase: TypedSupabaseClient,
  includeUnlisted: boolean,
  adminActorId?: string,
): Promise<Record<string, unknown>[]> {
  const speciesRows = adminActorId
    ? (await fetchRulesReleaseAdminRows(adminActorId, 'codex_species', createServiceRoleClient()))
        .rows
    : await fetchOfficialSpeciesRows(supabase, includeUnlisted);
  await enrichRowsWithBankImageUrls(supabase, speciesRows);
  const items = speciesRows.map((r) => {
    const item = rowToItemSpecies(r as Record<string, unknown>);
    (item as Record<string, unknown>)._source = 'official';
    (item as Record<string, unknown>).catalogListing = parseCatalogListing(r.catalog_listing);
    // Official species live on `codex_species`, which is not a stamped save table.
    delete (item as Record<string, unknown>).rulesVersion;
    delete (item as Record<string, unknown>).rules_version;
    return attachDraftMeta(item as Record<string, unknown>, r as Record<string, unknown>);
  });
  sortLibraryItemsByName(items);
  return items;
}

async function buildOfficialColumnarItems(
  supabase: TypedSupabaseClient,
  type: ColumnarLibraryType,
  includeUnlisted: boolean,
  adminActorId?: string,
): Promise<Record<string, unknown>[]> {
  const table = OFFICIAL_LIBRARY_COLUMNAR_TABLES[type];
  const officialRows = adminActorId
    ? (await fetchRulesReleaseAdminRows(adminActorId, table, createServiceRoleClient())).rows
    : await fetchOfficialColumnarRows(supabase, type, includeUnlisted);
  await enrichRowsWithBankImageUrls(supabase, officialRows);
  const items = officialRows.map((r) =>
    attachDraftMeta(rowToItem(type, r, 'official') as Record<string, unknown>, r),
  );
  sortLibraryItemsByName(items);
  return items;
}

/** Admin `includeUnlisted=1` reads skip unstable_cache so reload never sees a stale body. */
export async function fetchUncachedOfficialSpeciesItems(
  supabase: TypedSupabaseClient,
  includeUnlisted: boolean,
  adminActorId?: string,
): Promise<Record<string, unknown>[]> {
  return buildOfficialSpeciesItems(supabase, includeUnlisted, adminActorId);
}

export async function fetchUncachedOfficialColumnarItems(
  supabase: TypedSupabaseClient,
  type: ColumnarLibraryType,
  includeUnlisted: boolean,
  adminActorId?: string,
): Promise<Record<string, unknown>[]> {
  return buildOfficialColumnarItems(supabase, type, includeUnlisted, adminActorId);
}

export async function fetchCachedOfficialSpeciesItems(
  supabase: TypedSupabaseClient,
  includeUnlisted: boolean,
): Promise<Record<string, unknown>[]> {
  const listedOnly = !includeUnlisted;
  return readCachedPublicDataWhenValid(
    ['official-api-payload', 'species', `listedOnly=${listedOnly}`],
    officialPayloadCacheTags('codex_species', listedOnly),
    CODEX_PUBLIC_ISR_SECONDS,
    () => buildOfficialSpeciesItems(supabase, includeUnlisted),
    (items) => items.length > 0,
  );
}

export async function fetchCachedOfficialColumnarItems(
  supabase: TypedSupabaseClient,
  type: ColumnarLibraryType,
  includeUnlisted: boolean,
): Promise<Record<string, unknown>[]> {
  const table = OFFICIAL_LIBRARY_COLUMNAR_TABLES[type];
  const listedOnly = !includeUnlisted;
  return readCachedPublicDataWhenValid(
    ['official-api-payload', type, `listedOnly=${listedOnly}`],
    officialPayloadCacheTags(table, listedOnly),
    CODEX_PUBLIC_ISR_SECONDS,
    () => buildOfficialColumnarItems(supabase, type, includeUnlisted),
    (items) => items.length > 0,
  );
}
