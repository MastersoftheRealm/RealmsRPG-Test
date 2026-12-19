import { MemoryBackend } from '@/lib/guest-local/memory-backend';
import { revokeAllPortraitUrls } from '@/lib/guest-local/portrait-urls';

const TEST_BACKEND_KEY = '__REALMS_GUEST_LOCAL_BACKEND__';

type GuestLocalGlobal = typeof globalThis & {
  [TEST_BACKEND_KEY]?: MemoryBackend | null;
};

function installMemoryStorage(): void {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  const make = (store: Map<string, string>): Storage => ({
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => (store.has(key) ? store.get(key)! : null),
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: make(local),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: make(session),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: globalThis,
    configurable: true,
    writable: true,
  });
}

export function installGuestLocalMemoryBackend(): MemoryBackend {
  installMemoryStorage();
  const backend = new MemoryBackend();
  (globalThis as GuestLocalGlobal)[TEST_BACKEND_KEY] = backend;
  return backend;
}

export function uninstallGuestLocalMemoryBackend(): void {
  (globalThis as GuestLocalGlobal)[TEST_BACKEND_KEY] = null;
  revokeAllPortraitUrls();
}
