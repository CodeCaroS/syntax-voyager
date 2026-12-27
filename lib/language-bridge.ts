export type BridgeLanguage =
  | "pseudocode"
  | "typescript"
  | "python"
  | "java"
  | "php";

export const bridgeLanguages: Array<{
  id: BridgeLanguage;
  label: string;
  longLabel: string;
}> = [
  { id: "pseudocode", label: "PSEUDO", longLabel: "Pseudocode" },
  { id: "typescript", label: "TS", longLabel: "TypeScript" },
  { id: "python", label: "PY", longLabel: "Python" },
  { id: "java", label: "JAVA", longLabel: "Java" },
  { id: "php", label: "PHP", longLabel: "PHP" },
];

type TargetLanguage = Exclude<BridgeLanguage, "pseudocode">;

type Token = { type: "word" | "number" | "text" | "symbol" | "newline"; value: string };

type RecordField = { name: string; isQuoted: boolean; value: Expression };

type Expression =
  | { kind: "literal"; value: string }
  | { kind: "constant"; value: "TRUE" | "FALSE" | "NOTHING" }
  | { kind: "name"; name: string }
  | { kind: "field"; object: Expression; name: string }
  | { kind: "index"; object: Expression; key: Expression }
  | { kind: "call"; callee: Expression; values: Expression[] }
  | { kind: "length"; value: Expression }
  | { kind: "group"; value: Expression }
  | { kind: "negative"; value: Expression }
  | { kind: "not"; value: Expression }
  | { kind: "binary"; operator: string; left: Expression; right: Expression }
  | { kind: "list"; items: Expression[]; multiline: boolean }
  | {
      kind: "record";
      fields: RecordField[];
      multiline: boolean;
    };

export function isPseudocodeSource(source: string) {
  return source
    .split(/\r?\n/)
    .some((line) =>
      /^(SET|READ|DISPLAY|IF|ELSE|END IF|WHILE|END WHILE|FOR|END FOR|FUNCTION|END FUNCTION|RETURN|APPEND)\b/i.test(
        line.trim(),
      ),
    );
}

// The guide also allows free notation such as `SAVE task` or `IS MISSING`. It
// has no counterpart in a real language, so the bridge gives up on it.
class Untranslatable extends Error {}

function tokenize(source: string): Token[] {
  const pattern =
    /\s*?(\n)|\s*(?:("(?:\\.|[^"\\])*")|(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|([-+*/()[\]{},.:]))/y;
  const tokens: Token[] = [];
  const text = source.trimEnd();
  while (pattern.lastIndex < text.length) {
    const match = pattern.exec(text);
    if (!match) throw new Untranslatable();
    const [, newline, quoted, number, word, symbol] = match;
    if (newline) tokens.push({ type: "newline", value: newline });
    else if (quoted) tokens.push({ type: "text", value: quoted });
    else if (number) tokens.push({ type: "number", value: number });
    else if (word) tokens.push({ type: "word", value: word });
    else tokens.push({ type: "symbol", value: symbol });
  }
  return tokens;
}

const comparisons: Array<[phrase: string, operator: string]> = [
  ["IS NOT EQUAL TO", "!="],
  ["IS EQUAL TO", "=="],
  ["IS AT LEAST", ">="],
  ["IS AT MOST", "<="],
  ["IS GREATER THAN", ">"],
  ["IS LESS THAN", "<"],
  ["IS NOT NOTHING", "!="],
  ["IS NOTHING", "=="],
];

class StatementReader {
  private readonly tokens: Token[];
  private index = 0;

  constructor(source: string) {
    this.tokens = tokenize(source);
  }

  private skipNewlines() {
    let skipped = false;
    while (this.tokens[this.index]?.type === "newline") {
      this.index += 1;
      skipped = true;
    }
    return skipped;
  }

  /** Consumes the words or the symbol if they come next. */
  take(phrase: string) {
    this.skipNewlines();
    const words = phrase.split(" ");
    const found = words.every((word, offset) => {
      const token = this.tokens[this.index + offset];
      return token?.type !== "text" && token?.value === word;
    });
    if (found) this.index += words.length;
    return found;
  }

  expect(phrase: string) {
    if (!this.take(phrase)) throw new Untranslatable();
  }

  end() {
    if (this.index < this.tokens.length) throw new Untranslatable();
  }

  atEnd() {
    return this.index >= this.tokens.length;
  }

  name() {
    this.skipNewlines();
    const token = this.tokens[this.index];
    if (token?.type !== "word" || !/^[a-z_][a-z0-9_]*$/.test(token.value))
      throw new Untranslatable();
    this.index += 1;
    return token.value;
  }

