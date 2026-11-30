import assert from "node:assert/strict";
import test from "node:test";
import { withMcpAuth } from "mcp-handler";
import { GET as authorizationMetadata } from "../src/app/.well-known/oauth-authorization-server/route";
import { GET as resourceMetadata } from "../src/app/.well-known/oauth-protected-resource/mcp/route";
import { mcpAuthOptions, mcpConfig, mcpMetadataPath, mcpUserId, oauthIdentity } from "../src/server/mcp-auth";

const resource = "https://dev.studylog.example/mcp";
const issuer = "https://clerk.example";
const oauthEnv = {
  MCP_RESOURCE_URL: resource,
  CLERK_AUTHORIZATION_SERVER: issuer,
  CLERK_OAUTH_CLIENT_ID: "shared-client",
};
const config = mcpConfig(oauthEnv);
const verified = {
  subject: "user_A123", clientId: config.clientId, scopes: ["profile"], revoked: false,
  expired: false, expiration: 2000, aud: [resource],
};

test("OAuth binds the shared client and verified Clerk user to the exact StudyLog resource", () => {
  assert.equal(mcpUserId(oauthIdentity(verified, "token", config, 1000)), verified.subject);
  for (const changes of [
    { aud: ["https://moneybook.example/mcp"] }, { aud: ["https://studylog.example/mcp"] },
    { aud: [resource + "/"] }, { aud: undefined }, { clientId: "another-client" },
    { subject: "local" }, { revoked: true }, { expired: true },
    { expiration: 1000 }, { expiration: NaN }, { expiration: null },
  ]) {
    assert.equal(oauthIdentity({ ...verified, ...changes }, "token", config, 1000), undefined);
  }
  assert.throws(() => mcpUserId(undefined));
});

test("a valid token missing the profile grant receives a scope challenge before tool access", async () => {
  const next = async () => { assert.fail("Tool handler should never run"); };
  const identity = oauthIdentity({ ...verified, scopes: [], expiration: Date.now() / 1000 + 600 }, "token", config);
  const authed = withMcpAuth(next, async () => identity, mcpAuthOptions(config));
  const result = await authed(new Request(resource, { headers: { Authorization: "Bearer token" } }));
  assert.equal(result.status, 403);
  assert.match(result.headers.get("WWW-Authenticate") ?? "", /insufficient_scope/);
});

test("the service advertises its configured audience and issuer and only challenges for OAuth", async t => {
  const { POST: mcp } = await import("../src/app/mcp/route");
  const previous = process.env;
  process.env = {
    ...previous, ...oauthEnv, NODE_ENV: "test", VERCEL: "", STUDYLOG_LOCAL: "",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "test", CLERK_SECRET_KEY: "test", DATABASE_URL: "test",
  };
  t.after(() => { process.env = previous; });
  const metadata = await resourceMetadata().json();
  assert.equal(metadata.resource, resource);
  assert.deepEqual(metadata.authorization_servers, [issuer]);
  assert.deepEqual(metadata.scopes_supported, ["profile", "offline_access"]);

  const request = new Request("https://another-host.example/mcp", { method: "POST", headers: { Cookie: "__session=test" } });
  const response = await mcp(request);
  assert.equal(response.status, 401);
  assert.ok(response.headers.get("WWW-Authenticate")?.includes(new URL(mcpMetadataPath, resource).href));
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");

  process.env.STUDYLOG_LOCAL = "1";
  assert.equal((await mcp(request)).status, 503);
  process.env.STUDYLOG_LOCAL = "";
  delete process.env.CLERK_OAUTH_CLIENT_ID;
  assert.equal((await mcp(request)).status, 503);
  assert.equal(resourceMetadata().status, 503);
});

test("compatibility discovery preserves the configured Clerk issuer and its endpoints", async t => {
  const previous = process.env;
  process.env = { ...previous, ...oauthEnv };
  t.after(() => { process.env = previous; });
  const document = { issuer, authorization_endpoint: issuer + "/oauth/authorize" };
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, issuer + "/.well-known/oauth-authorization-server");
    return Response.json(document);
  });
  assert.deepEqual(await (await authorizationMetadata()).json(), document);
  document.issuer = "https://another-issuer.example";
  assert.equal((await authorizationMetadata()).status, 503);
});
