import { studioHandleFetch } from './studio-fetch-core';

export { resetStudioInMemorySaves } from './studio-fetch-core';

export function installStudioFetch(): () => void {
  if (typeof window === 'undefined') return () => {};
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const fake = await studioHandleFetch(input, init);
    if (fake) return fake;
    return original(input, init);
  };
  return () => {
    window.fetch = original;
  };
}
