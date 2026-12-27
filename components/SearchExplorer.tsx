"use client";

import {
  firstLockedGateIndex,
  galaxies,
  galaxyGates,
  nextNodeTask,
  nodeTaskProgress,
  nodeTasksForArticle,
  planetOrbitAngle,
} from "@/lib/voyage";
import Link from "next/link";
import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useVoyageProgress } from "@/hooks/useVoyageProgress";
import ViewNavigation from "./ViewNavigation";

// three.js is ~120 KB gzipped. Load it only once the gate is first shown;
// the CSS singularity and ring render until the WebGL canvas is ready.
const BlackHoleGate = lazy(() => import("./BlackHoleGate"));

export interface SearchArticle {
  id: string;
  title: string;
  summary: string;
  order: number;
  level: string;
  system: string;
  prerequisites: string[];
  relations: Array<{ target: string; type: string }>;
  galaxy: string;
  tags: string[];
}

interface Point3D {
  x: number;
  y: number;
  z: number;
}

interface ViewState {
  rotationX: number;
  rotationY: number;
  targetX: number;
  targetY: number;
  zoom: number;
  dragging: boolean;
  moved: boolean;
  pointerX: number;
  pointerY: number;
}

interface WarpState {
  active: boolean;
  startedAt: number;
  duration: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  cruiseZoom: number;
  targetId: string;
  fromOrigin: Point3D;
  toOrigin: Point3D;
}

interface GalaxyTransitionState {
  active: boolean;
  startedAt: number;
  duration: number;
}

type JourneyPhase = "cruising" | "warping" | "arrived";
type GateResult = "idle" | "failed";

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

const NODE_RENDER_DISTANCE = 240;
const ROUTE_RENDER_DISTANCE = 185;
const GALAXY_WARP_DURATION = 1100;
const REDUCED_GALAXY_WARP_DURATION = 180;
const GALAXY_COLORS: Record<string, readonly [number, number, number]> = {
  "Origin sector": [217, 255, 85],
  "Systems frontier": [86, 221, 255],
  "Algorithm belt": [182, 135, 255],
  "Reliability expanse": [255, 171, 73],
  "Engineering outpost": [255, 105, 180],
};
const galaxyColor = (galaxy: string) =>
  GALAXY_COLORS[galaxy] ?? [116, 230, 211];

