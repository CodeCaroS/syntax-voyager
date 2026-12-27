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
    // Whether the key is a position is not known.
    "FUNCTION pick(list, position)\n    RETURN list[position]\nEND FUNCTION",
    "SET scores TO [1, 2]\nFOR EACH position IN places\n    DISPLAY scores[position]\nEND FOR",
    // Other languages forget the name of a loop, and what a function may see.
    "FOR i FROM 1 TO 3\n    DISPLAY i\nEND FOR\nDISPLAY i",
    "SET count TO 5\nFUNCTION next()\n    SET count TO count + 1\n    RETURN count\nEND FUNCTION",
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

const outputOf = (source) => {
  const { error, output } = executePseudocode(source);
  return error ?? output.join("\n");
};

test("a value that doubles in a loop stops with a sentence", () => {
  for (const [source, message] of [
    ['SET a TO "ha"\nWHILE TRUE\n    SET a TO a + a\nEND WHILE', /Line 3: .*10000 characters/],
    ["SET a TO [1]\nWHILE TRUE\n    SET a TO [a, a]\nEND WHILE", /Line 3: .*1000 items/],
    ['FUNCTION f(a)\n    RETURN f(a + a)\nEND FUNCTION\nDISPLAY f("ha")', /10000 characters/],
    ['SET a TO "' + "x".repeat(200) + '"\nWHILE TRUE\n    DISPLAY a\nEND WHILE', /10000 characters/],
  ]) {
    const started = performance.now();
    assert.match(executePseudocode(source).error, message);
    assert.ok(performance.now() - started < 1_000, source);
  }
});

test("endless recursion names the function and shows the call stack", () => {
  const sum = executePseudocode(
    "FUNCTION sum(n)\n    RETURN n + sum(n - 1)\nEND FUNCTION\nDISPLAY sum(5)",
  );
  assert.equal(
    sum.error,
    "Line 2: sum called itself 100 times. Is a base case missing?",
  );
  assert.equal(sum.frames.at(-1).stack.length, 101);
  assert.equal(sum.frames.at(-1).source, "RETURN n + sum(n - 1)");
  assert.match(
    outputOf("FUNCTION a()\n    RETURN b()\nEND FUNCTION\nFUNCTION b()\n    RETURN a()\nEND FUNCTION\na()"),
    /The functions called each other 100 times/,
  );
});

test("a run-time error is the last step and names its line", () => {
  const result = executePseudocode("SET count TO 3\nDISPLAY count\nDISPLAY cuont");
  assert.equal(result.error, 'Line 3: Unknown variable "cuont"');
  assert.deepEqual(
    result.frames.map(({ source }) => source),
    ["SET count TO 3", "DISPLAY count", "DISPLAY cuont"],
  );
  assert.match(
    outputOf("IF FALSE THEN\n    DISPLAY 1\nELSE IF missing THEN\n    DISPLAY 2\nEND IF"),
    /^Line 3: /,
  );
  const inCall = executePseudocode(
    "FUNCTION f(n)\n    DISPLAY missing\nEND FUNCTION\nf(1)",
  );
  assert.equal(inCall.error, 'Line 2: Unknown variable "missing"');
  assert.deepEqual(inCall.frames.map(({ stack }) => stack), [["main", "f"]]);
});

test("operators do what the lessons say", () => {
  for (const [source, expected] of [
    ['DISPLAY "10" + "5"', "105"],
    ['DISPLAY "Fuel: " + 40', "Fuel: 40"],
    ["DISPLAY 10 + 5", "15"],
    ["SET count TO 0\nDISPLAY count IS GREATER THAN 0 AND 10 / count IS GREATER THAN 1", "false"],
    ["SET count TO 0\nDISPLAY count IS EQUAL TO 0 OR 10 / count IS GREATER THAN 1", "true"],
    ["DISPLAY NOT 5 IS EQUAL TO 3", "true"],
    ["DISPLAY NOT TRUE AND FALSE", "false"],
    ["DISPLAY NOT FALSE OR TRUE", "true"],
    ["DISPLAY TRUE AND NOT 1 IS GREATER THAN 2", "true"],
    ["DISPLAY -2 * 3 + 10 / (1 + 1)", "-1"],
    ['DISPLAY "10" IS EQUAL TO 10', "false"],
    ["SET scores TO [10, 20]\nDISPLAY scores[1]\nDISPLAY LENGTH OF scores", "10\n2"],
    ["SET scores TO [[1, 2], [3]]\nDISPLAY scores[1][LENGTH OF scores[1]] + 1", "3"],
  ])
    assert.equal(outputOf(source), expected, source);

  for (const [source, message] of [
    ['DISPLAY "Ada" - 3', '"-" needs numbers, but found a text'],
    ['DISPLAY "a" + TRUE', '"+" cannot join a text and a boolean'],
    ["DISPLAY NOTHING + 1", '"+" needs numbers, but found NOTHING'],
    ['DISPLAY 3 IS LESS THAN "4"', '"IS LESS THAN" needs numbers, but found a text'],
    ["IF 7 THEN\n    DISPLAY 1\nEND IF", "IF needs TRUE or FALSE, but found a number"],
    ["WHILE 7\n    DISPLAY 1\nEND WHILE", "WHILE needs TRUE or FALSE, but found a number"],
    ["DISPLAY TRUE AND 1", "AND needs TRUE or FALSE, but found a number"],
    ["DISPLAY NOT 1", "NOT needs TRUE or FALSE, but found a number"],
    ["DISPLAY [1, 2][3]", "Position 3 does not exist. The list has 2 items"],
    ["DISPLAY [1][0]", "Position 0 does not exist. The list has 1 item"],
    ["DISPLAY LENGTH OF 3", "LENGTH OF needs a list, but found a number"],
    ["DISPLAY toString", 'Unknown variable "toString"'],
    ["DISPLAY {a: 1}", "The simulator does not support records and maps"],
    ['READ "Name" INTO name', "the simulator has no input. Use SET instead of READ"],
  ])
    assert.equal(outputOf(source), `Line 1: ${message}`, source);
});

