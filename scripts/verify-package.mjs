import assert from "node:assert/strict";
import { execFile, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const execute = promisify(execFile);
const nodeDir = path.dirname(process.execPath);
const npmEntry = [
  path.join(nodeDir, "node_modules/npm/bin/npm-cli.js"),
  path.join(nodeDir, "../lib/node_modules/npm/bin/npm-cli.js"),
  path.join(nodeDir, "../node_modules/npm/bin/npm-cli.js"),
].find((candidate) => existsSync(candidate));
assert.ok(npmEntry, "Use Node.js with its bundled npm CLI");

function run(args, cwd) {
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      npm_config_offline: "true",
      npm_config_audit: "false",
      npm_config_fund: "false",
      npm_config_update_notifier: "false",
    },
    timeout: 120_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(result.error?.message || result.stderr || result.stdout || "Command failed");
  }
  return result.stdout;
}

const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
assert.equal(manifest.name, "@0xbuff/retention");
assert.equal(manifest.private, false);
assert.match(manifest.version, /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/);
assert.equal(manifest.license, "Apache-2.0");
assert.equal(manifest.type, "module");
assert.deepEqual(manifest.publishConfig, {
  access: "public",
  registry: "https://registry.npmjs.org/",
});
assert.deepEqual(manifest.exports, {
  ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
});
for (const field of [
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
  "bundledDependencies",
  "bundleDependencies",
]) {
  assert.equal(Object.keys(manifest[field] ?? {}).length, 0, field);
}
for (const script of [
  "preinstall",
  "install",
  "postinstall",
  "prepare",
  "prepack",
  "postpack",
  "prepublish",
  "prepublishOnly",
  "publish",
  "postpublish",
]) {
  assert.ok(!Object.hasOwn(manifest.scripts, script), script);
}
const allowed = [
  "CHANGELOG.md",
  "COPYRIGHT.md",
  "LICENSE",
  "README.md",
  "dist/index.d.ts",
  "dist/index.js",
  "package.json",
];

async function listFiles(directory, prefix = "") {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix + entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path.join(directory, entry.name), `${relative}/`)));
    } else {
      assert.ok(entry.isFile(), "Unexpected non-file package entry");
      files.push(relative);
    }
  }
  return files;
}

