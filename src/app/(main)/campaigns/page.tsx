/**
 * Campaigns Page
 * ==============
 * Create, join, and manage campaigns. Campaigns are collections of characters
 * from multiple users, run by a Realm Master.
 * Guests see a soft gate; sign in to create or join campaigns.
 */

'use client';

import { useState, Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Users, PlusCircle, LogIn, Crown, UserPlus, ChevronRight, Check, Copy } from 'lucide-react';
import {
  PageContainer,
  PageHeader,
  TabNavigation,
  TabContentPanel,
  useTabGroup,
  Button,
  Input,
  Textarea,
  EmptyState,
  LoadingState,
  Alert,
  useToast,
} from '@/components/ui';
import { InfoTippy } from '@/components/patterns';
import { campaignsHelp } from '@/lib/tooltips/tooltip-text';
import { cn } from '@/lib/utils';
import { isGuestCharacterId } from '@/lib/guest-character-storage';
import { PortraitThumb } from '@/components/character/portrait-thumb';
import { useCampaigns, useCharacters, useInvalidateCampaigns, useAuth, useIsClient } from '@/hooks';
import { createCampaignAction, joinCampaignAction } from './actions';
import {
  buildCampaignInviteJoinPath,
  buildCampaignInviteJoinUrl,
  isValidInviteCodeFormat,
  sanitizeInviteCodeField,
} from '@/lib/campaign-invite';
import type { CampaignSummary } from '@/types/campaign';
import { buildProtectedRouteLoginUrl } from '@/lib/auth/sign-in-guard';

type TabId = 'my-campaigns' | 'create' | 'join';

function CampaignsGuestSignInLink() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const href = buildProtectedRouteLoginUrl(pathname, searchParams.toString());

  return (
    <Link href={href}>
      <Button variant="primary" size="lg">
        <LogIn className="h-4 w-4" aria-hidden />
        Sign in
      </Button>
    </Link>
  );
}

const TABS = [
  {
    id: 'my-campaigns' as TabId,
    label: 'My Campaigns',
    labelMobile: 'My',
    icon: <Users className="h-4 w-4" />,
  },
  {
    id: 'create' as TabId,
    label: 'Create Campaign',
    labelMobile: 'Create',
    icon: <PlusCircle className="h-4 w-4" />,
  },
  {
    id: 'join' as TabId,
    label: 'Join Campaign',
    labelMobile: 'Join',
    icon: <LogIn className="h-4 w-4" />,
  },
];

export default function CampaignsPage() {
  const { user, loading: authLoading } = useAuth();
  if (authLoading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <LoadingState message="Loading..." />
      </div>
    );
  }
  if (!user) {
    return (
      <PageContainer size="xl">
        <PageHeader
          title="Campaigns"
          description="Create campaigns, invite players, and manage your Realm Master sessions."
        />
        <div className="mx-auto max-w-lg rounded-xl border border-border-light bg-surface-alt p-8 text-center md:p-12">
          <Users className="mx-auto mb-4 h-14 w-14 text-text-muted" aria-hidden />
          <h2 className="mb-2 text-xl font-bold text-text-primary">
            Sign in to create or join campaigns
          </h2>
          <p className="mb-6 text-text-secondary">
            Campaigns let you run games as a Realm Master or join with your characters. Sign in to
            get started.
          </p>
          <Suspense
            fallback={
              <Link href="/login?returnTo=%2Fcampaigns">
                <Button variant="primary" size="lg">
                  <LogIn className="h-4 w-4" aria-hidden />
                  Sign in
                </Button>
              </Link>
            }
          >
            <CampaignsGuestSignInLink />
          </Suspense>
        </div>
      </PageContainer>
    );
  }
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[400px] items-center justify-center">
          <LoadingState message="Loading..." />
        </div>
      }
    >
      <CampaignsContent />
    </Suspense>
  );
}

function CampaignsContent() {
  const { tabGroupId, sharedPanelId } = useTabGroup();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<TabId>('my-campaigns');

  const tabParam = searchParams.get('tab');
  const urlTab: TabId | null = tabParam === 'create' || tabParam === 'join' ? tabParam : null;
  if (urlTab && activeTab !== urlTab) {
    setActiveTab(urlTab);
  }

  const {
    data: campaigns = [],
    isLoading: campaignsLoading,
    error: campaignsError,
    refetch: refetchCampaigns,
  } = useCampaigns();
  const { data: characters = [], isLoading: charactersLoading } = useCharacters();
  const invalidateCampaigns = useInvalidateCampaigns();

  return (
    <PageContainer size="xl">
      <PageHeader
        title="Campaigns"
        description="Create campaigns, invite players, and manage your Realm Master sessions."
        actions={
          <InfoTippy content={campaignsHelp} label="Campaign workflow help" placement="left" />
        }
      />

      <div className="min-w-0">
        <TabNavigation
          tabs={TABS.map((t) => ({
            ...t,
            count: t.id === 'my-campaigns' ? campaigns.length : undefined,
          }))}
          activeTab={activeTab}
          onTabChange={(id) => setActiveTab(id as TabId)}
          tabGroupId={tabGroupId}
          sharedTabPanelId={sharedPanelId}
        />
      </div>

      <TabContentPanel
        tabGroupId={tabGroupId}
        id={sharedPanelId}
        activeTab={activeTab}
        className="mt-6 min-w-0"
      >
        {activeTab === 'my-campaigns' && (
          <MyCampaignsTab
            campaigns={campaigns}
            isLoading={campaignsLoading}
            error={campaignsError}
            onRetry={refetchCampaigns}
            onSwitchToCreate={() => setActiveTab('create')}
            onSwitchToJoin={() => setActiveTab('join')}
          />
        )}
        {activeTab === 'create' && (
          <CreateCampaignTab
            onSuccess={() => {
              invalidateCampaigns();
              setActiveTab('my-campaigns');
            }}
          />
        )}
        {activeTab === 'join' && (
          <JoinCampaignTab
            characters={characters.filter((c) => !isGuestCharacterId(c.id))}
            isLoading={charactersLoading}
            onSuccess={() => {
              invalidateCampaigns();
              setActiveTab('my-campaigns');
              router.push('/campaigns');
            }}
          />
        )}
      </TabContentPanel>
    </PageContainer>
  );
}