  expression(): Expression {
    let left = this.conjunction();
    while (this.take("OR"))
      left = { kind: "binary", operator: "OR", left, right: this.conjunction() };
    return left;
  }

  private conjunction(): Expression {
    let left = this.negation();
    while (this.take("AND"))
      left = { kind: "binary", operator: "AND", left, right: this.negation() };
    return left;
  }

  private negation(): Expression {
    if (this.take("NOT")) return { kind: "not", value: this.negation() };
    const left = this.sum();
    for (const [phrase, operator] of comparisons) {
      if (!this.take(phrase)) continue;
      const right: Expression = phrase.endsWith("NOTHING")
        ? { kind: "constant", value: "NOTHING" }
        : this.sum();
      return { kind: "binary", operator, left, right };
    }
    return left;
  }

  private sum(): Expression {
    let left = this.product();
    for (;;) {
      const operator = ["+", "-"].find((candidate) => this.take(candidate));
      if (!operator) return left;
      left = { kind: "binary", operator, left, right: this.product() };
    }
  }

  private product(): Expression {
    let left = this.unary();
    for (;;) {
      const operator = ["*", "/"].find((candidate) => this.take(candidate));
      if (!operator) return left;
      left = { kind: "binary", operator, left, right: this.unary() };
    }
  }

  private unary(): Expression {
    if (this.take("-")) return { kind: "negative", value: this.unary() };
    if (this.take("LENGTH OF"))
      return { kind: "length", value: this.reference() };
    return this.reference();
  }

  /** A value with its fields, positions and calls: `store.find(id)`. */
  reference(): Expression {
    let value = this.primary();
    for (;;) {
      if (this.take(".")) {
        value = { kind: "field", object: value, name: this.name() };
      } else if (this.take("[")) {
        value = { kind: "index", object: value, key: this.expression() };
        this.expect("]");
      } else if (
        (value.kind === "name" || value.kind === "field") &&
        this.take("(")
      ) {
        value = { kind: "call", callee: value, values: this.items(")") };
      } else {
        return value;
      }
    }
  }

  private primary(): Expression {
    this.skipNewlines();
    const token = this.tokens[this.index];
    if (!token) throw new Untranslatable();
    if (token.type === "text" || token.type === "number") {
      this.index += 1;
      return { kind: "literal", value: token.value };
    }
    if (token.type === "word") {
      if (/^(TRUE|FALSE|NOTHING)$/.test(token.value)) {
        this.index += 1;
        return {
          kind: "constant",
          value: token.value as "TRUE" | "FALSE" | "NOTHING",
        };
      }
      // Named operations such as ERROR("...") are written in capitals.
      if (
        /^[A-Z][A-Z0-9_]*$/.test(token.value) &&
        !/^(SET|LIST|NOT|AND|OR)$/.test(token.value) &&
        this.tokens[this.index + 1]?.value === "("
      ) {
        this.index += 1;
        return { kind: "name", name: token.value };
      }
      return { kind: "name", name: this.name() };
    }
    if (this.take("(")) {
      const value = this.expression();
      this.expect(")");
      return { kind: "group", value };
    }
    if (this.take("[")) {
      const multiline = this.skipNewlines();
      return { kind: "list", items: this.items("]"), multiline };
    }
    if (this.take("{")) {
      const multiline = this.skipNewlines();
      const fields: RecordField[] = [];
      while (!this.take("}")) {
        this.skipNewlines();
        const key = this.tokens[this.index];
        let name: string;
        if (key?.type === "text") {
          name = key.value.slice(1, -1);
          this.index += 1;
        } else {
          name = this.name();
        }
        this.expect(":");
        fields.push({
          name,
          isQuoted: key?.type === "text",
          value: this.expression(),
        });
        if (!this.take(",")) {
          this.expect("}");
          break;
        }
      }
      return { kind: "record", fields, multiline };
    }
    throw new Untranslatable();
  }

  private items(closing: string) {
    const items: Expression[] = [];
    while (!this.take(closing)) {
      items.push(this.expression());
      if (!this.take(",")) {
        this.expect(closing);
        break;
      }
    }
    return items;
  }
}

const constants: Record<
  TargetLanguage,
  Record<"TRUE" | "FALSE" | "NOTHING", string>
> = {
  typescript: { TRUE: "true", FALSE: "false", NOTHING: "undefined" },
  python: { TRUE: "True", FALSE: "False", NOTHING: "None" },
  java: { TRUE: "true", FALSE: "false", NOTHING: "null" },
  php: { TRUE: "true", FALSE: "false", NOTHING: "null" },
};

