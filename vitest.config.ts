import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: { "cloudflare:workers": fileURLToPath(new URL("./test/stubs/cloudflare-workers.ts", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // workers-oauth-provider imports cloudflare:workers; inline it so the alias applies.
    server: { deps: { inline: ["@cloudflare/workers-oauth-provider"] } },
  },
})
