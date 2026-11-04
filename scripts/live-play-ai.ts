// Read only Chromium WAL settings. Never writes or prints credentials.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createProviderFromSettings } from "../packages/ai/src/providers.js";
import { normalizeAiSettings } from "../packages/ai/src/settings.js";
import { proposePlayCharacterStats, proposePlayAdaptation } from "../packages/ai/src/play.js";
import { systemStats } from "../packages/core/src/index.js";

const dir = join(process.env.LOCALAPPDATA!, "ai.libris.desktop", "EBWebView", "Default", "Local Storage", "leveldb");
let newest = -1n;
let raw: unknown;
function batch(data: Buffer) {
  if (data.length < 12) return;
  const sequence = data.readBigUInt64LE(0);
  const count = data.readUInt32LE(8);
  let at = 12;
  function slice() {
    let length = 0, shift = 0, byte;
    do { if (at >= data.length || shift > 28) throw new Error("Invalid WAL"); byte = data[at++]; length += (byte & 127) * 2 ** shift; shift += 7; } while (byte & 128);
    if (at + length > data.length) throw new Error("Invalid WAL");
    const result = data.subarray(at, at + length); at += length; return result;
  }
  for (let i = 0; i < count; i++) {
    const tag = data[at++]; if (tag !== 0 && tag !== 1) throw new Error("Invalid WAL");
    const key = slice(); const value = tag ? slice() : undefined;
    if (!key.toString("latin1").endsWith("\x01libris.ai.settings")) continue;
    const seq = sequence + BigInt(i); if (seq <= newest) continue;
    newest = seq;
    raw = value ? JSON.parse(value.subarray(1).toString(value[0] === 0 ? "utf16le" : "latin1")) : undefined;
  }
}
for (const file of readdirSync(dir).filter(f => /^\d+\.log$/.test(f))) {
  const bytes = readFileSync(join(dir,file)); let fragments: Buffer[] = [];
  for (let block = 0; block < bytes.length; block += 32768) {
    let offset = block;
    const end = Math.min(block + 32768, bytes.length);
    while (offset + 7 <= end) {
      const length = bytes.readUInt16LE(offset + 4), type = bytes[offset + 6];
      if (offset + 7 + length > end || !type) break;
      const data = bytes.subarray(offset + 7, offset + 7 + length); offset += 7 + length;
      if (type === 1) batch(data);
      else if (type === 2) fragments = [data];
      else if (type === 3) fragments.push(data);
      else if (type === 4) { fragments.push(data); batch(Buffer.concat(fragments)); fragments = []; }
    }
  }
}
if (!raw) throw new Error("No current AI settings in WAL; no network request sent");
const settings = normalizeAiSettings(raw);
const summary = {provider:settings.provider, model:settings.model, endpoint:settings.baseUrl ? new URL(settings.baseUrl).origin : "default", credentialPresent:Boolean(settings.apiKey)};
console.log(JSON.stringify(summary));
if (!process.argv.includes("--run")) process.exit(0);
if (settings.provider === "mock") throw new Error("Mock is not a live AI provider");
const memory = new Map<string,string>();
Object.defineProperty(globalThis,"localStorage",{value:{
  getItem:(key:string) => memory.get(key) ?? null,
  setItem:(key:string,value:string) => memory.set(key,String(value)),
  removeItem:(key:string) => memory.delete(key), clear:() => memory.clear(),
}});
const provider = createProviderFromSettings(settings);
const report: unknown[] = [];
async function check(name: string, task: () => Promise<unknown>) {
  const started = Date.now();
  try { const result = await task(); const entry = {name,ok:true,seconds:Math.round((Date.now()-started)/1000),result}; report.push(entry); console.log(JSON.stringify(entry)); }
  catch (e) {
    // Avoid echoing provider error bodies/URLs, which can contain credentials.
    const message = String(e);
    const safeMessage = message.split(settings.apiKey || "__no_key__").join("[redacted]").split(encodeURIComponent(settings.apiKey || "__no_key__")).join("[redacted]").replace(/([?&]key=)[^&\s"']+/gi,"$1[redacted]").slice(0,700);
    const entry = {name,ok:false,seconds:Math.round((Date.now()-started)/1000),message:safeMessage,category:/429|quota|rate limit/i.test(message) ? "quota" : /401|403|API key/i.test(message) ? "authentication" : /budget|attribute|starting scores|JSON|Unexpected|assignments|explanation/i.test(message) ? "invalid-structured-response" : "request-failed"};
    report.push(entry); console.log(JSON.stringify(entry));
  }
}
for (const system of ["dnd-2024-basic", "gurps4-basic", "fuzion-basic"] as const) {
  if (process.argv.includes("--one") && system !== "dnd-2024-basic") continue;
  if (process.argv.includes("--gurps") && system !== "gurps4-basic") continue;
  await check(system, async () => {
    const result = await proposePlayCharacterStats(provider, {
      character:{system,stats:systemStats(system),items:[],mechanics:{version:"2",skills:[],...(system === "dnd-2024-basic" ? {level:1} : {})}},
      scores:system === "dnd-2024-basic" ? [15,14,13,12,10,8] : [],role:"Осторожный разведчик, который предпочитает наблюдение грубой силе",language:"ru",rulesBased:true,
      ...(system === "gurps4-basic" ? {attributeBudget:50} : system === "fuzion-basic" ? {attributeBudget:40} : {}),
    }, AbortSignal.timeout(90000));
    return {stats:result.character.stats.map(s => ({id:s.id,value:s.initial})),points:result.attributeCost?.total,repaired:result.repaired};
  });
}
if (!process.argv.includes("--one") && !process.argv.includes("--gurps")) await check("play-scenario",async () => {
  const result = await proposePlayAdaptation(provider, {scenarioId:"live-probe",scenarioVersion:"1",role:"Хранитель маяка",canonMode:"canon",language:"ru",initialDiscoveredFacts:["fact"],knowledge:{sourceBookId:"synthetic",characters:[],timeline:[],facts:[{id:"fact",bookId:"synthetic",text:"На острове стоит маяк. Запасной фонарь лежит в сарае.",chapterIndex:0,spoiler:false,confirmed:true,createdAt:0,updatedAt:0}]}},AbortSignal.timeout(90000));
  return {scenes:result.scenario.scenes.length,quality:result.quality?.status};
});
writeFileSync("docs/live-ai-probe.json",JSON.stringify({checkedAt:new Date().toISOString(),...summary,tests:report},null,2));
