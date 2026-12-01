import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "nexus-edu-web",
    entrypoint: "./cloudflare-worker.ts",
    compatibilityDate: "2026-12-01",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      NEXUS_RESOURCES: bindings.r2({ name: "nexus-edu-resources" }),
    },
  }),
});
