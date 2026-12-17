interface MoviePosterProps {
  title: string;
  size?: 'sm' | 'md';
}

export function MoviePoster({ title, size = 'md' }: MoviePosterProps) {
  const dimensions =
    size === 'sm' ? 'h-14 w-11 rounded-lg text-xs' : 'h-20 w-14 rounded-xl text-sm';

  const initials = title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className={`relative flex shrink-0 flex-col items-center justify-center overflow-hidden border border-white/10 bg-gradient-to-br from-[#2a121b] via-[#1c1522] to-[#0d0d12] p-1 text-center shadow-lg select-none ${dimensions}`}
      aria-hidden="true"
    >
      <span className="font-bold tracking-tight text-white/95">
        {initials || 'FS'}
      </span>
      <span className="mt-1 h-0.5 w-5 rounded-full bg-rose-500" />
    </div>
  );
}
