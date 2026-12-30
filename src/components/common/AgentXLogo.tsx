import React from 'react';

interface AgentXLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 28, text: 'text-base' },
  md: { box: 36, text: 'text-xl' },
  lg: { box: 56, text: 'text-4xl sm:text-5xl' },
} as const;

/**
 * Official AgentX branding mark: pixel-style cyan X with clean white typography.
 */
export const AgentXLogo: React.FC<AgentXLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
}) => {
  const cfg = SIZE_MAP[size];

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={cfg.box}
        height={cfg.box}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#0B1222" />
        <rect
          x="0.75"
          y="0.75"
          width="30.5"
          height="30.5"
          rx="7.25"
          stroke="#22D3EE"
          strokeOpacity="0.28"
          strokeWidth="1.5"
        />
        {/* Pixel-style X in electric cyan */}
        <rect x="7" y="7" width="4" height="4" rx="0.8" fill="#22D3EE" />
        <rect x="21" y="7" width="4" height="4" rx="0.8" fill="#22D3EE" />
        <rect x="10.5" y="10.5" width="4" height="4" rx="0.8" fill="#22D3EE" />
        <rect x="17.5" y="10.5" width="4" height="4" rx="0.8" fill="#22D3EE" />
        <rect x="14" y="14" width="4" height="4" rx="0.8" fill="#67E8F9" />
        <rect x="10.5" y="17.5" width="4" height="4" rx="0.8" fill="#22D3EE" />
        <rect x="17.5" y="17.5" width="4" height="4" rx="0.8" fill="#22D3EE" />
        <rect x="7" y="21" width="4" height="4" rx="0.8" fill="#22D3EE" />
        <rect x="21" y="21" width="4" height="4" rx="0.8" fill="#22D3EE" />
      </svg>

      {showWordmark && (
        <span
          className={`font-display font-bold tracking-tight text-white ${cfg.text}`}
        >
          Agent<span className="text-cyan-400">X</span>
        </span>
      )}
    </div>
  );
};
