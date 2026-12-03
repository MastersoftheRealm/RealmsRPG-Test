/**
 * Single inventory-row stripper for sheet save (`cleanForSave`) and relational RPC lean paths.
 * Persisted row snapshots only — codex display fields come from enrich-items on load.
 */

export function leanInventoryRowForCharacterSave(item: unknown): Record<string, unknown> | null {
  if (typeof item === 'string') return { name: item };
  if (!item || typeof item !== 'object') return null;
  const i = item as Record<string, unknown>;
  const idStr = i.id != null ? String(i.id) : '';
  const clean: Record<string, unknown> = {};
  if (i.id) clean.id = i.id;
  if (typeof i.inventoryRowId === 'string' && i.inventoryRowId.trim()) {
    clean.inventoryRowId = i.inventoryRowId.trim();
    if (typeof i.type === 'string') clean.type = i.type;
  }
  if (i.name) clean.name = i.name;
  if (i.equipped) clean.equipped = true;
  if (i.quantity === 0 || (i.quantity && i.quantity !== 1)) clean.quantity = i.quantity;
  if (idStr.startsWith('custom-')) {
    if (i.type) clean.type = i.type;
    if (typeof i.description === 'string' && i.description.trim()) {
      clean.description = i.description.trim();
    }
  }
  if (typeof i.cost === 'number' && Number.isFinite(i.cost)) {
    clean.cost = i.cost;
  }
  return Object.keys(clean).length > 0 ? clean : null;
}
