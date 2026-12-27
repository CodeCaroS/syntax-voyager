export type RuntimeValue =
  | number
  | string
  | boolean
  | null
  | RuntimeValue[];

export interface TraceFrame {
  line: number;
  source: string;
  variables: Record<string, RuntimeValue>;
  output: string[];
  stack: string[];
}

export interface ExecutionResult {
  /** After a run-time error, the last frame is the instruction that failed. */
  frames: TraceFrame[];
  output: string[];
  variables: Record<string, RuntimeValue>;
  error?: string;
}

interface SourceLine {
  line: number;
  text: string;
}

interface BaseStatement extends SourceLine {
  kind: string;
}

interface SetStatement extends BaseStatement {
  kind: "set";
  name: string;
  expression: string;
}

interface DisplayStatement extends BaseStatement {
  kind: "display";
  expression: string;
}

interface IfStatement extends BaseStatement {
  kind: "if";
  branches: Array<SourceLine & { condition: string; body: Statement[] }>;
  otherwise: Statement[];
}

interface WhileStatement extends BaseStatement {
  kind: "while";
  condition: string;
  body: Statement[];
}

interface ForStatement extends BaseStatement {
  kind: "for";
  name: string;
  from: string;
  to: string;
  body: Statement[];
}

interface ForEachStatement extends BaseStatement {
  kind: "for-each";
  name: string;
  expression: string;
  body: Statement[];
}

interface AppendStatement extends BaseStatement {
  kind: "append";
  expression: string;
  target: string;
}

interface ReturnStatement extends BaseStatement {
  kind: "return";
  expression: string;
}

interface ExpressionStatement extends BaseStatement {
  kind: "expression";
  expression: string;
}

type Statement =
  | SetStatement
  | DisplayStatement
  | IfStatement
  | WhileStatement
  | ForStatement
  | ForEachStatement
  | AppendStatement
  | ReturnStatement
  | ExpressionStatement;

interface FunctionDefinition {
  name: string;
  parameters: string[];
  body: Statement[];
}

interface Program {
  body: Statement[];
  functions: Map<string, FunctionDefinition>;
}

interface Token {
  type: "number" | "string" | "identifier" | "operator" | "punctuation";
  value: string;
}

const MAX_TRACE_FRAMES = 400;
const MAX_LIST_ITEMS = 1_000;
const MAX_CHARACTERS = 10_000;
const MAX_CALL_DEPTH = 100;
const MAX_NESTING = 100;

function normalizeKeywords(code: string) {
  return code
    .replace(/\bIS NOT EQUAL TO\b/gi, "!=")
    .replace(/\bIS EQUAL TO\b/gi, "==")
    .replace(/\bIS AT LEAST\b/gi, ">=")
    .replace(/\bIS AT MOST\b/gi, "<=")
    .replace(/\bIS GREATER THAN\b/gi, ">")
    .replace(/\bIS LESS THAN\b/gi, "<")
    .replace(/\bAND\b/gi, "&&")
    .replace(/\bOR\b/gi, "||")
    .replace(/\bNOT\b/gi, "!")
    .replace(/\bTRUE\b/gi, "true")
    .replace(/\bFALSE\b/gi, "false")
    .replace(/\bNOTHING\b/gi, "null");
}

/**
 * Rewrites pseudocode keywords into operators, leaving quoted text untouched
 * so that `DISPLAY "Tom AND Jerry"` prints the words the learner typed.
 */
function normalizeExpression(expression: string) {
  let result = "";
  let code = "";
  let index = 0;
  while (index < expression.length) {
    if (expression[index] !== '"') {
      code += expression[index];
      index += 1;
      continue;
    }
    result += normalizeKeywords(code);
    code = "";
    let literal = '"';
    index += 1;
    while (index < expression.length && expression[index] !== '"') {
      if (expression[index] === "\\" && index + 1 < expression.length) {
        literal += expression[index];
        index += 1;
      }
      literal += expression[index];
      index += 1;
    }
    if (index < expression.length) {
      literal += '"';
      index += 1;
    }
    result += literal;
  }
  return result + normalizeKeywords(code);
}

