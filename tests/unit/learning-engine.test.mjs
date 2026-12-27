import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import {
  bridgeLanguages,
  canTranslate,
  isPseudocodeSource,
  translatePseudocode,
} from "../../lib/language-bridge.ts";
import {
  executePseudocode,
  outputMatches,
} from "../../lib/pseudocode.ts";
import {
  expeditions,
  flightPlans,
  galaxies,
  galaxyGates,
  getMissionStepContext,
  isGalaxyUnlocked,
  labChallenges,
  missionStepCompleted,
  missionStepHref,
  missionStepTargetId,
  missionStepType,
  nextArticleIdForPlan,
  nextNodeTask,
  nodeTaskProgress,
  nodeTasksForArticle,
  planetOrbitAngle,
} from "../../lib/voyage.ts";

const articles = JSON.parse(
  await readFile(new URL("../../lib/generated/content.json", import.meta.url)),
);
const articleIds = new Set(articles.map((article) => article.id));
const labChallengeIds = new Set(
  labChallenges.map((challenge) => challenge.id),
);

test("every article belongs to exactly one knowledge galaxy", () => {
  for (const article of articles) {
    const matches = galaxies.filter((galaxy) => galaxy.includes(article.order));
    assert.equal(
      matches.length,
      1,
      `${article.id} belongs to ${matches.length} galaxies`,
    );
  }
});

test("each galaxy transition has a valid black hole gate", () => {
  assert.equal(galaxyGates.length, galaxies.length - 1);
  galaxyGates.forEach((gate, index) => {
    assert.equal(gate.galaxyId, galaxies[index].id);
    assert.ok(gate.answers.includes(gate.correctAnswer));
  });
  assert.equal(isGalaxyUnlocked("origin-sector", []), true);
  assert.equal(isGalaxyUnlocked("systems-frontier", []), false);
  assert.equal(isGalaxyUnlocked("systems-frontier", ["origin-sector"]), true);
  assert.equal(isGalaxyUnlocked("algorithm-belt", ["systems-frontier"]), false);
});

test("planets keep orbiting gently when reduced motion is preferred", () => {
  const normalTravel = planetOrbitAngle(0, 1_000, false) - planetOrbitAngle(0, 0, false);
  const reducedTravel = planetOrbitAngle(0, 1_000, true) - planetOrbitAngle(0, 0, true);

  assert.ok(reducedTravel > 0);
  assert.ok(reducedTravel < normalTravel);
});

test("flight plans and mission stages use real lessons or simulations", () => {
  for (const plan of flightPlans) {
    assert.ok(plan.articleIds.length > 0, `${plan.id} has no coordinates`);
    for (const id of plan.articleIds)
      assert.ok(articleIds.has(id), `${plan.id} references missing ${id}`);
  }

  for (const expedition of expeditions) {
    assert.ok(expedition.steps.length >= 4);
    for (const step of expedition.steps) {
      const targetId = missionStepTargetId(step);
      const targets =
        missionStepType(step) === "lesson" ? articleIds : labChallengeIds;
      assert.ok(targets.has(targetId), `${expedition.id} references missing ${step.href}`);
    }
  }
});

