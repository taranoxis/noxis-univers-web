import { endpoint, siteKey } from "./config.js";
import { messageParts } from "./message-parts.mjs";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_TEXT_BYTES, MAX_TEXT_CHARS } from "./attachments.mjs";
import { analyzeSong, isSong } from "./song-analysis.mjs";

const chatPage = document.getElementById("ai-friends");
const picker = document.getElementById("friendsAgent");
const portrait = document.getElementById("friendsPortrait");
const messages = document.getElementById("friendsMessages");
const form = document.getElementById("friendsForm");
const input = document.getElementById("friendsMessage");
const send = document.getElementById("friendsSend");
const save = document.getElementById("friendsSave");
const clear = document.getElementById("friendsClear");
const attach = document.getElementById("friendsAttach");
const fileInput = document.getElementById("friendsFile");
const attachmentRow = document.getElementById("friendsAttachment");
const fileName = document.getElementById("friendsFilename");
const removeFile = document.getElementById("friendsRemoveFile");
const fileStatus = document.getElementById("friendsFileStatus");
const verification = document.getElementById("friendsVerification");
const status = document.getElementById("friendsStatus");
const groupHint = document.getElementById("friendsGroupHint");
const GROUP_ID = "masa-noxis";
const group = { name: "Masa NOXIS", img: "../noxis-favicon.svg", history: [], draft: "", notice: "" };
const agents = new Map();
const configured = Boolean(endpoint && siteKey);
let challengeLoad;
let widget;
let token;
let busy = false;

for (const { dataset } of document.querySelectorAll("#friendsRoster [data-agent-id]")) {
  const { agentId, name, img } = dataset;
  agents.set(agentId, { name, img, history: [], draft: "", notice: "" });
  picker.add(new Option(name, agentId));
}

const memberIds = [...agents.keys()];
const mentions = new Map(memberIds.map(id => [agents.get(id).name.split(" ")[0].toLowerCase(), id]));
agents.set(GROUP_ID, group);

function updateControls() {
  const agent = agents.get(picker.value);
  send.disabled = busy || !token || agent?.readingFile || (!input.value.trim() && !agent?.attachment);
  save.disabled = !agent?.history.length;
  clear.disabled = busy;
  attach.disabled = removeFile.disabled = busy || Boolean(agent?.readingFile);
  attachmentRow.hidden = !agent?.attachment;
  const attachment = agent?.attachment;
  fileName.textContent = attachment ? attachment.name + (attachment.song ? " (audio timeline)" : "") : "";
  fileStatus.textContent = agent?.readingFile ? "Reading attachment…" : agent?.fileError || "";
}

const MAX_ORIGINAL_IMAGE_BYTES = 20_000_000;

function readImageDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("This image could not be read."));
    reader.readAsDataURL(file);
  });
}

async function resizeImage(file) {
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error("This image could not be opened. Try a different PNG, JPG or WebP.");
  }

  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Image resizing is unavailable in this browser.");
    for (const [edge, quality] of [[2048, 0.88], [1600, 0.82], [1200, 0.76], [900, 0.7]]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob?.type === "image/jpeg" && blob.size <= MAX_IMAGE_BYTES) return blob;
    }
    throw new Error("This image could not be made small enough for chat.");
  } finally {
    image.close();
  }
}

