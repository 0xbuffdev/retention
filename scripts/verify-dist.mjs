import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const entry = manifest.exports["."];
if (entry.types !== "./dist/index.d.ts" || entry.import !== "./dist/index.js") {
  throw new Error("Unexpected root export map.");
}
const expected = ["index.d.ts", "index.js", "index.js.map"];
const actual = readdirSync("dist").sort();
if (actual.join() !== expected.join()) {
  throw new Error(`Unexpected distribution files: ${actual.join(", ")}`);
}
for (const name of expected) {
  if (!statSync(resolve("dist", name)).isFile()) {
    throw new Error(`Expected a regular file: ${name}`);
  }
}
await import(pathToFileURL(resolve(entry.import)).href);
console.log("Distribution exports and ESM import verified.");