const inEveryLanguage = (source) =>
  ["typescript", "python", "java", "php"].map((language) =>
    translatePseudocode(source, language).replace("<?php\n", "").split("\n"),
  );

test("translated positions start at 0 and map keys stay", () => {
  assert.deepEqual(
    inEveryLanguage("DISPLAY scores[1]"),
    [
      ["console.log(scores[0]);"],
      ["print(scores[0])"],
      ["System.out.println(scores.get(0));"],
      ["print_r($scores[0]);"],
    ],
  );
  const [typescript, , java] = inEveryLanguage(
    'SET names TO {}\nSET names[3] TO "Ada"\nDISPLAY names[key]\nFOR i FROM 1 TO 2\n    SET scores[i] TO scores[i + 1] + scores[LENGTH OF scores]\nEND FOR',
  );
  assert.equal(typescript[1], 'names[3] = "Ada";');
  assert.equal(typescript[2], "console.log(names[key]);");
  assert.equal(typescript[4], "    scores[i - 1] = scores[i] + scores[scores.length - 1];");
  assert.equal(java[1], 'names.put(3, "Ada");');
  assert.equal(java[4], "    scores.set(i - 1, scores.get(i) + scores.get(scores.size() - 1));");
});

test("names set inside a block are declared before it when they are used later", () => {
  const [typescript, python, java] = inEveryLanguage(
    'IF ready THEN\n    SET advice TO "Go"\n    SET inner TO 1\n    DISPLAY inner\nELSE\n    SET advice TO "Wait"\nEND IF\nDISPLAY advice',
  );
  assert.deepEqual(typescript.slice(0, 4), [
    "let advice;",
    "if (ready) {",
    '    advice = "Go";',
    "    let inner = 1;",
  ]);
  assert.equal(java[0], "String advice = null;");
  assert.equal(python[0], "if ready:");

  // A function has its own names, and parameters are declared already.
  const [local] = inEveryLanguage(
    "SET count TO 1\nFUNCTION touch(value)\n    SET count TO 9\n    SET value TO 3\n    RETURN count\nEND FUNCTION\nSET count TO 2",
  );
  assert.equal(local[2], "    let count = 9;");
  assert.equal(local[3], "    value = 3;");
  assert.equal(local.at(-1), "count = 2;");
});

test("translated texts are joined and compared by their content", () => {
  const [typescript, python, java, php] = inEveryLanguage(
    'SET fuel TO 40\nSET label TO "Fuel: " + fuel\nIF label IS NOT EQUAL TO "x" THEN\n    DISPLAY label + "!"\nEND IF',
  );
  assert.equal(typescript[1], 'let label = "Fuel: " + fuel;');
  assert.equal(python[1], 'label = "Fuel: " + str(fuel)');
  assert.equal(java[2], 'if (!label.equals("x")) {');
  assert.equal(php[1], '$label = "Fuel: " . $fuel;');
  assert.equal(php[3], '    print_r($label . "!");');
});

test("no lesson comes before a lesson it requires", () => {
  const orders = new Map(articles.map(({ id, order }) => [id, order]));
  for (const { id, order, prerequisites } of articles)
    for (const prerequisite of prerequisites)
      assert.ok(orders.get(prerequisite) < order, `${id} before ${prerequisite}`);
});

test("the bridge declares, compares and joins what each language needs", () => {
  const java = (source) => translatePseudocode(source, "java");
  assert.match(java('READ "Name?" INTO name\nIF name IS NOTHING THEN\n    DISPLAY 1\nEND IF'), /name == null/);
  const inside = (first, second) =>
    java(`${first}\nIF TRUE THEN\n    ${second}\nEND IF\nDISPLAY total`);
  assert.match(inside("SET price TO 1.5", "SET total TO price * 2"), /^double total = 0;/m);
  assert.match(inside("SET a TO 10", "SET total TO a / 4"), /^double total = 0;/m);
  assert.match(inside("SET a TO 10", "SET total TO a + 1\n    SET total TO total + 1"), /^int total = 0;/m);
  // A loop comes back to a name that is only set further down.
  const loop =
    "FOR EACH item IN [1, 2]\n    IF item IS EQUAL TO 2 THEN\n        DISPLAY last\n    END IF\n    SET last TO item\nEND FOR";
  assert.match(translatePseudocode(loop, "typescript"), /^let last;\nfor/);
  assert.match(java(loop), /^int last = 0;\nfor/);
  assert.match(
    translatePseudocode('FUNCTION report(score)\n    RETURN "Score: " + score\nEND FUNCTION', "python"),
    /"Score: " \+ str\(score\)/,
  );
  assert.match(
    translatePseudocode("SET a TO [5]\nFOR EACH position IN [1]\n    DISPLAY a[position]\nEND FOR", "python"),
    /a\[position - 1\]/,
  );
  assert.match(translatePseudocode('DISPLAY "costs $price"', "php"), /"costs \\\$price"/);
  assert.match(translatePseudocode("SET x TO 5\nDISPLAY - -x", "typescript"), /-\(-x\)/);
});

test("the simulator reads brackets inside texts and stops at deep nesting", () => {
  assert.equal(executePseudocode('DISPLAY ["]", ")"]').error, undefined);
  assert.match(
    executePseudocode(`SET a TO ${"(".repeat(9000)}`).error,
    /Line 1: This line is nested too deeply/,
  );
});
