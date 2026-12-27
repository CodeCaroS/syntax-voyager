"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  executePseudocode,
  outputMatches,
  type ExecutionResult,
  type RuntimeValue,
} from "@/lib/pseudocode";
import {
  getMissionStepContext,
  labChallenges,
  missionStepHref,
  missionStepTargetId,
  missionStepType,
  unique,
} from "@/lib/voyage";
import { useVoyageProgress } from "@/hooks/useVoyageProgress";
import ViewNavigation from "./ViewNavigation";

function formatValue(value: RuntimeValue): string {
  if (value === null) return "NOTHING";
  if (Array.isArray(value)) return `[${value.map(formatValue).join(", ")}]`;
  if (typeof value === "string") return `"${value}"`;
  return String(value);
}

const supportedNotation = [
  "SET name TO value",
  "DISPLAY value",
  "IF … THEN, ELSE IF … THEN, ELSE, END IF",
  "WHILE …, END WHILE",
  "FOR name FROM 1 TO 5, END FOR",
  "FOR EACH item IN list, END FOR",
  "APPEND value TO list",
  "list[1], LENGTH OF list",
  "FUNCTION name(value), RETURN value, END FUNCTION",
  "+ - * /, AND, OR, NOT",
  "IS EQUAL TO, IS NOT EQUAL TO, IS GREATER THAN, IS LESS THAN, IS AT LEAST, IS AT MOST",
  "TRUE, FALSE, NOTHING",
];

