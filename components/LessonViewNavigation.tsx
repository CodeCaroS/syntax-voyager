"use client";

import ViewNavigation from "@/components/ViewNavigation";
import { useSearchParam } from "@/hooks/useSearchParam";

/** Lesson header navigation; "Mission" returns to the mission that sent the reader here. */
export default function LessonViewNavigation({ articleId }: { articleId: string }) {
  const mission = useSearchParam("mission");
  return (
    <ViewNavigation
      current="read"
      readHref={`/articles/${articleId}`}
      missionHref={
        mission
          ? `/mission-control#mission-${encodeURIComponent(mission)}`
          : undefined
      }
    />
  );
}
