import { readFile, writeFile, readdir, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const pnpm = path.join(root, "node_modules/.pnpm");
const pkg = (await readdir(pnpm)).find(n => n.startsWith("@napi-rs+canvas@"));
if (!pkg) throw new Error("Install the project's @napi-rs/canvas toolchain first");
const { createCanvas, loadImage } = createRequire(import.meta.url)(path.join(pnpm, pkg, "node_modules/@napi-rs/canvas"));
const base = path.join(root, "apps/desktop/public/brand");
const icon = await loadImage(await readFile(path.join(base, "classic/icon.svg")));
const banner = await loadImage(await readFile(path.join(base, "classic/banner.svg")));
async function png(file, w, h, source, fill) {
  const canvas = createCanvas(w,h), ctx = canvas.getContext("2d");
  if (fill) {ctx.fillStyle = fill; ctx.fillRect(0,0,w,h);}
  const scale = Math.min(w/source.width, h/source.height);
  ctx.drawImage(source, (w-source.width*scale)/2, (h-source.height*scale)/2, source.width*scale,source.height*scale);
  await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file,canvas.toBuffer("image/png"));
}
for (const size of [48,72,96,128,192,512]) await png(path.join(base,`web/icons/maskable/maskable-${size}.png`),size,size,icon,"#15362b");
await png(path.join(base,"classic/banner.png"),1200,480,banner);
await png(path.join(base,"classic/icon.png"),1024,1024,icon);
for(const preset of ["web","store"]) {
  const dir=path.join(base,preset,"banners");
  for(const name of await readdir(dir)) {
    const match=name.match(/(\d+)x(\d+)\.png$/); if(!match) continue;
    await png(path.join(dir,name),Number(match[1]),Number(match[2]),banner,"#15362b");
  }
  const manifest={engineId:"libris-classic-vector-v1",exportedAt:new Date().toISOString(),presetId:preset,files:[]};
  async function scan(dir) {for(const entry of await readdir(dir,{withFileTypes:true})) {const file=path.join(dir,entry.name);if(entry.isDirectory()) await scan(file);else if(entry.name.endsWith(".png")){const data=await readFile(file);manifest.files.push({relativePath:path.relative(base,file).replaceAll("\\","/"),sha256:createHash("sha256").update(data).digest("hex"),bytes:data.length});}}}
  await scan(path.join(base,preset));
  await writeFile(path.join(base,preset,"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
}
console.log("Classic banner, web icons and store exports refreshed.");