test("missions keep one ordered thread across lessons and simulations", () => {
  const mission = expeditions[0];
  const lesson = mission.steps[0];
  const simulation = mission.steps[1];

  assert.equal(missionStepType(lesson), "lesson");
  assert.equal(missionStepType(simulation), "simulation");
  assert.equal(missionStepTargetId(lesson), "values-and-variables");
  assert.equal(missionStepTargetId(simulation), "fuel-correction");
  assert.match(
    missionStepHref(mission.id, simulation),
    /challenge=fuel-correction&mission=guessing-signal&step=correct-fuel/,
  );
  assert.equal(
    getMissionStepContext(mission.id, lesson.id)?.nextStep.id,
    simulation.id,
  );
  assert.equal(
    missionStepCompleted(lesson, ["values-and-variables"], []),
    true,
  );
  assert.equal(
    missionStepCompleted(simulation, [], ["fuel-correction"]),
    true,
  );
  for (const candidate of expeditions) {
    assert.equal(
      candidate.steps.length % 2,
      0,
      `${candidate.id} must contain lesson/SIM pairs`,
    );
    for (let index = 0; index < candidate.steps.length; index += 2) {
      const lessonStep = candidate.steps[index];
      const simulationStep = candidate.steps[index + 1];
      assert.equal(missionStepType(lessonStep), "lesson");
      assert.equal(missionStepType(simulationStep), "simulation");
      assert.equal(
        labChallenges.find(
          (challenge) =>
            challenge.id === missionStepTargetId(simulationStep),
        )?.relatedArticleId,
        missionStepTargetId(lessonStep),
        `${candidate.id} step ${index + 1} has no matching SIM`,
      );
    }
  }
  assert.deepEqual(
    [
      ...new Set(
        expeditions.flatMap((candidate) =>
          candidate.steps
            .filter((step) => missionStepType(step) === "simulation")
            .map(missionStepTargetId),
        ),
      ),
    ].sort(),
    [...labChallengeIds].sort(),
  );
});

test("nodes expose their linked mission and simulation progress", () => {
  const tasks = nodeTasksForArticle("values-and-variables");
  assert.deepEqual(
    tasks.map(({ kind }) => kind),
    ["mission", "simulation"],
  );
  assert.match(tasks[0].href, /mission=guessing-signal&step=store-target/);
  assert.equal(tasks[1].href, "/lab?challenge=fuel-correction");
  assert.deepEqual(nodeTaskProgress(tasks, [], []), {
    completed: 0,
    total: 2,
  });
  assert.deepEqual(nodeTaskProgress(tasks, [], [], "mission"), {
    completed: 0,
    total: 1,
  });
  assert.deepEqual(nodeTaskProgress(tasks, [], [], "simulation"), {
    completed: 0,
    total: 1,
  });
  assert.equal(nextNodeTask(tasks, [], [])?.kind, "mission");
  assert.equal(
    nextNodeTask(tasks, ["values-and-variables"], [])?.kind,
    "simulation",
  );
  assert.deepEqual(
    nodeTaskProgress(tasks, ["values-and-variables"], ["fuel-correction"]),
    { completed: 2, total: 2 },
  );
  assert.equal(
    nextNodeTask(
      tasks,
      ["values-and-variables"],
      ["fuel-correction"],
    ),
    null,
  );
  assert.deepEqual(nodeTasksForArticle("algorithms-and-pseudocode"), []);
});

test("flight plans resolve one clear next learning coordinate", () => {
  assert.equal(
    nextArticleIdForPlan("cadet-launch", []),
    "algorithms-and-pseudocode",
  );
  assert.equal(
    nextArticleIdForPlan(
      "cadet-launch",
      ["algorithms-and-pseudocode"],
      "algorithms-and-pseudocode",
    ),
    "values-and-variables",
  );
  assert.equal(
    nextArticleIdForPlan(
      "cadet-launch",
      ["values-and-variables"],
      "values-and-variables",
    ),
    "algorithms-and-pseudocode",
  );
  assert.equal(nextArticleIdForPlan("unknown-plan", []), null);
  assert.equal(
    nextArticleIdForPlan(
      "backend-pilot",
      ["functions", "errors-and-input-validation"],
      undefined,
      new Set(["functions", "errors-and-input-validation"]),
    ),
    null,
  );
});

test("all bundled pseudocode simulations execute and pass", () => {
  for (const challenge of labChallenges) {
    const result = executePseudocode(challenge.starter);
    assert.equal(result.error, undefined, `${challenge.id}: ${result.error}`);
    assert.equal(
      outputMatches(result, challenge.expectedOutput),
      true,
      challenge.id,
    );
    assert.ok(result.frames.length > 0, `${challenge.id} has no trace`);
  }
});

