import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const width of [1280, 360]) {
  for (const route of [
    "/",
    "/articles",
    "/articles/values-and-variables",
    "/mission-control",
    "/lab",
  ]) {
    test(`axe finds nothing on ${route} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page })
        .withRules(["label-content-name-mismatch"])
        .analyze();
      const rest = (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations;
      expect(
        [...violations, ...rest].map(({ id, nodes }) => [
          id,
          nodes.map((node) => node.target.join(" ")),
        ]),
      ).toEqual([]);
    });
  }
}

test("the learner can pause the moving starmap", async ({ page }) => {
  // The test settings ask for reduced motion, where planets still drift.
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const frame = () =>
    page
      .locator(".universe-canvas")
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await page.getByRole("button", { name: "Pause motion" }).click();
  // The view eases into place once after the click.
  await page.waitForTimeout(1000);
  const paused = await frame();
  await page.waitForTimeout(500);
  expect(await frame()).toBe(paused);

  await page.getByRole("button", { name: "Resume motion" }).click();
  await expect.poll(frame).not.toBe(paused);
});
