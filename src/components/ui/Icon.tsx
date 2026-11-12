// The app's icons: one set (lucide outlines), one size, one stroke; colour follows the text
const PATHS = {
  'chevron-left': 'm15 18-6-6 6-6',
  'chevron-right': 'm9 18 6-6-6-6',
  'more': 'M5 12h.01M12 12h.01M19 12h.01',
  'external': 'M7 7h10v10M7 17 17 7',
  'arrow-up': 'm5 12 7-7 7 7M12 19V5',
} as const;

export const Icon: React.FC<{ name: keyof typeof PATHS; size?: number }> = ({ name, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name === 'more' ? 2.5 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
