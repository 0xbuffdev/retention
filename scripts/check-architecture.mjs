import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";

const root = resolve("src");
const files = readdirSync(root, { recursive: true })
  .filter((name) => name.endsWith(".ts") && !name.endsWith(".d.ts"))
  .map((name) => join(root, name))
  .sort();
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const errors = [];
// A deliberately conservative guard on ambient capabilities. It supplements, not replaces,
// code review and behavioral tests.
const forbidden = new Set([
  "Date",
  "Intl",
  "performance",
  "crypto",
  "process",
  "globalThis",
  "window",
  "document",
  "navigator",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "setTimeout",
  "setInterval",
  "queueMicrotask",
  "eval",
  "Function",
  "random",
  "localeCompare",
  "toLocaleString",
  "toLocaleDateString",
  "toLocaleTimeString",
]);
const graph = new Map();
const layer = (file) => relative(root, file).split(sep)[0];
const allowed = {
  contracts: ["contracts"],
  "errors.ts": ["contracts"],
  validation: ["validation", "contracts", "errors.ts", "time", "events"],
  time: ["time", "contracts", "errors.ts"],
  events: ["events", "contracts", "errors.ts"],
  replay: [
    "replay",
    "contracts",
    "errors.ts",
    "validation",
    "events",
    "scheduling",
    "readiness",
    "explanation",
  ],
  scheduling: ["scheduling", "contracts", "errors.ts", "time"],
  readiness: ["readiness", "contracts", "errors.ts"],
  priority: ["priority", "contracts", "errors.ts", "validation"],
  explanation: ["explanation", "contracts", "errors.ts"],
};

if (Object.keys(manifest.exports ?? {}).join() !== ".") {
  errors.push("Only the explicit root export is allowed.");
}
for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
  if (Object.keys(manifest[field] ?? {}).length > 0) {
    errors.push(`Unexpected runtime dependency field: ${field}`);
  }
}

for (const file of files) {
  const name = relative(root, file);
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const edges = [];
  graph.set(file, edges);
  const from = layer(file);
  if (from !== "index.ts" && !Object.hasOwn(allowed, from)) {
    errors.push(`Unknown source layer: ${name}`);
  }

  function addImport(specifier) {
    if (!specifier || !ts.isStringLiteralLike(specifier)) {
      errors.push(`Nonliteral import: ${name}`);
      return;
    }
    const value = specifier.text;
    if (!value.startsWith("./") && !value.startsWith("../")) {
      errors.push(`External import in core: ${name} -> ${value}`);
      return;
    }
    const target = resolve(dirname(file), value);
    const found = [target, `${target}.ts`].find((candidate) => files.includes(candidate));
    if (!found) {
      errors.push(`Unresolved or out-of-source import: ${name} -> ${value}`);
      return;
    }
    const to = layer(found);
    if (to === "index.ts" || (from !== "index.ts" && !allowed[from]?.includes(to))) {
      errors.push(`Forbidden layer edge: ${name} -> ${relative(root, found)}`);
    }
    if (
      from === "validation" &&
      to === "events" &&
      relative(root, found) !== join("events", "identity.ts")
    ) {
      errors.push(`Validation may use only event identity helpers: ${name}`);
    }
    edges.push(found);
  }

  function visit(node) {
    if (ts.isIdentifier(node) && forbidden.has(node.text)) {
      errors.push(`Forbidden ambient capability: ${name} -> ${node.text}`);
    }
    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      forbidden.has(node.argumentExpression.text)
    ) {
      errors.push(`Forbidden ambient capability: ${name} -> ${node.argumentExpression.text}`);
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) {
        addImport(node.moduleSpecifier);
      }
      if (from === "index.ts" && ts.isExportDeclaration(node) && !node.exportClause) {
        errors.push("Root exports must be explicit.");
      }
    } else if (ts.isImportEqualsDeclaration(node)) {
      errors.push(`Import-equals is not supported: ${name}`);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      addImport(node.argument.literal);
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        errors.push(`Dynamic import in pure core: ${name}`);
      }
      if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
        errors.push(`CommonJS import in core: ${name}`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

const visited = new Set();
const active = new Set();
function walk(file) {
  if (active.has(file)) {
    errors.push(`Import cycle at ${relative(root, file)}`);
    return;
  }
  if (visited.has(file)) {
    return;
  }
  active.add(file);
  for (const next of graph.get(file) ?? []) {
    walk(next);
  }
  active.delete(file);
  visited.add(file);
}
for (const file of files) {
  walk(file);
}
if (!graph.has(join(root, "index.ts"))) {
  errors.push("Missing public entry point.");
}
if (errors.length > 0) {
  throw new Error(errors.join("\n"));
}
console.log(`Architecture checks passed (${files.length} source files).`);
