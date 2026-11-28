import { EventFilterQuery } from "./eventFilterQuery";
import { DatabaseUnAccessibleError } from "../error";

export interface EventSummary {
    id: string;
    title: string;
    tags: string[]
}

export interface EventDetail {
    id: string;
    title: string;
    tags: string[];

}

export interface EventImages {
    eventId: string;
    imageIDs: string[]
}

export const EventService = {
    async getEventsSummary(filters: EventFilterQuery) :
        Promise<{ items: EventSummary[], count: number}>
    {
        try {
            //access database to get event summary based on filters
        


            return { items: [] , count: 0 }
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