/**
 * Route-level skeleton: shown between the navbar/footer shell and the page
 * content while the server payload streams in (App Router Suspense). Brand
 * shapes, not generic grey boxes — it should read as part of the app.
 */
export default function Loading() {
  return (
    <div
      className="mx-auto min-h-[72svh] w-full max-w-5xl px-5 pt-28 md:pt-36"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="skeleton h-7 w-32 rounded-full" />
      <div className="skeleton mt-6 h-10 w-4/5 rounded-xl md:h-14" />
      <div className="skeleton mt-3 h-10 w-3/5 rounded-xl md:h-14" />
      <div className="skeleton mt-7 h-4 w-full max-w-lg rounded" />
      <div className="skeleton mt-2.5 h-4 w-2/3 max-w-md rounded" />

      <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton h-24 rounded-2xl" />
        ))}
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="skeleton h-40 rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
