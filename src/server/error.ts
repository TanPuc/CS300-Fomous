


export class DatabaseUnAccessibleError extends Error {
    constructor(messagee = "Datbase unaccessible") {
        super(messagee),
        this.name = "DatabaseAccessError"
    }
}

export function isDatabaseAccessError(err: unknown) : boolean {
    return err instanceof DatabaseUnAccessibleError
}


export class PlatformUnAvailableError extends Error {
    constructor(message = "Platform unavailable") {
        super(message),
        this.name = "PlatformUnAvailableError"
    }
}



export function isPlatformUnAvailableError(err: unknown): boolean{
    return err instanceof PlatformUnAvailableError
}