import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Development only: make the forwarded host agree with the browser's origin.
 *
 * Next rejects a Server Action when the browser's `Origin` header disagrees
 * with the app's own host (`x-forwarded-host`, else `host`). That check is
 * what stops a CSRF, and it is right to have.
 *
 * A forwarded port breaks the comparison honestly. The browser says
 * `something.devtunnels.ms` while the dev server only knows itself as
 * `localhost:3000`, so every form fails with "Invalid Server Actions
 * request". `serverActions.allowedOrigins` fixes that only if you already
 * know the hostname, and tunnel hostnames vary by tool, region and session.
 *
 * So in development we copy the origin's host into `x-forwarded-host`, and
 * the two agree whatever the tunnel is called. This does switch off the
 * origin check locally, which is the point: a dev server you have chosen to
 * expose through a tunnel has already accepted that.
 *
 * In production this returns immediately and the real check applies
 * untouched — important, since that is where the CRM's data lives.
 */
export function proxy(request: NextRequest) {
  if (process.env.NODE_ENV === "production") return NextResponse.next();

  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return NextResponse.next();

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    // A malformed Origin is not something to repair; let Next judge it.
    return NextResponse.next();
  }

  // Same-origin requests already agree; leave them completely alone.
  const currentHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (currentHost === originHost) return NextResponse.next();

  const headers = new Headers(request.headers);
  headers.set("x-forwarded-host", originHost);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Skip static assets and image optimisation: they never carry a Server
  // Action and running on them is wasted work on every page load.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