function tokenize(expression: string) {
  const source = normalizeExpression(expression);
  const tokens: Token[] = [];
  let index = 0;

  while (index < source.length) {
    const current = source[index];
    if (/\s/.test(current)) {
      index += 1;
      continue;
    }

    if (current === '"') {
      let value = "";
      index += 1;
      while (index < source.length && source[index] !== '"') {
        if (source[index] === "\\" && index + 1 < source.length) {
          index += 1;
          value += source[index];
        } else {
          value += source[index];
        }
        index += 1;
      }
      if (source[index] !== '"') throw new Error("Unterminated text value");
      index += 1;
      tokens.push({ type: "string", value });
      continue;
    }

    const number = source.slice(index).match(/^\d+(?:\.\d+)?/);
    if (number) {
      tokens.push({ type: "number", value: number[0] });
      index += number[0].length;
      continue;
    }

    const identifier = source.slice(index).match(/^[a-z_][a-z0-9_]*/i);
    if (identifier) {
      tokens.push({ type: "identifier", value: identifier[0] });
      index += identifier[0].length;
      continue;
    }

    const operator = ["==", "!=", ">=", "<=", "&&", "||"].find((candidate) =>
      source.startsWith(candidate, index),
    );
    if (operator) {
      tokens.push({ type: "operator", value: operator });
      index += operator.length;
      continue;
    }

    if ("+-*/!<>".includes(current)) {
      tokens.push({ type: "operator", value: current });
      index += 1;
      continue;
    }

    if ("(),[]".includes(current)) {
      tokens.push({ type: "punctuation", value: current });
      index += 1;
      continue;
    }

    if ("{}.:".includes(current))
      throw new Error("The simulator does not support records and maps");
    throw new Error(`Unsupported expression token "${current}"`);
  }

  return tokens;
}

/** Lists are values: two lists are equal when their items are. */
function isSameValue(left: RuntimeValue, right: RuntimeValue): boolean {
  return Array.isArray(left) && Array.isArray(right)
    ? left.length === right.length &&
        left.every((item, index) => isSameValue(item, right[index]))
    : left === right;
}

function describe(value: RuntimeValue) {
  if (value === null) return "NOTHING";
  if (Array.isArray(value)) return "a list";
  return { number: "a number", string: "a text", boolean: "a boolean" }[
    typeof value as "number" | "string" | "boolean"
  ];
}

// No operator converts silently, see docs/pseudocode-guide.md. Only a number
// that is joined to a text is written out.
function asNumber(value: RuntimeValue, operator: string) {
  if (typeof value !== "number")
    throw new Error(`"${operator}" needs numbers, but found ${describe(value)}`);
  return value;
}

function asBoolean(value: RuntimeValue, user: string) {
  if (typeof value !== "boolean")
    throw new Error(`${user} needs TRUE or FALSE, but found ${describe(value)}`);
  return value;
}

const comparisonNames: Record<string, string> = {
  ">": "IS GREATER THAN",
  "<": "IS LESS THAN",
  ">=": "IS AT LEAST",
  "<=": "IS AT MOST",
};

function applyOperator(
  operator: string,
  left: RuntimeValue,
  right: RuntimeValue,
): RuntimeValue {
  if (operator === "==") return isSameValue(left, right);
  if (operator === "!=") return !isSameValue(left, right);
  if (
    operator === "+" &&
    (typeof left === "string" || typeof right === "string")
  ) {
    const other = typeof left === "string" ? right : left;
    if (typeof other !== "string" && typeof other !== "number")
      throw new Error(`"+" cannot join a text and ${describe(other)}`);
    return `${left}${right}`;
  }

  const name = comparisonNames[operator] ?? operator;
  const first = asNumber(left, name);
  const second = asNumber(right, name);
  switch (operator) {
    case "+":
      return first + second;
    case "-":
      return first - second;
    case "*":
      return first * second;
    case "/":
      if (second === 0) throw new Error("Cannot divide by zero");
      return first / second;
    case ">":
      return first > second;
    case "<":
      return first < second;
    case ">=":
      return first >= second;
    case "<=":
      return first <= second;
    default:
      throw new Error(`Unsupported operator "${operator}"`);
  }
}

const precedence: Record<string, number> = {
  "||": 1,
  "&&": 2,
  "==": 4,
  "!=": 4,
  ">": 5,
  "<": 5,
  ">=": 5,
  "<=": 5,
  "+": 6,
  "-": 6,
  "*": 7,
  "/": 7,
};
// NOT covers a whole comparison, but binds tighter than AND.
const NOT_OPERAND = 3;

/** The expression is read completely first, so AND and OR can skip their right side. */
type Evaluate = () => RuntimeValue;

