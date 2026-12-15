import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeRepoLists, normalizeForSearch, searchRepos } from "./repo-search.ts";

const repo = (path: string) => ({ path, name: path.split("/").at(-1) ?? "" });

describe("busca de repositórios", () => {
  it("junta recentes e encontrados sem repetir", () => {
    const merged = mergeRepoLists([repo("/h/ramo")], [repo("/h/neon"), repo("/h/ramo")]);
    assert.deepEqual(merged.map((item) => [item.name, item.recent]), [["ramo", true], ["neon", false]]);
  });

  it("ignora acento e maiúscula", () => {
    assert.equal(normalizeForSearch("Órbita"), "orbita");
    const items = mergeRepoLists([], [repo("/h/Órbita")]);
    assert.equal(searchRepos(items, "orb")[0].name, "Órbita");
  });

  it("ordena: nome começa > nome contém > só caminho; vazio devolve tudo", () => {
    const items = mergeRepoLists([], [repo("/h/src/site-ana"), repo("/h/ana-site"), repo("/h/ana/projeto"), repo("/h/outro")]);
    assert.deepEqual(searchRepos(items, "ana").map((item) => item.path), ["/h/ana-site", "/h/src/site-ana", "/h/ana/projeto"]);
    assert.equal(searchRepos(items, "  ").length, 4);
  });

  it("várias palavras precisam aparecer todas (nome ou caminho)", () => {
    const items = mergeRepoLists([], [repo("/h/clientes/ana-site"), repo("/h/ana-app")]);
    assert.deepEqual(searchRepos(items, "clientes ana").map((item) => item.name), ["ana-site"]);
  });
});
