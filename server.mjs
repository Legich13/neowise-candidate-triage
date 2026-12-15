import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));
const MODEL_TIMEOUT_MS = 300;
const topics = new Set(["delivery", "pricing", "other"]);
const manualReview = { status: "manual_review", topic: null, draft: null };

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readText(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    const text = JSON.parse(Buffer.concat(chunks).toString("utf8"))?.text;
    return typeof text === "string" ? text.trim() : "";
  } catch {
    return "";
  }
}

async function triage(text) {
  let result;
  try {
    const raw = await classify(text, { signal: AbortSignal.timeout(MODEL_TIMEOUT_MS) });
    result = JSON.parse(raw);
  } catch {
    return manualReview;
  }

  if (!topics.has(result?.topic) || typeof result.draft !== "string" || !result.draft.trim()) {
    return manualReview;
  }
  return { status: "ready", topic: result.topic, draft: result.draft.trim() };
}

async function handleRequest(request, response) {
  if (request.method === "GET" && request.url === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html);
    return;
  }
  if (request.method !== "POST" || request.url !== "/api/triage") {
    return json(response, 404, { status: "not_found" });
  }
  try {
    const text = await readText(request);
    if (!text) return json(response, 400, { status: "invalid_input" });
    json(response, 200, await triage(text));
  } catch {
    json(response, 500, { status: "server_error" });
  }
}

export function createTriageServer() {
  return createServer(handleRequest);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createTriageServer().listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
