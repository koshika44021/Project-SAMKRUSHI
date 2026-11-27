import { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/lib/api';

/**
 * Server-state cache. Catalog data is stale, read-only information (ANDROID
 * §5.4): it is never treated as stock or checkout authorization. Client
 * errors (4xx) are not retried; network errors are, briefly.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        retry: (failureCount, error) => {
          if (error instanceof ApiClientError && error.status >= 400 && error.status < 500)
            return false;
          return failureCount < 2;
        },
      },
      mutations: { retry: false },
    },
  });
}
