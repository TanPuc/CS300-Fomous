import { NextResponse, NextRequest } from "next/server";
import { stringify } from "querystring";

export interface EventFilterQuery {
    tags?: string[],
    keyword?: string,
}

export function parseEventFilters(searchParams: URLSearchParams) : EventFilterQuery {
    const keyword = (searchParams.get('keyword') || "").trim().toLowerCase();

    const tags = searchParams.getAll('tags')
                                .join(",")  //combine "a","b" to "a,b", array to string
                                .split(",") //split "a,b" to "a", "b", string to array
                                //combine join and split to get "a,b" , "c,d" to "a","b","c","d"
                                .map((tag) => tag.trim().toLowerCase())
                                .filter(Boolean) ?? []

    return { tags, keyword }
}
