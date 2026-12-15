import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contentTypeFor, resolveInsideRoot } from "./static-files.ts";

describe("arquivos estáticos", () => {
  it("resolve / para index.html e bloqueia saída da pasta", () => {
    assert.equal(resolveInsideRoot("/dist", "/"), "/dist/index.html");
    assert.equal(resolveInsideRoot("/dist", "/fonts/a.woff2"), "/dist/fonts/a.woff2");
    assert.equal(resolveInsideRoot("/dist", "/../segredo"), null);
    assert.equal(resolveInsideRoot("/dist", "/%2e%2e/segredo"), null);
  });

  it("escolhe content-type pela extensão", () => {
    assert.equal(contentTypeFor("/a.woff2"), "font/woff2");
    assert.equal(contentTypeFor("/a.JS"), "text/javascript; charset=utf-8");
    assert.equal(contentTypeFor("/a.xyz"), "application/octet-stream");
  });
});
