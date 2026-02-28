import { test, expect } from "@playwright/test";

const routes = (() => {
  const raw = process.env.PLAYWRIGHT_ROUTES;
  if (!raw) throw new Error("PLAYWRIGHT_ROUTES is required");
  const parsed = JSON.parse(raw) as string[];
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("PLAYWRIGHT_ROUTES must be a non-empty JSON string array");
  }
  return parsed;
})();

test.describe("all app routes smoke", () => {
  for (const route of routes) {
    test(`loads ${route} without client-side errors`, async ({ page, baseURL }) => {
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      const chunkNetworkErrors: string[] = [];

      page.on("pageerror", (error) => pageErrors.push(error.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("response", (response) => {
        if (response.status() < 400) return;
        const url = response.url();
        const isChunkJs = /\/_next\/static\/chunks\/.*\.js(\?|$)/.test(url);
        if (isChunkJs) {
          chunkNetworkErrors.push(`${response.status()} ${url}`);
        }
      });

      const url = new URL(route, baseURL).toString();
      const response = await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1000);
      expect(response, `No response for ${route}`).not.toBeNull();
      expect(response!.status(), `HTTP status for ${route}`).toBeLessThan(400);

      expect(
        pageErrors,
        `pageerror on ${route}:\n${pageErrors.join("\n")}`,
      ).toEqual([]);
      expect(
        consoleErrors,
        `console.error on ${route}:\n${consoleErrors.join("\n")}`,
      ).toEqual([]);
      expect(
        chunkNetworkErrors,
        `JS chunk network errors on ${route}:\n${chunkNetworkErrors.join("\n")}`,
      ).toEqual([]);
    });
  }
});
