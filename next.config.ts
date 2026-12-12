import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Locale is resolved per request (cookie / user preference), not from the URL.
// See src/i18n/request.ts.
const withNextIntl = createNextIntlPlugin();

/**
 * Hosts allowed to reach the dev server and to invoke Server Actions.
 *
 * Next compares the browser's Origin header against the app's own host and
 * rejects Server Actions when they differ, which is what stops a CSRF. A
 * forwarded port breaks that comparison honestly: the browser sees the tunnel
 * hostname while the server only knows itself as localhost, so logging in
 * through the tunnel fails with "Invalid Server Actions request".
 *
 * `**` stands for one or more labels, which is what a tunnel host needs —
 * VS Code forwards as <id>-<port>.<region>.devtunnels.ms.
 *
 * Set DEV_TUNNEL_HOSTS (comma separated) for any other tunnel or a LAN
 * address, e.g. DEV_TUNNEL_HOSTS=192.168.1.20,**.ngrok-free.app
 */
const devOrigins = [
  "**.devtunnels.ms", // VS Code port forwarding
  "**.app.github.dev", // GitHub Codespaces
  "**.ngrok-free.app",
  "**.ngrok.io",
  "**.trycloudflare.com",
  "**.loca.lt",
  "**.gitpod.io",
  ...(process.env.DEV_TUNNEL_HOSTS?.split(",").map((h) => h.trim()).filter(Boolean) ?? []),
];

/**
 * Development only. Next applies the Server Actions origin check in
 * production too, so shipping these entries would widen CSRF protection on
 * the deployed CRM rather than just easing local work.
 */
const isDev = process.env.NODE_ENV !== "production";

/*
 * Printed once at dev startup so it is obvious whether this config is loaded
 * and which hosts it covers. Next itself prints the rejected pair — look for
 * "does not match `origin` header" in this terminal — so between the two
 * lines a failing tunnel is a one-glance diagnosis rather than a guess.
 */
if (isDev) {
  console.log(`[omo] dev origins allowed: ${devOrigins.join(", ")}`);
  console.log(
    "[omo] if a form fails with \"Invalid Server Actions request\", find the " +
      '"does not match `origin` header" line below and add that origin host ' +
      "to DEV_TUNNEL_HOSTS.",
  );
}

/**
 * Lead import posts the spreadsheet to a Server Action, and the default cap
 * is 1 MB — about 2,000 rows of this shape, but far fewer once a file carries
 * formatting or a second sheet. The import itself refuses anything past
 * IMPORT_ROW_LIMIT, so this only has to be generous enough to let that check
 * be the one that speaks, instead of an opaque body-size failure.
 */
const serverActions = { bodySizeLimit: "10mb" as const };

const nextConfig: NextConfig = {
  // No floating "N" button in development. Compile and runtime errors still
  // open their overlay; this only removes the route/bundler info badge.
  // (It never appears in a production build either way.)
  output: "standalone",
  devIndicators: false,
  experimental: {
    serverActions: {
      ...serverActions,
      ...(isDev ? { allowedOrigins: devOrigins } : {}),
    },
  },
  ...(isDev ? { allowedDevOrigins: devOrigins } : {}),
  // This is a login-gated, fully dynamic app (everything depends on who is
  // signed in), so there is no static shell to optimise. cacheComponents and
  // partialPrefetching from the starter template are deliberately left off to
  // keep behaviour simple and the Cloudflare adapters' job easier.
  serverExternalPackages: ["better-sqlite3"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
