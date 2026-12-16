import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readOpenRequest } from "./open-request.ts";

describe("readOpenRequest", () => {
  it("returns the decoded folder path", () => {
    assert.equal(readOpenRequest("?open=%2FUsers%2Fme%2Fminha%20api"), "/Users/me/minha api");
  });

  it("returns null when the parameter is missing or blank", () => {
    assert.equal(readOpenRequest(""), null);
    assert.equal(readOpenRequest("?other=1"), null);
    assert.equal(readOpenRequest("?open=%20"), null);
  });
});
