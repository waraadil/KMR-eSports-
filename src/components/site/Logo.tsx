import { cn } from "@/lib/utils";

/** Brand mark: white rounded-K monogram on a violet tile. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={cn("h-9 w-9", className)} aria-hidden="true">
      <rect width="100" height="100" rx="22" fill="#6C4DF6" />
      <g fill="#FFFFFF">
        <rect x="24" y="23" width="24" height="54" rx="12" />
        <rect x="24" y="45" width="42" height="10" rx="5" />
        <rect x="52" y="23" width="24" height="19" rx="9.5" />
        <rect x="52" y="58" width="24" height="19" rx="9.5" />
      </g>
    </svg>
  );
}

export default function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark />
      {!compact && (
        <span className="font-display text-[15px] font-bold leading-none tracking-tight text-white">
          KMR<span className="text-accent"> eSports</span>
        </span>
      )}
    </span>
  );
}
