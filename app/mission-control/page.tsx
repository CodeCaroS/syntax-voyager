import type { Metadata } from "next";
import MissionControl from "@/app/components/MissionControl";
import { articles } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Mission Control",
  ...pageMetadata({
    title: "Mission Control · Syntax Voyager",
    description:
      "Choose a Syntax Voyager learning route, track mastery, and run expedition campaigns.",
    path: "/mission-control",
  }),
};

export default function MissionControlPage() {
  return (
    <MissionControl
      articles={articles.map(({ id, title, summary, order, level }) => ({
        id,
        title,
        summary,
        order,
        level,
      }))}
    />
  );
}
