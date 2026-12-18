import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const port = 3217;
const baseUrl = `http://127.0.0.1:${port}`;
let server;
let serverOutput = "";
let html;

before(async () => {
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        APP_BASE_URL: baseUrl,
        AUTH0_BASE_URL: baseUrl,
        AUTH0_DOMAIN: "tenant.example.auth0.com",
        AUTH0_ISSUER_BASE_URL: "https://tenant.example.auth0.com",
        AUTH0_CLIENT_ID: "auth-flow-test-client",
        AUTH0_CLIENT_SECRET: "auth-flow-test-secret",
        AUTH0_SECRET: "0123456789abcdef".repeat(4),
        NEXT_TELEMETRY_DISABLED: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  server.stdout.setEncoding("utf8");
  server.stderr.setEncoding("utf8");
  server.stdout.on("data", (chunk) => {
    serverOutput = `${serverOutput}${chunk}`.slice(-4000);
  });
  server.stderr.on("data", (chunk) => {
    serverOutput = `${serverOutput}${chunk}`.slice(-4000);
  });

  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`Next.js exited before becoming ready.\n${serverOutput}`);
    }

    try {
      const response = await fetch(baseUrl);
      if (response.ok) {
        html = await response.text();
        return;
      }
    } catch {
      // The dev server is still starting.
    }

    await delay(500);
  }

  throw new Error(`Timed out waiting for Next.js.\n${serverOutput}`);
});

after(() => {
  server?.kill();
});

test("login asks for a username and starts the Auth0 hosted flow", () => {
  assert.match(html, /<form[^>]*action="\/auth\/login\?returnTo=%2Fevents"[^>]*method="get"/i);
  assert.match(html, /name="login_hint"/);
  assert.match(html, /autocomplete="username"/i);
  assert.doesNotMatch(html, /<input[^>]*type="password"/i);
});

test("the login screen routes registration to the branded signup page", () => {
  assert.match(html, /href="\/register"[^>]*>Register<\/a>/);
});

test("registration collects an identifier and prepares Auth0 signup", async () => {
  const response = await fetch(baseUrl + "/register");
  assert.equal(response.status, 200);
  const registerHtml = await response.text();

  assert.match(registerHtml, /<form[^>]*action="\/auth\/login\?returnTo=%2Fevents"[^>]*method="get"/i);
  assert.match(registerHtml, /name="screen_hint"[^>]*value="signup"/);
  assert.match(registerHtml, /name="login_hint"/);
  assert.match(registerHtml, /Email or student ID/);
  assert.doesNotMatch(registerHtml, /<input[^>]*type="password"/i);
  assert.match(registerHtml, /Already have an account\?[\s\S]*?href="\/"[^>]*>Sign in<\/a>/);
});



test("Google sign-in starts the Auth0 Google connection", () => {
  assert.match(
    html,
    /href="\/auth\/login\?connection=google-oauth2&amp;returnTo=%2Fevents"[^>]*>[\s\S]*?Sign in with Google[\s\S]*?<\/a>/,
  );
});

test("the responsive authentication layout is present", async () => {
  const stylesheetPaths = Array.from(
    html.matchAll(/href="([^"]+\.css[^"]*)"/g),
    (match) => match[1],
  );
  assert.ok(stylesheetPaths.length, "Next.js should emit a stylesheet for the page");

  const css = await Promise.all(
    stylesheetPaths.map(async (stylesheetPath) => {
      const response = await fetch(
        new URL(stylesheetPath.replaceAll("&amp;", "&"), baseUrl),
      );
      assert.equal(response.status, 200);
      return response.text();
    }),
  ).then((styles) => styles.join("\n"));
  const mainClass = html.match(/<main class="([^"]+)"/)?.[1];
  assert.ok(mainClass, "the auth screen should receive its CSS Module class");
  assert.ok(css.includes(`.${mainClass.split(/\s+/)[0]}`), "the stylesheet should contain a selector for the rendered auth screen class");
  assert.match(css, /max-width:\s*760px/);
  assert.match(css, /grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});
