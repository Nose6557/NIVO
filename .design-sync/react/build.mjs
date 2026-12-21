/* Збирає dist/ обгорток для /design-sync. Сайту не стосується.
   Запуск із кореня репозиторію: node .design-sync/react/build.mjs */
import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = p => fileURLToPath(new URL(p, import.meta.url));
mkdirSync(here("dist"), { recursive: true });

await build({
  entryPoints: [here("index.js")],
  outfile: here("dist/index.js"),
  bundle: true,
  format: "esm",
  external: ["react", "react-dom"]
});
copyFileSync(here("index.d.ts"), here("dist/index.d.ts"));

/* style.css сайту як є; посилання на шрифти беремо з index.html,
   щоб воно не розійшлося із сайтом. */
const html = readFileSync(here("../../index.html"), "utf8");
const fonts = html.match(/https:\/\/fonts\.googleapis\.com\/css2[^"]+/)[0];
/* Єдина тема NIVO темна; без явного імені /design-sync підписав би її «Light». */
const source = readFileSync(here("../../style.css"), "utf8");
const css = source.replace(":root{", ':root,[data-theme="dark"]{');
if (css === source) throw new Error("style.css: не знайдено «:root{» — онови build.mjs");
writeFileSync(here("dist/style.css"),
  `@import url("${fonts}");\n${css}\n${readFileSync(here("adapter.css"), "utf8")}`);
