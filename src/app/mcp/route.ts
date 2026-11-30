import { clerkClient } from "@clerk/nextjs/server";
import { withMcpAuth } from "mcp-handler";
import { hasClerkKeys, useLocalStudyDatabase } from "@/server/config";
import { mcpAuthOptions, mcpConfig, oauthIdentity } from "@/server/mcp-auth";
import { createStudyMcpHandler } from "@/server/mcp-server";
import { readStudy } from "@/server/persistence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = createStudyMcpHandler(readStudy);

async function authenticated(request: Request) {
  let config;
  try {
    config = mcpConfig();
    if (useLocalStudyDatabase() || !hasClerkKeys() || !process.env.DATABASE_URL) {
      throw new Error("MCP requires the account database");
    }
  } catch {
    return Response.json({ error: "mcp_not_configured" }, {
      status: 503, headers: { "Cache-Control": "private, no-store" },
    });
  }
  const response = await withMcpAuth(handler, async (_, bearer) => {
    if (!bearer) return undefined;
    try {
      const clerk = await clerkClient();
      const verified = await clerk.idPOAuthAccessToken.verify(bearer, { audience: config.resource });
      return oauthIdentity(verified, bearer, config);
    } catch {
      return undefined;
    }
  }, mcpAuthOptions(config))(request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export { authenticated as GET, authenticated as POST, authenticated as DELETE };

export function OPTIONS() {
  return new Response(null, {
    status: 204, headers: { Allow: "GET, HEAD, POST, DELETE, OPTIONS", "Cache-Control": "private, no-store" },
  });
}