test("the language bridge produces all five views", () => {
  const source = labChallenges[3].starter;
  assert.deepEqual(
    bridgeLanguages.map(({ id }) => id),
    ["pseudocode", "typescript", "python", "java", "php"],
  );
  assert.match(translatePseudocode(source, "typescript"), /function cargo_mass/);
  assert.match(translatePseudocode(source, "python"), /def cargo_mass/);
  assert.match(translatePseudocode(source, "java"), /static Object cargo_mass/);
  const php = translatePseudocode(source, "php");
  assert.match(php, /^<\?php/);
  assert.match(php, /function cargo_mass\(\$crates, \$mass_each\)/);
  assert.match(php, /\$total = cargo_mass\(4, 6\);/);
  assert.match(php, /print_r\(\$total\);/);
  assert.match(
    translatePseudocode(labChallenges[1].starter, "php"),
    /if \(\$clearance >= 5\)/,
  );
  assert.match(
    translatePseudocode(labChallenges[4].starter, "php"),
    /\$approach_log\[\] = "orbit-1";/,
  );
});

const lessonExamples = () =>
  articles.flatMap((article) =>
    [...article.body.matchAll(/```text\r?\n([\s\S]*?)```/g)]
      .map((match) => ({ id: article.id, source: match[1].trimEnd() }))
      .filter(({ source }) => isPseudocodeSource(source)),
  );

test("translated lesson examples are valid code and keep quoted text", () => {
  const quotes = (code) => [...code.matchAll(/"(?:\\.|[^"\\])*"/g)].map(([text]) => text);
  const translatable = lessonExamples().filter(({ source }) => canTranslate(source));
  assert.ok(translatable.length > 100, `only ${translatable.length} examples`);

  for (const { id, source } of translatable) {
    const label = `${id}: ${source}`;
    const { diagnostics } = ts.transpileModule(
      translatePseudocode(source, "typescript"),
      { reportDiagnostics: true },
    );
    assert.deepEqual(
      diagnostics.map(({ messageText }) => messageText),
      [],
      label,
    );
    assert.match(translatePseudocode(source, "php"), /^<\?php\n/, label);
    for (const language of ["typescript", "python", "java", "php"]) {
      const translated = quotes(translatePseudocode(source, language));
      for (const text of quotes(source))
        assert.ok(translated.includes(text), `${language} changed ${text} in ${label}`);
    }
  }
});