// Names a lesson may use, but the target language keeps for itself.
const reservedNames: Record<TargetLanguage, RegExp> = {
  typescript:
    /^(case|class|const|default|delete|export|function|import|in|new|switch|this|var|void|with)$/,
  python:
    /^(and|as|class|def|del|from|global|import|in|is|lambda|not|or|pass|with)$/,
  java: /^(byte|case|char|class|default|double|final|float|import|int|long|new|package|private|public|short|static|switch|this|void)$/,
  php: /^(array|case|class|default|echo|empty|function|list|new|print|switch|use|var)$/,
};

function printName(name: string, language: TargetLanguage) {
  return reservedNames[language].test(name) ? `${name}_` : name;
}

function printExpression(
  expression: Expression,
  language: TargetLanguage,
  indentation: string,
): string {
  const print = (value: Expression, indent = indentation) =>
    printExpression(value, language, indent);
  const collection = (
    open: string,
    close: string,
    multiline: boolean,
    parts: (indent: string) => string[],
  ) => {
    if (!multiline) return `${open}${parts(indentation).join(", ")}${close}`;
    const inner = `${indentation}    `;
    return `${open}\n${parts(inner)
      .map((part) => `${inner}${part}`)
      .join(",\n")}\n${indentation}${close}`;
  };

  switch (expression.kind) {
    case "literal":
      return expression.value;
    case "constant":
      return constants[language][expression.value];
    case "name":
      return language === "php"
        ? `$${expression.name}`
        : printName(expression.name, language);
    case "field": {
      const object = print(expression.object);
      if (language === "typescript") return `${object}.${expression.name}`;
      return language === "java"
        ? `${object}.get("${expression.name}")`
        : `${object}["${expression.name}"]`;
    }
    case "index": {
      const object = print(expression.object);
      const key = print(expression.key);
      return language === "java" ? `${object}.get(${key})` : `${object}[${key}]`;
    }
    case "call": {
      const values = expression.values.map((value) => print(value)).join(", ");
      const { callee } = expression;
      if (callee.kind === "name") return `${printName(callee.name, language)}(${values})`;
      if (callee.kind !== "field") throw new Untranslatable();
      const arrow = language === "php" ? "->" : ".";
      return `${print(callee.object)}${arrow}${callee.name}(${values})`;
    }
    case "length": {
      const value = print(expression.value);
      if (language === "python") return `len(${value})`;
      if (language === "php") return `count(${value})`;
      return `${value}.${language === "java" ? "size()" : "length"}`;
    }
    case "group":
      return `(${print(expression.value)})`;
    case "negative":
      return `-${print(expression.value)}`;
    case "not": {
      const value = print(expression.value);
      if (language === "python") return `not ${value}`;
      // "!" binds tighter than a comparison, NOT does not.
      return expression.value.kind === "binary" ? `!(${value})` : `!${value}`;
    }
    case "binary": {
      const words: Record<string, string> =
        language === "python"
          ? { AND: "and", OR: "or" }
          : { AND: "&&", OR: "||" };
      const operator = words[expression.operator] ?? expression.operator;
      return `${print(expression.left)} ${operator} ${print(expression.right)}`;
    }
    case "list": {
      if (language === "java" && !expression.items.length)
        return "new ArrayList<>()";
      const [open, close] = language === "java" ? ["List.of(", ")"] : ["[", "]"];
      return collection(open, close, expression.multiline, (indent) =>
        expression.items.map((item) => print(item, indent)),
      );
    }
    case "record": {
      if (language === "java") {
        if (!expression.fields.length) return "new HashMap<>()";
        // Map.of takes ten pairs and no null.
        if (
          expression.fields.length > 10 ||
          expression.fields.some(
            ({ value }) => value.kind === "constant" && value.value === "NOTHING",
          )
        )
          throw new Untranslatable();
      }
      const [open, close] =
        language === "java"
          ? ["Map.of(", ")"]
          : language === "php"
            ? ["[", "]"]
            : ["{", "}"];
      return collection(open, close, expression.multiline, (indent) =>
        expression.fields.map(({ name, isQuoted, value }) => {
          const printed = print(value, indent);
          if (language === "java") return `"${name}", ${printed}`;
          if (language === "php") return `"${name}" => ${printed}`;
          return language === "typescript" && !isQuoted
            ? `${name}: ${printed}`
            : `"${name}": ${printed}`;
        }),
      );
    }
  }
}

