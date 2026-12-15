import { describe, expect, it, beforeEach } from 'vitest';
import { resetStudioInMemorySaves, studioHandleFetch } from './studio-fetch-core';
import { STUDIO_FAKE_404, STUDIO_FAKE_SAVED_ID, STUDIO_SKILLS_FIXTURE } from './studio.fixture';
import { STUDIO_CORE_RULES_EMPTY } from './studio.fixture';

describe('studioHandleFetch', () => {
  beforeEach(() => {
    resetStudioInMemorySaves();
  });

  it('returns skills fixture with Athletics id 1', async () => {
    const res = await studioHandleFetch('/api/codex?collection=skills');
    expect(res).not.toBeNull();
    const json = (await res!.json()) as { skills: typeof STUDIO_SKILLS_FIXTURE };
    expect(json.skills[0]?.id).toBe('1');
    expect(json.skills[0]?.name).toBe('Athletics');
  });

  it('probe returns STUDIO FAKE 404', async () => {
    const res = await studioHandleFetch('/api/studio-probe');
    expect(res?.status).toBe(404);
    const json = await res!.json();
    expect(json).toEqual(STUDIO_FAKE_404);
    expect(res?.headers.get('x-studio-fake')).toBe('1');
  });

  it('POST creatures returns studio-fake-1 and name GET finds it', async () => {
    const post = await studioHandleFetch('/api/user/library/creatures', {
      method: 'POST',
      body: JSON.stringify({ name: 'STUDIO SAMPLE' }),
    });
    const postJson = (await post!.json()) as { id: string };
    expect(postJson.id).toBe(STUDIO_FAKE_SAVED_ID);

    const get = await studioHandleFetch('/api/user/library/creatures?name=STUDIO%20SAMPLE');
    const list = (await get!.json()) as Array<{ id: string }>;
    expect(list[0]?.id).toBe(STUDIO_FAKE_SAVED_ID);
  });

  it('admin isAdmin is false', async () => {
    const res = await studioHandleFetch('/api/admin/check');
    const json = (await res!.json()) as { isAdmin: boolean };
    expect(json.isAdmin).toBe(false);
  });

  it('coreRules equals empty object', async () => {
    const res = await studioHandleFetch('/api/codex?collection=coreRules');
    const json = (await res!.json()) as { coreRules: Record<string, never> };
    expect(json.coreRules).toEqual(STUDIO_CORE_RULES_EMPTY);
  });
});
