import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const assetsDir = join(process.cwd(), "assets");
const svgFiles = (await readdir(assetsDir)).filter((file) => file.endsWith(".svg"));
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ deviceScaleFactor: 1 });

for (const file of svgFiles) {
  const square = file.includes("logo.svg");
  const wordmark = file.includes("wordmark.svg");
  await page.setViewportSize(
    square
      ? { width: 1024, height: 1024 }
      : wordmark
        ? { width: 1600, height: 500 }
        : { width: 1600, height: 900 },
  );
  await page.goto(`file:///${join(assetsDir, file).replaceAll("\\", "/")}`);
  await page.screenshot({
    path: join(assetsDir, file.replace(/\.svg$/, ".png")),
    animations: "disabled",
    omitBackground: true,
  });
}

await browser.close();
console.log(`Rendered ${svgFiles.length} SVG assets to PNG.`);
