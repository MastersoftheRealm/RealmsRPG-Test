/**
 * Creature points for taking a player feat.
 * Character feats cost half the feat level; archetype feats cost the full level.
 */

export function creaturePointsForPlayerFeat(feat: {
  char_feat?: boolean | undefined;
  feat_lvl?: number | undefined;
}): number {
  const lvl = feat.feat_lvl != null && feat.feat_lvl > 0 ? feat.feat_lvl : 1;
  return feat.char_feat ? 0.5 * lvl : 1 * lvl;
}
