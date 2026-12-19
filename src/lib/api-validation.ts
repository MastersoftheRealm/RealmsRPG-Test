/**
 * API Validation Helpers
 * =======================
 * Shared validation utilities for API route handlers.
 * Uses Zod for schema validation.
 *
 * Usage:
 *   import { validateJson, characterCreateSchema } from '@/lib/api-validation';
 *   const result = await validateJson(request, characterCreateSchema);
 *   if (!result.success) return result.error; // NextResponse with 400
 *
 * Handlers that parse their own body (multipart uploads, bodyless DELETEs) must
 * still call `verifyMutationRequest` — it is the app's only CSRF defence.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z, type ZodError, ZodSchema } from 'zod';
import { isCodexPayloadKey } from '@/types/codex';
import {
  CHARACTER_NAME_MAX_LENGTH,
  CHARACTER_NAME_TOO_LONG_MESSAGE,
} from '@/lib/character/character-name-limit';
import {
  CREATOR_DESCRIPTION_MAX_LENGTH,
  CREATOR_DESCRIPTION_TOO_LONG_MESSAGE,
  CREATOR_NAME_MAX_LENGTH,
  CREATOR_NAME_TOO_LONG_MESSAGE,
} from '@/lib/creator/creator-text-limits';
import {
  CAMPAIGN_ROLL_MODIFIER_LABEL_MAX_LENGTH,
  CAMPAIGN_ROLL_MODIFIER_LABEL_TOO_LONG_MESSAGE,
  CAMPAIGN_ROLL_TITLE_MAX_LENGTH,
  CAMPAIGN_ROLL_TITLE_TOO_LONG_MESSAGE,
} from '@/lib/rolls/campaign-roll-limits';
import {
  DIE_MAX,
  ROLL_LOG_BUILDER_DICE_POOL_MAX,
  ROLL_OUTCOME_KINDS,
  type DieType,
} from '@/lib/rolls/die';
import { getCanonicalSiteUrl } from '@/lib/site-url';

const CAMPAIGN_ROLL_DIE_TYPES = [
  'd2',
  'd4',
  'd6',
  'd8',
  'd10',
  'd12',
  'd20',
  'd100',
] as const satisfies readonly DieType[];

const CAMPAIGN_ROLL_TYPES = ['attack', 'damage', 'skill', 'ability', 'defense', 'custom'] as const;

// =============================================================================
// Helpers
// =============================================================================

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

type ReadBodyWithLimitOptions = {
  maxBytes?: number | undefined;
  tooLargeResponse?: (() => NextResponse) | undefined;
};

function payloadTooLargeResponse(options?: ReadBodyWithLimitOptions): NextResponse {
  if (options?.tooLargeResponse) return options.tooLargeResponse();
  return NextResponse.json({ error: 'Payload too large (max 2 MB)' }, { status: 413 });
}

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function hostOf(value: string | undefined | null): string | null {
  if (!value?.trim()) return null;
  try {
    return new URL(value.trim()).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Hosts a state-changing request may claim in its Origin header. Never derived
 * from the request URL or `Host` header (both are attacker-controlled on edge).
 */
function allowedRequestHosts(): Set<string> {
  const hosts = new Set<string>();

  const configured = hostOf(getCanonicalSiteUrl());
  if (configured) hosts.add(configured);

  for (const vercelRaw of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
    const trimmed = vercelRaw?.trim();
    if (!trimmed) continue;
    const vercelHost = hostOf(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    if (vercelHost) hosts.add(vercelHost);
  }

  return hosts;
}

function forbiddenCrossOrigin(): NextResponse<{ error: string }> {
  return NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 });
}

/**
 * Same-origin check for state-changing requests. Session auth is cookie-based
 * with no CSRF token, so a cross-site POST would otherwise be authenticated by
 * the browser. Fails closed: a request that presents no verifiable origin is
 * rejected rather than trusted.
 *
 * Non-browser callers (scripts, smoke tests) must send an `Origin` header
 * matching the deployment origin.
 */
