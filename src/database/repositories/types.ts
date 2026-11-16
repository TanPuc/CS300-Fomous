export type SortOrder = "asc" | "desc";

export interface PaginationInput {
  page?: number;
  limit?: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SortInput<TKey extends string> {
  sortBy?: TKey;
  sortOrder?: SortOrder;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export function normalizePagination(input: PaginationInput = {}): {
  page: number;
  limit: number;
  offset: number;
} {
  const rawPage = Number.isFinite(input.page) ? Math.floor(input.page ?? 1) : 1;
  const rawLimit = Number.isFinite(input.limit)
    ? Math.floor(input.limit ?? DEFAULT_PAGE_SIZE)
    : DEFAULT_PAGE_SIZE;
  const page = Math.max(rawPage, 1);
  const limit = Math.min(Math.max(rawLimit, 1), MAX_PAGE_SIZE);
  return { page, limit, offset: (page - 1) * limit };
}

export function buildPaginated<T>(
  items: T[],
  total: number,
  page: number,
  limit: number,
): Paginated<T> {
  return {
    items,
    total,
    page,
    limit,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

/**
 * Escapes LIKE/ILIKE wildcards so user input is matched literally. The value
 * is still passed as a bound parameter; this only prevents wildcard abuse.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}
