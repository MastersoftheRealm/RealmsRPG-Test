/**
 * ESLint rule: realms/no-hard-coded-rule-values
 * ============================================
 * Blocks exact copies of rule constants, core_rules fallbacks, known formulas,
 * rule tables, and enumerated defaults outside src/rules / core_rules.
 *
 * Registry is built once per ESLint process from src/rules and data/core-rules.
 */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const RULES_IDENTIFIERS = new Set(['rules', 'gameRules', 'coreRules', 'rulesData', 'dbRules']);

/** Closed C6 list: exact name -> exact numeric values. */
const C6_DEFAULTS = {
  actionPoints: [4],
  ap: [4],
  DEFAULT_ACTION_POINTS: [4],
  maxHealth: [20],
  currentHealth: [20],
  maxEnergy: [10],
  currentEnergy: [10],
  evasion: [10],
  defenseScore: [10],
  speed: [6],
  DEFAULT_SPECIES_SPEED: [6],
  minAbility: [-2],
  MIN_ABILITY: [-2],
  maxNegativeSum: [-3],
  MAX_NEGATIVE_SUM: [-3],
  maxAbility: [3],
  RECOMMENDED_ABILITY_MAX: [3],
};

const UNWRAP_TYPES = new Set([
  'ParenthesizedExpression',
  'TSParenthesizedExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'TSSatisfiesExpression',
  'ChainExpression',
]);

/** @type {{ constants: Map<string, Set<number>>, tables: { name: string, values: number[] }[], coreKeys: Set<string>, coreCategories: Set<string> } | null} */
let registryCache = null;
/** @type {string | null} */
let repoRootCache = null;

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function findRepoRoot(startDir) {
  if (repoRootCache) return repoRootCache;
  let dir = startDir;
  for (;;) {
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      repoRootCache = dir;
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  repoRootCache = process.cwd();
  return repoRootCache;
}

function walkFiles(dir, acc) {
  if (!fs.existsSync(dir)) return acc;
  const entries = fs.readdirSync(dir, { recursive: true, withFileTypes: true });
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const parent = ent.parentPath ?? ent.path ?? dir;
    acc.push(path.join(parent, ent.name));
  }
  return acc;
}

function numericFromTs(node) {
  if (!node) return null;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  ) {
    return -Number(node.operand.text);
  }
  if (ts.isParenthesizedExpression(node)) return numericFromTs(node.expression);
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node)
  ) {
    return numericFromTs(node.expression);
  }
  return null;
}

function unwrapTs(node) {
  let cur = node;
  while (cur) {
    if (ts.isParenthesizedExpression(cur)) {
      cur = cur.expression;
      continue;
    }
    if (
      ts.isAsExpression(cur) ||
      ts.isSatisfiesExpression(cur) ||
      ts.isTypeAssertionExpression(cur)
    ) {
      cur = cur.expression;
      continue;
    }
    break;
  }
  return cur;
}

function isExported(node) {
  const flags = ts.getCombinedModifierFlags(node);
  return (flags & ts.ModifierFlags.Export) !== 0;
}

function propertyName(nameNode) {
  if (!nameNode) return null;
  if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNumericLiteral(nameNode)) {
    return nameNode.text;
  }
  return null;
}

function recordConstant(constants, name, value) {
  if (!name || value == null || !Number.isFinite(value)) return;
  let set = constants.get(name);
  if (!set) {
    set = new Set();
    constants.set(name, set);
  }
  set.add(value);
}

function collectFromRulesFile(filePath, constants, tables) {
  const text = fs.readFileSync(filePath, 'utf8');
  const source = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  for (const stmt of source.statements) {
    if (!ts.isVariableStatement(stmt) || !isExported(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
      const name = decl.name.text;
      const init = unwrapTs(decl.initializer);
      const numeric = numericFromTs(init);
      if (numeric != null) {
        recordConstant(constants, name, numeric);
        continue;
      }
      if (ts.isObjectLiteralExpression(init)) {
        for (const prop of init.properties) {
          if (!ts.isPropertyAssignment(prop)) continue;
          const propName = propertyName(prop.name);
          const value = numericFromTs(unwrapTs(prop.initializer));
          if (propName && value != null) recordConstant(constants, propName, value);
        }
        continue;
      }
      if (ts.isArrayLiteralExpression(init) && init.elements.length >= 3) {
        const values = [];
        let allNumeric = true;
        for (const el of init.elements) {
          const value = numericFromTs(unwrapTs(el));
          if (value == null) {
            allNumeric = false;
            break;
          }
          values.push(value);
        }
        if (allNumeric) tables.push({ name, values });
      }
    }
  }
}

function collectNumericJsonKeys(value, keys) {
  if (value == null) return;
  if (Array.isArray(value)) {
    for (const item of value) collectNumericJsonKeys(item, keys);
    return;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'number') keys.add(k);
      else collectNumericJsonKeys(v, keys);
    }
  }
}

