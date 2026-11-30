import type { AuthInfo } from "@modelcontextprotocol/server";

export const mcpMetadataPath = "/.well-known/oauth-protected-resource/mcp";
export const mcpScopes = ["profile", "offline_access"];

type McpConfig = { resource: string; issuer: string; clientId: string };
type OAuthAccessToken = {
  subject: string;
  clientId: string;
  scopes: string[];
  revoked: boolean;
  expired: boolean;
  expiration: number | null;
  aud?: string[];
};

function endpoint(value: string | undefined, path: string) {
  if (!value) throw new Error("MCP OAuth endpoint missing");
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
      url.username || url.password || url.search || url.hash || url.pathname !== path) {
    throw new Error("Invalid MCP OAuth endpoint");
  }
  return url;
}

export function mcpConfig(env: Record<string, string | undefined> = process.env): McpConfig {
  const clientId = env.CLERK_OAUTH_CLIENT_ID?.trim();
  if (!clientId || clientId === "[SENSITIVE]") throw new Error("MCP OAuth client missing");
  return {
    resource: endpoint(env.MCP_RESOURCE_URL, "/mcp").href,
    issuer: endpoint(env.CLERK_AUTHORIZATION_SERVER, "/").origin,
    clientId,
  };
}

export function mcpAuthOptions(config: McpConfig) {
  // mcp-handler builds the challenge URL by appending the metadata path to this origin.
  return {
    required: true,
    requiredScopes: ["profile"],
    resourceMetadataPath: mcpMetadataPath,
    resourceUrl: new URL(config.resource).origin,
  };
}

const clerkUserId = /^user_[A-Za-z0-9]+$/;

export function oauthIdentity(
  token: OAuthAccessToken, bearer: string, config: McpConfig, now = Date.now() / 1000,
): AuthInfo | undefined {
  if (token.revoked || token.expired || token.expiration === null ||
      !Number.isFinite(token.expiration) || token.expiration <= now ||
      !token.aud?.includes(config.resource) || token.clientId !== config.clientId ||
      !clerkUserId.test(token.subject)) return undefined;
  return {
    token: bearer,
    clientId: token.clientId,
    scopes: token.scopes,
    expiresAt: token.expiration,
    resource: new URL(config.resource),
    extra: { userId: token.subject },
  };
}

export function mcpUserId(authInfo: AuthInfo | undefined): string {
  const id = authInfo?.extra?.userId;
  if (typeof id !== "string" || !clerkUserId.test(id)) throw new Error("MCP authentication required");
  return id;
}
