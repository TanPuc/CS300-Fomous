// Only preloaded in the disposable system test server.
const providerHosts = new Set(["oauth2.googleapis.com", "www.googleapis.com"]);
const originalFetch = globalThis.fetch;
const fixtureOrigin = process.env.FOMOUS_GOOGLE_FIXTURE_ORIGIN;

if (fixtureOrigin) {
  const fixture = new URL(fixtureOrigin);
  if (fixture.protocol !== "http:" || fixture.hostname !== "127.0.0.1") {
    throw new Error("The Google Calendar test fixture must use loopback HTTP.");
  }
  globalThis.fetch = (input, init) => {
    if (!(typeof input === "string" || input instanceof URL)) {
      return originalFetch(input, init);
    }
    const url = URL.canParse(input) ? new URL(input) : null;
    if (url?.protocol === "https:" && providerHosts.has(url.hostname)) {
      return originalFetch(new URL(url.pathname + url.search, fixture), init);
    }
    return originalFetch(input, init);
  };
}
