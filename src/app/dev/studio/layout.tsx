import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isStyleguideServed } from '@/app/dev/styleguide/styleguide-gate';

export const metadata: Metadata = {
  title: 'Realms UI Studio',
  robots: { index: false, follow: false },
};

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  if (!isStyleguideServed()) notFound();
  return children;
}