export default function PseudocodeLab({
  initialChallengeId,
  missionId,
  missionStepId,
}: {
  initialChallengeId?: string;
  missionId?: string;
  missionStepId?: string;
}) {
  const initialChallenge =
    labChallenges.find((challenge) => challenge.id === initialChallengeId) ??
    labChallenges[0];
  const [challengeId, setChallengeId] = useState(initialChallenge.id);
  const [source, setSource] = useState(initialChallenge.starter);
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [frameIndex, setFrameIndex] = useState(-1);
  const [status, setStatus] = useState<
    "idle" | "running" | "passed" | "failed"
  >("idle");
  const { progress, ready, updateProgress } = useVoyageProgress();
  const challenge =
    labChallenges.find((candidate) => candidate.id === challengeId) ??
    labChallenges[0];
  const requestedMission = getMissionStepContext(missionId, missionStepId);
  const activeMission =
    requestedMission &&
    missionStepType(requestedMission.step) === "simulation" &&
    missionStepTargetId(requestedMission.step) === challenge.id
      ? requestedMission
      : null;
  const missionNext = activeMission?.nextStep;
  const challengePassed =
    status === "passed" ||
    progress.passedLabChallenges.includes(challenge.id);
  const frame =
    result && frameIndex >= 0 ? result.frames[frameIndex] : undefined;
  const variables = frame?.variables ?? result?.variables ?? {};
  const output = frame?.output ?? result?.output ?? [];

  const sourceLines = useMemo(() => source.split(/\r?\n/), [source]);

  const loadChallenge = (next: typeof challenge) => {
    if (
      source !== challenge.starter &&
      !window.confirm("Discard your edits and load the selected starter code?")
    ) {
      return;
    }
    setChallengeId(next.id);
    setSource(next.starter);
    setResult(null);
    setFrameIndex(-1);
    setStatus("idle");
  };

  const selectChallenge = (id: string) => {
    const next = labChallenges.find((candidate) => candidate.id === id);
    if (next) loadChallenge(next);
  };

  const lastFrameIndex = result ? result.frames.length - 1 : -1;
  // The error belongs to the last frame. Before it, the steps stay visible.
  const error = frameIndex >= lastFrameIndex ? result?.error : undefined;

  const simulate = () => {
    const next = executePseudocode(source);
    setResult(next);
    setFrameIndex(next.frames.length - 1);
    setStatus(next.error ? "failed" : "running");
    return next;
  };

  const step = () => {
    const next = result ?? executePseudocode(source);
    const last = next.frames.length - 1;
    const index = Math.min(frameIndex + 1, last);
    setResult(next);
    setFrameIndex(index);
    if (next.error && index === last) setStatus("failed");
    else if (index < last || !result) setStatus("running");
  };

  const validate = () => {
    const next = simulate();
    const passed = outputMatches(next, challenge.expectedOutput);
    setStatus(passed ? "passed" : "failed");
    if (passed) {
      updateProgress((current) => ({
        ...current,
        passedLabChallenges: unique([
          ...current.passedLabChallenges,
          challenge.id,
        ]),
      }));
    }
  };

  return (
    <main
      className="simulation-page"
      id="main-content"
      aria-busy={!ready}
    >
      <header className="simulation-header">
        <div className="simulation-topbar">
          <Link className="brand" href="/">
            <span className="brand-mark" aria-hidden="true">
              SV
            </span>
            <span>
              <strong>Syntax Voyager</strong>
              <small>Knowledge galaxy</small>
            </span>
          </Link>
          <ViewNavigation
            current="simulation"
            readHref={`/articles/${challenge.relatedArticleId}`}
            missionHref={
              activeMission
                ? `/mission-control#mission-${encodeURIComponent(activeMission.mission.id)}`
                : undefined
            }
          />
        </div>
        <div>
          <p className="eyebrow">[ SIM-DECK / PSEUDOCODE RUNTIME ]</p>
          <h1>Flight simulator</h1>
          <p>
            Edit a mission program, run it one instruction at a time, and
            inspect the changing ship state.
          </p>
        </div>
      </header>

      <div className="simulation-layout">
        <aside className="simulation-manifest" aria-label="Lab missions">
          <header>
            <span>Training signals</span>
            <strong>
              {progress.passedLabChallenges.length
                .toString()
                .padStart(2, "0")}{" "}
              / {labChallenges.length.toString().padStart(2, "0")}
            </strong>
          </header>
          <Link
            className="related-lesson-cta"
            href={`/articles/${challenge.relatedArticleId}`}
          >
            <span>Related theory</span>
            <strong>Open related lesson</strong>
            <i aria-hidden="true">&rarr;</i>
          </Link>
          <div>
            {labChallenges.map((candidate) => {
              const passed = progress.passedLabChallenges.includes(candidate.id);
              return (
                <button
                  type="button"
                  key={candidate.id}
                  aria-pressed={candidate.id === challenge.id}
                  onClick={() => selectChallenge(candidate.id)}
                >
                  <span>{candidate.callSign}</span>
                  <strong>{candidate.title}</strong>
                  <small>{passed ? "Simulation passed" : candidate.objective}</small>
                  <i aria-hidden="true">{passed ? "✓" : "→"}</i>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="simulation-workbench">
          <header className="simulation-brief">
            <div>
              <span>
                {activeMission
                  ? `${activeMission.mission.callSign} / STEP ${
                      activeMission.stepIndex + 1
                    }/${activeMission.mission.steps.length} / SIM`
                  : `${challenge.callSign} / ACTIVE SIMULATION`}
              </span>
              <h2>{challenge.title}</h2>
              {activeMission ? (
                <small>{activeMission.mission.title}</small>
              ) : null}
            </div>
            <p>{activeMission?.step.brief ?? challenge.objective}</p>
            <dl>
              <div>
                <dt>Expected transmission</dt>
                <dd>{challenge.expectedOutput.join(" · ")}</dd>
              </div>
              <div>
                <dt>Runtime status</dt>
                <dd data-status={status}>
                  {status === "passed"
                    ? "Mission passed"
                    : status === "failed"
                      ? "Check failed"
                      : status === "running"
                        ? "Trace ready"
                        : "Standing by"}
                </dd>
              </div>
            </dl>
          </header>

          {activeMission ? (
            <nav className="mission-thread-bar" aria-label="Mission route">
              <span>
                {challengePassed
                  ? `Stage ${activeMission.stepIndex + 1} complete`
                  : "Pass this SIM to unlock the next stage"}
              </span>
              {challengePassed ? (
                <Link
                  href={
                    missionNext
                      ? missionStepHref(activeMission.mission.id, missionNext)
                      : "/mission-control#missions"
                  }
                >
                  {missionNext
                    ? `Next: ${missionNext.title}`
                    : "Mission complete · Return to control"}
                </Link>
              ) : (
                <small>
                  Next: {missionNext?.title ?? "Return to mission control"}
                </small>
              )}
            </nav>
          ) : null}

          <div className="simulation-editor">
            <div className="editor-toolbar">
              <span>flight-program.pseudo</span>
              <span>{sourceLines.length} lines</span>
            </div>
            <div className="editor-surface">
              <div className="editor-lines" aria-hidden="true">
                {sourceLines.map((_, index) => (
                  <span
                    data-active={frame?.line === index + 1}
                    key={index}
                  >
                    {(index + 1).toString().padStart(2, "0")}
                  </span>
                ))}
              </div>
              <textarea
                aria-label="Pseudocode program"
                spellCheck={false}
                value={source}
                onChange={(event) => {
                  setSource(event.target.value);
                  setResult(null);
                  setFrameIndex(-1);
                  setStatus("idle");
                }}
              />
            </div>
            <div className="simulation-controls">
              <button
                type="button"
                onClick={() => loadChallenge(challenge)}
              >
                Reset code
              </button>
              <button type="button" onClick={step}>
                Step instruction
              </button>
              <button type="button" onClick={simulate}>
                Run simulation
              </button>
              <button type="button" onClick={validate}>
                Check mission
              </button>
            </div>
            <details className="simulation-notation">
              <summary>Notation the simulator knows</summary>
              <ul>
                {supportedNotation.map((notation) => (
                  <li key={notation}>
                    <code>{notation}</code>
                  </li>
                ))}
              </ul>
              <p>
                Lessons also use <code>READ</code>, records, and maps. The
                simulator does not run these.
              </p>
            </details>
          </div>

          <div className="runtime-grid" aria-live="polite">
            <section className="runtime-panel">
              <header>
                <span>State telemetry</span>
                <strong>{Object.keys(variables).length} values</strong>
              </header>
              {Object.keys(variables).length ? (
                <dl>
                  {Object.entries(variables).map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{formatValue(value)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p>No state recorded. Step or run the simulation.</p>
              )}
            </section>

            <section className="runtime-panel">
              <header>
                <span>Transmission output</span>
                <strong>{output.length} signals</strong>
              </header>
              {output.length ? (
                <ol>
                  {output.map((value, index) => (
                    <li key={`${index}-${value}`}>
                      <span>{(index + 1).toString().padStart(2, "0")}</span>
                      {value}
                    </li>
                  ))}
                </ol>
              ) : (
                <p>No output transmitted.</p>
              )}
            </section>

            <section className="runtime-panel runtime-trace">
              <header>
                <span>Execution trace</span>
                <strong>
                  {result?.frames.length
                    ? `${frameIndex + 1}/${result.frames.length}`
                    : "0/0"}
                </strong>
              </header>
              {error ? <p className="runtime-error">{error}</p> : null}
              {frame ? (
                <>
                  <p>Line {frame.line}</p>
                  <code>{frame.source}</code>
                  <div>
                    <span>Call stack</span>
                    <ol>
                      {frame.stack.map((entry, index) => (
                        <li key={index}>{entry}</li>
                      ))}
                    </ol>
                  </div>
                </>
              ) : error ? null : (
                <p>The next executed instruction will appear here.</p>
              )}
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}
