import StudyApp from "@/components/StudyApp";
import { hasClerkKeys, useLocalStudyDatabase } from "@/server/config";
export const dynamic = "force-dynamic";
export default function Page() {
  return <StudyApp clerkEnabled={!useLocalStudyDatabase() && hasClerkKeys()} />;
}
