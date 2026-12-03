/**
 * @vitest-environment node
 * Official-library energy impact scan (SELECT-only via Supabase).
 */
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { deriveTechniqueDisplay } from '@/lib/calculators/technique-calc';
import { resolvePowerComposition } from '@/lib/calculators/power-composition';
import { resolveEmpoweredTechniqueDisplayEnergy } from '@/lib/calculators/empowered-display-energy';
import { libraryItemToTechniqueDocument } from '@/lib/library-selectable-builders';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const name of ['.env.local', '.env']) {
  dotenv.config({ path: path.join(repoRoot, name) });
}

type EnergyCarrier = {
  name?: string | null;
  totals?: { energy?: number | null; trainingPoints?: number | null } | null;
  energy?: number | null;
  payload?: unknown;
};

function storedEnergy(row: EnergyCarrier): number | null {
  const fromTotals = row.totals?.energy;
  if (typeof fromTotals === 'number') return fromTotals;
  if (typeof row.energy === 'number') return row.energy;
  return null;
}

function formatEnergy(value: string | number | undefined | null): number | string | null {
  if (value === undefined || value === null) return null;
  return value;
}

async function loadCodex(
  client: ReturnType<typeof createClient>,
): Promise<{ powerParts: PowerPart[]; techniqueParts: TechniquePart[] }> {
  const [powerRes, techniqueRes] = await Promise.all([
    client.from('codex_power_parts').select('*'),
    client.from('codex_technique_parts').select('*'),
  ]);
  if (powerRes.error) throw powerRes.error;
  if (techniqueRes.error) throw techniqueRes.error;
  return {
    powerParts: (powerRes.data ?? []) as PowerPart[],
    techniqueParts: (techniqueRes.data ?? []) as TechniquePart[],
  };
}

async function scanTable(
  client: ReturnType<typeof createClient>,
  table: string,
  kind: 'power' | 'technique' | 'empowered' | 'item',
  codex: { powerParts: PowerPart[]; techniqueParts: TechniquePart[] },
): Promise<{
  scanned: number;
  changed: Array<{ name: string; old: number | string | null; new: number | string | null }>;
}> {
  const { data, error } = await client
    .from(table)
    .select(
      'name, totals, energy, payload, empowered_technique, power, technique, parts, actionType, isReaction, damage, area, range, duration, properties, type',
    );
  if (error) throw error;
  const rows = (data ?? []) as EnergyCarrier[];
  const changed: Array<{ name: string; old: number | string | null; new: number | string | null }> =
    [];

  for (const row of rows) {
    const name = String(row.name ?? '(unnamed)');
    const old = storedEnergy(row);
    let computed: number | string | null = null;

    if (kind === 'power') {
      const payload = (row.payload ?? row) as Record<string, unknown>;
      const resolved = resolvePowerComposition(
        {
          name,
          actionType: String(payload.actionType ?? 'basic'),
          parts: (payload.parts as never[]) ?? [],
          damage: payload.damage as never,
          area: payload.area as never,
          range: payload.range as never,
          duration: payload.duration as never,
          composition: payload.composition as never,
        },
        codex.powerParts,
      );
      computed = resolved?.energy ?? null;
    } else if (kind === 'technique') {
      const doc = libraryItemToTechniqueDocument(row as never);
      computed = deriveTechniqueDisplay(doc, codex.techniqueParts).energy ?? null;
    } else if (kind === 'empowered') {
      computed = formatEnergy(
        resolveEmpoweredTechniqueDisplayEnergy(row, codex.powerParts, codex.techniqueParts),
      );
    } else {
      const payload = (row.payload ?? {}) as Record<string, unknown>;
      const payloadEnergy = payload.energy ?? (row as { energy?: unknown }).energy;
      computed =
        typeof payloadEnergy === 'number'
          ? payloadEnergy
          : typeof payloadEnergy === 'string'
            ? payloadEnergy
            : null;
    }

    if (old !== computed && !(old == null && computed == null)) {
      changed.push({ name, old, new: computed });
    }
  }

  return { scanned: rows.length, changed };
}

const hasCreds =
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

describe('creator-sections prod cost impact (official tables)', () => {
  it.skipIf(!hasCreds)(
    'reports official rows whose computed energy differs from stored',
    async () => {
      const client = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const codex = await loadCodex(client);

      const tables: Array<{ table: string; kind: 'power' | 'technique' | 'empowered' | 'item' }> = [
        { table: 'official_powers', kind: 'power' },
        { table: 'official_techniques', kind: 'technique' },
        { table: 'official_empowered_techniques', kind: 'empowered' },
        { table: 'official_items', kind: 'item' },
      ];

      const summary: Record<string, { scanned: number; changedCount: number; names: string[] }> =
        {};

      for (const { table, kind } of tables) {
        const { scanned, changed } = await scanTable(client, table, kind, codex);
        summary[table] = {
          scanned,
          changedCount: changed.length,
          names: changed.map((c) => c.name).sort(),
        };
        if (changed.length > 0) {
          process.stdout.write(
            `\n${table}: ${changed.length} of ${scanned} changed\n` +
              changed.map((c) => `  ${c.name}: stored=${c.old} computed=${c.new}`).join('\n') +
              '\n',
          );
        } else {
          process.stdout.write(`\n${table}: 0 of ${scanned} changed\n`);
        }
      }

      expect(summary).toBeTruthy();
    },
  );
});
