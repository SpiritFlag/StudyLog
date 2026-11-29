import type { DayStats } from "@/lib/analytics";
import { DAY_MS, dayStartMs } from "@/lib/dates";
import type { Subject } from "@/lib/study";

export function buildTrackData(
  stats: DayStats,
  subjects: Subject[],
  now: number,
) {
  const startOfDay = dayStartMs(stats.day);
  const endOfDay = startOfDay + DAY_MS;
  const colors = new Map(
    subjects.map((subject) => [subject.id, subject.color]),
  );
  const timed: { start: number; color: string; share: number }[] = [];
  let untimedSeconds = 0;
  for (const session of stats.sessions) {
    if (!session.startedAt) {
      untimedSeconds += (session.minutes ?? 0) * 60;
      continue;
    }
    const start = Math.max(startOfDay, Date.parse(session.startedAt));
    const end = Math.min(
      endOfDay,
      session.endedAt ? Date.parse(session.endedAt) : now,
    );
    const seconds = Math.max(0, end - start) / 1000;
    if (seconds > 0 && stats.seconds > 0) {
      timed.push({
        start,
        color: colors.get(session.subjectId) ?? "#b5bdad",
        share: seconds / stats.seconds,
      });
    }
  }
  timed.sort((a, b) => a.start - b.start);
  return {
    timed,
    untimedSeconds,
    untimedShare: stats.seconds ? untimedSeconds / stats.seconds : 0,
  };
}
