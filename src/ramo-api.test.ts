import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RamoApi, RamoApiError } from "./ramo-api.ts";

interface RecordedRequest {
  url: string;
  init?: RequestInit;
}

/** fetch falso: grava as requisições e devolve uma resposta fixa. */
class FakeFetch {
  readonly requests: RecordedRequest[] = [];
  private readonly status: number;
  private readonly body: unknown;

  constructor(status: number, body: unknown) {
    this.status = status;
    this.body = body;
  }

  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    this.requests.push({ url, init });
    return new Response(JSON.stringify(this.body), { status: this.status });
  };
}

describe("RamoApi", () => {
  it("ação vai por POST com cabeçalho x-ramo e repo no corpo", async () => {
    const fake = new FakeFetch(200, { ok: true, output: "" });
    await new RamoApi(fake.fetch).action("/r", "checkout", { alvo: "main", tipo: "local" });
    const [request] = fake.requests;
    assert.equal(request.url, "/api/acao");
    assert.equal((request.init?.headers as Record<string, string>)["x-ramo"], "1");
    assert.deepEqual(JSON.parse(String(request.init?.body)), { alvo: "main", tipo: "local", repo: "/r", acao: "checkout" });
  });

  it("diff monta a query só com os campos presentes", async () => {
    const fake = new FakeFetch(200, { diff: "x" });
    const text = await new RamoApi(fake.fetch).diff("/r", { source: "commit", path: "a b.ts", revision: "abc", parents: ["p1"] });
    assert.equal(text, "x");
    assert.equal(fake.requests[0].url, "/api/diff?repo=%2Fr&origem=commit&caminho=a+b.ts&revisao=abc&pais=p1");
  });

  it("erro do servidor vira RamoApiError com a mensagem dele", async () => {
    const fake = new FakeFetch(409, { erro: "conflito em a.ts" });
    await assert.rejects(new RamoApi(fake.fetch).status("/r"), (error: unknown) => error instanceof RamoApiError && error.message === "conflito em a.ts" && error.status === 409);
  });
});
