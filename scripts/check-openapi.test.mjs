import { test } from "node:test";
import assert from "node:assert/strict";
import { validateOpenApiContracts } from "./check-openapi.mjs";

const noDrifts = {};
const emptyOpenApi = { paths: {} };
const tick = String.fromCharCode(96);

test("checker rejects a documented error code that no handler or test emits", () => {
  const docsApi = ["### Error codes", "| Code | HTTP | Description |", "|---|---|---|", "| " + tick + "DEAD_CODE" + tick + " | 409 | old |", "", "---"].join("\n");
  const problems = validateOpenApiContracts({
    errorCodesSource: "export const API_ERRORS = {\n  DEAD_CODE: { status: 409 },\n};",
    docsApi, emittedSources: "", openapi: emptyOpenApi, knownDrifts: noDrifts,
  });
  assert.ok(problems.some((problem) => problem.includes("never emitted") && problem.includes("DEAD_CODE")));
});

test("checker rejects a defined error code missing from the documentation table", () => {
  const docsApi = ["### Error codes", "| Code | HTTP | Description |", "|---|---|---|", "", "---"].join("\n");
  const problems = validateOpenApiContracts({
    errorCodesSource: "export const API_ERRORS = {\n  UNDOCUMENTED_CODE: { status: 500 },\n};",
    docsApi, emittedSources: 'apiError(res, "UNDOCUMENTED_CODE");',
    openapi: emptyOpenApi, knownDrifts: noDrifts,
  });
  assert.ok(problems.some((problem) => problem.includes("missing from docs/api.md") && problem.includes("UNDOCUMENTED_CODE")));
});

test("checker rejects a list response missing a pagination field returned by its handler", () => {
  const openapi = { paths: { "/items": { get: { responses: { "200": { content: { "application/json": {
    schema: { type: "object", properties: { items: { type: "array" } } },
  } } } } } } } };
  const problems = validateOpenApiContracts({
    errorCodesSource: "", docsApi: "", emittedSources: "", openapi,
    paginationRequirements: { "/items": ["hasMore"] }, knownDrifts: noDrifts,
  });
  assert.ok(problems.some((problem) => problem.includes("GET /items") && problem.includes("hasMore")));
});

test("checker rejects a list endpoint omitting limit or offset query parameter", () => {
  const openapi = {
    paths: {
      "/items": {
        get: {
          parameters: [{ name: "limit", in: "query", schema: { type: "integer" } }],
          responses: {
            "200": {
              content: {
                "application/json": {
                  schema: { type: "object", properties: { items: { type: "array" }, hasMore: { type: "boolean" } } },
                },
              },
            },
          },
        },
      },
    },
  };
  const problems = validateOpenApiContracts({
    errorCodesSource: "",
    docsApi: "",
    emittedSources: "",
    openapi,
    paginationRequirements: { "/items": ["hasMore"] },
    paginationQueryPaths: ["/items"],
    knownDrifts: noDrifts,
  });
  assert.ok(problems.some((problem) => problem.includes("GET /items") && problem.includes("offset")));
});
