"use client";

import { useEffect, useState } from "react";
import { fetchEventFilters } from "@/lib/api/events";
import type { EventClubDto, EventTagDto } from "@/lib/events/types";

type FilterClubOption = Pick<EventClubDto, "id" | "name" | "slug" | "logoUrl">;

export function useEventFilters() {
  const [tags, setTags] = useState<EventTagDto[]>([]);
  const [clubs, setClubs] = useState<FilterClubOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetchEventFilters(controller.signal);
        if (!controller.signal.aborted) {
          setTags(response.data.tags);
          setClubs(response.data.clubs);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load filter options.",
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
  }, []);

  return { tags, clubs, isLoading, error };
}
