import { integer, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import type { StudyState } from "../lib/study";

export const studyAccounts = pgTable("studylog_accounts", {
  ownerId: text("owner_id").primaryKey(),
  version: integer("version").notNull(),
  state: jsonb("state").$type<StudyState>().notNull(),
});
