import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { hasClerkKeys, useLocalStudyDatabase } from "./server/config";

const webAuthentication = clerkMiddleware();

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl;
  if (pathname === "/mcp" || pathname.startsWith("/.well-known/") ||
      useLocalStudyDatabase() || !hasClerkKeys()) return NextResponse.next();
  return webAuthentication(request, event);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|webmanifest)).*)",
    "/api/(.*)",
    "/__clerk/(.*)",
  ],
};