function evaluateExpression(
  expression: string,
  scope: Record<string, RuntimeValue>,
  callFunction: (name: string, values: RuntimeValue[]) => RuntimeValue,
) {
  const tokens = tokenize(expression);
  let position = 0;

  let nesting = 0;
  // A text can be "]" as well.
  const isNext = (symbol: string) =>
    tokens[position]?.type !== "string" && tokens[position]?.value === symbol;

  const parseItems = (closing: string) => {
    const items: Evaluate[] = [];
    while (!isNext(closing)) {
      items.push(parseBinary(0));
      if (isNext(",")) position += 1;
      else if (!isNext(closing))
        throw new Error(`Expected "," or "${closing}"`);
    }
    position += 1;
    return items;
  };

  const parsePrimary = (): Evaluate => {
    nesting += 1;
    if (nesting > MAX_NESTING)
      throw new Error("This line is nested too deeply");
    const value = readPrimary();
    nesting -= 1;
    return value;
  };

  const readPrimary = (): Evaluate => {
    const token = tokens[position];
    if (!token) throw new Error("Expected a value");
    position += 1;

    if (token.type === "operator" && token.value === "!") {
      const operand = parseBinary(NOT_OPERAND);
      return () => !asBoolean(operand(), "NOT");
    }
    if (token.type === "operator" && token.value === "-") {
      const operand = parsePrimary();
      return () => -asNumber(operand(), "-");
    }

    let value: Evaluate;
    if (token.type === "string") {
      value = () => token.value;
    } else if (token.type === "number") {
      value = () => Number(token.value);
    } else if (token.value === "(") {
      value = parseBinary(0);
      if (!isNext(")")) throw new Error('Expected ")"');
      position += 1;
    } else if (token.value === "[") {
      const items = parseItems("]");
      value = () => items.map((item) => item());
    } else if (token.type !== "identifier") {
      throw new Error(`Expected a value, found "${token.value}"`);
    } else if (
      /^LENGTH$/i.test(token.value) &&
      /^OF$/i.test(tokens[position]?.value ?? "")
    ) {
      position += 1;
      const operand = parsePrimary();
      return () => {
        const list = operand();
        if (!Array.isArray(list))
          throw new Error(`LENGTH OF needs a list, but found ${describe(list)}`);
        return list.length;
      };
    } else if (["true", "false", "null"].includes(token.value)) {
      value = () => JSON.parse(token.value) as RuntimeValue;
    } else if (isNext("(")) {
      position += 1;
      const items = parseItems(")");
      value = () =>
        callFunction(
          token.value,
          items.map((item) => item()),
        );
    } else {
      value = () => {
        if (!Object.hasOwn(scope, token.value))
          throw new Error(`Unknown variable "${token.value}"`);
        return scope[token.value];
      };
    }

    while (isNext("[")) {
      position += 1;
      const list = value;
      const key = parseBinary(0);
      if (!isNext("]")) throw new Error('Expected "]"');
      position += 1;
      value = () => readPosition(list(), key());
    }
    return value;
  };

  const parseBinary = (minimumPrecedence: number): Evaluate => {
    let left = parsePrimary();
    while (true) {
      const operator = tokens[position];
      const currentPrecedence =
        operator?.type === "operator" ? precedence[operator.value] : undefined;
      if (
        currentPrecedence === undefined ||
        currentPrecedence < minimumPrecedence
      ) {
        return left;
      }
      position += 1;
      const first = left;
      const second = parseBinary(currentPrecedence + 1);
      if (operator.value === "&&")
        left = () => asBoolean(first(), "AND") && asBoolean(second(), "AND");
      else if (operator.value === "||")
        left = () => asBoolean(first(), "OR") || asBoolean(second(), "OR");
      else left = () => applyOperator(operator.value, first(), second());
    }
  };

  const value = parseBinary(0);
  if (position !== tokens.length)
    throw new Error(`Unexpected token "${tokens[position].value}"`);
  return value();
}

/** Positions start at 1, as in the lessons. */
function readPosition(list: RuntimeValue, key: RuntimeValue) {
  if (!Array.isArray(list))
    throw new Error(`Only a list has positions, but found ${describe(list)}`);
  if (typeof key !== "number")
    throw new Error(`A position must be a number, but found ${describe(key)}`);
  const item = list[key - 1];
  if (item === undefined)
    throw new Error(
      `Position ${key} does not exist. The list has ${list.length} ${list.length === 1 ? "item" : "items"}`,
    );
  return item;
}