function MyCampaignsTab({
  campaigns,
  isLoading,
  error,
  onRetry,
  onSwitchToCreate,
  onSwitchToJoin,
}: {
  campaigns: CampaignSummary[];
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  onSwitchToCreate: () => void;
  onSwitchToJoin: () => void;
}) {
  if (isLoading) {
    return (
      <div className="py-12">
        <LoadingState message="Loading campaigns..." />
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="danger" title="Error loading campaigns">
        <p className="mb-4">{error.message}</p>
        <Button variant="outline" size="sm" onClick={() => onRetry()}>
          Try again
        </Button>
      </Alert>
    );
  }

  if (campaigns.length === 0) {
    return (
      <EmptyState
        icon={<Users className="h-10 w-10" />}
        title="No campaigns yet"
        description="Create a campaign to start your adventure as a Realm Master, or join one with an invite code."
        action={{
          label: 'Create Campaign',
          onClick: onSwitchToCreate,
        }}
        secondaryAction={{
          label: 'Join Campaign',
          onClick: onSwitchToJoin,
        }}
      />
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {campaigns.map((campaign) => (
        <Link
          key={campaign.id}
          href={`/campaigns/${campaign.id}`}
          className="block rounded-xl border border-border-light bg-surface p-5 shadow-sm transition-all hover:border-primary-outline-border hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-bold text-text-primary">{campaign.name}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-text-secondary">
                {campaign.description || 'No description'}
              </p>
              <div className="mt-3 flex items-center gap-2 text-sm text-text-muted">
                {campaign.isOwner ? (
                  <span className="inline-flex items-center gap-1">
                    <Crown className="h-4 w-4 text-accent-500" />
                    Realm Master
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <UserPlus className="h-4 w-4" />
                    {campaign.ownerUsername || 'Realm Master'}
                  </span>
                )}
                <span>•</span>
                <span>
                  {campaign.characterCount} character{campaign.characterCount !== 1 ? 's' : ''}
                </span>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 flex-shrink-0 text-text-muted" />
          </div>
        </Link>
      ))}
    </div>
  );
}

function CreateCampaignTab({ onSuccess }: { onSuccess: () => void }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdInviteCode, setCreatedInviteCode] = useState<string | null>(null);
  const [createdCampaignId, setCreatedCampaignId] = useState<string | null>(null);
  const isClient = useIsClient();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await createCampaignAction({
        name: name.trim(),
        description: description.trim(),
      });
      if (result.success && result.inviteCode) {
        setCreatedInviteCode(result.inviteCode);
        if (result.campaignId) setCreatedCampaignId(result.campaignId);
      } else {
        setError(result.error || 'Failed to create campaign');
      }
    } catch {
      setError('Failed to create campaign');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewCampaign = () => {
    if (createdCampaignId) {
      router.push(`/campaigns/${createdCampaignId}`);
    } else {
      onSuccess();
    }
  };

  if (createdInviteCode) {
    const inviteLink = isClient
      ? buildCampaignInviteJoinUrl(window.location.origin, createdInviteCode)
      : '';
    const copyCode = () => {
      void navigator.clipboard.writeText(createdInviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    };
    const copyLink = () => {
      if (!inviteLink) return;
      void navigator.clipboard.writeText(inviteLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    };
    return (
      <div className="max-w-lg rounded-xl border border-success-200 bg-success-50 p-6">
        <h2 className="text-lg font-bold text-success-fg">Campaign created!</h2>
        <p className="mt-2 text-success-fg">
          Share this invite code with players so they can join:
        </p>
        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-success-200 bg-surface p-4 sm:flex-row sm:items-center">
          <code className="font-mono text-2xl font-bold tracking-widest text-primary-subtle-fg">
            {createdInviteCode}
          </code>
          <Button variant="secondary" size="sm" onClick={copyCode}>
            {copiedCode ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copiedCode ? 'Copied!' : 'Copy'}
          </Button>
          <span className="sr-only" aria-live="polite">
            {copiedCode ? 'Copied!' : ''}
          </span>
        </div>
        {inviteLink ? (
          <div className="mt-3 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 truncate rounded-lg border border-success-200 bg-surface px-4 py-2 font-mono text-sm text-primary-subtle-fg">
              {inviteLink}
            </code>
            <Button variant="secondary" size="sm" onClick={copyLink}>
              {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedLink ? 'Copied!' : 'Copy'}
            </Button>
            <span className="sr-only" aria-live="polite">
              {copiedLink ? 'Copied!' : ''}
            </span>
          </div>
        ) : null}
        <Button className="mt-4" onClick={handleViewCampaign}>
          View Campaign
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-text-secondary">Campaign Name</label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. The Metal Heart"
          required
          minLength={2}
          maxLength={100}
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-text-secondary">
          Description (optional)
        </label>
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Brief description of your campaign..."
          rows={4}
          maxLength={500}
          className="resize-none"
        />
      </div>
      {error && <Alert variant="danger">{error}</Alert>}
      <Button type="submit" disabled={submitting || !name.trim()} isLoading={submitting}>
        Create Campaign
      </Button>
    </form>
  );
}

function JoinCampaignTab({
  characters,
  isLoading,
  onSuccess,
}: {
  characters: Array<{
    id: string;
    name: string;
    level: number;
    portrait?: string | undefined;
    archetypeName?: string | undefined;
    ancestryName?: string | undefined;
    visibility?: string | undefined;
  }>;
  isLoading: boolean;
  onSuccess: () => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const [inviteCode, setInviteCode] = useState(() =>
    sanitizeInviteCodeField(searchParams.get('code') ?? ''),
  );
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCharacter = characters.find((c) => c.id === selectedCharacterId);

  const performJoin = async () => {
    if (!selectedCharacter) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await joinCampaignAction({
        inviteCode: inviteCode.trim(),
        characterId: selectedCharacter.id,
      });
      if (result.success) {
        if (result.visibilityUpdated) {
          showToast(
            'Joined! Character visibility was set to Campaign so the Realm Master and players can view your sheet.',
            'success',
          );
        } else {
          showToast('Joined the campaign!', 'success');
        }
        onSuccess();
      } else {
        setError(result.error || 'Failed to join campaign');
      }
    } catch {
      setError('Failed to join campaign');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedCharacter) {
      setError('Please select a character');
      return;
    }
    await performJoin();
  };

  if (isLoading) {
    return (
      <div className="py-12">
        <LoadingState message="Loading characters..." />
      </div>
    );
  }

  if (characters.length === 0) {
    return (
      <EmptyState
        icon={<UserPlus className="h-10 w-10" />}
        title="No characters to join with"
        description="Create a character first, then you can join a campaign with them."
        action={{
          label: 'Create Character',
          onClick: () => {
            const returnTo = inviteCode
              ? buildCampaignInviteJoinPath(inviteCode)
              : '/campaigns?tab=join';
            router.push('/characters/new?returnTo=' + encodeURIComponent(returnTo));
          },
        }}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-xl space-y-6">
      <div>
        <div className="mb-1 flex items-center gap-1">
          <label className="block text-sm font-medium text-text-secondary">Invite Code</label>
        </div>
        <Input
          value={inviteCode}
          onChange={(e) => {
            setInviteCode(sanitizeInviteCodeField(e.target.value));
          }}
          placeholder="Enter 8-character code"
          required
          maxLength={10}
          className="font-mono tracking-widest uppercase"
          aria-describedby="invite-code-hint"
        />
        <p id="invite-code-hint" className="mt-1 text-xs text-text-muted">
          Letters A–Z (not I or O) and numbers 2–9. Spaces or dashes are removed automatically.
        </p>
      </div>
      <div>
        <label className="mb-2 block text-sm font-medium text-text-secondary">
          Character to Join With
        </label>
        <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-border-light p-2">
          {characters.map((c) => (
            <label
              key={c.id}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors',
                selectedCharacterId === c.id
                  ? 'border-primary-outline-border bg-primary-subtle-bg'
                  : 'border-transparent hover:bg-surface-alt',
              )}
            >
              <input
                type="radio"
                name="character"
                value={c.id}
                checked={selectedCharacterId === c.id}
                onChange={() => setSelectedCharacterId(c.id)}
                className="sr-only"
              />
              <PortraitThumb portrait={c.portrait} className="h-12 w-12 flex-shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <span className="font-medium text-text-primary">{c.name}</span>
                <span className="block text-sm text-text-muted">
                  Level {c.level}
                  {c.archetypeName && ` • ${c.archetypeName}`}
                  {c.ancestryName && ` • ${c.ancestryName}`}
                </span>
              </div>
            </label>
          ))}
        </div>
      </div>
      {error && <Alert variant="danger">{error}</Alert>}
      <Button
        type="submit"
        disabled={submitting || !isValidInviteCodeFormat(inviteCode) || !selectedCharacterId}
        isLoading={submitting}
      >
        Join Campaign
      </Button>
    </form>
  );
}
