import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createTriageServer } from "./server.mjs";

const server = createTriageServer();

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
});
after((_, done) => server.close(done));

async function post(body, expectedStatus) {
  const url = `http://127.0.0.1:${server.address().port}/api/triage`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    // Запас на HTTP сверх 300 мс, но меньше задержки имитатора в 1200 мс.
    signal: AbortSignal.timeout(800),
  });
  assert.equal(response.status, expectedStatus);
  return response.json();
}

for (const body of [
  "", "{", "null", "{}",
  '{"text":42}', '{"text":null}', '{"text":""}', '{"text":"   "}',
]) {
  test(`Некорректный ввод ${JSON.stringify(body)}`, async () => {
    assert.deepEqual(await post(body, 400), { status: "invalid_input" });
  });
}

for (const [text, topic] of [
  ["Когда доставка?", "delivery"],
  ["Какая стоимость?", "pricing"],
  ["Здравствуйте!", "other"],
]) {
  test(`Тема ${topic} и черновик`, async () => {
    assert.deepEqual(await post(JSON.stringify({ text }), 200), {
      status: "ready",
      topic,
      draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });
}

for (const text of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`Ручной разбор без темы и черновика при ${text}`, async () => {
    assert.deepEqual(await post(JSON.stringify({ text }), 200), {
      status: "manual_review",
      topic: null,
      draft: null,
    });
  });
}
