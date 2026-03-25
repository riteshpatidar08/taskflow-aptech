import { type Pagination, type PaginatedResult } from './apiResponse';

export interface PaginationInput {
  page: number;
  limit: number;
  total: number;
}

/**
 * Build the full paginated response envelope.
 * Calculates totalPages from total + limit.
 */
export const buildPaginatedResponse = <T>(
  data: T[],
  { page, limit, total }: PaginationInput,
): PaginatedResult<T> => {
  const totalPages = Math.ceil(total / limit);
  const pagination: Pagination = { page, limit, total, totalPages };

  return {
    success: true,
    data,
    pagination,
  };
};
