import type { UserTechnique, LibraryTechnique } from '@/types/library';

export function normalizePublicTechnique(t: LibraryTechnique): UserTechnique {
  return {
    ...t,
    docId: t.docId || t.id,
    isReaction: t.isReaction ?? false,
  };
}