test("records and lists over several lines are translated as one value", () => {
  const source = `SET learner TO {
    name: "Ada",
    active: TRUE
}
SET learner.name TO "Grace"
DISPLAY learner.name`;
  assert.equal(
    translatePseudocode(source, "typescript"),
    'let learner = {\n    name: "Ada",\n    active: true\n};\nlearner.name = "Grace";\nconsole.log(learner.name);',
  );
  assert.equal(
    translatePseudocode(source, "python"),
    'learner = {\n    "name": "Ada",\n    "active": True\n}\nlearner["name"] = "Grace"\nprint(learner["name"])',
  );
  assert.equal(
    translatePseudocode(source, "java"),
    'var learner = new HashMap<>(Map.of(\n    "name", "Ada",\n    "active", true\n));\nlearner.put("name", "Grace");\nSystem.out.println(learner.get("name"));',
  );
  assert.equal(
    translatePseudocode(source, "php"),
    '<?php\n$learner = [\n    "name" => "Ada",\n    "active" => true\n];\n$learner["name"] = "Grace";\nprint_r($learner["name"]);',
  );
  const recordExamples = lessonExamples().filter(({ id, source: example }) =>
    ["lists-and-records", "data-types"].includes(id) && /[{[]\n/.test(example),
  );
  assert.ok(recordExamples.length > 0);
  for (const { id, source: example } of recordExamples)
    assert.ok(canTranslate(example), `${id}: ${example}`);
});

test("the bridge is hidden for notation without a translation", () => {
  for (const source of [
    "SAVE task",
    "SET task TO LOAD TASK WITH ID task_id",
    "IF title IS MISSING THEN\n    DISPLAY title\nEND IF",
    "IF ready THEN\n    DISPLAY 1",
    "DISPLAY 1\nEND IF",
    'SET visited TO SET("home")',
  ])
    assert.equal(canTranslate(source), false, source);
});

test("NOT covers a whole comparison and reserved names stay usable", () => {
  assert.equal(
    translatePseudocode("SET open TO NOT score IS EQUAL TO 3", "typescript"),
    "let open = !(score == 3);",
  );
  assert.match(
    translatePseudocode("SET total TO double(4)", "java"),
    /var total = double_\(4\);/,
  );
  assert.equal(
    translatePseudocode('READ "Name" INTO new\nSET new TO 1', "typescript"),
    'let new_ = prompt("Name");\nnew_ = 1;',
  );
});

test("lists are copied when they are handed on", () => {
  const nested = executePseudocode("SET log TO [1]\nAPPEND log TO log\nDISPLAY log");
  assert.equal(nested.error, undefined);
  assert.deepEqual(nested.output, ["[1, [1]]"]);

  const copied = executePseudocode(
    "SET a TO [1]\nSET b TO a\nAPPEND 2 TO b\nFUNCTION grow(items)\n    APPEND 3 TO items\n    RETURN items\nEND FUNCTION\nDISPLAY grow(a)\nDISPLAY a\nDISPLAY b",
  );
  assert.equal(copied.error, undefined);
  assert.deepEqual(copied.output, ["[1, 3]", "[1]", "[1, 2]"]);

  const endless = executePseudocode(
    "SET log TO [1]\nWHILE TRUE\n    APPEND log TO log\nEND WHILE",
  );
  assert.match(endless.error, /more than 1000 items/);
  const nestedLists = executePseudocode(
    "SET log TO [1]\nFOR i FROM 1 TO 8\n    APPEND log TO log\nEND FOR\nSET all TO []\nWHILE TRUE\n    APPEND log TO all\nEND WHILE",
  );
  assert.match(nestedLists.error, /more than 1000 items/);

  const compared = executePseudocode(
    "SET a TO [1, [2]]\nSET b TO a\nDISPLAY a IS EQUAL TO b\nAPPEND 3 TO b\nDISPLAY a IS NOT EQUAL TO b",
  );
  assert.deepEqual(compared.output, ["true", "true"]);
});

test("pseudocode keywords inside quoted text stay literal", () => {
  const result = executePseudocode(
    'SET hero TO "Tom AND Jerry OR NOT TRUE"\nDISPLAY hero\nDISPLAY TRUE AND NOT FALSE',
  );
  assert.equal(result.error, undefined);
  assert.deepEqual(result.output, ["Tom AND Jerry OR NOT TRUE", "true"]);
});

test("step snapshots keep the list state of their own step", () => {
  const result = executePseudocode(
    "SET scores TO []\nAPPEND 10 TO scores\nAPPEND 20 TO scores",
  );
  assert.equal(result.error, undefined);
  const lengths = result.frames.map((frame) => frame.variables.scores.length);
  assert.deepEqual(lengths, [0, 1, 2]);
});

test("functions cannot silently change globals", () => {
  const result = executePseudocode(
    [
      "SET count TO 1",
      "SET log TO []",
      "FUNCTION touch()",
      "    SET count TO 99",
      '    APPEND "inside" TO log',
      "    RETURN count",
      "END FUNCTION",
      "SET seen TO touch()",
      "DISPLAY count",
      "DISPLAY seen",
      "DISPLAY log",
    ].join("\n"),
  );
  assert.equal(result.error, undefined);
  assert.deepEqual(result.output, ["1", "99", "[]"]);
});
