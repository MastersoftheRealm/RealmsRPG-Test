/**
 * Help Page
 * =========
 * Basic links only: Contact email, Discord, Rules, Resources.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer, PageHeader, Card } from '@/components/ui';
import { DISCORD_URL, SITE_CONTACT_EMAIL } from '@/lib/constants/site-copy';

export const metadata: Metadata = {
  title: 'Help',
  alternates: { canonical: '/help' },
};

const linkClass =
  'font-medium text-primary-link-fg underline-offset-4 hover:text-primary-fg-hover hover:underline';

export default function HelpPage() {
  return (
    <PageContainer size="prose">
      <PageHeader title="Help" />
      <Card className="p-6">
        <ul className="space-y-4">
          <li>
            <h2 className="mb-1 text-lg font-semibold text-text-primary">Contact</h2>
            <a href={`mailto:${SITE_CONTACT_EMAIL}`} className={linkClass}>
              {SITE_CONTACT_EMAIL}
            </a>
          </li>
          <li>
            <h2 className="mb-1 text-lg font-semibold text-text-primary">Discord</h2>
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
              Discord
            </a>
          </li>
          <li>
            <h2 className="mb-1 text-lg font-semibold text-text-primary">Rules</h2>
            <Link href="/rules" className={linkClass}>
              Core Rulebook
            </Link>
          </li>
          <li>
            <h2 className="mb-1 text-lg font-semibold text-text-primary">Resources</h2>
            <Link href="/resources" className={linkClass}>
              Resources
            </Link>
          </li>
        </ul>
      </Card>
    </PageContainer>
  );
}
