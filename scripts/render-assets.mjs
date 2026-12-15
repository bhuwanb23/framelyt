import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const assetsDir = join(process.cwd(), "assets");
const svgFiles = (await readdir(assetsDir)).filter((file) => file.endsWith(".svg"));
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 1,
});

for (const file of svgFiles) {
  await page.goto(`file:///${join(assetsDir, file).replaceAll("\\", "/")}`);
  await page.screenshot({
    path: join(assetsDir, file.replace(/\.svg$/, ".png")),
    animations: "disabled",
  });
}

await browser.close();
console.log(`Rendered ${svgFiles.length} SVG assets to PNG.`);
