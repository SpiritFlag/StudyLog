import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { hasClerkKeys, useLocalStudyDatabase } from "@/server/config";
import "./globals.css";

export const metadata: Metadata = {
  title: "StudyLog · 공부 기록",
  description: "과목별 공부시간과 나의 학습 추이",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const clerk = !useLocalStudyDatabase() && hasClerkKeys();
  return (
    <html lang="ko">
      <body>
        {clerk ? <ClerkProvider>{children}</ClerkProvider> : children}
      </body>
    </html>
  );
}
