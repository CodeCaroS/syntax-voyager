"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  expeditions,
  flightPlans,
  galaxies,
  galaxyForOrder,
  isGalaxyUnlocked,
  unlockedArticleIds,
  labChallenges,
  missionStepCompleted,
  missionStepHref,
  missionStepTargetId,
  missionStepType,
  nextArticleIdForPlan,
  type GalaxyId,
} from "@/lib/voyage";
import { useVoyageProgress } from "@/hooks/useVoyageProgress";
import ViewNavigation from "./ViewNavigation";

interface MissionArticle {
  id: string;
  title: string;
  summary: string;
  order: number;
  level: string;
}

const totalExpeditionSteps = expeditions.reduce(
  (total, expedition) => total + expedition.steps.length,
  0,
);

export default function MissionControl({
  articles,
}: {
  articles: MissionArticle[];
}) {
  const { progress, ready, updateProgress, resetProgress } =
    useVoyageProgress();
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [expandedGalaxyIds, setExpandedGalaxyIds] = useState<GalaxyId[]>([]);
  const resetTriggerRef = useRef<HTMLButtonElement>(null);
  const keepFlightLogRef = useRef<HTMLButtonElement>(null);
  const wasConfirmingResetRef = useRef(false);

  useEffect(() => {
    if (confirmingReset) {
      keepFlightLogRef.current?.focus();
    } else if (wasConfirmingResetRef.current) {
      resetTriggerRef.current?.focus();
    }
    wasConfirmingResetRef.current = confirmingReset;
  }, [confirmingReset]);

  const articleById = useMemo(
    () => new Map(articles.map((article) => [article.id, article])),
    [articles],
  );
  const galaxyNodes = useMemo(
    () =>
      galaxies.map((galaxy) => ({
        galaxy,
        nodes: articles.filter(
          (article) => galaxyForOrder(article.order).id === galaxy.id,
        ),
      })),
    [articles],
  );
  const masteredIds = useMemo(
    () => new Set(progress.masteredArticleIds),
    [progress.masteredArticleIds],
  );
  const unlockedIds = useMemo(
    () => unlockedArticleIds(articles, progress.passedGalaxyGates),
    [articles, progress.passedGalaxyGates],
  );
  const activePlan =
    flightPlans.find((plan) => plan.id === progress.activePlanId) ??
    flightPlans[0];
  const planMastered = activePlan.articleIds.filter((id) =>
    masteredIds.has(id),
  ).length;
  const nextPlanArticleId = nextArticleIdForPlan(
    activePlan.id,
    progress.masteredArticleIds,
    undefined,
    unlockedIds,
  );
  const nextPlanArticle = nextPlanArticleId
    ? articleById.get(nextPlanArticleId)
    : undefined;
  const routePaused = activePlan.articleIds.some(
    (articleId) =>
      !masteredIds.has(articleId) && !unlockedIds.has(articleId),
  );
  const readArticleId =
    nextPlanArticleId ??
    activePlan.articleIds.find((articleId) =>
      unlockedIds.has(articleId),
    ) ??
    articles.find((article) => unlockedIds.has(article.id))?.id;
  const completedExpeditionSteps = useMemo(
    () =>
      expeditions
        .flatMap((mission) => mission.steps)
        .filter((step) =>
          missionStepCompleted(
            step,
            progress.masteredArticleIds,
            progress.passedLabChallenges,
          ),
        ).length,
    [progress.masteredArticleIds, progress.passedLabChallenges],
  );

  return (
    <main className="mission-control-page" id="main-content">
      <header className="mission-control-header">
        <div className="mission-topbar">
          <Link className="brand" href="/">
            <span className="brand-mark" aria-hidden="true">
              SV
            </span>
            <span>
              <strong>Syntax Voyager</strong>
              <small>Return to knowledge galaxy</small>
            </span>
          </Link>
          <ViewNavigation
            current="mission"
            readHref={readArticleId ? `/articles/${readArticleId}` : "/"}
          />
        </div>
        <div className="mission-control-intro">
          <p className="eyebrow">[ EDU-SYS / MISSION CONTROL ]</p>
          <h1>Your route through knowledge space.</h1>
          <p>
            Choose a mission, learn each concept in its lesson, and prove it
            in the simulator. The flight log stays on this device.
          </p>
        </div>
        <section className="mission-next-step" aria-labelledby="next-step-title">
          <div>
            <span>{activePlan.callSign} / ACTIVE ROUTE</span>
            <strong>{activePlan.title}</strong>
            <small>
              {planMastered}/{activePlan.articleIds.length} mastered
            </small>
          </div>
          <div>
            <span>Next learning step</span>
            <h2 id="next-step-title">
              {nextPlanArticle?.title ??
                (routePaused ? "Next galaxy locked" : "Route complete")}
            </h2>
            <p>
              {nextPlanArticle?.summary ??
                (routePaused
                  ? "Pass the current black-hole gate to reveal this route's next coordinates."
                  : "Every coordinate in this route has a mastery signal.")}
            </p>
          </div>
          <div>
            {nextPlanArticle ? (
              <Link href={`/articles/${nextPlanArticle.id}`}>
                Continue route <span aria-hidden="true">→</span>
              </Link>
            ) : routePaused ? (
              <Link href="/">
                Return to galaxy <span aria-hidden="true">&rarr;</span>
              </Link>
            ) : (
              <Link href="/lab">
                Open simulator <span aria-hidden="true">→</span>
              </Link>
            )}
            <a href="#flight-plans">Change flight plan</a>
          </div>
        </section>
        <dl className="mission-telemetry" aria-label="Voyage progress">
          <div>
            <dt>Coordinates visited</dt>
            <dd>{ready ? progress.visitedArticleIds.length : "—"}</dd>
          </div>
          <div>
            <dt>Mastery signals</dt>
            <dd>{ready ? progress.masteredArticleIds.length : "—"}</dd>
          </div>
          <div>
            <dt>Mission stages</dt>
            <dd>
              {ready
                ? `${completedExpeditionSteps}/${totalExpeditionSteps}`
                : "—"}
            </dd>
          </div>
          <div>
            <dt>Lab simulations</dt>
            <dd>{ready ? progress.passedLabChallenges.length : "—"}</dd>
          </div>
        </dl>
      </header>

      <section
        className="control-section"
        id="missions"
        aria-labelledby="expeditions-title"
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">Guided routes</p>
            <h2 id="expeditions-title">Guided missions</h2>
          </div>
          <p>
            Follow one mission step by step: open the lesson, confirm mastery,
            pass the matching SIM, then continue.
          </p>
        </div>
        <div className="expedition-board">
          {expeditions.map((expedition) => {
            const completed = expedition.steps.filter((step) =>
              missionStepCompleted(
                step,
                progress.masteredArticleIds,
                progress.passedLabChallenges,
              ),
            );
            return (
              <article
                id={`mission-${expedition.id}`}
                key={expedition.id}
              >
                <header>
                  <span>{expedition.callSign}</span>
                  <small>{expedition.difficulty}</small>
                </header>
                <h3>{expedition.title}</h3>
                <p>{expedition.summary}</p>
                <ol>
                  {expedition.steps.map((step, index) => {
                    const checked = completed.some(
                      (completedStep) => completedStep.id === step.id,
                    );
                    const type = missionStepType(step);
                    const targetId = missionStepTargetId(step);
                    const relatedArticleId =
                      type === "lesson"
                        ? targetId
                        : labChallenges.find(
                            (challenge) => challenge.id === targetId,
                          )?.relatedArticleId;
                    const unlocked = relatedArticleId
                      ? unlockedIds.has(relatedArticleId)
                      : false;
                    return (
                      <li data-complete={checked} key={step.id}>
                        <span>{(index + 1).toString().padStart(2, "0")}</span>
                        <div>
                          <em>
                            {type === "lesson"
                              ? "Lesson briefing"
                              : "SIM mission"}
                          </em>
                          <strong>{step.title}</strong>
                          <small>{step.brief}</small>
                          {unlocked ? (
                            <Link
                              className={
                                type === "lesson"
                                  ? "related-lesson-cta"
                                  : undefined
                              }
                              href={missionStepHref(expedition.id, step)}
                            >
                              {type === "lesson"
                                ? "Open related lesson"
                                : "Open SIM mission"}
                              <span aria-hidden="true">&rarr;</span>
                            </Link>
                          ) : (
                            <span>Galaxy locked</span>
                          )}
                        </div>
                        <span
                          className="mission-step-status"
                          aria-label={`${step.title}: ${
                            checked
                              ? "complete"
                              : unlocked
                                ? "not complete"
                                : "locked"
                          }`}
                        >
                          {checked ? "✓" : unlocked ? "→" : "—"}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <footer>
                  <span>
                    {completed.length}/{expedition.steps.length} stages
                  </span>
                  <div
                    className="signal-meter"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={expedition.steps.length}
                    aria-valuenow={completed.length}
                    aria-label={`${completed.length} of ${expedition.steps.length} checkpoints complete`}
                  >
                    <span
                      style={{
                        transform: `scaleX(${
                          completed.length / expedition.steps.length
                        })`,
                      }}
                    />
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      </section>

      <section
        className="control-section flight-plans"
        id="flight-plans"
        aria-labelledby="plans-title"
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">Choose your route</p>
            <h2 id="plans-title">Learning plans</h2>
          </div>
          <p>
            Pick a goal-based lesson sequence. Your active plan powers the
            next learning step above.
          </p>
        </div>
        <div className="plan-selector" aria-label="Available flight plans">
          {flightPlans.map((plan) => (
            <button
              type="button"
              key={plan.id}
              aria-pressed={activePlan.id === plan.id}
              onClick={() =>
                updateProgress((current) => ({
                  ...current,
                  activePlanId: plan.id,
                }))
              }
            >
              <span>{plan.callSign}</span>
              <strong>{plan.title}</strong>
              <small>{plan.objective}</small>
            </button>
          ))}
        </div>
        <article className="active-flight-plan" aria-live="polite">
          <header>
            <div>
              <span>{activePlan.callSign} / ACTIVE ROUTE</span>
              <h3>{activePlan.title}</h3>
            </div>
            <strong>
              {planMastered}/{activePlan.articleIds.length} mastered
            </strong>
          </header>
          <ol>
            {activePlan.articleIds.map((articleId, index) => {
              const article = articleById.get(articleId);
              const mastered = masteredIds.has(articleId);
              const unlocked = unlockedIds.has(articleId);
              return article ? (
                <li
                  data-complete={mastered}
                  data-locked={!unlocked}
                  key={articleId}
                >
                  <span>{(index + 1).toString().padStart(2, "0")}</span>
                  {unlocked ? (
                    <Link
                      className="flight-plan-coordinate"
                      href={`/articles/${article.id}`}
                    >
                      <strong>{article.title}</strong>
                      <small>
                        {mastered ? "Mastery confirmed" : article.summary}
                      </small>
                    </Link>
                  ) : (
                    <span className="flight-plan-coordinate">
                      <strong>{article.title}</strong>
                      <small>
                        {galaxyForOrder(article.order).title} locked
                      </small>
                    </span>
                  )}
                  <i aria-hidden="true">
                    {mastered ? "✓" : unlocked ? "→" : "—"}
                  </i>
                </li>
              ) : null;
            })}
          </ol>
        </article>
      </section>

      <section
        className="control-section"
        id="galaxies"
        aria-labelledby="galaxies-title"
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">Overall progress</p>
            <h2 id="galaxies-title">Galaxy progress</h2>
          </div>
          <p>Review unlocked lessons by galaxy and open their coordinates.</p>
        </div>
        <div className="galaxy-manifest">
          {galaxyNodes.map(({ galaxy, nodes }) => {
            const unlocked = isGalaxyUnlocked(
              galaxy.id,
              progress.passedGalaxyGates,
            );
            const mastered = nodes.filter((article) =>
              masteredIds.has(article.id),
            ).length;
            const nextNode = unlocked
              ? (nodes.find((article) => !masteredIds.has(article.id)) ??
                nodes[0])
              : undefined;
            const expanded =
              unlocked && expandedGalaxyIds.includes(galaxy.id);

            return (
              <article key={galaxy.id}>
                <header>
                  <span>{galaxy.callSign}</span>
                  <small>
                    {mastered.toString().padStart(2, "0")} /{" "}
                    {nodes.length.toString().padStart(2, "0")}
                  </small>
                </header>
                <h3>{galaxy.title}</h3>
                <p>{galaxy.summary}</p>
                <div
                  className="signal-meter"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={nodes.length}
                  aria-valuenow={mastered}
                  aria-label={`${mastered} of ${nodes.length} coordinates mastered`}
                >
                  <span
                    style={{
                      transform: `scaleX(${
                        nodes.length ? mastered / nodes.length : 0
                      })`,
                    }}
                  />
                </div>
                <details
                  className="sector-manifest"
                  hidden={!unlocked}
                  open={expanded}
                >
                  <summary
                    onClick={(event) => {
                      event.preventDefault();
                      setExpandedGalaxyIds((current) =>
                        current.includes(galaxy.id)
                          ? current.filter((id) => id !== galaxy.id)
                          : [...current, galaxy.id],
                      );
                    }}
                  >
                    Coordinate manifest
                  </summary>
                  {expanded ? (
                    <ol>
                      {nodes.map((article) => (
                        <li
                          data-complete={masteredIds.has(article.id)}
                          key={article.id}
                        >
                          <span>
                            {article.order.toString().padStart(2, "0")}
                          </span>
                          <Link href={`/articles/${article.id}`}>
                            {article.title}
                          </Link>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </details>
                {!unlocked ? (
                  <p>Pass the current black-hole gate to reveal coordinates.</p>
                ) : null}
                {nextNode ? (
                  <Link href={`/articles/${nextNode.id}`}>
                    {mastered === nodes.length
                      ? "Revisit sector"
                      : `Next: ${nextNode.title}`}
                  </Link>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>

      <section className="flight-log-reset" aria-labelledby="flight-log-title">
        <div>
          <p className="eyebrow">Device storage</p>
          <h2 id="flight-log-title">Flight log controls</h2>
          <p>
            Progress is saved only in this browser. No account or remote
            profile is required.
          </p>
        </div>
        {confirmingReset ? (
          <div className="reset-confirmation">
            <p>This removes every local lesson, mission, and SIM record.</p>
            <button
              type="button"
              onClick={() => {
                resetProgress();
                setConfirmingReset(false);
              }}
            >
              Confirm reset
            </button>
            <button
              ref={keepFlightLogRef}
              type="button"
              onClick={() => setConfirmingReset(false)}
            >
              Keep flight log
            </button>
          </div>
        ) : (
          <button
            ref={resetTriggerRef}
            type="button"
            onClick={() => setConfirmingReset(true)}
          >
            Reset flight log
          </button>
        )}
      </section>
    </main>
  );
}
