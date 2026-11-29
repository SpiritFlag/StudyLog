import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { GET, POST } from "../src/app/api/study/route";
import { readStudy } from "../src/server/persistence";

const host = "127.0.0.1:3000";
const api = `http://${host}/api/study`;
function mutation(version: number, action: unknown) {
  return new Request(api, {
    method: "POST",
    headers: { host, origin: `http://${host}`, "Content-Type": "application/json" },
    body: JSON.stringify({ version, action }),
  });
}

test("accepted changes survive a restart and stale devices refresh without overwriting", async (t) => {
  const sqlitePath = join(tmpdir(), `studylog-test-${randomUUID()}.sqlite`);
  const previousEnv = process.env;
  process.env = { ...previousEnv, NODE_ENV: "test", VERCEL: "", STUDYLOG_LOCAL: "1", STUDYLOG_LOCAL_DB: sqlitePath };
  t.after(() => {
    process.env = previousEnv;
    rmSync(sqlitePath, { force: true });
  });

  // Local browser proxies can attach a non-loopback chain to a loopback request.
  const read = await GET(new Request(api, { headers: { host, "x-forwarded-for": "192.0.2.4" } }));
  assert.equal(read.status, 200);
  assert.equal((await read.json()).version, 0);
  for (const version of [0, 1]) {
    const responses = await Promise.all(["a", "b"].map(id =>
      POST(mutation(version, { type: "category.save", id: id + version, name: id + version })),
    ));
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    const accepted = await responses.find(r => r.status === 200)!.json();
    const stale = await responses.find(r => r.status === 409)!.json();
    assert.equal(accepted.version, version + 1);
    assert.equal(stale.version, accepted.version);
    assert.deepEqual(stale.state, accepted.state);
  }
  assert.equal((await readStudy("another-user")).version, 0);

  const secondProcess = spawnSync(process.execPath, [
    "--import", "tsx", "-e",
    "require('./src/server/persistence.ts').readStudy('local').then(s => process.stdout.write(String(s.version)))",
  ], { encoding: "utf8", env: process.env });
  assert.equal(secondProcess.status, 0, secondProcess.stderr);
  assert.equal(secondProcess.stdout.trim(), "2");

  const badAction = await POST(mutation(2, { type: "unknown" }));
  assert.equal(badAction.status, 400);
  assert.equal((await readStudy("local")).version, 2);
});

test("local mode requires loopback access and is unavailable in production", async t => {
  const previousEnv = process.env;
  process.env = { ...previousEnv, NODE_ENV: "test", VERCEL: "", STUDYLOG_LOCAL: "1", CLERK_SECRET_KEY: "" };
  t.after(() => { process.env = previousEnv; });
  for (const headers of [
    { host: "example.test" },
    { host, origin: "https://example.test" },
    { host, "x-forwarded-host": "example.test" },
  ] as Record<string, string>[]) {
    assert.equal((await GET(new Request(api, { headers }))).status, 403);
  }
  Object.assign(process.env, { NODE_ENV: "production" });
  assert.equal((await GET(new Request(api, { headers: { host } }))).status, 503);
});
