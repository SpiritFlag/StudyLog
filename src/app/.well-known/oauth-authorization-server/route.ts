import { metadataCorsOptionsRequestHandler } from "mcp-handler";
import { mcpConfig } from "@/server/mcp-auth";

export const dynamic = "force-dynamic";
export const OPTIONS = metadataCorsOptionsRequestHandler();

// Some clients discover OAuth on the MCP origin. Relay Clerk's own issuer and endpoints.
export async function GET() {
  try {
    const { issuer } = mcpConfig();
    const response = await fetch(`${issuer}/.well-known/oauth-authorization-server`, {
      cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Clerk discovery unavailable");
    const metadata = await response.json();
    if (metadata.issuer !== issuer) throw new Error("Unexpected OAuth issuer");
    return Response.json(metadata, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "oauth_metadata_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