export function verifyRequestOrigin(request: NextRequest): NextResponse<{ error: string }> | null {
  if (!STATE_CHANGING_METHODS.has(request.method.toUpperCase())) return null;

  // `none` is a user-initiated navigation; `same-origin` is our own fetch.
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return forbiddenCrossOrigin();
  }

  const originHeader = request.headers.get('origin');
  if (originHeader?.trim()) {
    try {
      const originUrl = new URL(originHeader.trim());
      const originHost = originUrl.host.toLowerCase();
      if (allowedRequestHosts().has(originHost)) return null;
      if (
        process.env.NODE_ENV !== 'production' &&
        (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1')
      ) {
        return null;
      }
    } catch {
      return forbiddenCrossOrigin();
    }
    return forbiddenCrossOrigin();
  }

  // No Origin at all: accept only when fetch metadata already vouched for it.
  return fetchSite ? null : forbiddenCrossOrigin();
}

/**
 * Guard every mutating handler: reject cross-origin requests, and (for JSON
 * handlers) reject the CORS-simple content types that dodge a preflight.
 */
export function verifyMutationRequest(
  request: NextRequest,
  options: { requireJsonBody?: boolean | undefined } = {},
): NextResponse<{ error: string }> | null {
  if (options.requireJsonBody) {
    const contentType = request.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return NextResponse.json({ error: 'Content-Type must be application/json' }, { status: 415 });
    }
  }
  return verifyRequestOrigin(request);
}

/**
 * Read the body with a hard byte cap. `Content-Length` is only a fast path —
 * chunked requests omit it, so the stream is counted as it arrives.
 */
async function readBodyBytesWithLimit(
  request: NextRequest,
  options?: ReadBodyWithLimitOptions,
): Promise<{ success: true; bytes: Uint8Array } | { success: false; error: NextResponse }> {
  const maxBytes = options?.maxBytes ?? MAX_PAYLOAD_BYTES;
  const tooLarge = {
    success: false as const,
    error: payloadTooLargeResponse(options),
  };

  const declaredLength = Number.parseInt(request.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return tooLarge;
  }

  const stream = request.body;
  if (!stream) {
    const text = await request.text();
    const bytes = new TextEncoder().encode(text);
    if (bytes.byteLength > maxBytes) return tooLarge;
    return { success: true, bytes };
  }

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return tooLarge;
    }
    chunks.push(value);
  }

  const buffer = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { success: true, bytes: buffer };
}

export async function readBodyWithLimit(
  request: NextRequest,
  options?: ReadBodyWithLimitOptions,
): Promise<{ success: true; text: string } | { success: false; error: NextResponse }> {
  const read = await readBodyBytesWithLimit(request, options);
  if (!read.success) return read;
  return { success: true, text: new TextDecoder().decode(read.bytes) };
}

/**
 * Parse multipart form data only after the raw body stays within a byte cap
 * (multipart handlers must not call `request.formData()` on the live stream).
 */
export async function readFormDataWithLimit(
  request: NextRequest,
  options: ReadBodyWithLimitOptions & { maxBytes: number },
): Promise<{ success: true; formData: FormData } | { success: false; error: NextResponse }> {
  const read = await readBodyBytesWithLimit(request, options);
  if (!read.success) return read;

  const contentType = request.headers.get('content-type');
  if (!contentType?.includes('multipart/form-data')) {
    return {
      success: false,
      error: NextResponse.json(
        { error: 'Content-Type must be multipart/form-data' },
        { status: 415 },
      ),
    };
  }

  try {
    const formData = await new Request(request.url, {
      method: request.method,
      headers: { 'content-type': contentType },
      body: Buffer.from(read.bytes),
    }).formData();
    return { success: true, formData };
  } catch {
    return {
      success: false,
      error: NextResponse.json({ error: 'Invalid multipart body' }, { status: 400 }),
    };
  }
}

/** Read + parse a JSON body under the size cap. */
export async function readJsonBodyWithLimit(
  request: NextRequest,
): Promise<{ success: true; body: unknown } | { success: false; error: NextResponse }> {
  const read = await readBodyWithLimit(request);
  if (!read.success) return read;

  try {
    return { success: true, body: JSON.parse(read.text) as unknown };
  } catch {
    return {
      success: false,
      error: NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }),
    };
  }
}

/**
 * Validate Content-Type and Origin, then parse + validate the JSON body.
 * Returns { success: true, data } or { success: false, error: NextResponse }.
 */
