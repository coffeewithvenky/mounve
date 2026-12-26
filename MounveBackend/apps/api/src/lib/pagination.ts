const DEFAULT_MAX_LIMIT = 100;

// Client-controlled page/limit query params, clamped so `limit=999999` can't
// force an unbounded findMany and `limit=-1`/`limit=0` can't produce a
// negative or zero `take` (Prisma silently reverses order on a negative take
// instead of erroring).
export function parsePagination(
  query: { page?: string; limit?: string },
  defaultLimit: number,
  maxLimit: number = DEFAULT_MAX_LIMIT
): { page: number; limit: number } {
  const pageNum = Number(query.page);
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? Math.trunc(pageNum) : 1;

  const limitNum = Number(query.limit);
  const limit =
    Number.isFinite(limitNum) && limitNum >= 1
      ? Math.min(Math.trunc(limitNum), maxLimit)
      : defaultLimit;

  return { page, limit };
}