function parseProgram(source: string): Program {
  const lines = source
    .split(/\r?\n/)
    .map((text, index) => ({
      line: index + 1,
      text: text.trim(),
    }))
    .filter(({ text }) => text && !text.startsWith("//"));
  const functions = new Map<string, FunctionDefinition>();

  const parseBlock = (
    start: number,
    stop: (text: string) => boolean,
  ): { statements: Statement[]; next: number } => {
    const statements: Statement[] = [];
    let index = start;

    while (index < lines.length && !stop(lines[index].text)) {
      const current = lines[index];

      const functionMatch = current.text.match(
        /^FUNCTION\s+([a-z_][a-z0-9_]*)\((.*)\)$/i,
      );
      if (functionMatch) {
        const parsed = parseBlock(
          index + 1,
          (text) => text.toUpperCase() === "END FUNCTION",
        );
        if (lines[parsed.next]?.text.toUpperCase() !== "END FUNCTION")
          throw new Error(`Line ${current.line}: missing END FUNCTION`);
        functions.set(functionMatch[1], {
          name: functionMatch[1],
          parameters: functionMatch[2]
            .split(",")
            .map((parameter) => parameter.trim())
            .filter(Boolean),
          body: parsed.statements,
        });
        index = parsed.next + 1;
        continue;
      }

      const ifMatch = current.text.match(/^IF\s+(.+)\s+THEN$/i);
      if (ifMatch) {
        const branches: IfStatement["branches"] = [];
        const first = parseBlock(index + 1, (text) =>
          /^(ELSE IF\b|ELSE$|END IF$)/i.test(text),
        );
        branches.push({
          ...current,
          condition: ifMatch[1],
          body: first.statements,
        });
        index = first.next;

        while (/^ELSE IF\b/i.test(lines[index]?.text ?? "")) {
          const header = lines[index];
          const elseIf = header.text.match(/^ELSE IF\s+(.+)\s+THEN$/i);
          if (!elseIf)
            throw new Error(`Line ${header.line}: invalid ELSE IF`);
          const branch = parseBlock(index + 1, (text) =>
            /^(ELSE IF\b|ELSE$|END IF$)/i.test(text),
          );
          branches.push({
            ...header,
            condition: elseIf[1],
            body: branch.statements,
          });
          index = branch.next;
        }

        let otherwise: Statement[] = [];
        if (lines[index]?.text.toUpperCase() === "ELSE") {
          const fallback = parseBlock(
            index + 1,
            (text) => text.toUpperCase() === "END IF",
          );
          otherwise = fallback.statements;
          index = fallback.next;
        }
        if (lines[index]?.text.toUpperCase() !== "END IF")
          throw new Error(`Line ${current.line}: missing END IF`);
        statements.push({
          kind: "if",
          ...current,
          branches,
          otherwise,
        });
        index += 1;
        continue;
      }

      const whileMatch = current.text.match(/^WHILE\s+(.+)$/i);
      if (whileMatch) {
        const parsed = parseBlock(
          index + 1,
          (text) => text.toUpperCase() === "END WHILE",
        );
        if (lines[parsed.next]?.text.toUpperCase() !== "END WHILE")
          throw new Error(`Line ${current.line}: missing END WHILE`);
        statements.push({
          kind: "while",
          ...current,
          condition: whileMatch[1],
          body: parsed.statements,
        });
        index = parsed.next + 1;
        continue;
      }

      const forEachMatch = current.text.match(
        /^FOR EACH\s+([a-z_][a-z0-9_]*)\s+IN\s+(.+)$/i,
      );
      if (forEachMatch) {
        const parsed = parseBlock(
          index + 1,
          (text) => text.toUpperCase() === "END FOR",
        );
        if (lines[parsed.next]?.text.toUpperCase() !== "END FOR")
          throw new Error(`Line ${current.line}: missing END FOR`);
        statements.push({
          kind: "for-each",
          ...current,
          name: forEachMatch[1],
          expression: forEachMatch[2],
          body: parsed.statements,
        });
        index = parsed.next + 1;
        continue;
      }

      const forMatch = current.text.match(
        /^FOR\s+([a-z_][a-z0-9_]*)\s+FROM\s+(.+)\s+TO\s+(.+)$/i,
      );
      if (forMatch) {
        const parsed = parseBlock(
          index + 1,
          (text) => text.toUpperCase() === "END FOR",
        );
        if (lines[parsed.next]?.text.toUpperCase() !== "END FOR")
          throw new Error(`Line ${current.line}: missing END FOR`);
        statements.push({
          kind: "for",
          ...current,
          name: forMatch[1],
          from: forMatch[2],
          to: forMatch[3],
          body: parsed.statements,
        });
        index = parsed.next + 1;
        continue;
      }

      const setMatch = current.text.match(
        /^SET\s+([a-z_][a-z0-9_]*)\s+TO\s+(.+)$/i,
      );
      if (setMatch) {
        statements.push({
          kind: "set",
          ...current,
          name: setMatch[1],
          expression: setMatch[2],
        });
        index += 1;
        continue;
      }

      const displayMatch = current.text.match(/^DISPLAY\s+(.+)$/i);
      if (displayMatch) {
        statements.push({
          kind: "display",
          ...current,
          expression: displayMatch[1],
        });
        index += 1;
        continue;
      }

      const appendMatch = current.text.match(/^APPEND\s+(.+)\s+TO\s+([a-z_][a-z0-9_]*)$/i);
      if (appendMatch) {
        statements.push({
          kind: "append",
          ...current,
          expression: appendMatch[1],
          target: appendMatch[2],
        });
        index += 1;
        continue;
      }

      const returnMatch = current.text.match(/^RETURN(?:\s+(.+))?$/i);
      if (returnMatch) {
        statements.push({
          kind: "return",
          ...current,
          expression: returnMatch[1] ?? "NOTHING",
        });
        index += 1;
        continue;
      }

      if (/^[a-z_][a-z0-9_]*\(.*\)$/i.test(current.text)) {
        statements.push({
          kind: "expression",
          ...current,
          expression: current.text,
        });
        index += 1;
        continue;
      }

      if (/^READ\b/i.test(current.text))
        throw new Error(
          `Line ${current.line}: the simulator has no input. Use SET instead of READ`,
        );
      throw new Error(`Line ${current.line}: unsupported instruction`);
    }

    return { statements, next: index };
  };

  const parsed = parseBlock(0, () => false);
  return { body: parsed.statements, functions };
}

