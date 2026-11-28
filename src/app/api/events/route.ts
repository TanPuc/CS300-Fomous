import { NextRequest, NextResponse } from 'next/server'
import { EventFilterQuery, parseEventFilters } from '@/server/event/eventFilterQuery'
import { EventService } from '@/server/event/eventService'
import { isDatabaseAccessError, isPlatformUnAvailableError } from '@/server/error'

function searchingTag(tags:string[]) : Boolean {
    return tags.length===0 ||
            tags.every((selectedtag) => {
                    event
            })
}



export async function GET(request: NextRequest) {
    try{
        //get the service of event
        //if no service return 404 or whatever
        //if yes, then run the service to get events summary
        //what does event service have?
        //event need to check searchParams then use it to search database
        //from database, return the event summary
        //with event summary, return response



        const SearchParams = request.nextUrl.searchParams
        
        //parse event filter query
        const filters: EventFilterQuery = parseEventFilters(SearchParams)

        //use event filter to search database
        const result = await EventService.getEventsSummary(filters)

        return NextResponse.json(
            {
                data: result.items
            },
            { status: 202 }
        )

    }
    catch (error) {
        if (isPlatformUnAvailableError(error)) {
            return NextResponse.json(
            {
                error: {
                    code: "PLATFORM_UNAVAILABLE",
                    message: "The events platform is temporarily unavailable.",
                },
            },
            { status: 503 }
            );
        }



        if (isDatabaseAccessError(error)) {
            console.error("[GET /api/events] Database error:", error);
            return NextResponse.json(
                {
                error: {
                    code: "DATABASE_UNAVAILABLE",
                    message: "Unable to access the events database.",
                },
                },
                { status: 500 }
            );
        }
    }


    
}


export async function POST(request: Request) {
    const users = [
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' }
    ];
    return Response.json(users)

    return new Response(JSON.stringify(users), {
        status: 200,
        headers: {
            'Content-Type': 'application/json'
        }
    })
}

// export async function POST(request) {
//     return Response.json({
//         message: 'User craeted '
//     })

//     const body = await request.json();

//     const name = body.name

//     return Response.json({
//         message: 'User created successfully',
//         user: name
//     }, {
//         status: 201
//     });
// }