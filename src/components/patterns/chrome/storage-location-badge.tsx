'use client';

import { Cloud, HardDrive } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

export type StorageLocation = 'device' | 'account';

export interface StorageLocationBadgeProps {
  location: StorageLocation;
  className?: string | undefined;
}

/** Save-destination label for encounter headers and other chrome (RM-03). */
export function StorageLocationBadge({ location, className }: StorageLocationBadgeProps) {
  const isDevice = location === 'device';
  const Icon = isDevice ? HardDrive : Cloud;
  const label = isDevice ? 'Saved locally' : 'Saved to cloud';

  return (
    <span className={cn('flex items-center gap-1 text-success-fg', className)}>
      <Icon className="h-3 w-3" aria-hidden />
      {label}
    </span>
  );
}
