"use client";

import { galaxies, type GalaxyId } from "@/lib/voyage";
import { useCallback, useEffect, useState } from "react";

export interface VoyageProgress {
  activePlanId: string;
  lastSelectedArticleId: string;
  visitedArticleIds: string[];
  masteredArticleIds: string[];
  completedExpeditionSteps: Record<string, string[]>;
  passedLabChallenges: string[];
  passedGalaxyGates: GalaxyId[];
}

const STORAGE_KEY = "syntax-voyager:flight-log:v1";
const PROGRESS_EVENT = "syntax-voyager:progress";

export const emptyVoyageProgress: VoyageProgress = {
  activePlanId: "cadet-launch",
  lastSelectedArticleId: "",
  visitedArticleIds: [],
  masteredArticleIds: [],
  completedExpeditionSteps: {},
  passedLabChallenges: [],
  passedGalaxyGates: [],
};

function normalizeProgress(value: Partial<VoyageProgress>): VoyageProgress {
  const galaxyIds = new Set(galaxies.map((galaxy) => galaxy.id));
  return {
    activePlanId: value.activePlanId || emptyVoyageProgress.activePlanId,
    lastSelectedArticleId:
      typeof value.lastSelectedArticleId === "string"
        ? value.lastSelectedArticleId
        : "",
    visitedArticleIds: Array.isArray(value.visitedArticleIds)
      ? value.visitedArticleIds
      : [],
    masteredArticleIds: Array.isArray(value.masteredArticleIds)
      ? value.masteredArticleIds
      : [],
    completedExpeditionSteps:
      value.completedExpeditionSteps &&
      typeof value.completedExpeditionSteps === "object"
        ? value.completedExpeditionSteps
        : {},
    passedLabChallenges: Array.isArray(value.passedLabChallenges)
      ? value.passedLabChallenges
      : [],
    passedGalaxyGates: Array.isArray(value.passedGalaxyGates)
      ? Array.from(
          new Set(value.passedGalaxyGates.filter((id) => galaxyIds.has(id))),
        )
      : [],
  };
}

// The parsed log is cached by its raw JSON so unchanged storage keeps the same
// object identity. Consumers memoize on these arrays; fresh copies on every
// sync would rebuild the galaxy canvas after each progress event.
let cachedRaw: string | null = null;
let cachedProgress: VoyageProgress = emptyVoyageProgress;
// Set once storage rejects a write (full quota, private mode, policy). Progress
// then lives in memory for this page instead of crashing the learning flow.
let memoryOnly = false;

function readProgress() {
  if (memoryOnly) return cachedProgress;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === cachedRaw) return cachedProgress;
    cachedRaw = stored;
    cachedProgress = stored
      ? normalizeProgress(JSON.parse(stored) as Partial<VoyageProgress>)
      : emptyVoyageProgress;
    return cachedProgress;
  } catch {
    return emptyVoyageProgress;
  }
}

/** Persists progress; returns false when nothing changed. */
function writeProgress(next: VoyageProgress | null) {
  const raw = next ? JSON.stringify(next) : null;
  if (raw === cachedRaw) return false;
  cachedRaw = raw;
  cachedProgress = next ?? emptyVoyageProgress;
  if (!memoryOnly) {
    try {
      if (raw) window.localStorage.setItem(STORAGE_KEY, raw);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      memoryOnly = true;
    }
  }
  return true;
}

export function useVoyageProgress() {
  const [progress, setProgressState] = useState(emptyVoyageProgress);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setProgressState(readProgress());
      setReady(true);
    };
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener(PROGRESS_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(PROGRESS_EVENT, sync);
    };
  }, []);

  const updateProgress = useCallback(
    (update: (current: VoyageProgress) => VoyageProgress) => {
      const current = readProgress();
      const updated = update(current);
      if (updated === current) return;
      const next = normalizeProgress(updated);
      if (!writeProgress(next)) return;
      setProgressState(next);
      window.dispatchEvent(new Event(PROGRESS_EVENT));
    },
    [],
  );

  const resetProgress = useCallback(() => {
    if (!writeProgress(null)) return;
    setProgressState(emptyVoyageProgress);
    window.dispatchEvent(new Event(PROGRESS_EVENT));
  }, []);

  return { progress, ready, updateProgress, resetProgress };
}
