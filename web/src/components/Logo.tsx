import { cn } from '@/lib/utils';

/** The Aa mark, same as the extension icon. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 128 128" aria-hidden="true" className={cn('shrink-0', className)}>
      <rect width="128" height="128" rx="28" fill="#1c1c1c" />
      <text
        x="64"
        y="86"
        textAnchor="middle"
        fontFamily="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"
        fontSize="62"
        fontWeight="600"
        fill="#ffffff"
      >
        Aa
      </text>
    </svg>
  );
}