export function SearchExplorer({
  articles,
  active = true,
}: {
  articles: SearchArticle[];
  /** False while the explorer is only the decorative starmap underlay. */
  active?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gateDialogRef = useRef<HTMLDialogElement>(null);
  const nodeHeadingRef = useRef<HTMLHeadingElement>(null);
  const galaxyPickerRef = useRef<HTMLSelectElement>(null);
  const hitAreasRef = useRef<
    Array<{ id: string; x: number; y: number; r: number }>
  >([]);
  const viewRef = useRef<ViewState>({
    rotationX: -0.12,
    rotationY: -0.45,
    targetX: -0.12,
    targetY: -0.45,
    zoom: 680,
    dragging: false,
    moved: false,
    pointerX: 0,
    pointerY: 0,
  });
  const reducedMotionRef = useRef(false);
  // Stops everything that moves by itself. Flights the learner starts still run.
  const [motionPaused, setMotionPaused] = useState(false);
  const motionPausedRef = useRef(false);
  const motionClockRef = useRef(0);
  // While the galaxy is only the blurred backdrop behind a lesson, Mission
  // Control or the lab, the canvas draws one frame and then stops, so reading
  // a page costs no animation work. wakeCanvasRef restarts the loop.
  const activeRef = useRef(active);
  const wakeCanvasRef = useRef(() => {});
  const arrivalRef = useRef({ id: "", startedAt: 0 });
  const warpRef = useRef<WarpState>({
    active: false,
    startedAt: 0,
    duration: 1800,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    cruiseZoom: 680,
    targetId: "",
    fromOrigin: { x: 0, y: 0, z: 0 },
    toOrigin: { x: 0, y: 0, z: 0 },
  });
  const warpCompletionTimerRef = useRef<number | null>(null);
  const galaxyTransitionRef = useRef<GalaxyTransitionState>({
    active: false,
    startedAt: 0,
    duration: GALAXY_WARP_DURATION,
  });
  const [query, setQuery] = useState("");
  // Lesson full text for search, fetched on first use (see generate-content).
  // Until it arrives, search matches titles and summaries.
  const [searchIndex, setSearchIndex] = useState<Record<string, string>>({});
  const searchIndexRequestedRef = useRef(false);
  const loadSearchIndex = useCallback(() => {
    if (searchIndexRequestedRef.current) return;
    searchIndexRequestedRef.current = true;
    fetch("/generated/search-index.json")
      .then((response) => (response.ok ? response.json() : {}))
      .then((index: Record<string, string>) => setSearchIndex(index))
      .catch(() => {
        searchIndexRequestedRef.current = false;
      });
  }, []);
  const [selectedId, setSelectedId] = useState(articles[0]?.id ?? "");
  const [journeyPhase, setJourneyPhase] = useState<JourneyPhase>("cruising");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [gateAnswer, setGateAnswer] = useState("");
  const [gateResult, setGateResult] = useState<GateResult>("idle");
  const [gateFeedback, setGateFeedback] = useState("");
  const [unlockedGalaxyTitle, setUnlockedGalaxyTitle] = useState("");
  const [galaxyEntryActive, setGalaxyEntryActive] = useState(false);
  const [activeGalaxyTitle, setActiveGalaxyTitle] = useState(
    articles[0]?.galaxy ?? galaxies[0].title,
  );
  const selectedIdRef = useRef(selectedId);
  const restoredStarRef = useRef(false);
  const { progress, ready, updateProgress } = useVoyageProgress();
  const gateIndex = ready ? firstLockedGateIndex(progress.passedGalaxyGates) : 0;
  const activeGate = gateIndex >= 0 ? galaxyGates[gateIndex] : null;
  const nextGalaxy = gateIndex >= 0 ? galaxies[gateIndex + 1] : null;
  const gateMissions = activeGate
    ? articles.filter(
        (article) =>
          article.galaxy ===
          galaxies.find((galaxy) => galaxy.id === activeGate.galaxyId)?.title,
      )
    : [];
  const completedGateMissions = gateMissions.filter((article) =>
    progress.masteredArticleIds.includes(article.id),
  ).length;
  const gateProgressLabel = `${completedGateMissions}/${gateMissions.length} missions complete`;
  const gateLocked = Boolean(
    activeGate &&
      (!gateMissions.length || completedGateMissions < gateMissions.length),
  );
  const unlockedGalaxies = useMemo(
    () => galaxies.slice(0, gateIndex < 0 ? galaxies.length : gateIndex + 1),
    [gateIndex],
  );
  const activeGalaxy =
    unlockedGalaxies.find((galaxy) => galaxy.title === activeGalaxyTitle) ??
    unlockedGalaxies[0] ??
    galaxies[0];
  const unlockedArticles = useMemo(
    () =>
      articles.filter((article) =>
        unlockedGalaxies.some((galaxy) => galaxy.title === article.galaxy),
      ),
    [articles, unlockedGalaxies],
  );
  const navigableArticles = useMemo(
    () =>
      unlockedArticles.filter(
        (article) => article.galaxy === activeGalaxy.title,
      ),
    [activeGalaxy.title, unlockedArticles],
  );
  const nodeTaskProgressById = useMemo(
    () =>
      new Map(
        articles.map((article) => {
          const tasks = nodeTasksForArticle(article.id);
          const progressFor = (kind?: "mission" | "simulation") =>
            nodeTaskProgress(
              tasks,
              progress.masteredArticleIds,
              progress.passedLabChallenges,
              kind,
            );
          return [
            article.id,
            {
              ...progressFor(),
              missions: progressFor("mission"),
              simulations: progressFor("simulation"),
            },
          ] as const;
        }),
      ),
    [
      articles,
      progress.masteredArticleIds,
      progress.passedLabChallenges,
    ],
  );

  const positions = useMemo(
    () =>
      new Map<string, Point3D>(
        navigableArticles.map((article, index) => {
          const angle = index * Math.PI * (3 - Math.sqrt(5));
          const vertical =
            1 - (2 * (index + 0.5)) / navigableArticles.length;
          const ring = Math.sqrt(1 - vertical * vertical);
          const shell = 480 + (index % 5) * 140;
          return [
            article.id,
            {
              x: Math.cos(angle) * ring * shell,
              y: vertical * shell * 0.86,
              z: Math.sin(angle) * ring * shell,
            },
          ];
        }),
      ),
    [navigableArticles],
  );
  const nodeSizeById = useMemo(() => {
    const connections = new Map(
      navigableArticles.map((article) => [article.id, new Set<string>()]),
    );
    for (const article of navigableArticles) {
      const targets = new Set([
        ...article.prerequisites,
        ...article.relations.map((relation) => relation.target),
      ]);
      for (const target of targets) {
        connections.get(article.id)?.add(target);
        connections.get(target)?.add(article.id);
      }
    }
    const maximum = Math.max(
      1,
      ...Array.from(connections.values(), (links) => links.size),
    );
    return new Map(
      Array.from(connections, ([id, links]) => [
        id,
        0.72 + Math.sqrt(links.size / maximum) * 0.88,
      ]),
    );
  }, [navigableArticles]);

  const normalizedQuery = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!normalizedQuery) return navigableArticles;
    return navigableArticles.filter((article) =>
      `${article.title} ${article.summary} ${searchIndex[article.id] ?? ""}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [navigableArticles, normalizedQuery, searchIndex]);

  const selectedArticle = navigableArticles.find(
    (article) => article.id === selectedId,
  );
  const selectedTaskProgress = selectedArticle
    ? nodeTaskProgressById.get(selectedArticle.id)
    : null;
  const selectedNodeTasks = selectedArticle
    ? nodeTasksForArticle(selectedArticle.id)
    : [];
  const selectedNextTask = nextNodeTask(
    selectedNodeTasks,
    progress.masteredArticleIds,
    progress.passedLabChallenges,
  );
  const selectedConnections = useMemo(() => {
    if (!selectedArticle) return [];

    return navigableArticles.flatMap((article) => {
      if (article.id === selectedArticle.id) return [];

      const directRelation = selectedArticle.relations.find(
        (relation) => relation.target === article.id,
      );
      const incomingRelation = article.relations.find(
        (relation) => relation.target === selectedArticle.id,
      );
      const relation =
        directRelation?.type ??
        (selectedArticle.prerequisites.includes(article.id)
          ? "requires"
          : article.prerequisites.includes(selectedArticle.id)
            ? "unlocks"
            : incomingRelation
              ? "linked-from"
              : null);

      return relation ? [{ article, relation }] : [];
    });
  }, [navigableArticles, selectedArticle]);

  const completeWarp = useCallback((completedAt = performance.now()) => {
    if (warpCompletionTimerRef.current !== null) {
      window.clearTimeout(warpCompletionTimerRef.current);
      warpCompletionTimerRef.current = null;
    }
    const warp = warpRef.current;
    if (!warp.active) return;

    const view = viewRef.current;
    warp.active = false;
    view.rotationX = warp.toX;
    view.rotationY = warp.toY;
    view.zoom = warp.cruiseZoom;
    selectedIdRef.current = warp.targetId;
    arrivalRef.current = warp.targetId
      ? { id: warp.targetId, startedAt: completedAt }
      : { id: "", startedAt: 0 };
    setSelectedId(warp.targetId);
    setJourneyPhase(warp.targetId ? "arrived" : "cruising");
    if (warp.targetId) {
      updateProgress((current) =>
        current.lastSelectedArticleId === warp.targetId
          ? current
          : { ...current, lastSelectedArticleId: warp.targetId },
      );
    }
  }, [updateProgress]);

  useEffect(
    () => () => {
      if (warpCompletionTimerRef.current !== null) {
        window.clearTimeout(warpCompletionTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (journeyPhase !== "arrived") return;
    const timer = window.setTimeout(() => setJourneyPhase("cruising"), 1400);
    return () => window.clearTimeout(timer);
  }, [journeyPhase]);

  useEffect(() => {
    if (!galaxyEntryActive) return;
    const timer = window.setTimeout(
      () => {
        galaxyTransitionRef.current.active = false;
        setGalaxyEntryActive(false);
        setJourneyPhase("arrived");
      },
      reducedMotion || reducedMotionRef.current
        ? REDUCED_GALAXY_WARP_DURATION
        : GALAXY_WARP_DURATION,
    );
    return () => window.clearTimeout(timer);
  }, [galaxyEntryActive, reducedMotion]);

  // The pressed button disappears on arrival, so the focus goes to the node.
  // Someone who has moved on during the flight stays where they are.
  const focusOnArrivalRef = useRef<{ id: string; from: Element | null }>(null);
  useEffect(() => {
    if (!selectedId) return;
    const request = focusOnArrivalRef.current;
    focusOnArrivalRef.current = null;
    const focused = document.activeElement;
    if (
      request?.id === selectedId &&
      (focused === document.body || focused === request.from)
    )
      nodeHeadingRef.current?.focus();
  }, [selectedId]);

  const warpTo = useCallback(
    (requestedId: string) => {
      if (focusOnArrivalRef.current?.id !== requestedId)
        focusOnArrivalRef.current = null;
      const activeWarp = warpRef.current;
      if (!requestedId && !selectedIdRef.current && !activeWarp.active) return;

      const targetId = requestedId;
      if (targetId === selectedIdRef.current && !activeWarp.active) return;
      const position = targetId
        ? positions.get(targetId)
        : { x: 0, y: 0, z: 0 };
      if (!position) return;

      const now = performance.now();
      let fromOrigin = positions.get(selectedIdRef.current) ?? {
        x: 0,
        y: 0,
        z: 0,
      };
      if (activeWarp.active) {
        const progress = clamp(
          (now - activeWarp.startedAt) / activeWarp.duration,
          0,
          1,
        );
        const blend = progress * progress * (3 - 2 * progress);
        fromOrigin = {
          x:
            activeWarp.fromOrigin.x +
            (activeWarp.toOrigin.x - activeWarp.fromOrigin.x) * blend,
          y:
            activeWarp.fromOrigin.y +
            (activeWarp.toOrigin.y - activeWarp.fromOrigin.y) * blend,
          z:
            activeWarp.fromOrigin.z +
            (activeWarp.toOrigin.z - activeWarp.fromOrigin.z) * blend,
        };
      }

      const view = viewRef.current;
      const target = {
        x: position.x - fromOrigin.x,
        y: position.y - fromOrigin.y,
        z: position.z - fromOrigin.z,
      };
      const horizontalDistance = Math.hypot(target.x, target.z);
      const toX = targetId
        ? Math.atan2(target.y, horizontalDistance)
        : -0.12;
      const rawY = targetId ? Math.atan2(target.x, target.z) : -0.45;
      const shortestTurn = Math.atan2(
        Math.sin(rawY - view.rotationY),
        Math.cos(rawY - view.rotationY),
      );
      const toY = view.rotationY + shortestTurn;

      view.targetX = toX;
      view.targetY = toY;
      setJourneyPhase("warping");
      if (warpCompletionTimerRef.current !== null) {
        window.clearTimeout(warpCompletionTimerRef.current);
      }
      warpRef.current = {
        active: true,
        startedAt: now,
        duration: reducedMotionRef.current ? 500 : 1250,
        fromX: view.rotationX,
        fromY: view.rotationY,
        toX,
        toY,
        cruiseZoom: view.zoom,
        targetId,
        fromOrigin,
        toOrigin: position,
      };
      warpCompletionTimerRef.current = window.setTimeout(
        completeWarp,
        warpRef.current.duration + 100,
      );
    },
    [completeWarp, positions],
  );

  useEffect(() => {
    if (!ready || restoredStarRef.current) return;
    const animationFrame = window.requestAnimationFrame(() => {
      const lastStar = unlockedArticles.find(
        (article) => article.id === progress.lastSelectedArticleId,
      );
      if (!lastStar) {
        restoredStarRef.current = true;
        return;
      }
      if (activeGalaxy.title !== lastStar.galaxy) {
        setActiveGalaxyTitle(lastStar.galaxy);
        return;
      }
      restoredStarRef.current = true;
      warpTo(lastStar.id);
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [
    activeGalaxy.title,
    progress.lastSelectedArticleId,
    ready,
    unlockedArticles,
    warpTo,
  ]);

  useEffect(() => {
    // The explorer stays mounted as the starmap underlay on every route; only
    // the galaxy view itself should reset on Escape, and never while the gate
    // dialog (which handles Escape itself) is open.
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (gateDialogRef.current?.open) return;
      setQuery("");
      // The node profile closes, and the focus would go with it.
      if (document.activeElement?.closest(".node-inspector"))
        galaxyPickerRef.current?.focus();
      warpTo("");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, warpTo]);

  useEffect(() => {
    activeRef.current = active;
    if (active) wakeCanvasRef.current();
  }, [active]);

  useEffect(() => {
    const animationFrame = window.requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      reducedMotionRef.current = reducedMotion;
      setReducedMotion(reducedMotion);
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let animationFrame = 0;
    let width = 0;
    let height = 0;
    const starSeed = (index: number, salt: number) => {
      const value = Math.sin((index + salt) * 12.9898) * 43758.5453;
      return value - Math.floor(value);
    };
    const starColor = (seed: number) => {
      const warmth = seed * seed;
      return `${Math.round(122 + 133 * warmth)}, ${Math.round(
        166 + 43 * warmth,
      )}, ${Math.round(255 - 92 * warmth)}`;
    };
    // ponytail: 2D stars are individual draw calls; raise only after profiling.
    const galaxyStars = Array.from({ length: 1_600 }, (_, index) => {
      const arm = index % 4;
      const radius = 28 + ((Math.sin(index * 91.17) + 1) / 2) * 720;
      const drift = Math.sin(index * 37.91) * 0.48;
      const angle = arm * (Math.PI / 2) + radius * 0.018 + drift;
      const seed = starSeed(index, 0.37);
      return {
        x: Math.cos(angle) * radius,
        y: Math.sin(index * 143.27) * (8 + radius * 0.07),
        z: Math.sin(angle) * radius,
        size: 0.6 + Math.pow(seed, 10) * 3.2,
        seed,
        color: starColor(seed),
      };
    });
    const deepStars = Array.from({ length: 900 }, (_, index) => {
      const seed = starSeed(index, 5.19);
      return {
        angle: (index * 2.399963) % (Math.PI * 2),
        phase: (index * 0.618034) % 1,
        depth: 0.18 + ((Math.sin(index * 57.31) + 1) / 2) * 0.82,
        speed: 0.72 + ((Math.cos(index * 83.19) + 1) / 2) * 0.64,
        size: 0.5 + Math.pow(seed, 9) * 2.5,
        seed,
        color: starColor(seed),
      };
    });
    const drawStar = (
      x: number,
      y: number,
      size: number,
      color: string,
      alpha: number,
    ) => {
      context.fillStyle = `rgba(${color}, ${alpha * 0.18})`;
      context.beginPath();
      context.arc(x, y, size * 1.65, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = `rgba(${color}, ${alpha})`;
      context.beginPath();
      context.arc(x, y, Math.max(0.3, size * 0.42), 0, Math.PI * 2);
      context.fill();
    };
    const nebulaClouds = [
      { x: 0.18, y: 0.28, radius: 0.48, color: "42, 112, 132" },
      { x: 0.78, y: 0.32, radius: 0.42, color: "81, 48, 116" },
      { x: 0.68, y: 0.76, radius: 0.5, color: "92, 47, 70" },
    ];
    const distantGalaxies = [
      { x: 0.08, y: 0.14, radius: 0.09, tilt: -0.42, squash: 0.2, color: "116, 230, 211" },
      { x: 0.28, y: 0.09, radius: 0.055, tilt: 0.68, squash: 0.34, color: "182, 135, 255" },
      { x: 0.51, y: 0.16, radius: 0.07, tilt: -0.18, squash: 0.26, color: "225, 235, 255" },
      { x: 0.78, y: 0.12, radius: 0.08, tilt: 0.36, squash: 0.22, color: "86, 221, 255" },
      { x: 0.94, y: 0.3, radius: 0.065, tilt: -0.72, squash: 0.3, color: "255, 105, 180" },
      { x: 0.07, y: 0.57, radius: 0.075, tilt: 0.22, squash: 0.25, color: "255, 171, 73" },
      { x: 0.2, y: 0.82, radius: 0.06, tilt: -0.64, squash: 0.32, color: "182, 135, 255" },
      { x: 0.47, y: 0.9, radius: 0.08, tilt: 0.14, squash: 0.2, color: "116, 230, 211" },
      { x: 0.72, y: 0.84, radius: 0.052, tilt: 0.82, squash: 0.36, color: "225, 235, 255" },
      { x: 0.91, y: 0.7, radius: 0.09, tilt: -0.28, squash: 0.24, color: "86, 221, 255" },
    ];
    let flightDistance = 0;
    let orbitPhase = 0;
    let previousFrameTime = 0;
    let focusedSunFade = selectedIdRef.current ? 1 : 0;
    let focusOrigin = positions.get(selectedIdRef.current) ?? {
      x: 0,
      y: 0,
      z: 0,
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const project = (point: Point3D, keepVisible = false) => {
      const view = viewRef.current;
      const localX = point.x - focusOrigin.x;
      const localY = point.y - focusOrigin.y;
      const localZ = point.z - focusOrigin.z;
      const galaxyRotationY = view.rotationY + orbitPhase;
      const cosY = Math.cos(galaxyRotationY);
      const sinY = Math.sin(galaxyRotationY);
      const x1 = localX * cosY - localZ * sinY;
      const z1 = localX * sinY + localZ * cosY;
      const cosX = Math.cos(view.rotationX);
      const sinX = Math.sin(view.rotationX);
      const y = localY * cosX - z1 * sinX;
      const z = localY * sinX + z1 * cosX;
      const distanceFromFocus = Math.hypot(localX, localY, localZ);
      const focusProximity = 1 - clamp(distanceFromFocus / 120, 0, 1);
      const sceneDepth =
        Math.max(z, 48 + distanceFromFocus * 0.12) -
        focusProximity * view.zoom * 0.58;
      const scale = view.zoom / (view.zoom + sceneDepth);
      const roll = Math.sin(orbitPhase) * 0.035;
      const cosRoll = Math.cos(roll);
      const sinRoll = Math.sin(roll);
      const screenX = x1 * scale;
      const screenY = y * scale;
      const driftWeight = clamp(Math.hypot(localX, localY, localZ) / 120, 0, 1);

      const projectedX =
        width / 2 +
        Math.cos(orbitPhase) * width * 0.055 * driftWeight +
        screenX * cosRoll -
        screenY * sinRoll;
      const projectedY =
        height / 2 +
        Math.sin(orbitPhase * 2) * height * 0.025 * driftWeight +
        screenX * sinRoll +
        screenY * cosRoll;
      const bottomMargin = width <= 680 ? 230 : 190;

      return {
        x: keepVisible ? clamp(projectedX, 48, width - 48) : projectedX,
        y: keepVisible
          ? clamp(projectedY, 76, height - bottomMargin)
          : projectedY,
        rawX: projectedX,
        rawY: projectedY,
        z: sceneDepth,
        scale,
      };
    };

    const draw = (time: number) => {
      // Cap at about 60 fps. 120 Hz screens would otherwise redraw thousands
      // of stars twice as often, and the per-frame easing below was tuned
      // for 60 Hz.
      if (previousFrameTime !== 0 && time - previousFrameTime < 12) {
        animationFrame = window.requestAnimationFrame(draw);
        return;
      }
      const view = viewRef.current;
      const warp = warpRef.current;
      const galaxyTransition = galaxyTransitionRef.current;
      const motionReduced = reducedMotionRef.current;
      const motionScale = motionReduced ? 0.35 : 1;
      const frameDuration =
        previousFrameTime === 0 ? 0 : Math.min(time - previousFrameTime, 32);
      previousFrameTime = time;
      const motionPaused = motionPausedRef.current;
      // Clock of the idle motion: stands still while the learner paused it.
      if (!motionPaused) motionClockRef.current += frameDuration;
      const motionTime = motionClockRef.current;
      const focusedSunTarget = selectedIdRef.current || warp.targetId ? 1 : 0;
      const fadeEase = motionReduced
        ? 1
        : 1 - Math.exp(-frameDuration / 180);
      focusedSunFade += (focusedSunTarget - focusedSunFade) * fadeEase;
      let warpIntensity = 0;
      let warpProgress = 0;

      if (warp.active) {
        const progress = clamp((time - warp.startedAt) / warp.duration, 0, 1);
        warpProgress = progress;
        const eased =
          progress < 0.5
            ? 8 * Math.pow(progress, 4)
            : 1 - Math.pow(-2 * progress + 2, 4) / 2;
        warpIntensity =
          Math.pow(Math.sin(Math.PI * progress), 0.82) * motionScale;
        view.rotationX = warp.fromX + (warp.toX - warp.fromX) * eased;
        view.rotationY = warp.fromY + (warp.toY - warp.fromY) * eased;
        view.zoom = warp.cruiseZoom - warpIntensity * 260;

        if (progress >= 1) {
          completeWarp(time);
        }
      } else {
        const ease = motionReduced ? 1 : 0.075;
        view.rotationX += (view.targetX - view.rotationX) * ease;
        view.rotationY += (view.targetY - view.rotationY) * ease;
        if (!view.dragging && !motionPaused) {
          const orbitHeight =
            -0.12 + Math.sin(motionTime * 0.00035 * motionScale) * 0.12;
          view.targetX += (orbitHeight - view.targetX) * 0.003;
        }
      }

      if (galaxyTransition.active) {
        const progress = clamp(
          (time - galaxyTransition.startedAt) / galaxyTransition.duration,
          0,
          1,
        );
        warpProgress = progress;
        warpIntensity =
          Math.max(
            warpIntensity,
            Math.pow(Math.sin(Math.PI * progress), 0.55),
          ) * motionScale;
      }

      const starfieldWarp =
        warpIntensity * (galaxyTransition.active ? 1.8 : 1);
      flightDistance +=
        frameDuration *
        ((motionPaused ? 0 : 0.00032) + starfieldWarp * 0.00135) *
        motionScale;
      orbitPhase +=
        frameDuration *
        ((motionPaused ? 0 : 0.00022) + warpIntensity * 0.00018) *
        motionScale;

      const focusBlend = warpProgress * warpProgress * (3 - 2 * warpProgress);
      const focusLevel = (id: string) => {
        if (warp.active && warp.targetId !== selectedIdRef.current) {
          if (id === selectedIdRef.current) return 1 - focusBlend;
          if (id === warp.targetId) return focusBlend;
        }
        return id === selectedIdRef.current ? 1 : 0;
      };
      const selectedOrigin = positions.get(selectedIdRef.current) ?? {
        x: 0,
        y: 0,
        z: 0,
      };
      focusOrigin = warp.active
        ? {
            x:
              warp.fromOrigin.x +
              (warp.toOrigin.x - warp.fromOrigin.x) * focusBlend,
            y:
              warp.fromOrigin.y +
              (warp.toOrigin.y - warp.fromOrigin.y) * focusBlend,
            z:
              warp.fromOrigin.z +
              (warp.toOrigin.z - warp.fromOrigin.z) * focusBlend,
          }
        : selectedOrigin;

      context.fillStyle = "#030706";
      context.fillRect(0, 0, width, height);
      const nebulaTime = motionReduced ? 0 : motionTime;
      for (const [index, cloud] of nebulaClouds.entries()) {
        const cloudX =
          width *
          (cloud.x + Math.sin(nebulaTime * 0.000055 + index * 2.1) * 0.035);
        const cloudY =
          height *
          (cloud.y + Math.cos(nebulaTime * 0.000043 + index * 1.7) * 0.03);
        const cloudRadius = Math.max(width, height) * cloud.radius;
        const nebula = context.createRadialGradient(
          cloudX,
          cloudY,
          0,
          cloudX,
          cloudY,
          cloudRadius,
        );
        nebula.addColorStop(0, `rgba(${cloud.color}, 0.12)`);
        nebula.addColorStop(0.38, `rgba(${cloud.color}, 0.055)`);
        nebula.addColorStop(1, `rgba(${cloud.color}, 0)`);
        context.fillStyle = nebula;
        context.fillRect(0, 0, width, height);
      }

      for (const [index, galaxy] of distantGalaxies.entries()) {
        const drift = motionReduced
          ? 0
          : Math.sin(orbitPhase * 1.8 + index * 1.7) * 0.01;
        const radius = Math.max(width, height) * galaxy.radius;

        context.save();
        context.translate(
          width * (galaxy.x + drift),
          height * (galaxy.y - drift * 0.6),
        );
        context.rotate(galaxy.tilt + drift * 2.5);
        context.scale(1, galaxy.squash);
        const halo = context.createRadialGradient(0, 0, 0, 0, 0, radius);
        halo.addColorStop(0, "rgba(242, 239, 229, 0.42)");
        halo.addColorStop(0.12, `rgba(${galaxy.color}, 0.25)`);
        halo.addColorStop(0.5, `rgba(${galaxy.color}, 0.09)`);
        halo.addColorStop(1, `rgba(${galaxy.color}, 0)`);
        context.fillStyle = halo;
        context.beginPath();
        context.arc(0, 0, radius, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "rgba(0, 2, 8, 0.3)";
        context.beginPath();
        context.ellipse(
          0,
          radius * 0.07,
          radius * 0.9,
          radius * 0.1,
          0,
          0,
          Math.PI * 2,
        );
        context.fill();
        context.restore();
      }

      context.save();
      context.translate(width / 2, height / 2);
      context.rotate(-0.38 + orbitPhase * 0.35);
      context.scale(1, 0.24);
      const milkyRadius = Math.hypot(width, height) * 0.78;
      const milkyWay = context.createRadialGradient(
        0,
        0,
        milkyRadius * 0.04,
        0,
        0,
        milkyRadius,
      );
      milkyWay.addColorStop(0, "rgba(228, 244, 255, 0.12)");
      milkyWay.addColorStop(0.24, "rgba(116, 230, 211, 0.075)");
      milkyWay.addColorStop(0.58, "rgba(87, 107, 164, 0.048)");
      milkyWay.addColorStop(1, "rgba(34, 44, 74, 0)");
      context.fillStyle = milkyWay;
      context.beginPath();
      context.arc(0, 0, milkyRadius, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "rgba(0, 2, 8, 0.18)";
      context.beginPath();
      context.ellipse(
        0,
        milkyRadius * 0.02,
        milkyRadius * 0.92,
        milkyRadius * 0.11,
        0,
        0,
        Math.PI * 2,
      );
      context.fill();
      context.restore();

      const glow = context.createRadialGradient(
        width * 0.5,
        height * 0.5,
        0,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.62,
      );
      glow.addColorStop(0, "rgba(217, 255, 85, 0.09)");
      glow.addColorStop(0.18, "rgba(116, 230, 211, 0.07)");
      glow.addColorStop(0.52, "rgba(18, 56, 73, 0.08)");
      glow.addColorStop(1, "rgba(8, 16, 15, 0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);

      context.globalCompositeOperation = "lighter";
      for (const star of deepStars) {
        const progress = (star.phase + flightDistance * star.speed) % 1;
        const distance =
          Math.pow(progress, 1.7) * Math.hypot(width, height) * 0.62;
        const angle =
          star.angle + orbitPhase * 0.2 + view.rotationY * 0.045;
        const directionX = Math.cos(angle);
        const directionY = Math.sin(angle);
        const x = width / 2 + directionX * distance;
        const y = height / 2 + directionY * distance;
        const twinkle = motionReduced
          ? 0.7
          : 0.55 +
            0.45 *
              Math.sin(
                motionTime * (0.0008 + star.seed * 0.002) + star.seed * 31,
              );
        const alpha =
          twinkle * (0.18 + star.seed * 0.36 + progress * 0.18);
        const starSize = star.size * (0.7 + progress * 0.8);
        if (starfieldWarp > 0.03) {
          const trail =
            (22 + starfieldWarp * 230) * star.depth * progress;
          context.strokeStyle = `rgba(${star.color}, ${alpha})`;
          context.lineWidth = starSize;
          context.beginPath();
          context.moveTo(x - directionX * trail, y - directionY * trail);
          context.lineTo(x, y);
          context.stroke();
        } else {
          drawStar(x, y, starSize, star.color, alpha);
        }
      }

      for (const star of galaxyStars) {
        const point = project(star);
        if (
          point.scale <= 0 ||
          point.z > 240 ||
          point.x < -24 ||
          point.x > width + 24 ||
          point.y < -24 ||
          point.y > height + 24
        ) {
          continue;
        }
        const twinkle = motionReduced
          ? 0.7
          : 0.55 +
            0.45 *
              Math.sin(
                motionTime * (0.0008 + star.seed * 0.002) + star.seed * 31,
              );
        const alpha =
          clamp(0.2 + point.scale * 0.34, 0.18, 0.82) * twinkle;
        const starSize = clamp(star.size * point.scale, 0.45, 4.8);
        if (starfieldWarp > 0.03) {
          const travelDistance = 0.025 + starfieldWarp * 0.2;
          context.beginPath();
          context.moveTo(point.x, point.y);
          context.lineTo(
            point.x + (point.x - width / 2) * travelDistance,
            point.y + (point.y - height / 2) * travelDistance,
          );
          context.strokeStyle = `rgba(${star.color}, ${clamp(
            alpha * starfieldWarp,
            0,
            1,
          )})`;
          context.lineWidth = starSize;
          context.stroke();
        } else {
          drawStar(point.x, point.y, starSize, star.color, alpha);
        }
      }
      context.globalCompositeOperation = "source-over";

      const projected = navigableArticles
        .map((article) => {
          const point = positions.get(article.id);
          return point ? { article, ...project(point, true) } : null;
        })
        .filter((node): node is NonNullable<typeof node> => node !== null)
        .filter((node) => {
          const forced =
            node.article.id === selectedIdRef.current ||
            (warp.active && node.article.id === warp.targetId);
          return (
            forced ||
            (node.z <= NODE_RENDER_DISTANCE &&
              node.rawX > -100 &&
              node.rawX < width + 100 &&
              node.rawY > -100 &&
              node.rawY < height + 100)
          );
        })
        .sort((a, b) => {
          const focusDifference =
            focusLevel(a.article.id) - focusLevel(b.article.id);
          if (Math.abs(focusDifference) > 0.01) return focusDifference;
          return b.z - a.z;
        });
      const projectedById = new Map(
        projected.map((node) => [node.article.id, node]),
      );

      for (const article of navigableArticles) {
        const end = projectedById.get(article.id);
        if (!end) continue;
        const connections = new Set([
          ...article.prerequisites,
          ...article.relations.map((relation) => relation.target),
        ]);
        for (const connectionId of connections) {
          const start = projectedById.get(connectionId);
          if (!start) continue;
          const routeFocus = Math.max(
            focusLevel(article.id),
            focusLevel(connectionId),
          );
          if (
            routeFocus < 0.01 &&
            (start.z > ROUTE_RENDER_DISTANCE || end.z > ROUTE_RENDER_DISTANCE)
          ) {
            continue;
          }
          const [routeRed, routeGreen, routeBlue] = galaxyColor(
            article.galaxy,
          );
          context.beginPath();
          context.moveTo(start.x, start.y);
          context.lineTo(end.x, end.y);
          context.strokeStyle = `rgba(${routeRed}, ${routeGreen}, ${routeBlue}, ${0.18 + routeFocus * 0.44})`;
          context.lineWidth = 0.75 + routeFocus * 0.65;
          context.stroke();
        }
      }

      hitAreasRef.current = [];
      for (const node of projected) {
        const focus = focusLevel(node.article.id);
        const taskProgress = nodeTaskProgressById.get(node.article.id);
        const arrivalAge =
          arrivalRef.current.id === node.article.id
            ? time - arrivalRef.current.startedAt
            : Number.POSITIVE_INFINITY;
        const arrivalPulse =
          motionReduced || arrivalAge > 1200
            ? 0
            : 1 - clamp(arrivalAge / 1200, 0, 1);
        const radius = clamp(
          (14 * (nodeSizeById.get(node.article.id) ?? 1) + focus * 28) *
            node.scale,
          9,
          width <= 680 ? 64 : 88,
        );
        const [baseRed, baseGreen, baseBlue] = galaxyColor(
          node.article.galaxy,
        );
        const nodeBrightness =
          1 - focusedSunFade * (1 - focus) * 0.8;
        const red = Math.round(baseRed * nodeBrightness);
        const green = Math.round(baseGreen * nodeBrightness);
        const blue = Math.round(baseBlue * nodeBrightness);
        if (focus > 0.01) {
          const solarPulse = motionReduced
            ? 1
            : 1 + Math.sin(motionTime * 0.0035) * 0.06;
          const coronaRadius = radius * 3.8 * solarPulse;
          const corona = context.createRadialGradient(
            node.x,
            node.y,
            radius * 0.35,
            node.x,
            node.y,
            coronaRadius,
          );
          corona.addColorStop(0, `rgba(255, 255, 240, ${focus * 0.72})`);
          corona.addColorStop(
            0.18,
            `rgba(${red}, ${green}, ${blue}, ${focus * 0.48})`,
          );
          corona.addColorStop(
            0.52,
            `rgba(${red}, ${green}, ${blue}, ${focus * 0.13})`,
          );
          corona.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
          context.fillStyle = corona;
          context.beginPath();
          context.arc(node.x, node.y, coronaRadius, 0, Math.PI * 2);
          context.fill();

          if (focus > 0.6) {
            const flare = context.createLinearGradient(
              0,
              node.y,
              width,
              node.y,
            );
            flare.addColorStop(0, `rgba(${red}, ${green}, ${blue}, 0)`);
            flare.addColorStop(
              clamp(node.x / width - 0.18, 0, 1),
              `rgba(${red}, ${green}, ${blue}, 0.025)`,
            );
            flare.addColorStop(
              clamp(node.x / width, 0, 1),
              `rgba(255, 255, 224, ${focus * 0.34})`,
            );
            flare.addColorStop(
              clamp(node.x / width + 0.18, 0, 1),
              `rgba(${red}, ${green}, ${blue}, 0.025)`,
            );
            flare.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
            context.fillStyle = flare;
            context.fillRect(0, node.y - 0.75, width, 1.5);

            context.save();
            context.translate(node.x, node.y);
            context.rotate(motionTime * 0.00008);
            context.strokeStyle = `rgba(${red}, ${green}, ${blue}, ${focus * 0.22})`;
            context.lineWidth = 0.8;
            for (let ray = 0; ray < 12; ray += 1) {
              const angle = (ray / 12) * Math.PI * 2;
              const inner = radius * 1.5;
              const outer = radius * (2 + (ray % 3) * 0.24) * solarPulse;
              context.beginPath();
              context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
              context.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
              context.stroke();
            }
            context.restore();
          }

          context.beginPath();
          context.ellipse(
            node.x,
            node.y,
            radius * 2.8,
            radius * 1.05,
            -0.32,
            0,
            Math.PI * 2,
          );
          context.strokeStyle = `rgba(${red}, ${green}, ${blue}, ${focus * 0.48})`;
          context.lineWidth = 1;
          context.stroke();
        }

        if (arrivalPulse > 0.01) {
          context.beginPath();
          context.arc(
            node.x,
            node.y,
            radius * (2.2 + (1 - arrivalPulse) * 5.5),
            0,
            Math.PI * 2,
          );
          context.strokeStyle = `rgba(${red}, ${green}, ${blue}, ${arrivalPulse * 0.58})`;
          context.lineWidth = 1.2;
          context.stroke();
        }
        const halo = context.createRadialGradient(
          node.x,
          node.y,
          0,
          node.x,
          node.y,
          radius * 3.2,
        );
        halo.addColorStop(
          0,
          `rgba(${red}, ${green}, ${blue}, ${0.24 + focus * 0.18})`,
        );
        halo.addColorStop(1, "rgba(8, 16, 15, 0)");
        context.fillStyle = halo;
        context.beginPath();
        context.arc(node.x, node.y, radius * 3.2, 0, Math.PI * 2);
        context.fill();

        if (focus > 0.01) {
          const solarCore = context.createRadialGradient(
            node.x - radius * 0.28,
            node.y - radius * 0.32,
            radius * 0.08,
            node.x,
            node.y,
            radius,
          );
          solarCore.addColorStop(0, "#fffff0");
          solarCore.addColorStop(
            0.38,
            `rgb(${Math.round((red + 255) / 2)}, ${Math.round((green + 255) / 2)}, ${Math.round((blue + 255) / 2)})`,
          );
          solarCore.addColorStop(1, `rgb(${red}, ${green}, ${blue})`);
          context.fillStyle = solarCore;
        } else {
          context.fillStyle = `rgb(${red}, ${green}, ${blue})`;
        }
        context.beginPath();
        context.arc(node.x, node.y, radius, 0, Math.PI * 2);
        context.fill();

        if (taskProgress?.total) {
          const taskRingRadius = radius + 5;
          const taskRatio = taskProgress.completed / taskProgress.total;
          context.lineWidth = clamp(node.scale * 2.4, 1.5, 3.5);
          context.beginPath();
          context.arc(node.x, node.y, taskRingRadius, 0, Math.PI * 2);
          context.strokeStyle = `rgba(${red}, ${green}, ${blue}, 0.2)`;
          context.stroke();
          if (taskRatio > 0) {
            context.beginPath();
            context.arc(
              node.x,
              node.y,
              taskRingRadius,
              -Math.PI / 2,
              -Math.PI / 2 + Math.PI * 2 * taskRatio,
            );
            context.strokeStyle = `rgba(255, 255, 240, ${0.62 + focus * 0.3})`;
            context.stroke();
          }
        }

        context.fillStyle =
          nodeBrightness < 0.5 ? "rgba(242, 239, 229, 0.68)" : "#08100f";
        context.textAlign = "center";
        context.textBaseline = "middle";
        if (focus > 0.6) {
          const title = node.article.title.toUpperCase();
          const titleBreak = title.lastIndexOf(
            " ",
            Math.ceil(title.length / 2),
          );
          const titleLines =
            titleBreak > 0
              ? [title.slice(0, titleBreak), title.slice(titleBreak + 1)]
              : [title];
          context.font =
            '700 10px "Cascadia Code", "SFMono-Regular", Consolas, monospace';
          context.fillText(
            node.article.order.toString().padStart(2, "0"),
            node.x,
            node.y - 17,
          );
          context.font =
            '700 13px "Cascadia Code", "SFMono-Regular", Consolas, monospace';
          titleLines.forEach((line, index) => {
            context.fillText(
              line,
              node.x,
              node.y + 3 + index * 15,
              radius * 1.62,
            );
          });
          const taskStatus = [
            taskProgress?.missions.total
              ? `TASKS ${taskProgress.missions.completed}/${taskProgress.missions.total}`
              : "",
            taskProgress?.simulations.total
              ? `SIMS ${taskProgress.simulations.completed}/${taskProgress.simulations.total}`
              : "",
          ]
            .filter(Boolean)
            .join(" // ");
          if (taskStatus) {
            context.font =
              '700 8px "Cascadia Code", "SFMono-Regular", Consolas, monospace';
            context.fillText(
              taskStatus,
              node.x,
              node.y + 8 + titleLines.length * 15,
              radius * 1.62,
            );
          }

          const tagAngleFor = (index: number) =>
            planetOrbitAngle(index, motionTime, motionReduced);
          const visibleTagLabels = new Set(
            node.article.tags
              .map((_, index) => ({
                index,
                depth: (Math.sin(tagAngleFor(index)) + 1) / 2,
              }))
              .sort((a, b) => b.depth - a.depth)
              .slice(0, 2)
              .map(({ index }) => index),
          );

          node.article.tags.forEach((tag, index) => {
            const planetHue =
              (node.article.order * 23 + index * 137.508) % 360;
            const orbitX = radius * (1.85 + (index % 4) * 0.24);
            const orbitY = radius * (0.58 + (index % 5) * 0.13);
            const orbitTilt = -0.52 + (index % 6) * 0.18;
            const tagAngle = tagAngleFor(index);
            const localX = Math.cos(tagAngle) * orbitX;
            const localY = Math.sin(tagAngle) * orbitY;
            const cosTilt = Math.cos(orbitTilt);
            const sinTilt = Math.sin(orbitTilt);
            const planetX = node.x + localX * cosTilt - localY * sinTilt;
            const planetY = node.y + localX * sinTilt + localY * cosTilt;
            const depth = (Math.sin(tagAngle) + 1) / 2;
            const planetRadius = 4.5 + (index % 4) * 0.8 + depth * 2.5;

            context.save();
            context.translate(node.x, node.y);
            context.rotate(orbitTilt);
            context.beginPath();
            context.ellipse(0, 0, orbitX, orbitY, 0, 0, Math.PI * 2);
            context.strokeStyle = `hsla(${planetHue}, 82%, 68%, 0.16)`;
            context.lineWidth = 0.7 + (index % 3) * 0.15;
            context.stroke();
            context.restore();

            const planetFill = context.createRadialGradient(
              planetX - planetRadius * 0.35,
              planetY - planetRadius * 0.4,
              planetRadius * 0.08,
              planetX,
              planetY,
              planetRadius,
            );
            planetFill.addColorStop(
              0,
              `hsl(${planetHue}, 96%, 92%)`,
            );
            planetFill.addColorStop(
              0.34,
              `hsl(${planetHue}, 86%, 62%)`,
            );
            planetFill.addColorStop(
              1,
              `hsl(${planetHue}, 68%, 22%)`,
            );

            context.save();
            context.shadowColor = `hsl(${planetHue}, 88%, 62%)`;
            context.shadowBlur = 5 + depth * 9;
            context.fillStyle = planetFill;
            context.beginPath();
            context.arc(planetX, planetY, planetRadius, 0, Math.PI * 2);
            context.fill();
            context.restore();

            if (index % 4 === 0) {
              context.save();
              context.translate(planetX, planetY);
              context.rotate(orbitTilt - 0.28);
              context.beginPath();
              context.ellipse(
                0,
                0,
                planetRadius * 1.8,
                planetRadius * 0.48,
                0,
                0,
                Math.PI * 2,
              );
              context.strokeStyle = `hsla(${planetHue}, 92%, 78%, 0.72)`;
              context.lineWidth = 1;
              context.stroke();
              context.restore();
            } else if (index % 4 === 1) {
              context.fillStyle = `hsla(${planetHue}, 70%, 18%, 0.58)`;
              context.beginPath();
              context.arc(
                planetX - planetRadius * 0.25,
                planetY + planetRadius * 0.18,
                planetRadius * 0.2,
                0,
                Math.PI * 2,
              );
              context.fill();
            } else if (index % 4 === 2) {
              context.beginPath();
              context.arc(
                planetX,
                planetY,
                planetRadius * 1.35,
                0,
                Math.PI * 2,
              );
              context.strokeStyle = `hsla(${planetHue}, 96%, 82%, 0.46)`;
              context.lineWidth = 1.3;
              context.stroke();
            } else {
              context.fillStyle = `hsl(${(planetHue + 42) % 360}, 76%, 72%)`;
              context.beginPath();
              context.arc(
                planetX + planetRadius * 1.75,
                planetY - planetRadius * 0.9,
                planetRadius * 0.32,
                0,
                Math.PI * 2,
              );
              context.fill();
            }

            if (!visibleTagLabels.has(index)) return;
            const tagTitle = tag.toUpperCase();
            context.font =
              '600 9px "Cascadia Code", "SFMono-Regular", Consolas, monospace';
            const tagWidth = context.measureText(tagTitle).width;
            let placeTagRight = planetX >= node.x;
            if (
              placeTagRight &&
              planetX + planetRadius + tagWidth > width - 380
            ) {
              placeTagRight = false;
            }
            const tagX =
              planetX +
              (placeTagRight ? planetRadius + 7 : -planetRadius - 7);
            context.beginPath();
            context.roundRect(
              placeTagRight ? tagX - 5 : tagX - tagWidth - 5,
              planetY - 9,
              tagWidth + 10,
              18,
              9,
            );
            context.fillStyle = "rgba(3, 7, 6, 0.86)";
            context.fill();
            context.strokeStyle = `hsla(${planetHue}, 88%, 68%, 0.64)`;
            context.lineWidth = 0.8;
            context.stroke();
            context.fillStyle = "rgba(242, 239, 229, 0.9)";
            context.textAlign = placeTagRight ? "left" : "right";
            context.fillText(tagTitle, tagX, planetY);
          });
        } else {
          context.font = `700 ${clamp(9 * node.scale, 7, 12)}px "Cascadia Code", monospace`;
          context.fillText(
            node.article.order.toString().padStart(2, "0"),
            node.x,
            node.y + 0.5,
          );
        }

        hitAreasRef.current.push({
          id: node.article.id,
          x: node.x,
          y: node.y,
          r: Math.max(radius + 12, 24),
        });
      }

      if (starfieldWarp > 0.02) {
        const tunnel = context.createRadialGradient(
          width / 2,
          height / 2,
          Math.min(width, height) * 0.06,
          width / 2,
          height / 2,
          Math.max(width, height) * 0.72,
        );
        tunnel.addColorStop(0, `rgba(217, 255, 85, ${starfieldWarp * 0.04})`);
        tunnel.addColorStop(0.5, "rgba(3, 7, 6, 0)");
        tunnel.addColorStop(
          1,
          `rgba(0, 3, 7, ${clamp(starfieldWarp * 0.42, 0, 0.82)})`,
        );
        context.fillStyle = tunnel;
        context.fillRect(0, 0, width, height);

        context.save();
        context.translate(width / 2, height / 2);
        for (let ring = 0; ring < 5; ring += 1) {
          const phase = (warpProgress * 1.7 + ring / 5) % 1;
          const radius = phase * Math.max(width, height) * 0.58;
          context.beginPath();
          context.arc(0, 0, radius, 0, Math.PI * 2);
          context.strokeStyle = `rgba(116, 230, 211, ${(1 - phase) * starfieldWarp * 0.13})`;
          context.lineWidth = 1;
          context.stroke();
        }
        context.restore();
      }

      // Finish a warp or galaxy switch that is under way before pausing.
      const keepRunning =
        activeRef.current || warp.active || galaxyTransition.active;
      animationFrame = keepRunning
        ? window.requestAnimationFrame(draw)
        : 0;
    };

    const wake = () => {
      if (animationFrame) return;
      previousFrameTime = 0;
      animationFrame = window.requestAnimationFrame(draw);
    };
    wakeCanvasRef.current = wake;

    const observer = new ResizeObserver(() => {
      resize();
      // A paused backdrop still needs one fresh frame at the new size.
      wake();
    });
    observer.observe(canvas);
    resize();
    wake();
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
      wakeCanvasRef.current = () => {};
    };
  }, [
    completeWarp,
    navigableArticles,
    nodeSizeById,
    nodeTaskProgressById,
    positions,
  ]);

  const cancelWarp = () => {
    if (warpCompletionTimerRef.current !== null) {
      window.clearTimeout(warpCompletionTimerRef.current);
      warpCompletionTimerRef.current = null;
    }
    warpRef.current.active = false;
    focusOnArrivalRef.current = null;
    setJourneyPhase("cruising");
  };

  // React registers wheel handlers as passive, so preventDefault() there is
  // ignored and the page scrolls while zooming. Attach a non-passive listener.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (warpCompletionTimerRef.current !== null) {
        window.clearTimeout(warpCompletionTimerRef.current);
        warpCompletionTimerRef.current = null;
      }
      warpRef.current.active = false;
      setJourneyPhase("cruising");
      viewRef.current.zoom = clamp(
        viewRef.current.zoom + event.deltaY * 0.55,
        420,
        980,
      );
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const rotateView = (amount: number) => {
    cancelWarp();
    viewRef.current.targetY += amount;
  };

  const openCoordinate = (id: string) => {
    setQuery("");
    if (id === selectedIdRef.current && !warpRef.current.active) {
      nodeHeadingRef.current?.focus();
      return;
    }
    focusOnArrivalRef.current = { id, from: document.activeElement };
    warpTo(id);
  };

  const travelRelative = (direction: -1 | 1) => {
    if (navigableArticles.length === 0) return;
    const currentId = warpRef.current.active
      ? warpRef.current.targetId
      : selectedIdRef.current;
    const currentIndex = navigableArticles.findIndex(
      (article) => article.id === currentId,
    );
    const startIndex =
      currentIndex >= 0 ? currentIndex : direction === 1 ? -1 : 0;
    const nextIndex =
      (startIndex + direction + navigableArticles.length) %
      navigableArticles.length;
    setQuery("");
    warpTo(navigableArticles[nextIndex].id);
  };

  const selectAt = (x: number, y: number) => {
    const hit = hitAreasRef.current
      .slice()
      .reverse()
      .find((area) => Math.hypot(area.x - x, area.y - y) <= area.r);
    if (!hit) return;
    warpTo(
      hit.id === selectedIdRef.current && !warpRef.current.active ? "" : hit.id,
    );
  };

  const openGalaxyGate = () => {
    if (gateLocked) return;
    setGateAnswer("");
    setGateResult("idle");
    setGateFeedback("");
    if (!gateDialogRef.current?.open) gateDialogRef.current?.showModal();
  };

  const containGateDialogFocus = (
    event: ReactKeyboardEvent<HTMLDialogElement>,
  ) => {
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>(
      "button:not(:disabled), input:not(:disabled)",
    );
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first || !last) return;

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const visitGalaxy = (galaxyTitle: string) => {
    cancelWarp();
    selectedIdRef.current = "";
    setSelectedId("");
    setQuery("");
    setActiveGalaxyTitle(galaxyTitle);
  };

  const enterUnlockedGalaxy = (galaxyTitle: string) => {
    gateDialogRef.current?.close();
    cancelWarp();
    selectedIdRef.current = "";
    setSelectedId("");
    setQuery("");
    setUnlockedGalaxyTitle(galaxyTitle);
    setActiveGalaxyTitle(galaxyTitle);
    galaxyTransitionRef.current = {
      active: true,
      startedAt: performance.now(),
      duration:
      reducedMotion || reducedMotionRef.current
        ? REDUCED_GALAXY_WARP_DURATION
        : GALAXY_WARP_DURATION,
    };
    setJourneyPhase("warping");
    setGalaxyEntryActive(true);
    // The gate that opened the dialog is gone.
    galaxyPickerRef.current?.focus();
  };

  const submitGalaxyGate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (gateLocked || !activeGate || !nextGalaxy || !gateAnswer) return;
    if (gateAnswer !== activeGate.correctAnswer) {
      setGateResult("failed");
      setGateFeedback("Signal rejected. Recheck the concept and try again.");
      return;
    }

    setUnlockedGalaxyTitle(nextGalaxy.title);
    updateProgress((current) => ({
      ...current,
      passedGalaxyGates: Array.from(
        new Set([...current.passedGalaxyGates, activeGate.galaxyId]),
      ),
    }));
    enterUnlockedGalaxy(nextGalaxy.title);
  };

  const gateHidden =
    Boolean(selectedId) ||
    journeyPhase === "warping" ||
    Boolean(activeGate && activeGalaxy.id !== activeGate.galaxyId);
  // Latch: once the gate has been visible on the galaxy view, keep the WebGL
  // renderer mounted (it pauses itself off screen) instead of recreating it.
  const [gateRequested, setGateRequested] = useState(false);
  if (active && !gateHidden && !gateRequested) setGateRequested(true);

  return (
    <section
      className="explorer"
      id="explore"
      aria-label="Interactive knowledge galaxy"
      aria-busy={!ready}
    >
      {active ? (
        <h1 className="sr-only">Syntax Voyager knowledge galaxy</h1>
      ) : null}
      <div
        className="universe-shell"
        data-journey={journeyPhase}
        data-motion-paused={motionPaused}
      >
        <canvas
          ref={canvasRef}
          className="universe-canvas"
          aria-label="Interactive 3D map of connected software knowledge. Drag to rotate, use the arrow keys, or choose a node from the search. Click the focused star again or press Escape to return to the galaxy overview."
          role="img"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") rotateView(-0.28);
            if (event.key === "ArrowRight") rotateView(0.28);
            if (event.key === "ArrowUp") {
              viewRef.current.targetX = clamp(
                viewRef.current.targetX - 0.18,
                -1.1,
                1.1,
              );
            }
            if (event.key === "ArrowDown") {
              viewRef.current.targetX = clamp(
                viewRef.current.targetX + 0.18,
                -1.1,
                1.1,
              );
            }
          }}
          onPointerDown={(event) => {
            const view = viewRef.current;
            cancelWarp();
            view.dragging = true;
            view.moved = false;
            view.pointerX = event.clientX;
            view.pointerY = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const view = viewRef.current;
            if (!view.dragging) return;
            const deltaX = event.clientX - view.pointerX;
            const deltaY = event.clientY - view.pointerY;
            if (Math.abs(deltaX) + Math.abs(deltaY) > 3) view.moved = true;
            view.targetY += deltaX * 0.006;
            view.targetX = clamp(view.targetX + deltaY * 0.004, -1.1, 1.1);
            view.pointerX = event.clientX;
            view.pointerY = event.clientY;
          }}
          onPointerUp={(event) => {
            const view = viewRef.current;
            view.dragging = false;
            if (!view.moved) {
              const rect = event.currentTarget.getBoundingClientRect();
              selectAt(event.clientX - rect.left, event.clientY - rect.top);
            }
          }}
        />

        <div className="voyage-reticle" aria-hidden="true" />

        <div
          className="galaxy-entry"
          data-active={galaxyEntryActive}
          data-motion={reducedMotion ? "off" : "on"}
          aria-hidden="true"
        >
          <span className="galaxy-entry-rift" />
          <p>
            <span>Event horizon crossed</span>
            <strong>{unlockedGalaxyTitle}</strong>
          </p>
        </div>

        <button
          className="galaxy-gate"
          type="button"
          data-complete={!activeGate}
          data-locked={gateLocked}
          hidden={gateHidden}
          disabled={!ready || gateLocked}
          onClick={openGalaxyGate}
          aria-label={
            activeGate && nextGalaxy
              ? gateLocked
                ? `Black hole locked: ${gateProgressLabel}`
                : `Black hole test ${galaxies[gateIndex].callSign} → ${nextGalaxy.callSign}: unlock ${nextGalaxy.title}`
              : "Gates cleared All galaxies online"
          }
        >
          {gateRequested ? (
            <Suspense fallback={null}>
              <BlackHoleGate view={viewRef} clock={motionClockRef} />
            </Suspense>
          ) : null}
          <span className="galaxy-gate-singularity" aria-hidden="true" />
          <span className="galaxy-gate-ring" aria-hidden="true" />
          <span className="galaxy-gate-label">
            <strong>
              {activeGate
                ? gateLocked
                  ? "Black hole locked"
                  : "Black hole test"
                : "Gates cleared"}
            </strong>
            <small>
              {activeGate && nextGalaxy
                ? gateLocked
                  ? gateProgressLabel
                  : `${galaxies[gateIndex].callSign} → ${nextGalaxy.callSign}`
                : "All galaxies online"}
            </small>
          </span>
        </button>

        <dialog
          ref={gateDialogRef}
          className="galaxy-gate-dialog"
          aria-labelledby="galaxy-gate-title"
          onKeyDown={containGateDialogFocus}
          onClose={() => {
            setGateAnswer("");
            setGateResult("idle");
            setGateFeedback("");
          }}
        >
          <button
            className="galaxy-gate-close"
            type="button"
            onClick={() => gateDialogRef.current?.close()}
            aria-label="Close galaxy test"
          >
            ×
          </button>
          <header>
            <span>Event horizon checkpoint</span>
            <h2 id="galaxy-gate-title">
              {activeGate && nextGalaxy
                ? `Unlock ${nextGalaxy.title}`
                : "All galaxies unlocked"}
            </h2>
          </header>

          {!activeGate ? (
            <div className="galaxy-gate-complete">
              <strong>Deep-space access confirmed.</strong>
              <p>Every knowledge galaxy is online.</p>
            </div>
          ) : (
            <form onSubmit={submitGalaxyGate}>
              <fieldset>
                <legend>{activeGate.question}</legend>
                {activeGate.answers.map((answer) => (
                  <label key={answer}>
                    <input
                      type="radio"
                      name="galaxy-gate-answer"
                      value={answer}
                      checked={gateAnswer === answer}
                      onChange={() => {
                        setGateAnswer(answer);
                        setGateResult("idle");
                        setGateFeedback("");
                      }}
                    />
                    <span>{answer}</span>
                  </label>
                ))}
              </fieldset>
              {gateResult === "failed" ? (
                <p
                  className="galaxy-gate-feedback"
                  data-result="failed"
                  role="alert"
                >
                  {gateFeedback}
                </p>
              ) : null}
              <button type="submit" disabled={!gateAnswer}>
                Cross event horizon
              </button>
            </form>
          )}
        </dialog>

        <div className="flight-telemetry" aria-live="polite">
          <span className="telemetry-signal" aria-hidden="true" />
          <span>
            {journeyPhase === "warping"
              ? galaxyEntryActive && unlockedGalaxyTitle
                ? `Warping to ${unlockedGalaxyTitle}`
                : "Travelling through knowledge space"
              : journeyPhase === "arrived"
                ? "Coordinate locked"
                : `Orbiting ${activeGalaxy.title}`}
          </span>
        </div>

        <Link className="galaxy-wordmark" href="/">
          <span className="brand-mark" aria-hidden="true">
            SV
          </span>
          <span>
            <strong>Syntax Voyager</strong>
            <small>
              {unlockedArticles.length.toString().padStart(2, "0")} /{" "}
              {articles.length.toString().padStart(2, "0")} nodes online
            </small>
          </span>
        </Link>

        <nav className="navigator-steps" aria-label="Knowledge navigator">
          <button
            type="button"
            onClick={() => travelRelative(-1)}
            aria-label="Previous node"
          >
            <span aria-hidden="true">←</span>
            Previous
          </button>
          <button
            type="button"
            onClick={() => travelRelative(1)}
            aria-label="Next node"
          >
            Next
            <span aria-hidden="true">→</span>
          </button>
        </nav>

        <div className="universe-search">
          <label htmlFor="warp-search">Choose a coordinate</label>
          <div className="search-shell">
            <span className="search-prompt" aria-hidden="true">
              &gt;_
            </span>
            <input
              id="warp-search"
              type="search"
              value={query}
              onFocus={loadSearchIndex}
              onChange={(event) => {
                loadSearchIndex();
                setQuery(event.target.value);
              }}
              placeholder="Variables, logic, functions..."
              autoComplete="off"
            />
            <span className="search-count" aria-live="polite">
              {results.length.toString().padStart(2, "0")} nodes
            </span>
          </div>
          {normalizedQuery ? (
            <div className="warp-results" role="region" aria-label="Search results">
              {results.length > 0 ? (
                results.map((article) => (
                  <button
                    type="button"
                    key={article.id}
                    onClick={() => openCoordinate(article.id)}
                  >
                    <span>{article.order.toString().padStart(2, "0")}</span>
                    {article.title}
                  </button>
                ))
              ) : (
                <p>No mapped coordinate matches that signal.</p>
              )}
            </div>
          ) : (
            <Link className="search-browse" href="/articles">
              Browse all {articles.length} lessons
            </Link>
          )}
        </div>

        <div
          className="universe-controls"
          role="group"
          aria-label="Galaxy navigation and 3D map controls"
        >
          <label className="galaxy-picker">
            <span>Visit galaxy</span>
            <select
              ref={galaxyPickerRef}
              value={activeGalaxy.title}
              onChange={(event) => visitGalaxy(event.target.value)}
            >
              {unlockedGalaxies.map((galaxy) => (
                <option key={galaxy.id} value={galaxy.title}>
                  {galaxy.callSign} — {galaxy.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              cancelWarp();
              viewRef.current.targetX = -0.12;
              viewRef.current.targetY = -0.45;
              viewRef.current.zoom = 680;
            }}
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => {
              motionPausedRef.current = !motionPaused;
              setMotionPaused(!motionPaused);
            }}
            aria-label={motionPaused ? "Resume motion" : "Pause motion"}
          >
            {motionPaused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            disabled={!selectedId && journeyPhase !== "warping"}
            onClick={() => {
              warpTo("");
              // This button is disabled in the overview.
              galaxyPickerRef.current?.focus();
            }}
            aria-label="Unselect star and return to galaxy overview"
          >
            Unselect star
          </button>
          <ViewNavigation
            className="galaxy-view-navigation"
            current="galaxy"
            readHref={`/articles/${
              selectedArticle?.id ?? navigableArticles[0]?.id ?? articles[0].id
            }`}
          />
        </div>

        {selectedArticle ? (
          <aside className="node-inspector" aria-live="polite">
            <header className="node-profile-header">
              <span>Node profile</span>
              <strong>
                {selectedArticle.order.toString().padStart(2, "0")} /{" "}
                {articles.length.toString().padStart(2, "0")}
              </strong>
            </header>
            <h2 ref={nodeHeadingRef} tabIndex={-1}>
              {selectedArticle.title}
            </h2>
            <p>{selectedArticle.summary}</p>
            <dl className="node-profile-meta">
              <div>
                <dt>Level</dt>
                <dd>{selectedArticle.level}</dd>
              </div>
              <div>
                <dt>Galaxy</dt>
                <dd>{selectedArticle.galaxy}</dd>
              </div>
              <div>
                <dt>Links</dt>
                <dd>{selectedConnections.length}</dd>
              </div>
              {selectedTaskProgress?.total ? (
                <div>
                  <dt>Tasks</dt>
                  <dd>
                    {selectedTaskProgress.completed}/{selectedTaskProgress.total}
                  </dd>
                </div>
              ) : null}
            </dl>
            {selectedNextTask ? (
              <Link className="node-task-cta" href={selectedNextTask.href}>
                <span>
                  {selectedNextTask.callSign} / next {selectedNextTask.kind}
                </span>
                <strong>{selectedNextTask.title}</strong>
                <small>Continue task ↗</small>
              </Link>
            ) : null}
            <section
              className="node-connections"
              aria-labelledby="node-connections-title"
            >
              <div className="node-connections-heading">
                <h3 id="node-connections-title">Connected coordinates</h3>
                <span>
                  {selectedConnections.length.toString().padStart(2, "0")}
                </span>
              </div>
              <ul>
                {selectedConnections.map(({ article, relation }) => (
                  <li key={article.id}>
                    <button
                      type="button"
                      onClick={() => openCoordinate(article.id)}
                    >
                      <span>{article.order.toString().padStart(2, "0")}</span>
                      <span>
                        <strong>{article.title}</strong>
                        <small>{relation.replaceAll("-", " ")}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <Link href={`/articles/${selectedArticle.id}`}>
              Open this lesson <span aria-hidden="true">↗</span>
            </Link>
          </aside>
        ) : null}
      </div>
    </section>
  );
}
