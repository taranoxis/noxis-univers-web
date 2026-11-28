import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import worker from "../worker/index.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = "https://taranoxis.github.io";
const prefix = "/noxis-univers-web/";
const chat = origin + "/test-chat";
const root = new URL("../../", import.meta.url);
function testSong() {
  const sampleRate = 16_000;
  const samples = sampleRate * 4;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = samples / 2; i < samples; i++) {
    wav.writeInt16LE(Math.round(16_000 * Math.sin(i * 2 * Math.PI * 440 / sampleRate)), 44 + i * 2);
  }
  return wav;
}

const mockedWidget = `
  let widgetOptions;
  let counter = 0;
  window.turnstile = {
    render(container, options) {
      widgetOptions = options;
      queueMicrotask(() => this.reset());
      return "test-widget";
    },
    reset() { widgetOptions.callback("verified-" + ++counter); }
  };
`;

test("desktop, tablet and mobile can open AI Friends, chat and return to the original portal", async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(new URL(url).hostname, "challenges.cloudflare.com");
    return Response.json({ success: true, hostname: "taranoxis.github.io", action: "noxis_chat" });
  });

  for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    const calls = [];
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const source = "  <script>document.body.dataset.executed = 'yes';</script>\n" + "    <div>cod</div>\n".repeat(28).trimEnd();
    let unavailable = false;
    const env = {
      SITE_ORIGIN: origin,
      TURNSTILE_SECRET: "test-only",
      CHAT_LIMIT: { limit: async () => ({ success: true }) },
      GROUP_LIMIT: { limit: async () => ({ success: true }) },
      AI: { run: async (_model, options) => {
        calls.push(options.messages);
        if (unavailable) throw new Error("Provider unavailable");
        if (options.messages.at(-1).content === "Un exemplu?") {
          return { response: ["Codul:", "```html", source, "```", "Gata."].join("\n") };
        }
        return { choices: [{ message: { content: "Răspuns <b>de test</b>." } }] };
      } },
    };
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.hostname === "challenges.cloudflare.com") {
        await route.fulfill({ contentType: "text/javascript", body: mockedWidget });
      } else if (url.href === chat) {
        const response = await worker.fetch(new Request("https://worker.example/chat", {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.10" },
          body: route.request().postData(),
        }), env);
        await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
          body: await response.text() });
      } else if (url.origin === origin && url.pathname === prefix + "ai-friends/config.js") {
        await route.fulfill({ contentType: "text/javascript", body:
          `export const endpoint = ${JSON.stringify(chat)}; export const siteKey = "test-only";` });
      } else if (url.origin === origin && url.pathname.startsWith(prefix)) {
        const localPath = decodeURIComponent(url.pathname.slice(prefix.length));
        const path = !localPath || localPath.endsWith("/") ? localPath + "index.html" : localPath;
        const types = { html: "text/html", js: "text/javascript", css: "text/css",
          png: "image/png", webp: "image/webp", svg: "image/svg+xml", mjs: "text/javascript" };
        const type = types[path.split(".").at(-1)];
        if (!type) return route.abort();
        let body;
        try { body = await readFile(new URL(path, root)); } catch { return route.abort(); }
        await route.fulfill({ contentType: type, body });
      } else {
        await route.abort();
      }
    });
    await page.goto(origin + prefix, { waitUntil: "domcontentloaded" });
    const mobile = viewport.width <= 1024;
    const mobilePortal = page.getByRole("navigation", { name: "CHOOSE YOUR PATH" });
    if (mobile) {
      await page.getByRole("button", { name: "Choose your path", exact: true }).click();
      await mobilePortal.getByRole("link", { name: "AI Friends", exact: true }).click();
    } else {
      await page.locator("#biggerButton").click();
      await page.getByRole("link", { name: "Open AI Friends chat" }).click();
    }
    await page.waitForURL(origin + prefix + "ai-friends/");
    assert.equal(await page.getByText("CHOOSE YOUR PATH", { exact: true }).count(), 0);
    const picker = page.locator("#friendsAgent");
    const save = page.getByRole("button", { name: "Save chat" });
    const dialog = await page.locator("#ai-friends").boundingBox();
    assert.equal(await page.locator("#ai-friends").evaluate(el => getComputedStyle(el).borderWidth), "0px");
    assert.ok(dialog.width > viewport.width * (viewport.width > 500 ? 0.6 : 0.9));
    assert.equal(await picker.locator("option").count(), 9);
    await picker.selectOption("NX-20260919-AREN");
    assert.equal(await page.locator("#friendsPortrait").getAttribute("alt"), "AREN Noxis");
    assert.equal(await save.isEnabled(), false);
    await page.locator("#friendsMessage").fill("De unde vine un gând?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.locator("#friendsMessages p").nth(1).waitFor();
    assert.match(await page.locator("#friendsMessages").innerText(), /AREN Noxis\s+Răspuns <b>de test<\/b>/);
    assert.equal(await page.locator("#friendsMessages b").count(), 0);
    const downloadEvent = page.waitForEvent("download");
    await save.click();
    const download = await downloadEvent;
    assert.match(download.suggestedFilename(), /^noxis-chat-aren-noxis-\d{4}-\d{2}-\d{2}\.txt$/);
    const transcript = await readFile(await download.path(), "utf-8");
    assert.match(transcript, /You\nDe unde vine un gând\?/);
    assert.match(transcript, /AREN Noxis\nRăspuns <b>de test<\/b>\./);

    await picker.selectOption("NX-ID-NYRA");
    assert.equal(await save.isEnabled(), false);
    assert.equal(await page.locator("#friendsMessages p").count(), 0);
    await page.locator("#friendsMessage").fill("Salut Nyra!");
    unavailable = true;
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByText("Your message is ready to retry.", { exact: false }).waitFor();
    assert.equal(await page.locator("#friendsMessage").inputValue(), "Salut Nyra!");
    unavailable = false;
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.locator("#friendsMessages p").nth(1).waitFor();
    assert.match(calls.at(-1)[0].content, /^You are Nyra Noxis/);
    await page.getByRole("button", { name: "Clear chat" }).click();
    assert.equal(await page.locator("#friendsMessages p").count(), 0);
    await picker.selectOption("NX-20260919-AREN");
    assert.equal(await page.locator("#friendsMessages p").count(), 2);
    await page.locator("#friendsMessage").fill("Un exemplu?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const codeBlock = page.locator("#friendsMessages .friends-code");
    await codeBlock.waitFor();
    assert.equal(await codeBlock.locator("code").textContent(), source);
    assert.equal(await page.locator("#friendsMessages script").count(), 0);
    assert.equal(await page.locator("body").getAttribute("data-executed"), null);
    assert.ok(await codeBlock.locator("pre").evaluate(el => el.scrollHeight > el.clientHeight));
    assert.ok(await page.locator("#friendsMessages").evaluate(el => el.scrollWidth <= el.clientWidth));
    await codeBlock.getByRole("button", { name: "Copy Code" }).click();
    await codeBlock.getByText("Copied", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), source);
    const codeDownload = page.waitForEvent("download");
    await codeBlock.getByRole("button", { name: "Download" }).click();
    const savedCode = await codeDownload;
    assert.equal(savedCode.suggestedFilename(), "noxis-code.html");
    assert.equal(await readFile(await savedCode.path(), "utf-8"), source);
    assert.equal(calls.at(-1).at(-3).content, "De unde vine un gând?");

    const file = page.locator("#friendsFile");
    await file.setInputFiles({ name: "date.csv", mimeType: "text/csv",
      buffer: Buffer.from("nume,valoare\nAlfa,27") });
    await page.getByText("date.csv", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Remove attachment" }).click();
    assert.equal(await page.getByRole("button", { name: "Send", exact: true }).isEnabled(), false);
    await file.setInputFiles({ name: "date.csv", mimeType: "text/csv",
      buffer: Buffer.from("nume,valoare\nAlfa,27") });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByText("Attachment: date.csv", { exact: true }).waitFor();
    assert.match(calls.at(-1).at(-1).content, /Alfa,27/);
    assert.equal(await page.getByText("date.csv", { exact: true }).isVisible(), false);

    const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
    await file.setInputFiles({ name: "test.png", mimeType: "image/png", buffer: Buffer.from(pixel, "base64") });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("img", { name: "test.png" }).waitFor();
    assert.equal(calls.at(-1).at(-1).content[1].image_url.url, "data:image/png;base64," + pixel);
    assert.equal(await page.locator('link[rel="icon"]').getAttribute("href"), "../noxis-favicon.svg");

    const largePhoto = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1300;
      canvas.height = 1000;
      const context = canvas.getContext("2d");
      const pixels = context.createImageData(canvas.width, canvas.height);
      const row = new Uint8Array(canvas.width * 4);
      for (let i = 0; i < pixels.data.length; i += row.length) {
        crypto.getRandomValues(row);
        pixels.data.set(row, i);
      }
      context.putImageData(pixels, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    const photo = Buffer.from(largePhoto, "base64");
    assert.ok(photo.length > 1_000_000);
    await file.setInputFiles({ name: "large-cover.png", mimeType: "image/png", buffer: photo });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const cover = page.getByRole("img", { name: "large-cover.png" });
    await cover.waitFor();
    const dataUrl = await cover.getAttribute("src");
    assert.match(dataUrl, /^data:image\/jpeg;base64,/);
    assert.ok(Buffer.from(dataUrl.split(",")[1], "base64").length <= 1_000_000);
    assert.equal(calls.at(-1).at(-1).content[1].image_url.url, dataUrl);

    await picker.selectOption({ label: "Nyxin Noxis" });
    await file.setInputFiles({ name: "song-test.wav", mimeType: "audio/wav", buffer: testSong() });
    await page.getByText("song-test.wav (audio timeline)", { exact: true }).waitFor();
    const songRequest = page.waitForRequest(chat);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const sentSong = (await songRequest).postDataJSON().messages.at(-1);
    assert.equal(sentSong.attachment.kind, "text");
    assert.deepEqual(JSON.parse(sentSong.attachment.data.split("\n").at(-1)), {
      duration_seconds: 4, window_seconds: 2, rms_dbfs: [-90, -9],
    });
    await page.getByText("Attachment: song-test.wav", { exact: true }).waitFor();
    assert.match(calls.at(-1)[0].content, /^You are Nyxin Noxis/);

    const chatLog = page.locator("#friendsMessages");
    const send = page.getByRole("button", { name: "Send", exact: true });
    const composer = page.locator("#friendsMessage");
    await picker.selectOption("masa-noxis");
    assert.equal(await chatLog.locator("article").count(), 0);
    await composer.fill("Ce lansăm prima dată?");
    const roundStart = calls.length;
    await send.click();
    await chatLog.locator(".friends-speaker").nth(6).waitFor();
    assert.equal(await chatLog.locator(".friends-message-user").count(), 1);
    assert.equal(await chatLog.locator(".friends-speaker img").count(), 7);
    assert.equal(calls.length - roundStart, 7);

    const groupDownload = page.waitForEvent("download");
    await save.click();
    const groupTranscript = await readFile(await (await groupDownload).path(), "utf-8");
    assert.match(groupTranscript, /Nyxin Noxis\nRăspuns/);
    assert.match(groupTranscript, /Nyra Noxis\nRăspuns/);

    await composer.fill("@Nyxin Ce propui?");
    const targetedRequest = page.waitForRequest(chat);
    await send.click();
    const targetedData = (await targetedRequest).postDataJSON();
    assert.equal(targetedData.agentId, "NX-20260601-NYXIN");
    assert.equal(targetedData.history.length, 8);
    await chatLog.locator(".friends-speaker").nth(7).waitFor();
    assert.match(calls.at(-1)[0].content, /^You are Nyxin Noxis/);
    assert.match(calls.at(-1).at(-1).content, /"speaker":"AREN Noxis"/);

    await picker.selectOption("NX-20260601-NYXIN");
    assert.equal(await chatLog.locator(".friends-message-user").count(), 1);
    assert.equal(await chatLog.locator(".friends-speaker").count(), 0);
    await picker.selectOption("masa-noxis");
    assert.equal(await chatLog.locator(".friends-message-user").count(), 2);
    await page.getByRole("button", { name: "Clear chat" }).click();
    assert.equal(await chatLog.locator("article").count(), 0);

    await page.getByRole("link", { name: "Back to Choose Your Path" }).click();
    await page.waitForURL(origin + prefix + "#choose-your-path");
    assert.equal(await page.locator("#ai-friends").count(), 0);
    assert.ok(await page.locator("#universe").evaluate(element => element.classList.contains("open")));
    if (mobile) {
      assert.ok(await mobilePortal.getByRole("link", { name: "Books", exact: true }).isVisible());
      assert.ok(await mobilePortal.getByRole("button", { name: "Discover", exact: true }).isVisible());
    } else {
      assert.ok(await page.locator("#booksHotspot").isVisible());
      assert.ok(await page.locator("#discoverHotspot").isVisible());
    }
    await page.close();
  }
});
