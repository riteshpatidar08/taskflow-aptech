export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  success: true;
  data: T[];
  pagination: Pagination;
}

export interface SuccessResult<T> {
  success: true;
  data: T;
}

export interface ErrorResult {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

/** Wrap a single item in the standard success envelope */
export const success = <T>(data: T): SuccessResult<T> => ({
  success: true,
  data,
});

/** Wrap a list + pagination metadata in the standard paginated envelope */
export const paginated = <T>(data: T[], pagination: Pagination): PaginatedResult<T> => ({
  success: true,
  data,
  pagination,
});

/** Create a standard error envelope */
export const createError = (code: string, message: string): ErrorResult => ({
  success: false,
  error: { code, message },
});
