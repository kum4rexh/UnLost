import { existsSync } from "node:fs";
import vinext from "vinext";
import { packCampus } from "./scripts/vite/pack-campus.mjs";
import { defineConfig } from "vite";
import { configureToolEnvironment } from "./scripts/tool-environment.mjs";

const LOCAL_DATABASE_ID = "00000000-0000-4000-8000-000000000000";

const localBindingConfig = {
  main: "./worker/index.ts",
  ...(existsSync("wrangler.jsonc") ? {} : { compatibility_flags: ["nodejs_compat"] }),
  d1_databases: [
    { binding: "TEST_DB", database_name: "unlost-local-test", database_id: "00000000-0000-4000-8000-000000000001" },
    {
      binding: "DB",
      database_name: "unlost-local-db",
      database_id: LOCAL_DATABASE_ID,
    },
  ],
};

export default defineConfig(async ({ command }) => {
  configureToolEnvironment(process.cwd());
  packCampus();

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    // Keep vinext’s client prefetch queue out of the dependency prebundle.
    optimizeDeps: { exclude: ["next/link"] },
    // Keep the map lazy and split Three.js core from the WebGL renderer.
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [{ name: "three-core", test: /[/\\]three[/\\]build[/\\]three\.core\.js$/ }],
              },
            },
          },
        },
      },
    },
    plugins: [
      vinext(),
      // Rolldown can fold this dynamic import into the client entry and lose the
      // named navigation exports used by vinext's link prefetch and click handlers.
      {
        name: "preserve-vinext-link-navigation",
        apply: "build",
        enforce: "pre",
        transform(code: string, id: string) {
          if (!id.endsWith("/vinext/dist/shims/link.js")) return;
          const modules = [
            "./navigation.js",
            "../server/app-rsc-cache-busting.js",
            "../server/app-elements.js",
            "../server/app-rsc-render-mode.js",
            "../server/headers.js",
          ];
          for (const [i, path] of modules.entries()) {
            const dynamic = `import("${path}")`;
            if (!code.includes(dynamic)) continue;
            code = code.replaceAll(dynamic, `Promise.resolve(linkModule${i})`)
              + `\nimport * as linkModule${i} from "${path}";`;
          }
          return code;
        },
      },
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        config: command === "serve" ? localBindingConfig : { main: "./worker/index.ts" },
      }),
    ],
  };
});