export async function validateJson<T>(
  request: NextRequest,
  schema: ZodSchema<T>,
): Promise<{ success: true; data: T } | { success: false; error: NextResponse }> {
  const denied = verifyMutationRequest(request, { requireJsonBody: true });
  if (denied) return { success: false, error: denied };

  const read = await readJsonBodyWithLimit(request);
  if (!read.success) return read;

  // Validate against schema
  const result = schema.safeParse(read.body);
  if (!result.success) {
    return { success: false, error: validationFailedResponse(result.error) };
  }

  return { success: true, data: result.data };
}

/** Player-facing detail line for one Zod issue (shared by all API validators). */
function formatZodValidationIssue(issue: {
  path: ReadonlyArray<PropertyKey>;
  message: string;
}): string {
  const path = issue.path.map(String).join('.');
  return path ? `${path}: ${issue.message}` : issue.message;
}

function validationFailedResponse(
  error: ZodError,
): NextResponse<{ error: string; details: string[] }> {
  const issues = error.issues.map((i) => formatZodValidationIssue(i));
  return NextResponse.json({ error: 'Validation failed', details: issues }, { status: 400 });
}

/**
 * Parse an already-read JSON value with a strict Zod schema (handler already ran CSRF / size checks).
 */
export function parseValidatedJsonBody<T>(
  body: unknown,
  schema: ZodSchema<T>,
): { success: true; data: T } | { success: false; error: NextResponse } {
  const result = schema.safeParse(body);
  if (!result.success) {
    return { success: false, error: validationFailedResponse(result.error) };
  }
  return { success: true, data: result.data };
}

/**
 * Validate URL search params with a strict object schema. Keys with no value are omitted
 * from `Object.fromEntries`, so optional fields cover absent params.
 */
export function validateQuery<T>(
  request: NextRequest | Request,
  schema: ZodSchema<T>,
): { success: true; data: T } | { success: false; error: NextResponse } {
  const url = request instanceof NextRequest ? request.nextUrl : new URL(request.url);
  const raw = Object.fromEntries(url.searchParams.entries());
  const result = schema.safeParse(raw);
  if (!result.success) {
    return { success: false, error: validationFailedResponse(result.error) };
  }
  return { success: true, data: result.data };
}

/** Validate dynamic route `params` (App Router `Promise<{ ... }>`). */
export async function validateRouteParams<T>(
  params: Promise<unknown>,
  schema: ZodSchema<T>,
): Promise<{ success: true; data: T } | { success: false; error: NextResponse }> {
  const raw = await params;
  const result = schema.safeParse(raw);
  if (!result.success) {
    return { success: false, error: validationFailedResponse(result.error) };
  }
  return { success: true, data: result.data };
}

// =============================================================================
// Character Schemas
// =============================================================================

/** Reject prototype-pollution keys and bound JSON blob size on mutation payloads (TASK-359). */
const UNSAFE_PAYLOAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_MUTATION_KEYS = 500;

function isSafeMutationPayload(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj);
  if (keys.length > MAX_MUTATION_KEYS) return false;
  return !keys.some((key) => UNSAFE_PAYLOAD_KEYS.has(key));
}

function withSafeJsonBlob<T extends z.ZodRawShape>(shape: T) {
  return z
    .object(shape)
    .catchall(z.unknown())
    .refine(isSafeMutationPayload, { message: 'Payload has too many fields or invalid keys' });
}

/**
 * A new character needs a name. Duplicate sends only `duplicateOf`; the route copies the
 * source name. Additional character fields are allowed via catchall.
 */
export const characterCreateSchema = withSafeJsonBlob({
  name: z
    .string()
    .min(1, 'Name is required')
    .max(CHARACTER_NAME_MAX_LENGTH, CHARACTER_NAME_TOO_LONG_MESSAGE)
    .optional(),
  level: z.number().int().min(1).max(20).optional().default(1),
  duplicateOf: z.string().uuid().optional(),
  /**
   * Idempotency key (TASK-738): the route replays the first result for a repeated key
   * instead of inserting a second character. Stored in its own relational column.
   */
  clientRequestId: z.string().uuid().optional(),
}).refine((body) => body.duplicateOf != null || (body.name != null && body.name.length > 0), {
  message: 'Name is required',
  path: ['name'],
});

