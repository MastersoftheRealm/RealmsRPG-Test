/**
 * SocialButton Component
 * =======================
 * Buttons for social authentication
 */

import { cn } from '@/lib/utils';
import Image from 'next/image';

interface SocialButtonProps {
  provider: 'google';
  onClick: () => void;
  disabled?: boolean | undefined;
  className?: string | undefined;
}

const providerConfig = {
  google: {
    label: 'Continue with Google',
    icon: '/images/Google.png',
    bg: 'bg-white hover:bg-gray-100',
    text: 'text-gray-800',
  },
};

export function SocialButton({ provider, onClick, disabled, className }: SocialButtonProps) {
  const config = providerConfig[provider];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex w-full items-center justify-center gap-3 rounded-lg px-4 py-3',
        'duration-base font-medium transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        config.bg,
        config.text,
        className,
      )}
    >
      <Image src={config.icon} alt={provider} width={20} height={20} className="h-5 w-5" />
      <span>{config.label}</span>
    </button>
  );
}
