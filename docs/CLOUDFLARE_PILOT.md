# Cloudflare web pilot

This branch is an isolated compatibility pilot for the web frontend. It is not a production cutover.

## Build and deploy

Run from the monorepo root:

```powershell
npm run check-types:vinext --workspace=web
npm run build:vinext --workspace=web
cd apps/web
npx cf deploy --prebuilt
```

The public-assets preparation step splits the two PDFs larger than Cloudflare's per-file static asset limit into 20 MiB pieces. The Worker reassembles them at their existing public URLs and supports single byte-range requests without an R2 bucket.

Static assets use Cloudflare's default asset-first routing, so a matching image, font, script, or other static file is served without invoking the Worker. Requests for SSR routes and the original URLs of the oversized PDFs fall through to the Worker.

## Production prerequisites

- The production API is separate from this Worker. At the 2026-12-01 pilot check, `https://nexus-edu-api.vercel.app/api/health/ready` returned HTTP 402 `DEPLOYMENT_DISABLED`.
- The current API is a NestJS Express service backed by Prisma and PostgreSQL, with Socket.IO and other Node services. It has not been ported to Workers. Cloudflare Containers have no Free allocation and require the Workers Paid plan, so a container API is not part of this Free pilot.
- The checkout has no Firebase web configuration in its local environment. Do not treat sign-in, account creation, password reset, meetings, or AI as live until the Cloudflare build has the correct public Firebase configuration, the backend is healthy, and the full flows pass against test accounts.
- The Cloudflare Vite plugin v2 and Vinext path are beta. Keep this branch and its `workers.dev` deployment isolated until route, auth, API, and production-domain checks pass.
- No DNS nameserver or production domain changes are part of this pilot.