/** An error that already names its line and has its own frame. */
class LocatedError extends Error {}

class ReturnSignal {
  readonly value: RuntimeValue;

  constructor(value: RuntimeValue) {
    this.value = value;
  }
}

function displayValue(value: RuntimeValue): string {
  if (value === null) return "NOTHING";
  if (Array.isArray(value)) return `[${value.map(displayValue).join(", ")}]`;
  return String(value);
}

function countItems(value: RuntimeValue): number {
  return Array.isArray(value)
    ? value.reduce((count: number, item) => count + 1 + countItems(item), 0)
    : 0;
}

function countCharacters(value: RuntimeValue): number {
  if (typeof value === "string") return value.length;
  return Array.isArray(value)
    ? value.reduce((count: number, item) => count + countCharacters(item), 0)
    : 0;
}

// Handing on a value copies it (see values-and-variables.md), so two names
// never share a list and no list can contain itself.
const copyValue = (value: RuntimeValue): RuntimeValue => structuredClone(value);

export function executePseudocode(source: string): ExecutionResult {
  const output: string[] = [];
  const frames: TraceFrame[] = [];
  const globals: Record<string, RuntimeValue> = {};

  try {
    const program = parseProgram(source);
    // Every step keeps a copy of all variables, and a value can double per step.
    const checkSize = (scope: Record<string, RuntimeValue>) => {
      const values = Object.values(scope);
      if (countItems(values) > MAX_LIST_ITEMS)
        throw new Error(
          `Simulation stopped: the lists hold more than ${MAX_LIST_ITEMS} items.`,
        );
      if (countCharacters([...values, ...output]) > MAX_CHARACTERS)
        throw new Error(
          `Simulation stopped: the texts hold more than ${MAX_CHARACTERS} characters.`,
        );
    };
    const record = (
      { line, text }: SourceLine,
      scope: Record<string, RuntimeValue>,
      stack: string[],
    ) =>
      frames.push({
        line,
        source: text,
        // Deep copy: later APPENDs must not rewrite earlier step snapshots.
        variables: structuredClone(scope),
        output: [...output],
        stack: [...stack],
      });
    const trace = (
      statement: SourceLine,
      scope: Record<string, RuntimeValue>,
      stack: string[],
    ) => {
      if (frames.length >= MAX_TRACE_FRAMES)
        throw new Error(
          `Simulation stopped after ${MAX_TRACE_FRAMES} steps. Check loop termination.`,
        );
      checkSize(scope);
      record(statement, scope, stack);
    };

    const runStatements = (
      statements: Statement[],
      scope: Record<string, RuntimeValue>,
      stack: string[],
    ): void => {
      const callFunction = (name: string, values: RuntimeValue[]) => {
        const definition = program.functions.get(name);
        if (!definition) throw new Error(`Unknown function "${name}"`);
        if (values.length !== definition.parameters.length) {
          throw new Error(
            `${name} expects ${definition.parameters.length} arguments, received ${values.length}`,
          );
        }
        if (stack.length > MAX_CALL_DEPTH) {
          const calls =
            new Set([...stack.slice(1), name]).size === 1
              ? `${name} called itself`
              : "The functions called each other";
          throw new Error(
            `${calls} ${MAX_CALL_DEPTH} times. Is a base case missing?`,
          );
        }
        // Functions read globals through a private deep copy: SET and APPEND
        // inside a function never leak out. Results travel back via RETURN.
        const localScope: Record<string, RuntimeValue> = structuredClone(globals);
        definition.parameters.forEach((parameter, index) => {
          localScope[parameter] = copyValue(values[index]);
        });
        checkSize(localScope);
        try {
          runStatements(definition.body, localScope, [...stack, name]);
        } catch (signal) {
          if (signal instanceof ReturnSignal) return signal.value;
          throw signal;
        }
        return null;
      };
      const evaluate = (expression: string) =>
        evaluateExpression(expression, scope, callFunction);

      const run = (statement: Statement) => {
        switch (statement.kind) {
          case "set":
            scope[statement.name] = copyValue(evaluate(statement.expression));
            trace(statement, scope, stack);
            break;
          case "display":
            output.push(displayValue(evaluate(statement.expression)));
            trace(statement, scope, stack);
            break;
          case "expression":
            evaluate(statement.expression);
            trace(statement, scope, stack);
            break;
          case "append": {
            const target = scope[statement.target];
            if (!Array.isArray(target))
              throw new Error(`"${statement.target}" is not a list`);
            target.push(copyValue(evaluate(statement.expression)));
            trace(statement, scope, stack);
            break;
          }
          case "if": {
            const branch = statement.branches.find((candidate) => {
              position = candidate;
              return asBoolean(evaluate(candidate.condition), "IF");
            });
            position = statement;
            trace(statement, scope, stack);
            runStatements(branch?.body ?? statement.otherwise, scope, stack);
            break;
          }
          case "while":
            while (asBoolean(evaluate(statement.condition), "WHILE")) {
              trace(statement, scope, stack);
              runStatements(statement.body, scope, stack);
            }
            trace(statement, scope, stack);
            break;
          case "for": {
            const start = asNumber(evaluate(statement.from), "FROM");
            const end = asNumber(evaluate(statement.to), "TO");
            for (let value = start; value <= end; value += 1) {
              scope[statement.name] = value;
              trace(statement, scope, stack);
              runStatements(statement.body, scope, stack);
            }
            break;
          }
          case "for-each": {
            const values = evaluate(statement.expression);
            if (!Array.isArray(values))
              throw new Error(`"${statement.expression}" is not a list`);
            for (const value of values) {
              scope[statement.name] = copyValue(value);
              trace(statement, scope, stack);
              runStatements(statement.body, scope, stack);
            }
            break;
          }
          case "return": {
            const value = evaluate(statement.expression);
            trace(statement, scope, stack);
            throw new ReturnSignal(value);
          }
        }
      };

      let position: SourceLine;
      for (const statement of statements) {
        position = statement;
        try {
          run(statement);
        } catch (error) {
          // The innermost statement reports the error, with its own variables.
          if (!(error instanceof Error) || error instanceof LocatedError)
            throw error;
          record(position, scope, stack);
          throw new LocatedError(`Line ${position.line}: ${error.message}`);
        }
      }
    };

    runStatements(program.body, globals, ["main"]);
    return { frames, output, variables: globals };
  } catch (error) {
    return {
      frames,
      output,
      variables: globals,
      error: error instanceof Error ? error.message : "Simulation failed",
    };
  }
}

export function outputMatches(result: ExecutionResult, expected: string[]) {
  return (
    !result.error &&
    result.output.length === expected.length &&
    result.output.every((value, index) => value === expected[index])
  );
}
