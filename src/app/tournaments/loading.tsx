/** Route skeleton for /tournaments while the fresh server payload streams in. */
export default function Loading() {
  return (
    <div className="mx-auto min-h-[72svh] w-full max-w-5xl px-5 pt-28 md:pt-36" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-7 w-32 rounded-full" />
      <div className="skeleton mt-6 h-10 w-4/5 rounded-xl md:h-14" />
      <div className="skeleton mt-3 h-10 w-3/5 rounded-xl md:h-14" />

      {/* filter bar */}
      <div className="card mt-12 space-y-4 p-5 md:p-6">
        <div className="flex flex-wrap gap-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-9 w-24 rounded-full" />
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton h-9 w-20 rounded-full" />
          ))}
        </div>
      </div>

      {/* cards grid */}
      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-44 rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
