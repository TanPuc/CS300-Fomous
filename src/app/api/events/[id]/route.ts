import { DatabaseUnAccessibleError, isDatabaseAccessError } from "@/server/error";
import { NextRequest, NextResponse } from "next/server";


export async function GET(request: NextRequest) {
    try {

    }
    catch (err) {
        if (isDatabaseAccessError(err)) {
            return NextResponse.json(
                {
                    error: {
                        code: "DATABASE_UNAVAILABLE",
                        message: "Unable to access the events database.",
                    },
                },
                { status: 500 }
            )
        }
        
    }
}