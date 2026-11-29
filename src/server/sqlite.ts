import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createInitialState, normalizeStudyState, type StudyState } from "../lib/study";
import type { StudySnapshot } from "./persistence";

function withLocalDatabase<T>(operation: (db: DatabaseSync) => T): T {
  const filename = resolve(process.env.STUDYLOG_LOCAL_DB || ".studylog/study.sqlite");
  mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS accounts (
        owner_id TEXT PRIMARY KEY NOT NULL,
        version INTEGER NOT NULL,
        state TEXT NOT NULL
      );
    `);
    return operation(db);
  } finally {
    db.close();
  }
}

export function readLocalStudy(ownerId: string): StudySnapshot {
  return withLocalDatabase(db => {
    const row = db.prepare("SELECT version, state FROM accounts WHERE owner_id = ?").get(ownerId);
    return row
      ? { version: Number(row.version), state: normalizeStudyState(JSON.parse(String(row.state)) as StudyState) }
      : { version: 0, state: createInitialState() };
  });
}

export function saveLocalStudy(ownerId: string, expected: number, state: StudyState) {
  return withLocalDatabase(db => {
    const data = JSON.stringify(state);
    const result = expected === 0
      ? db.prepare("INSERT INTO accounts (owner_id, version, state) VALUES (?, 1, ?) ON CONFLICT(owner_id) DO NOTHING").run(ownerId, data)
      : db.prepare("UPDATE accounts SET version = version + 1, state = ? WHERE owner_id = ? AND version = ?").run(data, ownerId, expected);
    return result.changes === 1;
  });
}