/** Character update — partial, all fields optional. `updatedAt` is the lock token (ADR-0013). */
export const characterUpdateSchema = withSafeJsonBlob({
  name: z
    .string()
    .min(1)
    .max(CHARACTER_NAME_MAX_LENGTH, CHARACTER_NAME_TOO_LONG_MESSAGE)
    .optional(),
  level: z.number().int().min(1).max(20).optional(),
  visibility: z.enum(['private', 'campaign', 'public']).optional(),
  /** Storage public URL or external URL after upload */
  portrait: z.string().min(1).max(4000).optional(),
  /** `characters.updated_at` the client loaded; mismatch → 409. Omitted = no lock. */
  updatedAt: z.iso.datetime({ offset: true, local: true }).optional(),
});

// =============================================================================
// Encounter Schemas
// =============================================================================

const combatantSchema = z.record(z.string(), z.unknown());

const skillEncounterCreateSchema = z.object({
  difficultyScore: z.number().optional(),
  participants: z.array(combatantSchema).optional(),
  currentSuccesses: z.number().int().min(0).optional(),
  currentFailures: z.number().int().min(0).optional(),
  additionalSuccesses: z.number().int().min(0).optional(),
  additionalFailures: z.number().int().min(0).optional(),
  requiredSuccesses: z.number().int().min(0).optional(),
  maxFailures: z.number().int().min(0).optional(),
});

export const encounterCreateSchema = z
  .object({
    name: z.string().min(1, 'Name is required').max(200, 'Name too long'),
    type: z.enum(['combat', 'skill', 'mixed']).optional().default('combat'),
    description: z.string().max(5000).optional(),
    status: z.enum(['preparing', 'active', 'paused', 'completed']).optional(),
    combatants: z.array(combatantSchema).optional(),
    round: z.number().int().min(0).optional(),
    currentTurnIndex: z.number().int().optional(),
    isActive: z.boolean().optional(),
    applySurprise: z.boolean().optional(),
    skillEncounter: skillEncounterCreateSchema.optional().nullable(),
    campaignId: z.string().uuid().optional().nullable(),
    rulesVersion: z.string().optional(),
    rules_version: z.string().optional(),
    /** Idempotency key: when present, POST uses this uuid as `encounters.id`. */
    clientRequestId: z.string().uuid().optional(),
  })
  .strict();

export const encounterUpdateSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    type: z.enum(['combat', 'skill', 'mixed']).optional(),
    description: z.string().max(5000).optional(),
    combatants: z.array(combatantSchema).optional(),
    round: z.number().int().min(0).optional(),
    currentTurnIndex: z.number().int().optional(),
    status: z.enum(['preparing', 'active', 'paused', 'completed']).optional(),
    isActive: z.boolean().optional(),
    campaignId: z.string().uuid().optional().nullable(),
    applySurprise: z.boolean().optional(),
    skillEncounter: z.record(z.string(), z.unknown()).optional().nullable(),
    updatedAt: z.string().optional(),
    rulesVersion: z.string().optional(),
    rules_version: z.string().optional(),
  })
  .strict()
  .refine(isSafeMutationPayload, { message: 'Payload has too many fields or invalid keys' });

// =============================================================================
// Crafting Session Schemas (SoT: lib/crafting/crafting-session-persist.ts)
// =============================================================================

export {
  craftingSessionCreateSchema,
  craftingSessionUpdateSchema,
} from '@/lib/crafting/crafting-session-persist';

// =============================================================================
// Enhanced Item (Library) Schemas
// =============================================================================

const libraryItemRefSchema = z
  .object({
    source: z.enum(['library', 'codex']),
    id: z.string().min(1),
    name: z.string().min(1),
    marketPrice: z.number().min(0),
    subSkillId: z.string().nullable().optional(),
  })
  .strict();

const enhancedBaseItemSchema = z.union([
  libraryItemRefSchema,
  z.object({ name: z.string().min(1), marketPrice: z.number().min(0) }).strict(),
]);

const enhancedPowerRefSchema = z
  .object({
    source: z.enum(['library', 'official']),
    id: z.string().min(1),
    name: z.string().min(1),
    energyCost: z.number().int().min(0),
  })
  .strict();