function typeIsNumberOrNumberNull(typeNode) {
  if (!typeNode) return false;
  if (typeNode.kind === ts.SyntaxKind.NumberKeyword) return true;
  if (ts.isUnionTypeNode(typeNode)) {
    const parts = typeNode.types;
    const hasNumber = parts.some((t) => t.kind === ts.SyntaxKind.NumberKeyword);
    const onlyNumberOrNull = parts.every(
      (t) =>
        t.kind === ts.SyntaxKind.NumberKeyword ||
        t.kind === ts.SyntaxKind.NullKeyword ||
        (ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword),
    );
    return hasNumber && onlyNumberOrNull;
  }
  return false;
}

function collectCoreTypeKeys(filePath, keys) {
  if (!fs.existsSync(filePath)) return;
  const text = fs.readFileSync(filePath, 'utf8');
  const source = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const visit = (node) => {
    if (ts.isPropertySignature(node) && node.name && typeIsNumberOrNumberNull(node.type)) {
      const name = propertyName(node.name);
      if (name) keys.add(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

export function buildRuleValueRegistry(repoRoot) {
  const constants = new Map();
  const tables = [];
  const rulesDir = path.join(repoRoot, 'src', 'rules');
  const ruleFiles = walkFiles(rulesDir, []).filter((file) => {
    const rel = toPosix(path.relative(repoRoot, file));
    if (!rel.endsWith('.ts')) return false;
    if (rel.endsWith('.test.ts') || rel.endsWith('.spec.ts')) return false;
    if (rel.includes('/__fixtures__/')) return false;
    return true;
  });
  for (const file of ruleFiles) collectFromRulesFile(file, constants, tables);

  const coreKeys = new Set();
  const coreCategories = new Set(['CRAFTING']);
  const coreDir = path.join(repoRoot, 'data', 'core-rules');
  if (fs.existsSync(coreDir)) {
    for (const name of fs.readdirSync(coreDir)) {
      if (!name.endsWith('.json')) continue;
      coreCategories.add(name.slice(0, -'.json'.length));
      try {
        const json = JSON.parse(fs.readFileSync(path.join(coreDir, name), 'utf8'));
        collectNumericJsonKeys(json, coreKeys);
      } catch {
        // Ignore unreadable JSON; lint still runs on the rest of the registry.
      }
    }
  }
  collectCoreTypeKeys(path.join(repoRoot, 'src', 'types', 'core-rules.ts'), coreKeys);

  return { constants, tables, coreKeys, coreCategories };
}

function getRegistry(repoRoot) {
  if (!registryCache) registryCache = buildRuleValueRegistry(repoRoot);
  return registryCache;
}

function unwrap(node) {
  let cur = node;
  while (cur && UNWRAP_TYPES.has(cur.type)) {
    cur = cur.expression;
  }
  return cur;
}

function numOf(node) {
  const n = unwrap(node);
  if (!n) return null;
  if (n.type === 'Literal' && typeof n.value === 'number') return n.value;
  if (n.type === 'UnaryExpression' && n.operator === '-' && n.argument) {
    const inner = unwrap(n.argument);
    if (inner?.type === 'Literal' && typeof inner.value === 'number') return -inner.value;
  }
  return null;
}

function wordsOf(text) {
  if (!text) return [];
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

function hasWord(text, wanted) {
  const words = new Set(wordsOf(text));
  return wanted.some((w) => words.has(w));
}

function memberPropertyName(node) {
  const n = unwrap(node);
  if (!n || (n.type !== 'MemberExpression' && n.type !== 'OptionalMemberExpression')) return null;
  if (!n.computed && n.property?.type === 'Identifier') return n.property.name;
  if (n.computed && n.property?.type === 'Literal' && typeof n.property.value === 'string') {
    return n.property.value;
  }
  return null;
}

function collectChain(node, identifiers, sourceCode) {
  const n = unwrap(node);
  if (!n) return;
  if (n.type === 'Identifier') {
    identifiers.add(n.name);
    return;
  }
  if (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') {
    collectChain(n.object, identifiers, sourceCode);
    if (!n.computed && n.property?.type === 'Identifier') identifiers.add(n.property.name);
    return;
  }
  if (n.type === 'CallExpression') {
    collectChain(n.callee, identifiers, sourceCode);
  }
}

function isAccessChain(node) {
  const n = unwrap(node);
  return n && (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression');
}

function leftKeyName(node) {
  const n = unwrap(node);
  if (!n) return null;
  if (n.type === 'Identifier') return n.name;
  return memberPropertyName(n);
}

function findMaxCurrentAccess(node) {
  const n = unwrap(node);
  if (!n) return null;
  const prop = memberPropertyName(n);
  if (prop === 'max' || prop === 'current') return n;
  if (n.type === 'LogicalExpression' && (n.operator === '??' || n.operator === '||')) {
    return findMaxCurrentAccess(n.right) || findMaxCurrentAccess(n.left);
  }
  return null;
}

function bindingName(node) {
  if (!node) return null;
  if (node.type === 'Identifier') return node.name;
  return null;
}

function shouldLintFile(filename, repoRoot) {
  if (!filename || filename === '<input>' || filename === '<text>') return false;
  const rel = toPosix(path.relative(repoRoot, filename));
  if (!rel.startsWith('src/')) return false;
  if (!/\.(ts|tsx)$/.test(rel)) return false;
  if (rel.startsWith('src/rules/')) return false;
  if (/\.(test|spec)\./.test(rel)) return false;
  if (rel.startsWith('src/test-helpers/')) return false;
  if (rel === 'src/hooks/use-game-rules.ts') return false;
  if (rel.startsWith('src/app/(main)/admin/core-rules/')) return false;
  return true;
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function isMathCall(node, method) {
  const n = unwrap(node);
  if (!n || n.type !== 'CallExpression') return false;
  const callee = unwrap(n.callee);
  return (
    callee?.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object?.type === 'Identifier' &&
    callee.object.name === 'Math' &&
    callee.property?.type === 'Identifier' &&
    callee.property.name === method
  );
}

function divOperands(node, divisor) {
  const n = unwrap(node);
  if (!n || n.type !== 'BinaryExpression' || n.operator !== '/') return null;
  if (numOf(n.right) !== divisor) return null;
  return n.left;
}

function mulPair(node) {
  const n = unwrap(node);
  if (!n || n.type !== 'BinaryExpression' || n.operator !== '*') return null;
  return [n.left, n.right];
}

/** @type {import('eslint').Rule.RuleModule} */
const noHardcodedRuleValuesRule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow hard-coded rule values and copied rule formulas outside src/rules and core_rules.',
    },
    messages: {
      namedConstant:
        "Hard-coded copy of rules constant '{{name}}' ({{value}}). Import it from src/rules.",
      coreFallback:
        "Hard-coded core_rules fallback {{value}} for '{{key}}'. Import the named fallback from src/rules.",
      formula: 'Copied rule formula ({{check}}). Use the matching helper in src/rules.',
      table: 'Copied rule table ({{check}}). Import the table from src/rules.',
      enumeratedDefault:
        "Hard-coded rule default '{{name}}' = {{value}}. Import the named default from src/rules.",
    },
    schema: [],
  },
  create(context) {
    const filename = context.filename ?? context.getFilename?.();
    const repoRoot = findRepoRoot(filename ? path.dirname(filename) : process.cwd());
    if (!shouldLintFile(filename, repoRoot)) return {};

    const registry = getRegistry(repoRoot);
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    const reported = new Set();

    function report(node, check, messageId, data) {
      const line = node.loc?.start?.line ?? 0;
      const key = `${check}:${line}`;
      if (reported.has(key)) return;
      reported.add(key);
      context.report({ node, messageId, data });
    }

    function checkC1(name, valueNode, reportNode) {
      if (!name || valueNode == null) return;
      const value = numOf(valueNode);
      if (value == null) return;
      const allowed = registry.constants.get(name);
      if (allowed && allowed.has(value)) {
        report(reportNode, 'C1', 'namedConstant', { name, value: String(value) });
      }
    }

    function checkC6NameValue(name, valueNode, reportNode) {
      if (!name || valueNode == null) return;
      const allowed = C6_DEFAULTS[name];
      if (!allowed) return;
      const value = numOf(valueNode);
      if (value == null) return;
      if (allowed.includes(value)) {
        report(reportNode, 'C6', 'enumeratedDefault', { name, value: String(value) });
      }
    }

    function checkC2(node) {
      if (node.operator !== '??' && node.operator !== '||') return;
      const right = numOf(node.right);
      if (right == null || right === 0 || right === 1 || right === -1) return;
      if (!isAccessChain(node.left)) return;
      const key = memberPropertyName(node.left);
      if (!key || !registry.coreKeys.has(key)) return;
      const identifiers = new Set();
      collectChain(node.left, identifiers, sourceCode);
      let matched = false;
      for (const id of identifiers) {
        if (RULES_IDENTIFIERS.has(id) || registry.coreCategories.has(id)) {
          matched = true;
          break;
        }
      }
      if (matched) {
        report(node, 'C2', 'coreFallback', { key, value: String(right) });
      }
    }

    function checkC6Logical(node) {
      if (node.operator !== '??' && node.operator !== '||') return;
      const name = leftKeyName(node.left);
      checkC6NameValue(name, node.right, node);

      const access = findMaxCurrentAccess(node.left);
      if (!access) return;
      const prop = memberPropertyName(access);
      const objText = sourceCode.getText(access.object);
      const value = numOf(node.right);
      if (value == null) return;
      if (value === 20 && /health/i.test(objText)) {
        report(node, 'C6', 'enumeratedDefault', { name: `${objText}.${prop}`, value: '20' });
      }
      if (value === 10 && /energy/i.test(objText)) {
        report(node, 'C6', 'enumeratedDefault', { name: `${objText}.${prop}`, value: '10' });
      }
    }

    function checkC3C4Binary(node) {
      const textOf = (n) => sourceCode.getText(n);

      // C3a (X - 1) * 100, either order
      const mul = mulPair(node);
      if (mul) {
        const [a, b] = mul;
        const aNum = numOf(a);
        const bNum = numOf(b);
        const sub = unwrap(aNum === 100 ? b : bNum === 100 ? a : null);
        if (sub && sub.type === 'BinaryExpression' && sub.operator === '-') {
          if (numOf(sub.right) === 1) {
            report(node, 'C3a', 'formula', { check: 'C3a' });
          }
        }

        // C3c identifier * 2
        const leftId = unwrap(a);
        const rightId = unwrap(b);
        const twoOnRight = bNum === 2 && leftId?.type === 'Identifier';
        const twoOnLeft = aNum === 2 && rightId?.type === 'Identifier';
        if (twoOnRight || twoOnLeft) {
          const ident = twoOnRight ? leftId : rightId;
          const identWords = wordsOf(ident.name);
          const parent = node.parent;
          const initName =
            parent?.type === 'VariableDeclarator' && parent.id?.type === 'Identifier'
              ? parent.id.name
              : '';
          if (
            identWords.includes('lvl') ||
            identWords.includes('level') ||
            /req/i.test(initName) ||
            /expected/i.test(initName)
          ) {
            report(node, 'C3c', 'formula', { check: 'C3c' });
          }
        }

        // C4d 0.5 * X
        const halfLeft = aNum === 0.5;
        const halfRight = bNum === 0.5;
        if (halfLeft || halfRight) {
          const other = halfLeft ? b : a;
          if (hasWord(textOf(other), ['lvl', 'level'])) {
            report(node, 'C4d', 'formula', { check: 'C4d' });
          }
        }
      }

      // C3b (A * B - 4) / 2
      if (node.operator === '/' && numOf(node.right) === 2) {
        const left = unwrap(node.left);
        if (left?.type === 'BinaryExpression' && left.operator === '-') {
          const mulInner = unwrap(left.left);
          if (
            mulInner?.type === 'BinaryExpression' &&
            mulInner.operator === '*' &&
            numOf(left.right) === 4
          ) {
            report(node, 'C3b', 'formula', { check: 'C3b' });
          }
        }

        // C4b X / 2 with strength/agility/vitality words
        if (hasWord(textOf(node.left), ['strength', 'agility', 'vitality'])) {
          report(node, 'C4b', 'formula', { check: 'C4b' });
        }
      }

      // C4c X / 200 with weight words
      if (node.operator === '/' && numOf(node.right) === 200) {
        if (hasWord(textOf(node.left), ['weight'])) {
          report(node, 'C4c', 'formula', { check: 'C4c' });
        }
      }

      // C4a 10 + X
      if (node.operator === '+') {
        const leftNum = numOf(node.left);
        const rightNum = numOf(node.right);
        const other = leftNum === 10 ? node.right : rightNum === 10 ? node.left : null;
        if (other && hasWord(textOf(other), ['agility', 'ability', 'bonus'])) {
          report(node, 'C4a', 'formula', { check: 'C4a' });
        }
      }
    }

    function checkMathCalls(node) {
      if (isMathCall(node, 'ceil')) {
        const arg = node.arguments[0];
        const by12 = divOperands(arg, 12);
        if (by12) report(node, 'C3d', 'formula', { check: 'C3d' });
        const by4 = divOperands(arg, 4);
        if (by4 && hasWord(sourceCode.getText(by4), ['max', 'health', 'energy', 'hp', 'en'])) {
          report(node, 'C3e', 'formula', { check: 'C3e' });
        }
      }
      if (isMathCall(node, 'floor')) {
        const arg = node.arguments[0];
        const by2 = divOperands(arg, 2);
        if (by2 && /quarters/i.test(sourceCode.getText(by2))) {
          report(node, 'C4e', 'formula', { check: 'C4e' });
        }
      }
    }

    function checkArray(node) {
      if (node.elements.length >= 3) {
        const nums = [];
        let allNums = true;
        for (const el of node.elements) {
          if (!el) {
            allNums = false;
            break;
          }
          const value = numOf(el);
          if (value == null) {
            allNums = false;
            break;
          }
          nums.push(value);
        }
        if (allNums) {
          for (const table of registry.tables) {
            if (arraysEqual(nums, table.values)) {
              report(node, 'C5a', 'table', { check: 'C5a' });
              break;
            }
          }
        }
      }

      if (node.elements.length >= 3) {
        let allObjectsWithBaseCost = true;
        for (const el of node.elements) {
          const obj = unwrap(el);
          if (!obj || obj.type !== 'ObjectExpression') {
            allObjectsWithBaseCost = false;
            break;
          }
          const baseCost = obj.properties.find((p) => {
            if (p.type !== 'Property' || p.computed) return false;
            const key = p.key?.type === 'Identifier' ? p.key.name : p.key?.value;
            return key === 'baseCost' && numOf(p.value) != null;
          });
          if (!baseCost) {
            allObjectsWithBaseCost = false;
            break;
          }
        }
        if (allObjectsWithBaseCost) {
          report(node, 'C5b', 'table', { check: 'C5b' });
        }
      }
    }

    function checkConditional(node) {
      if (numOf(node.alternate) !== 10) return;
      const testText = sourceCode.getText(node.test);
      const consText = sourceCode.getText(node.consequent);
      if (!/Number\.isFinite\s*\(/.test(testText)) return;
      if (!/evasion/i.test(testText) && !/evasion/i.test(consText)) return;
      report(node, 'C6', 'enumeratedDefault', { name: 'evasion', value: '10' });
    }

    return {
      VariableDeclarator(node) {
        const name = bindingName(node.id);
        if (name) {
          checkC1(name, node.init, node);
          checkC6NameValue(name, node.init, node);
        }
      },
      AssignmentPattern(node) {
        const name = bindingName(node.left);
        if (name) {
          checkC1(name, node.right, node);
          checkC6NameValue(name, node.right, node);
        }
      },
      Property(node) {
        if (node.parent?.type !== 'ObjectExpression') return;
        const name =
          !node.computed && node.key?.type === 'Identifier'
            ? node.key.name
            : node.key?.type === 'Literal'
              ? String(node.key.value)
              : null;
        checkC1(name, node.value, node);
        checkC6NameValue(name, node.value, node);
      },
      LogicalExpression(node) {
        checkC2(node);
        checkC6Logical(node);
      },
      BinaryExpression(node) {
        checkC3C4Binary(node);
      },
      CallExpression(node) {
        checkMathCalls(node);
      },
      ArrayExpression(node) {
        checkArray(node);
      },
      ConditionalExpression(node) {
        checkConditional(node);
      },
    };
  },
};

export default noHardcodedRuleValuesRule;
