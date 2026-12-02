import { EventFilterQuery } from "./eventFilterQuery";
import { DatabaseUnAccessibleError } from "../error";
import { error } from "console";
import { listEvents, EventListInput, listEventTags, listEventbyMultiTags, EventMultiTagListInput, findCalendarConnectionById, findEventById, listTags, TagListInput, Tag } from "@/database";
import { Edu_AU_VIC_WA_NT_Arrows } from "next/font/google";
import { Result } from "pg";

export interface EventSummary {
    id: string;
    title: string;
    slug: string;
    clubId: string|null;
}

export interface EventDetail {
    id: string;
    title: string | undefined;
    tags: Tag[];
    

}

export interface TagSummary {
    id: string;
    name: string;
    color: string | null;
}

export interface EventImages {
    eventId: string;
    imageIDs: string[];
}

export const EventService = {
    async getEventsSummary(filters: EventFilterQuery) :
        Promise<{ items: EventSummary[], count: number}>
    {
        try {
            //access database to get event summary based on filters
            
            //use event-tag to filter using tag first 
            //use the event_id get from event-tag to get event filtered

            const query: EventListInput = {
                search: filters.keyword,
                tagIds: filters.tags,
            }
            
            const events = await listEvents(query)
            const result : EventSummary[] = events.items.
                map(({id, clubId, title, slug}) => ({
                    id: id,
                    clubId: clubId,
                    title: title,
                    slug: slug
                })
            )
            //convert events to eventsummary
            
            const count = events.total

            return { items: result , count: count }
        }
        catch (err) {
            throw new DatabaseUnAccessibleError(
                err instanceof Error? err.message : "Database query failed"
            )
        }   
    },

    async getEventDetail(id: string) :
        Promise<EventDetail>
    {   
        try {
            const event =  await findEventById(id)

            const tagsInput : TagListInput = {
                eventId: id
            }

            const tags = await listTags(tagsInput)

            const result : EventDetail = {
                id: id,
                title: event?.title,
                tags: tags.items
            } 

            return result  
        }
        catch (err) {
            throw new DatabaseUnAccessibleError(
                err instanceof Error? err.message : "Database query failed"
            )
        }
    },



}