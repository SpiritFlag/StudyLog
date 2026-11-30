import { generateProtectedResourceMetadata, metadataCorsOptionsRequestHandler } from "mcp-handler";
import { mcpConfig, mcpScopes } from "@/server/mcp-auth";

export const dynamic = "force-dynamic";
export const OPTIONS = metadataCorsOptionsRequestHandler();

export function GET() {
  try {
    const { resource, issuer } = mcpConfig();
    return Response.json(generateProtectedResourceMetadata({
      authServerUrls: [issuer],
      resourceUrl: resource,
      additionalMetadata: {
        resource_name: "StudyLog",
        scopes_supported: mcpScopes,
        bearer_methods_supported: ["header"],
      },
    }), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "mcp_not_configured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