export const enhancedItemCreateSchema = z
  .object({
    name: z.string().min(1, 'Name is required').max(200),
    baseItem: enhancedBaseItemSchema,
    powerRef: enhancedPowerRefSchema,
    description: z.string().max(5000).optional(),
    currencyCost: z.number().min(0).optional(),
    rarity: z.string().max(50).optional(),
    usesType: z.string().max(50).optional(),
    usesCount: z.number().int().min(0).optional(),
    potency: z.number().min(0).optional(),
    rulesVersion: z.string().optional(),
    rules_version: z.string().optional(),
  })
  .strict();

export const enhancedItemPatchSchema = z
  .object({
    potency: z.number().min(0).optional(),
    name: z.string().min(1).max(200).optional(),
    rulesVersion: z.string().optional(),
    rules_version: z.string().optional(),
  })
  .strict();

// =============================================================================
// Library Item Schemas
// =============================================================================

const creatorDescriptionSchema = z
  .string()
  .max(CREATOR_DESCRIPTION_MAX_LENGTH, CREATOR_DESCRIPTION_TOO_LONG_MESSAGE)
  .nullish();

/** A new row needs a name. Duplicate sends only `duplicateOf`; the route copies the source name. */
export const libraryItemCreateSchema = withSafeJsonBlob({
  name: z
    .string()
    .min(1, 'Name is required')
    .max(CREATOR_NAME_MAX_LENGTH, CREATOR_NAME_TOO_LONG_MESSAGE)
    .optional(),
  description: creatorDescriptionSchema,
  duplicateOf: z.string().uuid().optional(),
}).refine((body) => body.duplicateOf != null || (body.name != null && body.name.length > 0), {
  message: 'Name is required',
  path: ['name'],
});

export const libraryItemUpdateSchema = withSafeJsonBlob({
  name: z.string().min(1).max(CREATOR_NAME_MAX_LENGTH, CREATOR_NAME_TOO_LONG_MESSAGE).optional(),
  description: creatorDescriptionSchema,
});

// =============================================================================
// Campaign Roll Schemas
// =============================================================================

