"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchEvents, type FetchEventsParams } from "@/lib/api/events";
import type { EventSummaryDto, PaginationMeta } from "@/lib/events/types";

const DEFAULT_META: PaginationMeta = {
  total: 0,
  page: 1,
  limit: 6,
  totalPages: 0,
};

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debounced;
}

export function useEvents(params: FetchEventsParams) {
  const debouncedKeyword = useDebouncedValue(params.keyword ?? "", 250);
  const [events, setEvents] = useState<EventSummaryDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    ...DEFAULT_META,
    page: params.page ?? 1,
    limit: params.limit ?? 6,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const refetch = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetchEvents(
          {
            keyword: debouncedKeyword,
            lifecycle: params.lifecycle,
            tag: params.tag,
            club: params.club,
            drlOnly: params.drlOnly,
            dateWindow: params.dateWindow,
            sort: params.sort,
            page: params.page,
            limit: params.limit,
          },
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setEvents(response.data);
          setMeta(response.meta);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load events right now.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    load();

    return () => {
      controller.abort();
    };
  }, [
    debouncedKeyword,
    params.lifecycle,
    params.tag,
    params.club,
    params.drlOnly,
    params.dateWindow,
    params.sort,
    params.page,
    params.limit,
    refreshToken,
  ]);

  return { events, meta, isLoading, error, refetch };
}
