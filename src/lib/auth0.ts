import { Auth0Client } from "@auth0/nextjs-auth0/server";

// Create an Auth0 Client with the browser access-token endpoint disabled.
export const auth0 = new Auth0Client({
  enableAccessTokenEndpoint: false,
});