const campaignRollDieSchema = z
  .object({
    type: z.enum(CAMPAIGN_ROLL_DIE_TYPES),
    value: z.number().int().finite(),
  })
  .superRefine((die, ctx) => {
    const max = DIE_MAX[die.type];
    if (die.value < 1 || die.value > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Die value must be between 1 and ${max} for ${die.type}`,
        path: ['value'],
      });
    }
  });

const campaignRollPayloadSchema = z
  .object({
    /** Client RollEntry may include id; the route assigns a new row id server-side. */
    id: z.string().optional(),
    type: z.enum(CAMPAIGN_ROLL_TYPES),
    outcomeKind: z.enum(ROLL_OUTCOME_KINDS).optional(),
    title: z
      .string()
      .min(1)
      .max(CAMPAIGN_ROLL_TITLE_MAX_LENGTH, CAMPAIGN_ROLL_TITLE_TOO_LONG_MESSAGE),
    dice: z.array(campaignRollDieSchema).max(ROLL_LOG_BUILDER_DICE_POOL_MAX).optional().default([]),
    modifier: z.number().finite().optional().default(0),
    modifierLabel: z
      .string()
      .max(CAMPAIGN_ROLL_MODIFIER_LABEL_MAX_LENGTH, CAMPAIGN_ROLL_MODIFIER_LABEL_TOO_LONG_MESSAGE)
      .optional(),
    critMessage: z
      .string()
      .max(CHARACTER_NAME_MAX_LENGTH, CHARACTER_NAME_TOO_LONG_MESSAGE)
      .nullable()
      .optional(),
    /** Ignored server-side; stored timestamp is always set on insert. */
    timestamp: z.union([z.string(), z.number(), z.date()]).optional(),
  })
  .strip();

export const campaignRollCreateSchema = z
  .object({
    characterId: z.string().min(1, 'characterId required'),
    characterName: z
      .string()
      .min(1, 'characterName required')
      .max(CHARACTER_NAME_MAX_LENGTH, CHARACTER_NAME_TOO_LONG_MESSAGE),
    roll: campaignRollPayloadSchema,
  })
  .strict();

// =============================================================================
// Public Library Schemas (admin-only)
// =============================================================================

/** Permissive schema for admin public item creation/update — validates shape, not content. */
export const publicItemSchema = withSafeJsonBlob({
  id: z.string().optional(),
  name: z
    .string()
    .min(1, 'Name is required')
    .max(CREATOR_NAME_MAX_LENGTH, CREATOR_NAME_TOO_LONG_MESSAGE)
    .optional(),
  description: creatorDescriptionSchema,
  catalogListing: z.enum(['listed', 'unlisted']).optional(),
});

/** PATCH /api/official/[type] — listing-only class change (ADR-0027). */
export const officialCatalogListingPatchSchema = z
  .object({
    id: z.string().min(1),
    catalogListing: z.enum(['listed', 'unlisted']),
  })
  .strict();

// =============================================================================
// Admin API Schemas
// =============================================================================

const USER_ROLES = ['new_player', 'playtester', 'developer', 'admin'] as const;
const userRoleSchema = z.enum(USER_ROLES);

const nonNegativeIntField = z.coerce.number().int().min(0);

const rolePolicyPermissionsSchema = z
  .object({
    can_upload_profile_picture: z.boolean().optional(),
  })
  .strict();

/** PATCH /api/admin/users/update-role — explicit allowlist (TASK-652). */
export const adminUpdateRoleSchema = z
  .object({
    userId: z.string().trim().optional(),
    username: z.string().trim().optional(),
    role: userRoleSchema,
  })
  .strict()
  .refine((v) => Boolean(v.userId) || Boolean(v.username), {
    message: 'User ID or username is required',
    path: ['userId'],
  });

/** PATCH /api/admin/role-policies — explicit allowlist (TASK-652). */
export const adminRolePolicyPatchSchema = z
  .object({
    role: userRoleSchema,
    maxCampaigns: nonNegativeIntField.optional(),
    maxPlayersPerCampaign: nonNegativeIntField.optional(),
    maxCharacters: nonNegativeIntField.optional(),
    maxCustomPowers: nonNegativeIntField.optional(),
    maxCustomTechniques: nonNegativeIntField.optional(),
    maxCustomArmaments: nonNegativeIntField.optional(),
    maxCustomCreatures: nonNegativeIntField.optional(),
    permissions: rolePolicyPermissionsSchema.optional(),
  })
  .strict();

// =============================================================================
// Query / route param schemas (shared across handlers)
// =============================================================================

export const resourceIdParamSchema = z
  .object({
    id: z.string().trim().min(1, 'Invalid ID'),
  })
  .strict();

const tabletopRouteIdSchema = z.string().trim().min(1, 'Invalid ID');

export const tabletopActionRouteParamsSchema = z
  .object({ actionId: tabletopRouteIdSchema })
  .strict();

export const tabletopCampaignRouteParamsSchema = z
  .object({ campaignId: tabletopRouteIdSchema })
  .strict();

export const tabletopSceneRouteParamsSchema = z.object({ sceneId: tabletopRouteIdSchema }).strict();

export const campaignsListQuerySchema = z
  .object({
    full: z.literal('true').optional(),
  })
  .strict();

export const codexGetQuerySchema = z
  .object({
    debug: z.literal('1').optional(),
    collection: z
      .string()
      .min(1)
      .refine(isCodexPayloadKey, { message: 'Unknown codex collection' })
      .optional(),
    includeUnlisted: z.literal('1').optional(),
  })
  .strict();

export const includeUnlistedQuerySchema = z
  .object({
    includeUnlisted: z.literal('1').optional(),
  })
  .strict();

export const imagesListQuerySchema = z
  .object({
    category: z.string().optional(),
    q: z.string().max(100, 'Search query is too long').optional(),
    cursor: z.string().max(64).optional(),
  })
  .strict();

export const libraryListQuerySchema = z
  .object({
    name: z.string().min(1).optional(),
  })
  .strict();

export const campaignCharacterViewQuerySchema = z
  .object({
    scope: z.literal('encounter').optional(),
  })
  .strict();

export const uuidQuerySchema = z
  .object({
    id: z.string().uuid(),
  })
  .strict();

const ADMIN_CHANGELOG_ENTITY_TYPES = [
  'codex_feats',
  'codex_skills',
  'codex_species',
  'codex_traits',
  'codex_parts',
  'codex_properties',
  'codex_equipment',
  'codex_archetypes',
  'codex_creature_feats',
  'core_rules',
] as const;

export const adminChangelogsQuerySchema = z
  .object({
    entityType: z.enum(ADMIN_CHANGELOG_ENTITY_TYPES).optional(),
    limit: z.string().regex(/^\d+$/, 'limit must be a positive integer').optional(),
  })
  .strict();

const ADMIN_USERS_MAX_LIMIT = 100;

export const adminUsersQuerySchema = z
  .object({
    limit: z.string().regex(/^\d+$/, 'limit must be a positive integer').optional(),
    offset: z.string().regex(/^\d+$/, 'offset must be a non-negative integer').optional(),
    q: z.string().max(200).optional(),
  })
  .strict();

export function parseAdminUsersPaging(query: z.infer<typeof adminUsersQuerySchema>): {
  limit: number;
  offset: number;
} {
  const parsedLimit = Number(query.limit ?? String(ADMIN_USERS_MAX_LIMIT));
  const limit = Math.max(1, Math.min(ADMIN_USERS_MAX_LIMIT, Math.floor(parsedLimit)));
  const parsedOffset = Number(query.offset ?? '0');
  const offset = Math.max(0, Math.floor(parsedOffset));
  return { limit, offset };
}

export const realmsImagePatchSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    categories: z.array(z.string()).optional(),
  })
  .strict()
  .refine((body) => body.name !== undefined || body.categories !== undefined, {
    message: 'name and/or categories required',
  });

export const officialLibraryTypeParamSchema = z
  .object({
    type: z.enum(['powers', 'techniques', 'empowered-techniques', 'items', 'creatures', 'species']),
  })
  .strict();

/** DELETE /api/official/[type]?id= — codex_species and columnar ids are not always UUIDs. */
export const officialItemIdQuerySchema = z
  .object({
    id: z.string().trim().min(1, 'Missing id'),
  })
  .strict();

export const userLibraryTypeParamSchema = z
  .object({
    type: z.enum(['powers', 'techniques', 'empowered-techniques', 'items', 'creatures', 'species']),
  })
  .strict();

export const userLibraryItemRouteParamsSchema = z
  .object({
    type: userLibraryTypeParamSchema.shape.type,
    id: z.string().trim().min(1, 'Invalid ID'),
  })
  .strict();

export const campaignCharacterRouteParamsSchema = z
  .object({
    id: z.string().trim().min(1),
    userId: z.string().trim().min(1),
    characterId: z.string().trim().min(1),
  })
  .strict();

export const inviteCodeRouteParamsSchema = z
  .object({
    code: z.string().min(1),
  })
  .strict();

// =============================================================================
// Official enhanced item schemas (admin)
// =============================================================================

export const officialEnhancedItemCreateSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().min(1).max(200),
    description: z.string().max(5000).optional(),
    baseItemSource: z.enum(['codex', 'public', 'custom']),
    baseItemId: z.string().optional(),
    baseItemName: z.string().min(1),
    baseItemDescription: z.string().optional(),
    powerSource: z.enum(['official', 'public', 'library']),
    powerId: z.string().min(1),
    powerName: z.string().min(1),
    powerEnergy: z.number().min(0),
    usesType: z.enum(['full', 'partial', 'permanent']),
    usesCount: z.number().int().min(0).optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    catalogListing: z.enum(['listed', 'unlisted']).optional(),
    rulesVersion: z.string().optional(),
    rules_version: z.string().optional(),
  })
  .strict();

export const officialEnhancedItemPatchSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(5000).nullable().optional(),
    baseItemSource: z.enum(['codex', 'public', 'custom']).optional(),
    baseItemId: z.string().nullable().optional(),
    baseItemName: z.string().min(1).optional(),
    baseItemDescription: z.string().nullable().optional(),
    powerSource: z.enum(['official', 'public', 'library']).optional(),
    powerId: z.string().min(1).optional(),
    powerName: z.string().min(1).optional(),
    powerEnergy: z.number().min(0).optional(),
    usesType: z.enum(['full', 'partial', 'permanent']).optional(),
    usesCount: z.number().int().min(0).nullable().optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    catalogListing: z.enum(['listed', 'unlisted']).optional(),
    rulesVersion: z.string().optional(),
    rules_version: z.string().optional(),
    expectedRevision: z.number().int().nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });
