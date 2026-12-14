import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  timeout: 30000,
  use: { baseURL: "http://127.0.0.1:4173", trace: "retain-on-failure" },
  webServer: [
    {
      command: "node scripts/demo-server.mjs",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: false,
    },
    {
      command: "node scripts/screen-test-server.mjs",
      url: "http://localhost:4174",
      reuseExistingServer: false,
    },
  ],
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
});
