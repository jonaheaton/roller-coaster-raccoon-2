import { defineConfig } from "vite";
import { execSync } from "node:child_process";

const sha = (() => { try { return execSync("git rev-parse --short HEAD").toString().trim(); } catch { return "dev"; } })();
const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");

// base './' keeps asset paths relative so the build works on GitHub Pages
// at /REPO/ and inside versioned snapshot folders like /REPO/v3/.
export default defineConfig({
  base: "./",
  build: { outDir: "dist", target: "es2022", rollupOptions: { input: { main: "index.html", samples: "samples.html" } } },
  define: { __BUILD__: JSON.stringify(`${sha} · ${stamp} UTC`) },
});