async function readAttachment(file) {
  const name = file.name.slice(0, 120);
  if (!file.size) throw new Error("This file is empty.");
  if (isSong(file)) {
    const summary = await analyzeSong(file);
    const data = "Browser measurements only. RMS dBFS values are average signal levels in consecutive windows starting at 0 seconds. -90 dBFS is the measurement floor. This data does not contain the recording, musical events, lyrics, or verified section labels.\n" + JSON.stringify(summary);
    return { name, kind: "text", data, song: true };
  }
  if (Object.hasOwn(IMAGE_TYPES, file.type)) {
    if (file.size > MAX_ORIGINAL_IMAGE_BYTES) throw new Error("Choose a photo of up to 20 MB.");
    const header = await readImageDataUrl(file.slice(0, 16, file.type));
    if (!header.startsWith(`data:${file.type};base64,${IMAGE_TYPES[file.type]}`)) {
      throw new Error("This file does not match its image format.");
    }
    const image = file.size > MAX_IMAGE_BYTES ? await resizeImage(file) : file;
    const data = await readImageDataUrl(image);
    return { name, kind: "image", data };
  }
  if (!/\.(txt|md|csv|tsv|json)$/i.test(file.name)) {
    throw new Error("Choose an image, text or audio file in a supported format.");
  }
  if (file.size > MAX_TEXT_BYTES) throw new Error("Choose a text file under 12,000 characters.");
  let data;
  try {
    data = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error("Choose a UTF-8 text file.");
  }
  if (!data.trim() || data.includes("\0")) throw new Error("Choose a non-empty text file.");
  if (data.length > MAX_TEXT_CHARS) throw new Error("Choose a text file under 12,000 characters.");
  return { name, kind: "text", data };
}

const codeFormats = new Map([
  ["html", ["HTML", "html"]], ["css", ["CSS", "css"]],
  ["js", ["JavaScript", "js"]], ["javascript", ["JavaScript", "js"]],
  ["ts", ["TypeScript", "ts"]], ["typescript", ["TypeScript", "ts"]],
  ["py", ["Python", "py"]], ["python", ["Python", "py"]],
  ["json", ["JSON", "json"]], ["sql", ["SQL", "sql"]],
  ["sh", ["Shell", "sh"]], ["bash", ["Bash", "sh"]],
  ["xml", ["XML", "xml"]], ["svg", ["SVG", "svg"]],
]);

function downloadText(filename, content) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  chatPage.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function codeBlock({ code, language }) {
  const [label, extension] = codeFormats.get(language) ?? [language.slice(0, 32) || "Code", "txt"];
  const block = document.createElement("div");
  block.className = "friends-code";
  const toolbar = document.createElement("div");
  toolbar.className = "friends-code-toolbar";
  const title = document.createElement("span");
  title.textContent = label;
  const actions = document.createElement("div");
  actions.className = "friends-code-actions";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy Code";
  const feedback = document.createElement("span");
  feedback.className = "friends-code-feedback";
  feedback.setAttribute("role", "status");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code);
      feedback.textContent = "Copied";
    } catch {
      feedback.textContent = "Copy unavailable. Select the code or download it.";
    }
  });
  const download = document.createElement("button");
  download.type = "button";
  download.textContent = "Download";
  download.addEventListener("click", () => downloadText("noxis-code." + extension, code));
  const pre = document.createElement("pre");
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", label + " source code");
  const source = document.createElement("code");
  source.textContent = code;
  pre.append(source);
  actions.append(copy, download, feedback);
  toolbar.append(title, actions);
  block.append(toolbar, pre);
  return block;
}

function appendMessage(agent, { role, content, attachment, agentId }) {
  const line = document.createElement("article");
  line.className = "friends-message friends-message-" + role;
  const name = document.createElement("strong");
  const speaker = agents.get(agentId);
  name.textContent = role === "assistant" ? (speaker ?? agent).name : "You";
  if (speaker) {
    const heading = document.createElement("header");
    heading.className = "friends-speaker";
    const image = document.createElement("img");
    image.src = speaker.img;
    image.alt = "";
    image.width = image.height = 32;
    heading.append(image, name);
    line.append(heading);
  } else {
    line.append(name);
  }
  const parts = role === "assistant" ? messageParts(content) : [{ text: content }];
  for (const part of parts) {
    if (part.text === undefined) line.append(codeBlock(part));
    else if (part.text.trim()) {
      const prose = document.createElement("p");
      prose.textContent = part.text.trim();
      line.append(prose);
    }
  }
  if (attachment) {
    const label = document.createElement("p");
    label.textContent = "Attachment: " + attachment.name;
    line.append(label);
    if (attachment.kind === "image") {
      const image = document.createElement("img");
      image.className = "friends-image";
      image.src = attachment.data;
      image.alt = attachment.name;
      line.append(image);
    }
  }
  messages.append(line);
  messages.scrollTop = messages.scrollHeight;
}

