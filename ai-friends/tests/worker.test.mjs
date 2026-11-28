import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import worker from "../worker/index.mjs";
import { agents } from "../worker/agents.mjs";

const origin = "https://taranoxis.github.io";
const valid = {
  agentId: "NX-20260919-AREN",
  messages: [{ role: "user", content: "De unde vine un gând?" }],
  token: "test-token",
};

function request(data = valid, { path = "/chat", method = "POST", ...overrides } = {}) {
  return new Request("https://worker.example" + path, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.10",
      ...overrides,
    },
    ...(method === "POST" && { body: typeof data === "string" ? data : JSON.stringify(data) }),
  });
}

function setup(t) {
  const verify = t.mock.method(globalThis, "fetch", async () => Response.json({
    success: true, hostname: "taranoxis.github.io", action: "noxis_chat",
  }));
  const run = t.mock.fn(async () => ({
    choices: [{ message: { content: "Hai să urmărim cum apare un gând." } }],
  }));
  const limit = t.mock.fn(async () => ({ success: true }));
  return {
    verify, run, limit,
    env: { SITE_ORIGIN: origin, TURNSTILE_SECRET: "test-only", AI: { run }, CHAT_LIMIT: { limit } },
  };
}

test("all seven agents match Gallery names, portrait files and existing Archive IDs", async () => {
  const root = new URL("../../", import.meta.url);
  const html = await readFile(new URL("index.html", root), "utf-8");
  const entries = [...html.matchAll(/data-agent-id="([^"]+)"\s+data-name="([^"]+)"\s+data-role="[^"]+"\s+data-img="([^"]+)"/g)];
  assert.equal(entries.length, 7);
  assert.equal(agents.size, 7);
  const archivePages = await Promise.all(["", "nyra/", "nyxin/", "nyxer/", "ar-in/", "ar-on/", "aren/"]
    .map(path => readFile(new URL("archives/" + path + "index.html", root), "utf-8")));
  for (const [, id, name, image] of entries) {
    assert.equal(agents.get(id)[0], name);
    assert.ok(archivePages.some(page => page.includes("<code>" + id + "</code>")));
    assert.ok((await readFile(new URL(image, root))).length > 0);
  }
});

test("website preflight is allowed and an unrelated origin is denied", async t => {
  const { env, run, verify } = setup(t);
  const response = await worker.fetch(request(null, {
    method: "OPTIONS", "Access-Control-Request-Method": "POST",
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(response.headers.get("Access-Control-Allow-Headers"), "Content-Type");
  const denied = await worker.fetch(request(valid, { Origin: "https://unrelated.example" }), env);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(run.mock.callCount(), 0);
  assert.equal(verify.mock.callCount(), 0);
});

test("every agent passes bounded context to the online model with its own persona", async t => {
  const { env, run, verify } = setup(t);
  const messages = [
    ...valid.messages,
    { role: "assistant", content: "Putem analiza cum se formează." },
    { role: "user", content: "Dă-mi un exemplu." },
  ];
  for (const [agentId, [name]] of agents) {
    const response = await worker.fetch(request({ ...valid, agentId, messages }), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), { reply: "Hai să urmărim cum apare un gând." });
    const [model, params] = run.mock.calls.at(-1).arguments;
    assert.equal(model, "@cf/google/gemma-4-26b-a4b-it");
    assert.equal(params.messages[0].role, "system");
    assert.ok(params.messages[0].content.startsWith("You are " + name));
    assert.deepEqual(params.messages.slice(1), messages);
    assert.equal(params.max_completion_tokens, 3_000);
    assert.deepEqual(params.chat_template_kwargs, { enable_thinking: false });
    assert.equal(params.store, false);
  }
  const [verifyUrl, options] = verify.mock.calls[0].arguments;
  assert.equal(new URL(verifyUrl).hostname, "challenges.cloudflare.com");
  assert.equal(options.body.get("response"), valid.token);
});

test("malformed or over-limit input never reaches the online services", async t => {
  const { env, run, verify, limit } = setup(t);
  for (const data of ["{", null, [], { ...valid, agentId: "__proto__" },
    { ...valid, token: "" },
    { ...valid, messages: [{ role: "system", content: "Other role" }] },
    { ...valid, messages: [{ role: "user", content: "x".repeat(4_001) }] },
    { ...valid, messages: Array(7).fill(valid.messages[0]) }]) {
    assert.equal((await worker.fetch(request(data), env)).status, 400);
  }
  for (const attachment of [
    { name: "a.svg", kind: "image", data: "data:image/svg+xml;base64,PHN2Zz4=" },
    { name: "a.png", kind: "image", data: "https://example.com/image.png" },
    { name: "a.csv", kind: "text", data: "x".repeat(12_001) },
  ]) {
    const response = await worker.fetch(request({
      ...valid, messages: [{ ...valid.messages[0], attachment }],
    }), env);
    assert.equal(response.status, 400);
  }
  assert.equal((await worker.fetch(request(" ".repeat(250_001)), env)).status, 413);
  assert.equal((await worker.fetch(request(valid, { "Content-Type": "text/plain" }), env)).status, 415);
  assert.equal((await worker.fetch(request(null, { method: "GET" }), env)).status, 405);
  assert.equal((await worker.fetch(request(null, { method: "GET", path: "/archives" }), env)).status, 404);
  assert.equal(run.mock.callCount(), 0);
  assert.equal(verify.mock.callCount(), 0);
  assert.equal(limit.mock.callCount(), 0);
});

test("abuse limit and failed verification deny inference", async t => {
  const { env, run, verify, limit } = setup(t);
  limit.mock.mockImplementationOnce(async () => ({ success: false }));
  assert.equal((await worker.fetch(request(), env)).status, 429);
  assert.equal(verify.mock.callCount(), 0);
  for (const result of [
    { success: false },
    { success: true, hostname: "different.example", action: "noxis_chat" },
    { success: true, hostname: "taranoxis.github.io", action: "other_action" },
  ]) {
    verify.mock.mockImplementationOnce(async () => Response.json(result));
    assert.equal((await worker.fetch(request(), env)).status, 403);
  }
  assert.equal(run.mock.callCount(), 0);
});

test("missing bindings, empty inference and provider failures return unavailable", async t => {
  const { env, run } = setup(t);
  assert.equal((await worker.fetch(request(), { ...env, TURNSTILE_SECRET: "" })).status, 503);
  run.mock.mockImplementationOnce(async () => ({
    choices: [{ message: { reasoning_content: "internal output only" } }],
  }));
  assert.equal((await worker.fetch(request(), env)).status, 503);
  run.mock.mockImplementationOnce(async () => { throw new Error("internal provider output"); });
  const error = await worker.fetch(request(), env);
  assert.equal(error.status, 503);
  assert.deepEqual(await error.json(), { error: "Chat temporarily unavailable" });
});

test("long replies keep the poem and remove formatting markers from text", async t => {
  const { env, run } = setup(t);
  const longAnalysis = "Această imagine leagă scena de poveste. ".repeat(240).trim();
  const output = [
    "### Analiză Critică&#x20;",
    "",
    "*   \\*\\*Ritm\\*\\*: " + longAnalysis,
    "---",
    "**Rescrierea**",
    "*Sub gheață pâlpâie o stea,*",
    "iar luna tace lângă ea.",
    "Trei ori patru se notează 3 * 4.",
    "",
    "```js",
    "const stars = a * b;",
    "",
    "",
    "const emphasis = \"**literal**\";",
    "```",
  ].join("\n");
  run.mock.mockImplementationOnce(async () => ({ response: output }));
  const longRequest = { role: "user", content: "a".repeat(4_000) };
  const result = await worker.fetch(request({ ...valid, messages: [longRequest] }), env);
  assert.equal(result.status, 200);
  assert.deepEqual(run.mock.calls[0].arguments[1].messages.at(-1), longRequest);
  const { reply } = await result.json();
  assert.ok(reply.length > 9_000);
  assert.match(reply, /^Analiză Critică\n\n• Ritm:/);
  assert.match(reply, /Rescrierea\nSub gheață pâlpâie o stea,\niar luna tace lângă ea\./);
  assert.match(reply, /3 \* 4/);
  assert.match(reply, /const stars = a \* b;/);
  assert.match(reply, /"\*\*literal\*\*"/);
  const next = await worker.fetch(request({
    ...valid, messages: [...valid.messages, { role: "assistant", content: reply }, valid.messages[0]],
  }), env);
  assert.equal(next.status, 200);
});

test("group chat streams available replies while another agent is still thinking", { timeout: 5_000 }, async t => {
  const { env, run, verify } = setup(t);
  env.GROUP_LIMIT = { limit: async () => ({ success: true }) };
  const slow = Promise.withResolvers();
  run.mock.mockImplementation(async (_model, params) => {
    const instruction = params.messages[0].content;
    if (instruction.startsWith("You are Nyxar Noxis")) await slow.promise;
    if (instruction.startsWith("You are Nyra Noxis")) throw new Error("Provider failed");
    return { response: "O idee pentru publicare." };
  });
  const broadcast = {
    ...valid,
    group: true,
    agentId: undefined,
    history: [{ agentId: "NX-20260919-AREN", content: "Aș începe cu EP-ul." }],
  };
  const response = await worker.fetch(request(broadcast), env);
  assert.match(response.headers.get("Content-Type"), /application\/x-ndjson/);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const replies = [];
  try {
    const first = await reader.read();
    replies.push(JSON.parse(first.value));
    assert.notEqual(replies[0].agentId, "NX-20260519-NYXAR");
  } finally {
    slow.resolve();
  }
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    replies.push(JSON.parse(value));
  }
  assert.deepEqual(new Set(replies.map(({ agentId }) => agentId)), new Set(agents.keys()));
  assert.deepEqual(replies.find(({ agentId }) => agentId === "NX-ID-NYRA"), { agentId: "NX-ID-NYRA", reply: "" });
  assert.equal(verify.mock.callCount(), 1);
  assert.equal(run.mock.callCount(), 7);
  assert.match(run.mock.calls[0].arguments[1].messages.at(-1).content, /"speaker":"AREN Noxis"/);

  const single = await worker.fetch(request({ ...broadcast, agentId: "NX-20260601-NYXIN" }), env);
  assert.deepEqual(JSON.parse(await single.text()), { agentId: "NX-20260601-NYXIN", reply: "O idee pentru publicare." });
  assert.equal(run.mock.callCount(), 8);

  env.GROUP_LIMIT.limit = async () => ({ success: false });
  assert.equal((await worker.fetch(request(broadcast), env)).status, 429);
  assert.equal((await worker.fetch(request({ ...broadcast, history: [{ agentId: "invalid", content: "Hi" }] }), env)).status, 400);
  assert.equal(run.mock.callCount(), 8);
});
