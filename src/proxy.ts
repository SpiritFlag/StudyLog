import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { hasClerkKeys, useLocalStudyDatabase } from "./server/config";

export default useLocalStudyDatabase() || !hasClerkKeys()
  ? () => NextResponse.next()
  : clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|webmanifest)).*)",
    "/api/(.*)",
    "/__clerk/(.*)",
  ],
};
