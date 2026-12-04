import { nitro } from "nitro/vite";
import vinext from "vinext";
import { defineConfig } from "vite";

// Vercel is the only deploy target. Nitro auto-detects Vercel in its CI and
// emits the Build Output API there; locally (and in our CI) it builds the
// node-server preset into `.output/`, which the tests and Playwright run.
// Tailwind runs through postcss.config.mjs.
export default defineConfig({
  plugins: [vinext(), nitro()],
});