function isAssignable(target: Expression) {
  return ["name", "field", "index"].includes(target.kind);
}

type Block = "IF" | "WHILE" | "FOR" | "FUNCTION";

type TranslationState = {
  language: TargetLanguage;
  declared: Set<string>;
  blocks: Array<{ kind: Block; hasElse: boolean; isEmpty: boolean }>;
};

function translateStatement(
  source: string,
  indentation: string,
  { language, declared, blocks }: TranslationState,
): string {
  const reader = new StatementReader(source);
  const terminator = language === "python" ? "" : ";";
  const print = (expression: Expression) =>
    printExpression(expression, language, indentation);
  // PHP variables start with "$", so only function names can clash there.
  const readName = (isFunction = false) => {
    const name = reader.name();
    return language === "php" && !isFunction ? name : printName(name, language);
  };
  const line = (text: string) => `${indentation}${text}`;
  const lastExpression = () => {
    const expression = reader.expression();
    reader.end();
    return expression;
  };
  const open = (kind: Block) =>
    blocks.push({ kind, hasElse: false, isEmpty: true });

  const current = blocks.at(-1);
  const wasEmpty = current?.isEmpty;
  // Python needs a statement in every block.
  const pass =
    language === "python" && wasEmpty ? `${indentation}    pass\n` : "";

  if (reader.take("END")) {
    if (!current) throw new Untranslatable();
    reader.expect(current.kind);
    reader.end();
    blocks.pop();
    return language === "python" ? pass.trimEnd() : line("}");
  }

  if (reader.take("ELSE")) {
    if (current?.kind !== "IF" || current.hasElse) throw new Untranslatable();
    current.isEmpty = true;
    if (reader.atEnd()) {
      current.hasElse = true;
      return pass + line(language === "python" ? "else:" : "} else {");
    }
    reader.expect("IF");
    const condition = print(reader.expression());
    reader.expect("THEN");
    reader.end();
    return (
      pass +
      line(
        language === "python"
          ? `elif ${condition}:`
          : `} else if (${condition}) {`,
      )
    );
  }

  if (current) current.isEmpty = false;

  if (reader.take("SET")) {
    const target = reader.reference();
    reader.expect("TO");
    if (!isAssignable(target)) throw new Untranslatable();
    const expression = lastExpression();
    let value = print(expression);
    if (language === "java") {
      // List.of and Map.of cannot be changed later, a pseudocode value can.
      if (expression.kind === "list" && expression.items.length)
        value = `new ArrayList<>(${value})`;
      if (expression.kind === "record" && expression.fields.length)
        value = `new HashMap<>(${value})`;
      if (target.kind === "field")
        return line(`${print(target.object)}.put("${target.name}", ${value});`);
      if (target.kind === "index") {
        const isPosition =
          target.key.kind === "literal" && /^\d/.test(target.key.value);
        return line(
          `${print(target.object)}.${isPosition ? "set" : "put"}(${print(target.key)}, ${value});`,
        );
      }
    }
    if (target.kind !== "name" || language === "python" || language === "php")
      return line(`${print(target)} = ${value}${terminator}`);
    const declaration = declared.has(target.name)
      ? ""
      : language === "java"
        ? "var "
        : "let ";
    declared.add(target.name);
    return line(`${declaration}${print(target)} = ${value};`);
  }

  if (reader.take("DISPLAY")) {
    const value = print(lastExpression());
    if (language === "python") return line(`print(${value})`);
    if (language === "php") return line(`print_r(${value});`);
    return line(
      language === "java"
        ? `System.out.println(${value});`
        : `console.log(${value});`,
    );
  }

  if (reader.take("READ")) {
    const prompt = print(reader.expression());
    reader.expect("INTO");
    const variable = reader.name();
    const name =
      language === "php" ? variable : printName(variable, language);
    reader.end();
    const isNew = !declared.has(variable);
    declared.add(variable);
    if (language === "python") return line(`${name} = input(${prompt})`);
    if (language === "php") return line(`$${name} = readline(${prompt});`);
    if (language === "java")
      return line(
        `${isNew ? "var " : ""}${name} = scanner.nextLine(); // ${prompt}`,
      );
    return line(`${isNew ? "let " : ""}${name} = prompt(${prompt});`);
  }

  if (reader.take("IF")) {
    const condition = print(reader.expression());
    reader.expect("THEN");
    reader.end();
    open("IF");
    return line(
      language === "python" ? `if ${condition}:` : `if (${condition}) {`,
    );
  }

  if (reader.take("WHILE")) {
    const condition = print(lastExpression());
    open("WHILE");
    return line(
      language === "python" ? `while ${condition}:` : `while (${condition}) {`,
    );
  }

  if (reader.take("FOR EACH")) {
    const name = readName();
    reader.expect("IN");
    const values = print(lastExpression());
    open("FOR");
    if (language === "python") return line(`for ${name} in ${values}:`);
    if (language === "php") return line(`foreach (${values} as $${name}) {`);
    return line(
      language === "java"
        ? `for (var ${name} : ${values}) {`
        : `for (const ${name} of ${values}) {`,
    );
  }

  if (reader.take("FOR")) {
    const name = readName();
    reader.expect("FROM");
    const start = print(reader.expression());
    reader.expect("TO");
    const end = print(lastExpression());
    open("FOR");
    if (language === "python")
      return line(`for ${name} in range(${start}, ${end} + 1):`);
    const variable = language === "php" ? `$${name}` : name;
    const declaration =
      language === "php" ? "" : language === "java" ? "int " : "let ";
    return line(
      `for (${declaration}${variable} = ${start}; ${variable} <= ${end}; ${variable} += 1) {`,
    );
  }

  if (reader.take("FUNCTION")) {
    const name = readName(true);
    reader.expect("(");
    const parameters: string[] = [];
    while (!reader.take(")")) {
      parameters.push(readName());
      if (!reader.take(",")) {
        reader.expect(")");
        break;
      }
    }
    reader.end();
    open("FUNCTION");
    const list = (prefix: string) =>
      parameters.map((parameter) => `${prefix}${parameter}`).join(", ");
    if (language === "python") return line(`def ${name}(${list("")}):`);
    if (language === "java")
      return line(`static Object ${name}(${list("Object ")}) {`);
    return line(`function ${name}(${list(language === "php" ? "$" : "")}) {`);
  }

  if (reader.take("RETURN")) {
    const value = reader.atEnd() ? "" : ` ${print(lastExpression())}`;
    return line(`return${value}${terminator}`);
  }

  if (reader.take("APPEND")) {
    const value = print(reader.expression());
    reader.expect("TO");
    const target = reader.reference();
    reader.end();
    if (!isAssignable(target)) throw new Untranslatable();
    const list = print(target);
    if (language === "php") return line(`${list}[] = ${value};`);
    const method = { typescript: "push", python: "append", java: "add" }[
      language
    ];
    return line(`${list}.${method}(${value})${terminator}`);
  }

  const call = lastExpression();
  if (call.kind !== "call") throw new Untranslatable();
  return line(`${print(call)}${terminator}`);
}