function showAgent() {
  const agent = agents.get(picker.value);
  portrait.hidden = !agent;
  messages.hidden = !agent;
  form.hidden = !agent || !configured;
  groupHint.hidden = agent !== group;
  if (agent === group) input.setAttribute("aria-describedby", groupHint.id);
  else input.removeAttribute("aria-describedby");
  messages.replaceChildren();
  input.value = agent?.draft ?? "";
  if (agent) {
    portrait.src = agent.img;
    portrait.alt = agent.name;
    for (const message of agent.history) appendMessage(agent, message);
  }
  status.textContent = !configured ? "Online chat is not available yet."
    : agent?.notice || "";
  updateControls();
  if (agent && configured) prepareChallenge();
}

function loadChallenge() {
  if (!challengeLoad) {
    challengeLoad = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      const timeout = setTimeout(() => fail(), 15_000);
      function fail() {
        clearTimeout(timeout);
        script.remove();
        reject(new Error("Verification unavailable"));
      }
      script.addEventListener("error", fail);
      script.addEventListener("load", () => {
        clearTimeout(timeout);
        if (window.turnstile) resolve(window.turnstile);
        else fail();
      });
      document.head.append(script);
    }).catch(error => {
      challengeLoad = undefined;
      throw error;
    });
  }
  return challengeLoad;
}

async function prepareChallenge() {
  try {
    const turnstile = await loadChallenge();
    if (widget !== undefined || form.hidden) return;
    widget = turnstile.render(verification, {
      sitekey: siteKey,
      action: "noxis_chat",
      size: "flexible",
      appearance: "interaction-only",
      callback(value) {
        token = value;
        if (!agents.get(picker.value)?.notice) status.textContent = "";
        updateControls();
      },
      "expired-callback"() {
        token = undefined;
        updateControls();
      },
      "error-callback"() {
        token = undefined;
        status.textContent = "Verification failed. Check your connection and try again.";
        updateControls();
        return true;
      },
    });
  } catch {
    status.textContent = "Verification is unavailable. Reload this page to retry.";
  }
}

showAgent();
picker.addEventListener("change", showAgent);
input.addEventListener("input", () => {
  const agent = agents.get(picker.value);
  if (agent) agent.draft = input.value;
  updateControls();
});
attach.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const agent = agents.get(picker.value);
  const file = fileInput.files[0];
  fileInput.value = "";
  if (!agent || !file || busy) return;
  const reading = readAttachment(file);
  agent.readingFile = reading;
  agent.fileError = "";
  updateControls();
  try {
    const attachment = await reading;
    if (agent.readingFile === reading) agent.attachment = attachment;
  } catch (error) {
    if (agent.readingFile === reading) agent.fileError = error.message || "This file could not be read.";
  } finally {
    if (agent.readingFile === reading) agent.readingFile = undefined;
    updateControls();
  }
});
removeFile.addEventListener("click", () => {
  const agent = agents.get(picker.value);
  if (!agent) return;
  agent.attachment = undefined;
  agent.fileError = "";
  updateControls();
  attach.focus();
});
save.addEventListener("click", () => {
  const agent = agents.get(picker.value);
  if (!agent?.history.length) return;

  const transcript = agent.history.map(({ role, content, attachment, agentId }) =>
    (role === "assistant" ? (agents.get(agentId) ?? agent).name : "You") + "\n" + content
      + (attachment ? "\n[Attachment: " + attachment.name + "]" : "")
  ).join("\n\n");
  const agentName = agent.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const filename = "noxis-chat-" + agentName + "-" + new Date().toISOString().slice(0, 10) + ".txt";
  downloadText(filename, agent.name + "\n\n" + transcript + "\n");
});
clear.addEventListener("click", () => {
  const agent = agents.get(picker.value);
  agent.history = [];
  agent.draft = "";
  agent.notice = "";
  agent.attachment = agent.readingFile = undefined;
  agent.fileError = "";
  showAgent();
  input.focus();
});

const errors = {
  400: "This message could not be sent. Try shortening it.",
  403: "Verification expired or failed. Please try again.",
  413: "Message and attachments are too large. Try a smaller file.",
  429: "The chat has reached a usage limit. Please try again later.",
};

