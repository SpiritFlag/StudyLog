import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { studyAccounts } from "../db/schema";
import { createInitialState, normalizeStudyState, type StudyState } from "../lib/study";
import { useLocalStudyDatabase } from "./config";

export type StudySnapshot = { version: number; state: StudyState };

let client: ReturnType<typeof drizzle> | undefined;
function postgres() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is missing");
  return client ??= drizzle(url);
}

export async function readStudy(ownerId: string): Promise<StudySnapshot> {
  if (process.env.NODE_ENV !== "production" && useLocalStudyDatabase()) {
    const { readLocalStudy } = await import("./sqlite");
    return readLocalStudy(ownerId);
  }
  const [row] = await postgres()
    .select({ version: studyAccounts.version, state: studyAccounts.state })
    .from(studyAccounts)
    .where(eq(studyAccounts.ownerId, ownerId));
  return row ? { ...row, state: normalizeStudyState(row.state) } : { version: 0, state: createInitialState() };
}

/** The version predicate makes a subject switch atomic even across Vercel instances. */
export async function saveStudy(ownerId: string, expected: number, state: StudyState): Promise<boolean> {
  if (process.env.NODE_ENV !== "production" && useLocalStudyDatabase()) {
    const { saveLocalStudy } = await import("./sqlite");
    return saveLocalStudy(ownerId, expected, state);
  }
  const version = expected + 1;
  const db = postgres();
  const saved = expected === 0
    ? await db.insert(studyAccounts).values({ ownerId, version, state })
        .onConflictDoNothing({ target: studyAccounts.ownerId }).returning({ version: studyAccounts.version })
    : await db.update(studyAccounts).set({ version, state }).where(and(
        eq(studyAccounts.ownerId, ownerId), eq(studyAccounts.version, expected),
      )).returning({ version: studyAccounts.version });
  return saved.length === 1;
}
