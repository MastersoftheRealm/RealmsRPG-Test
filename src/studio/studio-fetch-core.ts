import {
  STUDIO_CORE_RULES_EMPTY,
  STUDIO_EMPTY_COLLECTIONS,
  STUDIO_FAKE_404,
  STUDIO_FAKE_SAVED_ID,
  STUDIO_LIBRARY_TAB_COUNTS,
  STUDIO_SKILLS_FIXTURE,
} from './studio.fixture';
import type { LibraryCreature } from '@/types/library';

type JsonBody = Record<string, unknown> | unknown[] | null;

const STUDIO_FAKE_HEADER = 'x-studio-fake';

let inMemoryCreatures: LibraryCreature[] = [];
let saveCounter = 0;

export function resetStudioInMemorySaves(): void {
  inMemoryCreatures = [];
  saveCounter = 0;
}

function jsonResponse(body: JsonBody, status = 200, fake = true): Response {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (fake) headers[STUDIO_FAKE_HEADER] = '1';
  return new Response(JSON.stringify(body), { status, headers });
}

function parseUrl(raw: string): URL {
  try {
    return new URL(raw);
  } catch {
    return new URL(raw, 'http://localhost');
  }
}

function codexCollectionFromSearch(search: string): string | null {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  return params.get('collection');
}

function handleCodex(pathname: string, search: string): Response | null {
  if (pathname !== '/api/codex') return null;
  const collection = codexCollectionFromSearch(search);
  if (!collection) {
    return jsonResponse({
      coreRules: STUDIO_CORE_RULES_EMPTY,
      ...STUDIO_EMPTY_COLLECTIONS,
      skills: STUDIO_SKILLS_FIXTURE,
    });
  }
  switch (collection) {
    case 'coreRules':
      return jsonResponse({ coreRules: STUDIO_CORE_RULES_EMPTY });
    case 'skills':
      return jsonResponse({ skills: STUDIO_SKILLS_FIXTURE });
    case 'creatureFeats':
      return jsonResponse({ creatureFeats: STUDIO_EMPTY_COLLECTIONS.creatureFeats });
    case 'feats':
      return jsonResponse({ feats: STUDIO_EMPTY_COLLECTIONS.feats });
    case 'traits':
      return jsonResponse({ traits: STUDIO_EMPTY_COLLECTIONS.traits });
    case 'parts':
      return jsonResponse({ parts: STUDIO_EMPTY_COLLECTIONS.parts });
    case 'itemProperties':
      return jsonResponse({ itemProperties: STUDIO_EMPTY_COLLECTIONS.itemProperties });
    case 'equipment':
      return jsonResponse({ equipment: STUDIO_EMPTY_COLLECTIONS.equipment });
    case 'archetypes':
      return jsonResponse({ archetypes: STUDIO_EMPTY_COLLECTIONS.archetypes });
    case 'species':
      return jsonResponse({ species: STUDIO_EMPTY_COLLECTIONS.species });
    default:
      return jsonResponse({ [collection]: [] });
  }
}

function handleUserLibraryCreatures(
  pathname: string,
  search: string,
  method: string,
  bodyText: string | undefined,
): Response | null {
  const creaturesPath = '/api/user/library/creatures';
  if (!pathname.startsWith(creaturesPath)) return null;

  if (method === 'GET') {
    const params = new URLSearchParams(search.startsWith('?') ? search : search);
    const name = params.get('name')?.trim().toLowerCase();
    if (name) {
      const matches = inMemoryCreatures
        .filter((c) => c.name.trim().toLowerCase() === name)
        .map((c) => ({ id: c.id, name: c.name }));
      return jsonResponse(matches);
    }
    return jsonResponse(inMemoryCreatures);
  }

  if (method === 'POST' && pathname === creaturesPath) {
    saveCounter += 1;
    const id = saveCounter === 1 ? STUDIO_FAKE_SAVED_ID : `studio-fake-${saveCounter}`;
    let payload: Record<string, unknown> = {};
    try {
      payload = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
    } catch {
      payload = {};
    }
    const creature: LibraryCreature = {
      id,
      docId: id,
      name: String(payload.name ?? 'STUDIO SAVE'),
      level: typeof payload.level === 'number' ? payload.level : 1,
    };
    inMemoryCreatures = [...inMemoryCreatures, creature];
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('studio-fake-save'));
    }
    return jsonResponse({ id });
  }

  return null;
}

function handleUserLibrary(
  pathname: string,
  search: string,
  method: string,
  bodyText?: string,
): Response | null {
  if (!pathname.startsWith('/api/user/library')) return null;

  if (pathname === '/api/user/library/counts') {
    return jsonResponse(STUDIO_LIBRARY_TAB_COUNTS);
  }

  if (
    pathname === '/api/user/library/creatures' ||
    pathname.startsWith('/api/user/library/creatures/')
  ) {
    const creatures = handleUserLibraryCreatures(pathname, search, method, bodyText);
    if (creatures) return creatures;
  }

  const typeMatch = pathname.match(/^\/api\/user\/library\/([^/]+)$/);
  if (typeMatch && method === 'GET') {
    return jsonResponse([]);
  }

  return jsonResponse([]);
}

function handleOfficialLibrary(pathname: string, method: string): Response | null {
  if (!pathname.startsWith('/api/official/')) return null;
  if (pathname === '/api/official/counts' && method === 'GET') {
    return jsonResponse(STUDIO_LIBRARY_TAB_COUNTS);
  }
  if (method === 'GET') {
    return jsonResponse([]);
  }
  return jsonResponse(STUDIO_FAKE_404, 404);
}

/** Same-origin fetch shim for studio routes. Listed paths return fixtures; others 404. */
export async function studioHandleFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response | null> {
  const raw =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input instanceof Request
          ? input.url
          : String(input);
  const url = parseUrl(raw);
  const pathname = url.pathname;
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();

  let bodyText: string | undefined;
  if (init?.body && typeof init.body === 'string') {
    bodyText = init.body;
  } else if (input instanceof Request && method !== 'GET') {
    try {
      bodyText = await input.clone().text();
    } catch {
      bodyText = undefined;
    }
  }

  if (pathname === '/api/admin/check') {
    return jsonResponse({ isAdmin: false });
  }

  const codex = handleCodex(pathname, url.search);
  if (codex) return codex;

  const user = handleUserLibrary(pathname, url.search, method, bodyText);
  if (user) return user;

  const official = handleOfficialLibrary(pathname, method);
  if (official) return official;

  if (pathname.startsWith('/api/')) {
    return jsonResponse(STUDIO_FAKE_404, 404);
  }

  return null;
}