function inspectModule(file, contents) {
  assert.doesNotMatch(contents, /sourceMappingURL\s*=|sourceURL\s*=|"sourcesContent"\s*:/);
  const ast = ts.createSourceFile(file, contents, ts.ScriptTarget.Latest, true);
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      assert.ok(!node.moduleSpecifier, "Unexpected dependency in packed module");
    }
    assert.ok(!ts.isImportEqualsDeclaration(node), "Import equals in packed module");
    assert.ok(!ts.isImportTypeNode(node), "External type import in packed module");
    if (ts.isCallExpression(node)) {
      assert.notEqual(node.expression.kind, ts.SyntaxKind.ImportKeyword, "Dynamic import");
      if (ts.isIdentifier(node.expression)) {
        assert.notEqual(node.expression.text, "require");
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.equal(ast.referencedFiles.length, 0);
  assert.equal(ast.typeReferenceDirectives.length, 0);
}

async function verifyBrowser(browser, consumerDir, installed) {
  const files = new Map([
    [
      "/",
      [
        "text/html",
        `<!doctype html><html><head><meta charset="utf-8"><script type="importmap">{"imports":{"@0xbuff/retention":"/retention.js"}}</script></head><body data-result="pending"><script type="module" src="/run.js"></script></body></html>`,
      ],
    ],
    [
      "/run.js",
      [
        "text/javascript",
        'import "/consumer.js"; import "/quick-start.js"; await fetch("/passed", { method: "POST" });',
      ],
    ],
    ["/retention.js", ["text/javascript", await readFile(path.join(installed, "dist/index.js"))]],
    [
      "/consumer.js",
      ["text/javascript", await readFile(path.join(consumerDir, "compiled/consumer.js"))],
    ],
    [
      "/quick-start.js",
      ["text/javascript", await readFile(path.join(consumerDir, "compiled/quick-start.js"))],
    ],
  ]);
  let report;
  const passed = new Promise((resolve) => {
    report = resolve;
  });
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    if (request.method === "POST" && request.url === "/passed") {
      response.writeHead(204).end();
      report();
      return;
    }
    const resource = files.get(request.url);
    if (request.method !== "GET" || !resource) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "Content-Type": resource[0],
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self' 'unsafe-inline'; connect-src 'self'",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(resource[1]);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const { stdout: version } = await execute(browser, ["--version"], { timeout: 10_000 });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const child = spawn(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--disable-background-networking",
        "--no-first-run",
        "--no-default-browser-check",
        "--no-proxy-server",
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
        `--user-data-dir=${path.join(consumerDir, "browser-profile")}`,
        `http://127.0.0.1:${address.port}/`,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    let diagnostics = "";
    child.stderr.on("data", (chunk) => {
      diagnostics = (diagnostics + chunk.toString()).slice(-8192);
    });
    let timer;
    const failed = new Promise((_, reject) => {
      child.once("error", reject);
      child.once("exit", (code) => {
        reject(new Error(`Browser exited (${code}): ${diagnostics}`));
      });
      timer = setTimeout(() => {
        reject(new Error(`Browser did not report success: ${requests.join(", ")}\n${diagnostics}`));
      }, 60_000);
    });
    try {
      await Promise.race([passed, failed]);
    } finally {
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) {
        const exited = new Promise((resolve) => child.once("exit", resolve));
        if (child.kill()) {
          await exited;
        }
      }
    }
    console.log(`Packed browser consumer passed: ${version.trim()}`);
    return version.trim();
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

const workspace = await mkdtemp(path.join(tmpdir(), "retention-consumer-"));
try {
  const archiveDir = path.join(workspace, "archive");
  const consumerDir = path.join(workspace, "consumer");
  await mkdir(archiveDir);
  await mkdir(consumerDir);
  const packed = JSON.parse(
    run(
      [
        npmEntry,
        "pack",
        "--offline",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        archiveDir,
      ],
      root,
    ),
  );
  assert.equal(packed.length, 1);
  const item = packed[0];
  assert.equal(item.name, manifest.name);
  assert.equal(item.version, manifest.version);
  assert.match(item.filename, /^[A-Za-z0-9._-]+\.tgz$/);
  assert.deepEqual(item.files.map((file) => file.path).sort(), allowed);
  const archive = path.join(archiveDir, item.filename);
  const bytes = await readFile(archive);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const integrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
  assert.equal(item.integrity, integrity);
  assert.equal(item.size, bytes.length);
  await writeFile(
    path.join(consumerDir, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  run(
    [
      npmEntry,
      "install",
      "--offline",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--no-package-lock",
      "--no-save",
      "--omit=dev",
      archive,
    ],
    consumerDir,
  );
  const modules = path.join(consumerDir, "node_modules");
  assert.deepEqual(
    (await readdir(modules)).filter((name) => !name.startsWith(".")),
    ["@0xbuff"],
  );
  assert.deepEqual(await readdir(path.join(modules, "@0xbuff")), ["retention"]);
  const installed = path.join(modules, "@0xbuff/retention");
  assert.deepEqual(
    JSON.parse(await readFile(path.join(installed, "package.json"), "utf8")),
    manifest,
  );
  assert.deepEqual((await listFiles(installed)).sort(), allowed);
  for (const file of allowed) {
    if (file !== "package.json") {
      assert.deepEqual(
        await readFile(path.join(installed, file)),
        await readFile(path.join(root, file)),
        file,
      );
    }
  }
  for (const file of ["dist/index.js", "dist/index.d.ts"]) {
    inspectModule(file, await readFile(path.join(installed, file), "utf8"));
  }
  assert.match(
    await readFile(path.join(installed, "LICENSE"), "utf8"),
    /Apache License\s+Version 2\.0/,
  );
  assert.match(
    await readFile(path.join(installed, "COPYRIGHT.md"), "utf8"),
    /Copyright 2026 0xBUFF/,
  );
  const readme = await readFile(path.join(installed, "README.md"), "utf8");
  const quickStart = readme.match(/## Quick start\n[\s\S]*?```ts\n([\s\S]*?)\n```/);
  assert.ok(quickStart?.[1], "README quick start missing");
  await writeFile(path.join(consumerDir, "quick-start.ts"), quickStart[1]);
  await copyFile(
    path.join(root, "tests/consumer/consumer.ts"),
    path.join(consumerDir, "consumer.ts"),
  );
  run(
    [
      require.resolve("typescript/bin/tsc"),
      "--strict",
      "--exactOptionalPropertyTypes",
      "--noUncheckedIndexedAccess",
      "--noEmitOnError",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      "--lib",
      "ES2022,DOM",
      "--outDir",
      "compiled",
      "consumer.ts",
      "quick-start.ts",
    ],
    consumerDir,
  );
  console.log(run(["compiled/consumer.js"], consumerDir));
  console.log(run(["compiled/quick-start.js"], consumerDir));
  const browser = process.env.RETENTION_BROWSER
    ? await verifyBrowser(process.env.RETENTION_BROWSER, consumerDir, installed)
    : null;
  console.log(`Verified archive SHA-256: ${sha256}`);
  if (process.env.RETENTION_CANDIDATE_SHA) {
    const git = (args) => {
      const result = spawnSync("git", args, { cwd: root, encoding: "utf8", timeout: 10_000 });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    const commit = git(["rev-parse", "HEAD"]);
    assert.match(commit, /^[a-f0-9]{40}$/);
    assert.equal(commit, process.env.RETENTION_CANDIDATE_SHA);
    assert.equal(git(["status", "--porcelain", "--untracked-files=all"]), "");
    const output = path.join(root, ".candidate");
    await rm(output, { recursive: true, force: true });
    await mkdir(output);
    await copyFile(archive, path.join(output, item.filename));
    await writeFile(
      path.join(output, "evidence.json"),
      `${JSON.stringify(
        {
          commit,
          name: item.name,
          version: item.version,
          filename: item.filename,
          sha256,
          integrity,
          bytes: bytes.length,
          files: allowed,
          node: process.version,
          platform: process.platform,
          browser,
          checks: [
            "archive",
            "offline-install",
            "typescript",
            "node",
            ...(browser ? ["browser"] : []),
          ],
        },
        null,
        2,
      )}\n`,
    );
  }
} finally {
  await rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
