import { randomUUID } from "node:crypto";

const calendarEvents = new Map();

export async function googleCalendarFixture(request, response) {
  function json(status, value) {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(value));
  }

  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const token = request.headers.authorization?.slice("Bearer ".length);
    if (request.url === "/token" && request.method === "POST") {
      const form = new URLSearchParams(rawBody);
      if (form.get("grant_type") === "refresh_token") {
        const refreshToken = form.get("refresh_token") ?? "";
        if (!/^refresh-system-code-[a-z0-9-]+$/.test(refreshToken)) return json(400, { error: "invalid_grant" });
        return json(200, { access_token: refreshToken.slice("refresh-".length), expires_in: 3600 });
      }
      const code = form.get("code");
      if (form.get("grant_type") !== "authorization_code" || !/^system-code-[a-z0-9-]+$/.test(code ?? "")) {
        return json(400, { error: "invalid_grant" });
      }
      return json(200, { access_token: `short-lived-${code}`, refresh_token: `refresh-${code}`, expires_in: 30 });
    }
    if (request.url === "/oauth2/v2/userinfo" && request.method === "GET" && token?.startsWith("short-lived-system-code-")) {
      const account = token.slice("short-lived-".length);
      return json(200, { id: account, email: `${account}@example.test` });
    }
    if (request.url === "/calendar/v3/calendars/primary/events" && request.method === "POST") {
      if (!token?.startsWith("system-code-")) return json(401, { error: "invalid_token" });
      const event = JSON.parse(rawBody);
      if (!(event.summary && event.start?.dateTime && event.end?.dateTime)) {
        return json(400, { error: "missing_event_details" });
      }
      const id = `fixture-${randomUUID()}`;
      calendarEvents.set(id, { token, event });
      return json(200, { id, htmlLink: `https://calendar.google.com/calendar/event?eid=${id}` });
    }
    const eventId = /^\/calendar\/v3\/calendars\/primary\/events\/(fixture-[a-f0-9-]+)$/.exec(request.url)?.[1];
    if (eventId) {
      const record = calendarEvents.get(eventId);
      if (!record || token !== record.token) return json(404, { error: "event_not_found" });
      if (request.method === "GET") return json(200, record.event);
      if (request.method === "PATCH") {
        record.event = { ...record.event, ...JSON.parse(rawBody) };
        return json(200, record.event);
      }
      if (request.method === "DELETE") {
        calendarEvents.delete(eventId);
        response.writeHead(204).end();
        return;
      }
    }
    return json(404, { error: "unknown_fixture_route" });
  } catch {
    return json(400, { error: "invalid_fixture_request" });
  }
}
