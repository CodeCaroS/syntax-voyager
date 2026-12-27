import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const width of [1280, 320]) {
  for (const route of [
    "/",
    "/articles",
    "/articles/values-and-variables",
    // Long code lines, which scroll sideways on a phone.
    "/articles/conditions",
    "/articles/workflows-and-state-machines",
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

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`the learner can pause the starmap, motion ${reducedMotion}`, async ({
    page,
  }) => {
    // Even with reduced motion the planets drift slowly.
    await page.emulateMedia({ reducedMotion });
    await page.goto("/");
    await expect(page.locator('[aria-busy="false"]').first()).toBeVisible();
    const frame = () =>
      page
        .locator(".universe-canvas")
        .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
    await page.getByRole("button", { name: "Pause motion" }).click();
    const resume = page.getByRole("button", { name: "Resume motion" });
    await expect(resume).toBeVisible();
    // The view may still ease into place, then every frame is the same.
    await expect(async () => {
      const before = await frame();
      await page.waitForTimeout(400);
      expect(await frame()).toBe(before);
    }).toPass({ timeout: 15_000 });
    const paused = await frame();

    await resume.click();
    await expect.poll(frame).not.toBe(paused);
  });
}
