import { defineConfig } from "vitest/config";

// Desktop tests run on node's native test runner (`npm test` inside
// desktop/), not vitest — keep them out of the root suite.
export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "desktop/**"],
  },
});
