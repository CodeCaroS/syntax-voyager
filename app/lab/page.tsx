import type { Metadata } from "next";
import PseudocodeLab from "@/app/components/PseudocodeLab";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Flight Simulator",
  ...pageMetadata({
    title: "Flight Simulator · Syntax Voyager",
    description: "Run Syntax Voyager pseudocode step by step and inspect changing program state.",
    path: "/lab",
  }),
};

export default async function LabPage({
  searchParams,
}: {
  searchParams: Promise<{
    challenge?: string;
    mission?: string;
    step?: string;
  }>;
}) {
  const { challenge, mission, step } = await searchParams;
  return (
    // Keyed so client-side navigation to another ?challenge= resets the
    // editor instead of keeping the previous program.
    <PseudocodeLab
      key={challenge ?? "default"}
      initialChallengeId={challenge}
      missionId={mission}
      missionStepId={step}
    />
  );
}
