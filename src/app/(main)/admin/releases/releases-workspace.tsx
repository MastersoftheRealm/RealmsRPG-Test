'use client';

import { useCallback, useEffect, useState } from 'react';
import { PageContainer, PageHeader, Button, Alert, LoadingState } from '@/components/ui';
import type {
  RulesReleaseChange,
  RulesReleaseEvent,
  RulesReleaseWorkspace,
} from '@/lib/rules-release';
import {
  createRulesRelease,
  dropRulesReleaseChange,
  loadRulesReleaseWorkspace,
  publishRulesRelease,
  transitionRulesRelease,
  withdrawRulesRelease,
  type ReleasesActionResult,
} from './actions';

function statusLabel(release: Record<string, unknown>): string {
  const status = String(release.status ?? '');
  const review = String(release.review_state ?? '');
  if (status === 'draft' && release.discarded_at) return 'discarded';
  if (status === 'draft') return review || 'preparing';
  return status;
}

export function ReleasesWorkspace() {
  const [workspace, setWorkspace] = useState<RulesReleaseWorkspace | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const applyResult = useCallback((result: ReleasesActionResult) => {
    if (!result.success) {
      setError(result.error ?? 'Request failed');
      return;
    }
    setError(null);
    if (result.workspace) {
      setWorkspace(result.workspace);
      setSelected(result.workspace.selected_version);
    }
  }, []);

  const reload = useCallback(
    async (version?: string | null) => {
      setLoading(true);
      const result = await loadRulesReleaseWorkspace(version);
      applyResult(result);
      setLoading(false);
    },
    [applyResult],
  );

  useEffect(() => {
    let cancelled = false;
    void loadRulesReleaseWorkspace(null).then((result) => {
      if (cancelled) return;
      applyResult(result);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [applyResult]);

  const selectedRelease = workspace?.releases.find((row) => row.version === selected) ?? null;
  const reviewState = String(selectedRelease?.review_state ?? '');
  const status = String(selectedRelease?.status ?? '');
  const discarded = Boolean(selectedRelease?.discarded_at);
  const isOpenDraft = status === 'draft' && !discarded;
  const canEdit = isOpenDraft && (reviewState === 'preparing' || reviewState === 'rejected');

  async function run(action: () => Promise<ReleasesActionResult>) {
    setBusy(true);
    applyResult(await action());
    setBusy(false);
  }

  return (
    <PageContainer size="xl">
      <PageHeader
        title="Releases"
        description="Prepare rule-table changes on a draft, then submit, approve, and release them."
      />

      {error ? <Alert variant="danger">{error}</Alert> : null}

      <div className="mb-6 flex flex-wrap gap-3">
        <Button
          type="button"
          disabled={busy || Boolean(workspace?.open_draft_version)}
          onClick={() => run(() => createRulesRelease())}
        >
          Start draft
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => reload(selected)}>
          Reload
        </Button>
      </div>

      {loading && !workspace ? <LoadingState message="Loading releases…" /> : null}

      {workspace ? (
        <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
          <section className="rounded-lg border border-border bg-surface p-4">
            <h2 className="mb-3 text-sm font-semibold text-text-primary">Versions</h2>
            <p className="mb-3 text-sm text-text-secondary">Active: {workspace.active_version}</p>
            <ul className="space-y-2">
              {workspace.releases.map((release) => (
                <li key={release.version}>
                  <button
                    type="button"
                    className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                      selected === release.version
                        ? 'border-primary-outline-border bg-primary-subtle-bg'
                        : 'border-border'
                    }`}
                    onClick={() => {
                      setSelected(release.version);
                      void reload(release.version);
                    }}
                  >
                    <div className="font-medium text-text-primary">{release.version}</div>
                    <div className="text-text-secondary">
                      {statusLabel(release)} · {Number(release.change_count ?? 0)} changes
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <div className="space-y-6">
            <section className="rounded-lg border border-border bg-surface p-4">
              <h2 className="mb-3 text-sm font-semibold text-text-primary">
                {selected ?? 'No release selected'}
              </h2>
              {selectedRelease ? (
                <p className="mb-4 text-sm text-text-secondary">
                  Status {statusLabel(selectedRelease)}. Parent{' '}
                  {String(selectedRelease.parent_version ?? 'none')}.
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={busy || !isOpenDraft || reviewState !== 'preparing'}
                  onClick={() =>
                    selected &&
                    run(() => transitionRulesRelease({ version: selected, action: 'submit' }))
                  }
                >
                  Submit
                </Button>
                <Button
                  type="button"
                  disabled={busy || !isOpenDraft || reviewState !== 'submitted'}
                  onClick={() =>
                    selected &&
                    run(() => transitionRulesRelease({ version: selected, action: 'approve' }))
                  }
                >
                  Approve
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || !isOpenDraft || reviewState !== 'submitted'}
                  onClick={() =>
                    selected &&
                    run(() => transitionRulesRelease({ version: selected, action: 'reject' }))
                  }
                >
                  Reject
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || !isOpenDraft || reviewState === 'preparing'}
                  onClick={() =>
                    selected &&
                    run(() => transitionRulesRelease({ version: selected, action: 'return' }))
                  }
                >
                  Return to preparing
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || !isOpenDraft || reviewState !== 'preparing'}
                  onClick={() =>
                    selected &&
                    run(() => transitionRulesRelease({ version: selected, action: 'discard' }))
                  }
                >
                  Discard
                </Button>
                <Button
                  type="button"
                  disabled={busy || !isOpenDraft || reviewState !== 'approved'}
                  onClick={() => selected && run(() => publishRulesRelease(selected))}
                >
                  Release
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={
                    busy ||
                    status !== 'released' ||
                    selected !== workspace.active_version ||
                    selected === 'soc-v1'
                  }
                  onClick={() => selected && run(() => withdrawRulesRelease(selected))}
                >
                  Withdraw
                </Button>
              </div>
            </section>

            <section className="rounded-lg border border-border bg-surface p-4">
              <h2 className="mb-3 text-sm font-semibold text-text-primary">Staged changes</h2>
              {workspace.changes.length === 0 ? (
                <p className="text-sm text-text-secondary">No staged changes.</p>
              ) : (
                <ul className="space-y-2">
                  {workspace.changes.map((change: RulesReleaseChange) => (
                    <li
                      key={`${change.table_name}:${change.row_key}`}
                      className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm"
                    >
                      <span>
                        {change.op} {change.table_name} {change.row_key} · rev {change.revision}
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy || !canEdit}
                        onClick={() =>
                          selected &&
                          run(() =>
                            dropRulesReleaseChange({
                              version: selected,
                              table: change.table_name,
                              rowKey: change.row_key,
                              expectedRevision: change.revision,
                            }),
                          )
                        }
                      >
                        Drop
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-border bg-surface p-4">
              <h2 className="mb-3 text-sm font-semibold text-text-primary">Audit trail</h2>
              {workspace.events.length === 0 ? (
                <p className="text-sm text-text-secondary">No events.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {workspace.events.map((event: RulesReleaseEvent) => (
                    <li key={event.id} className="rounded-md border border-border px-3 py-2">
                      {event.event} · {event.at}
                      {event.actor ? ` · ${event.actor}` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </PageContainer>
  );
}
