export class DatabaseUnAccessibleError extends Error {
  constructor(message = "Database unaccessible") {
    super(message);
    this.name = "DatabaseUnAccessibleError";
  }
}

export function isDatabaseAccessError(err: unknown): boolean {
  return err instanceof DatabaseUnAccessibleError;
}

export class PlatformUnAvailableError extends Error {
  constructor(message = "Platform unavailable") {
    super(message);
    this.name = "PlatformUnAvailableError";
  }
}

export function isPlatformUnAvailableError(err: unknown): boolean {
  return err instanceof PlatformUnAvailableError;
}

export class InvalidQueryError extends Error {
  readonly code = "INVALID_QUERY";

  constructor(message = "Invalid query parameter") {
    super(message);
    this.name = "InvalidQueryError";
  }
}

export function isInvalidQueryError(err: unknown): err is InvalidQueryError {
  return err instanceof InvalidQueryError;
}

export class EventNotFoundError extends Error {
  readonly code = "EVENT_NOT_FOUND";

  constructor(message = "Event not found") {
    super(message);
    this.name = "EventNotFoundError";
  }
}

export function isEventNotFoundError(err: unknown): err is EventNotFoundError {
  return err instanceof EventNotFoundError;
}
