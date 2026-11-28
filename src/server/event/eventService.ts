import { EventFilterQuery } from "./eventFilterQuery";
import { DatabaseUnAccessibleError } from "../error";
import { error } from "console";
import { listEvents, EventListInput, listEventTags, listEventbyMultiTags, EventMultiTagListInput } from "@/database";

export interface EventSummary {
    id: string;
    title: string;
    slug: string;
    clubId: string|null;
}

export interface EventDetail {
    id: string;
    title: string;
    tags: string[];
    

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

    async getEventDetail(filters: EventFilterQuery) :
        Promise<EventDetail>
    {   
        try {

            return { id: "", title: "", tags : [] }
        }
        catch (err) {
            throw new DatabaseUnAccessibleError(
                err instanceof Error? err.message : "Database query failed"
            )
        }
    },



}