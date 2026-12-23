// Builds the portal as one self-contained HTML file (JS, CSS and the PSBTC PDFs inlined): dist-single/blood-link-noc.html
import { build } from "vite";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const outDir = "dist-single";
await build({ logLevel: "warn", build: { outDir, emptyOutDir: true, assetsInlineLimit: 1e9, cssCodeSplit: false, modulePreload: false, rollupOptions: { output: { inlineDynamicImports: true } } } });
let html = readFileSync(`${outDir}/index.html`, "utf8");
html = html.replace(/<script type="module" crossorigin src="\/?([^"]+)"><\/script>/, (_, p) => `<script type="module">${readFileSync(`${outDir}/${p}`, "utf8").replace(/<\/script/g, "<\\/script")}</script>`);
html = html.replace(/<link rel="stylesheet" crossorigin href="\/?([^"]+)">/, (_, p) => `<style>${readFileSync(`${outDir}/${p}`, "utf8")}</style>`);
if (/(src|href)="\/?assets\//.test(html)) throw new Error("an asset was not inlined");
writeFileSync(`${outDir}/blood-link-noc.html`, html);
console.log(`${outDir}/blood-link-noc.html`, (html.length / 1048576).toFixed(1), "MB;", readdirSync(`${outDir}/assets`).length, "asset files inlined");
