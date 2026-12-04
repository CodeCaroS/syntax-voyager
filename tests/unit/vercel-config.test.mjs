import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function readJson(relativePath) {
  return JSON.parse(
    readFileSync(new URL(relativePath, import.meta.url), "utf8"),
  );
}

test("Vercel builds through Nitro instead of expecting .next", () => {
  const packageJson = readJson("../../package.json");
  const vercelConfig = readJson("../../vercel.json");

  assert.equal(packageJson.engines.node, "24.x");
  assert.equal(
    packageJson.scripts.build,
    "npm run content:build && vite build",
  );
  assert.equal(vercelConfig.framework, null);
  assert.equal(vercelConfig.buildCommand, "npm run build");
  assert.equal(vercelConfig.outputDirectory, null);
});

test("Nitro stays on the release that keeps notFound() as a 404 status", () => {
  // nitro 3.0.261103-rc turns page-level notFound() into a 200 response.
  // Re-check /articles/<unknown> before upgrading past this pin.
  const packageJson = readJson("../../package.json");
  assert.equal(packageJson.devDependencies.nitro, "3.0.260610-beta");
});

test("Cloudflare tooling is gone", () => {
  const packageJson = readJson("../../package.json");
  const all = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  };
  for (const name of ["wrangler", "@cloudflare/vite-plugin"]) {
    assert.equal(all[name], undefined, `${name} should not be installed`);
  }
});
