import redis from '../config/redis';

// TTL constants — single place to change all cache expiry values
export const TTL = {
  PROJECT_LIST:   300, // 5 minutes
  PROJECT_DETAIL: 120, // 2 minutes
} as const;

export const CacheKeys = {
  projectList:  (userId: string)    => `projects:user:${userId}`,
  project:      (projectId: string) => `project:${projectId}`,
} as const;

/** Read from cache. Returns null on miss. */
export const cacheGet = async <T>(key: string): Promise<T | null> => {
  const val = await redis.get(key);
  return val ? (JSON.parse(val) as T) : null;
};

/** Write a value to cache with a TTL (seconds). */
export const cacheSet = async (
  key: string,
  value: unknown,
  ttl: number,
): Promise<void> => {
  await redis.setex(key, ttl, JSON.stringify(value));
};

/** Delete one or more cache keys atomically. */
export const cacheDel = async (...keys: string[]): Promise<void> => {
  if (keys.length > 0) await redis.del(...keys);
};