/** Joins records, lists and conditions that span several lines. */
function logicalLines(source: string) {
  const lines: string[] = [];
  let depth = 0;
  for (const line of source.split(/\r?\n/)) {
    if (lines.length && (depth > 0 || /^\s*(AND|OR)\b/.test(line)))
      lines[lines.length - 1] += `\n${line}`;
    else lines.push(line);
    if (line.trim().startsWith("//")) continue;
    const code = line.replace(/"(?:\\.|[^"\\])*"/g, "");
    depth += (code.match(/[([{]/g) ?? []).length;
    depth -= (code.match(/[)\]}]/g) ?? []).length;
  }
  return lines;
}

/** Returns null when the source uses notation without a translation. */
export function translatePseudocode(source: string, language: BridgeLanguage) {
  if (language === "pseudocode") return source;
  const state: TranslationState = {
    language,
    declared: new Set(),
    blocks: [],
  };
  try {
    const translated = logicalLines(source)
      .map((line) => {
        const trimmed = line.trim();
        const indentation = line.match(/^[^\S\n]*/)?.[0] ?? "";
        if (!trimmed) return "";
        if (trimmed.startsWith("//"))
          return language === "python"
            ? `${indentation}#${trimmed.slice(2)}`
            : `${indentation}${trimmed}`;
        return translateStatement(trimmed, indentation, state);
      })
      .filter((line, index, lines) => line || lines[index - 1])
      .join("\n")
      .trimEnd();
    if (state.blocks.length) return null;
    return language === "php" ? `<?php\n${translated}` : translated;
  } catch (error) {
    if (error instanceof Untranslatable) return null;
    throw error;
  }
}

/** Whether every language of the bridge can show this example. */
export function canTranslate(source: string) {
  return (
    isPseudocodeSource(source) &&
    bridgeLanguages.every(({ id }) => translatePseudocode(source, id) !== null)
  );
}
