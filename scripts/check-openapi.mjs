#!/usr/bin/env node
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const fail = (msg) => { console.error("openapi check failed: " + msg); process.exit(1); };

const KNOWN_DRIFTS = {
  "#386": {
    deadDocumentedCodes: ["AGENT_STATUS_CONFLICT"],
    missingDocumentationCodes: ["POLICY_UNAVAILABLE", "POLICY_DENIED", "APPROVAL_CONFLICT", "INTERNAL_ERROR"],
  },
};

function collectTextFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectTextFiles(path);
    if (entry.name === "error-codes.ts") return [];
    return /\.(ts|tsx|js|mjs)$/.test(entry.name) ? [readFileSync(path, "utf8")] : [];
  }).join("\n");
}

export function validateOpenApiContracts({
  errorCodesSource, docsApi, emittedSources, openapi,
  paginationRequirements = {}, paginationDocFields = [], paginationQueryPaths = [], knownDrifts = {},
}) {
  const problems = [];
  const defined = new Set([...errorCodesSource.matchAll(/^\s{2}([A-Z][A-Z0-9_]+):\s*\{/gm)].map((m) => m[1]));
  const tableStart = docsApi.indexOf("### Error codes");
  const separator = tableStart < 0 ? -1 : docsApi.indexOf("\n---", tableStart);
  const errorTable = tableStart < 0 ? "" : docsApi.slice(tableStart, separator < 0 ? docsApi.length : separator);
  const documented = new Set([...errorTable.matchAll(/\|\s*\x60([A-Z][A-Z0-9_]+)\x60\s*\|/g)].map((m) => m[1]));
  const referenced = new Set([...emittedSources.matchAll(/\b[A-Z][A-Z0-9_]+\b/g)].map((m) => m[0]));
  const deadAllowed = new Set(knownDrifts["#386"]?.deadDocumentedCodes ?? []);
  const missingDocsAllowed = new Set(knownDrifts["#386"]?.missingDocumentationCodes ?? []);

  for (const code of documented) {
    if (!defined.has(code)) problems.push("documented error code is not defined: " + code);
    if (!referenced.has(code) && !deadAllowed.has(code)) problems.push("documented error code is never emitted by a handler or test: " + code);
  }
  for (const code of defined) {
    if (!documented.has(code) && !missingDocsAllowed.has(code)) problems.push("defined error code is missing from docs/api.md: " + code);
  }

  const paginationAllowed = knownDrifts["#387"]?.paginationFields ?? {};
  for (const [path, fields] of Object.entries(paginationRequirements)) {
    const schema = openapi.paths?.[path]?.get?.responses?.["200"]?.content?.["application/json"]?.schema;
    const properties = new Set(Object.keys(schema?.properties ?? {}));
    for (const field of fields) {
      if (!properties.has(field) && !(paginationAllowed[path] ?? []).includes(field)) {
        problems.push("GET " + path + " response omits handler pagination field: " + field);
      }
    }
  }
  const paginationDocAllowed = new Set(knownDrifts["#387"]?.paginationDocFields ?? []);
  for (const field of paginationDocFields) {
    if (!docsApi.includes(field) && !paginationDocAllowed.has(field)) problems.push("docs/api.md omits pagination field: " + field);
  }
  for (const path of paginationQueryPaths) {
    const params = openapi.paths?.[path]?.get?.parameters ?? [];
    for (const requiredParam of ["limit", "offset"]) {
      const found = params.find((p) => p.in === "query" && p.name === requiredParam);
      if (!found) {
        problems.push("GET " + path + " omits query parameter: " + requiredParam);
      }
    }
  }
  return problems;
}

function main() {
  const tests = spawnSync(process.execPath, ["--test", join(root, "scripts", "check-openapi.test.mjs")], { cwd: root, encoding: "utf8" });
  if (tests.status !== 0) fail("checker regression tests failed\n" + (tests.stdout ?? "") + (tests.stderr ?? ""));

  const src = read("apps/api/src/index.ts");
  const served = new Set();
  const norm = (p) => p.replace(/\{[^}]+\}/g, "{}");
  const add = (m, p) => served.add(m + " " + norm(p));
  for (const m of src.matchAll(/method === "([A-Z]+)" && url === "([^"]+)"/g)) add(m[1], m[2]);
  for (const m of src.matchAll(/method === "([A-Z]+)" && (\/\^[^\n]*?\$\/)\.test\(url\)/g)) {
    const p = m[2].slice(2, -2).replace(/\(\\\?\.\*\)\?/g, "").replace(/\\\//g, "/");
    const alt = p.match(/\(([a-z|]+)\)$/);
    const variants = alt ? alt[1].split("|").map((a) => p.replace(alt[0], a)) : [p];
    for (const v of variants) add(m[1], v.replace(/\[\^\/\]\+/g, "{}"));
  }
  if (served.size === 0) fail("no served routes found; router format changed, update this script");

  let doc;
  try { doc = JSON.parse(read("openapi/openapi.json")); } catch (e) { fail("openapi/openapi.json does not parse: " + e.message); }
  if (!/^3\./.test(doc.openapi ?? "")) fail("missing OpenAPI 3.x version");
  const documentedRoutes = new Set();
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const [method, operation] of Object.entries(item)) {
      documentedRoutes.add(method.toUpperCase() + " " + norm(path));
      if (!operation.responses || !Object.keys(operation.responses).length) fail(method + " " + path + " has no responses");
    }
  }

  const auth = read("apps/api/src/auth.ts");
  const authServed = new Set([...auth.matchAll(/method === "([A-Z]+)" && path === "(\/auth\/[^"]+)"/g)].map((m) => m[1] + " " + m[2]));
  const excluded = new Set(doc["x-excluded-routes"]?.routes ?? []);
  const problems = [];
  for (const route of served) if (!documentedRoutes.has(route)) problems.push("served but not documented: " + route);
  for (const route of documentedRoutes) if (!served.has(route)) problems.push("documented but not served: " + route);
  for (const route of authServed) if (!excluded.has(route)) problems.push("auth route neither documented nor excluded: " + route);
  for (const route of excluded) if (!authServed.has(route)) problems.push("excluded route not served by auth.ts: " + route);

  const paginationRequirements = {
    "/agents": ["hasMore", "truncated", "total"],
    "/approvals": ["hasMore", "truncated", "total"],
    "/agents/{id}/approvals": ["hasMore"],
    "/agents/{id}/activity": ["hasMore"],
    "/activity": ["hasMore"],
    "/agents/{id}/schedules": ["hasMore"],
    "/agents/{id}/executions": ["hasMore"],
    "/executions": ["hasMore"],
    "/schedules": ["hasMore"],
  };
  problems.push(...validateOpenApiContracts({
    errorCodesSource: read("apps/api/src/error-codes.ts"),
    docsApi: read("docs/api.md"),
    emittedSources: collectTextFiles(join(root, "apps/api/src")) + "\n" + collectTextFiles(join(root, "apps/api/test")),
    openapi: doc,
    paginationRequirements,
    paginationDocFields: ["hasMore", "truncated", "total"],
    paginationQueryPaths: Object.keys(paginationRequirements),
    knownDrifts: KNOWN_DRIFTS,
  }));
  if (problems.length) fail("\n  " + problems.join("\n  "));
  console.log("openapi ok: " + documentedRoutes.size + " documented routes match " + served.size + " served routes; " + excluded.size + " /auth/* routes excluded; error-code and pagination contracts checked");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
