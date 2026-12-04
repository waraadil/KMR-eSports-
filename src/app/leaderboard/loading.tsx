/** Route skeleton for /leaderboard while the fresh server payload streams in. */
export default function Loading() {
  return (
    <div className="mx-auto min-h-[72svh] w-full max-w-5xl px-5 pt-28 md:pt-36" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-7 w-32 rounded-full" />
      <div className="skeleton mt-6 h-10 w-4/5 rounded-xl md:h-14" />
      <div className="skeleton mt-3 h-10 w-3/5 rounded-xl md:h-14" />
      <div className="skeleton mt-5 h-4 w-full max-w-lg rounded" />

      {/* stats card */}
      <div className="card mt-8 flex items-center gap-6 px-7 py-5">
        <div className="skeleton h-7 w-12 rounded" />
        <span className="h-9 w-px bg-white/10" />
        <div className="skeleton h-7 w-16 rounded" />
      </div>

      {/* game chips */}
      <div className="mt-12 flex flex-wrap gap-2.5">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="skeleton h-9 w-20 rounded-full" />
        ))}
      </div>

      {/* table rows */}
      <div className="card mt-6 space-y-3 p-5">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton h-12 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}
