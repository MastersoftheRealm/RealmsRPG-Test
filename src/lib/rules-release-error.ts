/** Functional admin wording for RM-09 release workspace and single-writer lock. */

const RULES_RELEASE_REQUIRED_MESSAGE =
  'Rule content can only change through a draft release. Save the edit to the open draft, then submit, approve, and release it.';

const RULES_PUBLISH_GUARD_LOCKED_MESSAGE =
  'Number or rules changes are locked until players can accept or defer rules updates. Text and typo fixes can still be released.';

const RULES_RELEASE_CONFLICT_MESSAGE =
  'This entity changed since you opened it. Reload the page and reapply your edit.';

const RULES_RELEASE_GENERIC_STATE_MESSAGE =
  'This release action is not allowed in the current state.';

type RpcError = { code?: string | undefined; message?: string | undefined } | null | undefined;

function errorText(error: RpcError): string {
  return typeof error?.message === 'string' ? error.message : '';
}

function isRulesReleaseRequiredError(error: RpcError): boolean {
  const message = errorText(error);
  return (
    message.startsWith('RULES_RELEASE_REQUIRED:') || message.includes('RULES_RELEASE_REQUIRED:')
  );
}

function isRulesPublishGuardSqlError(error: RpcError): boolean {
  const message = errorText(error);
  return (
    error?.code === 'PGR01' &&
    (message.startsWith('RULES_PUBLISH_GUARD:') || message.includes('RULES_PUBLISH_GUARD:'))
  );
}

function isRulesReleaseStateError(error: RpcError): boolean {
  const message = errorText(error);
  return (
    error?.code === 'PGR02' ||
    message.startsWith('RULES_RELEASE_STATE:') ||
    message.includes('RULES_RELEASE_STATE:')
  );
}

export function mapRulesReleaseError(error: RpcError, fallback: string): string {
  const message = errorText(error);
  if (isRulesReleaseRequiredError(error)) return RULES_RELEASE_REQUIRED_MESSAGE;
  if (isRulesPublishGuardSqlError(error) || message.includes('numeric release blocked')) {
    return RULES_PUBLISH_GUARD_LOCKED_MESSAGE;
  }
  if (message.includes('draft row changed')) return RULES_RELEASE_CONFLICT_MESSAGE;
  if (message.includes('cannot withdraw baseline soc-v1')) {
    return 'The baseline rules version soc-v1 cannot be withdrawn.';
  }
  if (message.includes('stale parent')) {
    return 'This draft was based on an older released version. Return it to preparing and save again.';
  }
  if (message.includes('stale base')) {
    return 'Live rules changed after this draft was prepared. Return it to preparing and save again.';
  }
  if (message.includes('an open draft already exists')) {
    return 'An open draft already exists. Finish or discard it before starting another.';
  }
  if (message.includes('no open draft')) {
    return 'Start a draft in Admin > Releases before saving rule content.';
  }
  if (message.includes('publish requires an approved draft')) {
    return 'Release requires an approved draft.';
  }
  if (message.includes('withdraw requires the latest released version')) {
    return 'Only the latest released version can be withdrawn.';
  }
  if (isRulesReleaseStateError(error)) {
    const stripped = message.replace(/^.*RULES_RELEASE_STATE:\s*/, '').trim();
    return stripped || RULES_RELEASE_GENERIC_STATE_MESSAGE;
  }
  return fallback;
}