async function requestChat(body) {
  const response = await fetch(endpoint, {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(75_000),
  });
  if (!response.ok) throw new Error(errors[response.status] || "");
  return response;
}

function groupHistory() {
  let turns = 0;
  let start = group.history.length;
  while (start > 0) {
    if (group.history[--start].role === "user" && ++turns === 2) break;
  }
  return group.history.slice(start).map(({ agentId, content, attachment }) => ({
    agentId,
    content: (content || (attachment ? "[Attachment: " + attachment.name + "]" : "")).slice(0, 1_000),
  }));
}

async function* groupReplies(response) {
  if (!response.headers.get("Content-Type")?.startsWith("application/x-ndjson")) throw new Error();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (pending + value).split("\n");
      pending = lines.pop();
      for (const line of lines) yield JSON.parse(line);
    }
    if (pending) throw new Error();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function appendGroupMessage(message) {
  group.history.push(message);
  if (picker.value === GROUP_ID) appendMessage(group, message);
}

async function sendToGroup(userMessage, token, recipient) {
  const missing = new Set(recipient ? [recipient] : memberIds);
  const response = await requestChat({
    group: true, agentId: recipient, messages: [userMessage], history: groupHistory(), token,
  });

  let received = 0;
  try {
    for await (const { agentId, reply } of groupReplies(response)) {
      if (!missing.has(agentId) || typeof reply !== "string" || !reply.trim()) continue;
      if (received++ === 0) appendGroupMessage(userMessage);
      appendGroupMessage({ role: "assistant", content: reply, agentId });
      missing.delete(agentId);
      if (picker.value === GROUP_ID) updateControls();
    }
  } catch (error) {
    if (!received) throw error;
  }
  if (!received) throw new Error();
  return missing.size
    ? "No reply from " + [...missing].map(id => agents.get(id).name).join(", ") + "."
    : "";
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const agentId = picker.value;
  const agent = agents.get(agentId);
  const content = input.value.trim();
  if (!configured || !agent || (!content && !agent.attachment) || agent.readingFile || !token || busy) return;

  const attachment = agent.attachment;
  const mention = agent === group ? content.match(/^@([\p{L}\p{N}_-]+)/u)?.[1] : undefined;
  const recipient = mention && mentions.get(mention.toLowerCase());
  if (mention && !recipient) {
    status.textContent = agent.notice = "Unknown agent. Try a name such as @Nyxin or @AR_IN.";
    return;
  }
  const prompt = content || (attachment?.song
    ? "Use the measured audio timeline to suggest visual scene changes. Distinguish measured changes from creative suggestions."
    : "");
  const userMessage = { role: "user", content: prompt, ...(attachment && { attachment }) };
  const challenge = token;
  const draft = agent.draft;
  token = undefined;
  busy = true;
  input.readOnly = true;
  agent.notice = agent === group && !recipient
    ? "Masa NOXIS is replying…"
    : (agents.get(recipient) ?? agent).name + " is replying…";
  status.textContent = agent.notice;
  updateControls();

  try {
    if (agent === group) {
      agent.notice = await sendToGroup(userMessage, challenge, recipient);
    } else {
      const response = await requestChat({
        agentId, messages: [...agent.history.slice(-4), userMessage], token: challenge,
      });
      const { reply } = await response.json();
      if (typeof reply !== "string" || !reply.trim()) throw new Error();
      agent.history.push(userMessage, { role: "assistant", content: reply });
      agent.notice = "";
    }
    if (agent.draft === draft) agent.draft = "";
    if (agent.attachment === attachment) agent.attachment = undefined;
    agent.fileError = "";
  } catch (error) {
    agent.notice = Object.values(errors).includes(error.message) ? error.message
      : "AI Friends is temporarily unavailable. Your message is ready to retry.";
  } finally {
    busy = false;
    input.readOnly = false;
    window.turnstile.reset(widget);
    if (picker.value === agentId) {
      if (agent === group) {
        input.value = group.draft;
        status.textContent = group.notice;
        updateControls();
      } else {
        showAgent();
      }
      input.focus();
    } else {
      updateControls();
    }
  }
});
