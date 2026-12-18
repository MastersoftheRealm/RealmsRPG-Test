/**
 * Block new JSON/JSONB columns on public gameplay tables in migrations.
 * @see scripts/check-no-new-jsonb-gameplay-columns.mjs
 */
import {
  buildEffectiveSanitizedCode,
  parseQualifiedTableRef,
  sqlCodeWithoutCommentsAndLiterals,
} from './sql-grant-check-engine.mjs';

/** @typedef {{ reason: string, statement: string }} JsonbGameplayViolation */

/** Tables allowed to use json/jsonb in public schema (exact names, normalized lowercase). */
export const NON_GAMEPLAY_PUBLIC_TABLES = new Set([
  'admin_role_audit',
  'codex_change_logs',
  'realms_images',
  'realms_image_categories',
  'usernames',
  'user_profiles',
]);

const JSON_COLUMN_TYPE_RE =
  /\b(?:(?:pg_catalog\.)?jsonb?(?:\s*\[\])?|json\s+array|jsonb\s+array)\b/i;

const QUALIFIED_TABLE_REF_FRAGMENT =
  '(?:(?:«Q[0-9a-f]+»|public)\\s*\\.\\s*)?(?:«Q[0-9a-f]+»|[a-z_][a-z0-9_]*)';

/**
 * @param {string} schema
 * @param {string} name
 */
export function isGameplayPublicTable(schema, name) {
  if (schema !== 'public') return false;
  return !NON_GAMEPLAY_PUBLIC_TABLES.has(name);
}

/**
 * @param {string} ref
 * @returns {{ schema: string, name: string } | null}
 */
export function parsePublicTableRef(ref) {
  const parsed = parseQualifiedTableRef(ref);
  if (!parsed) return null;
  if (parsed.schema !== 'public') return null;
  return parsed;
}

/**
 * @param {string} fragment
 */
export function fragmentDeclaresJsonType(fragment) {
  return JSON_COLUMN_TYPE_RE.test(fragment);
}

/**
 * @param {string} parenInner
 */
function splitTopLevelCommaList(parenInner) {
  /** @type {string[]} */
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < parenInner.length; i += 1) {
    const ch = parenInner[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(parenInner.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = parenInner.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * @param {string} line
 */
function isTableLevelConstraint(line) {
  return /^\s*(?:constraint\s+\S+\s+)?(?:primary\s+key|unique|check|foreign\s+key|exclude|like|inherits|partition)\b/i.test(
    line,
  );
}

/**
 * @param {string} code sanitized SQL
 * @param {JsonbGameplayViolation[]} out
 * @param {string} statement
 */
function checkCreateTableStatements(code, out, statement) {
  const createRe =
    /\bcreate\s+(?:temp\s+|temporary\s+|unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?/gi;
  let match;
  while ((match = createRe.exec(code))) {
    let i = match.index + match[0].length;
    while (i < code.length && /\s/.test(code[i])) i += 1;
    const refMatch = new RegExp(`^(${QUALIFIED_TABLE_REF_FRAGMENT})`, 'i').exec(code.slice(i));
    if (!refMatch) continue;
    const parsed = parsePublicTableRef(refMatch[1]);
    if (!parsed || !isGameplayPublicTable(parsed.schema, parsed.name)) {
      createRe.lastIndex = i + refMatch[0].length;
      continue;
    }

    const afterRef = i + refMatch[0].length;
    const restFromRef = code.slice(afterRef);
    const asMatch = /^\s+as\b/i.exec(restFromRef);
    if (asMatch) {
      out.push({
        reason: `${parsed.schema}.${parsed.name}: CREATE TABLE ... AS cannot be verified for json/jsonb columns`,
        statement,
      });
      continue;
    }

    const likeMatch = /^\s*\(\s*like\s+/i.exec(restFromRef);
    if (likeMatch) {
      out.push({
        reason: `${parsed.schema}.${parsed.name}: CREATE TABLE ... (LIKE ...) cannot be verified for json/jsonb columns`,
        statement,
      });
      continue;
    }

    const inheritsMatch = /^\s*\([^)]*\binherits\s*\(/i.exec(restFromRef);
    if (inheritsMatch || /\binherits\s*\(/i.test(restFromRef.slice(0, 400))) {
      out.push({
        reason: `${parsed.schema}.${parsed.name}: CREATE TABLE ... INHERITS cannot be verified for json/jsonb columns`,
        statement,
      });
    }

    const partitionMatch = /^\s*\([^)]*\bpartition\s+of\s+/i.exec(restFromRef);
    if (partitionMatch || /\bpartition\s+of\s+/i.test(restFromRef.slice(0, 400))) {
      out.push({
        reason: `${parsed.schema}.${parsed.name}: CREATE TABLE ... PARTITION OF cannot be verified for json/jsonb columns`,
        statement,
      });
    }

    const openParen = restFromRef.indexOf('(');
    if (openParen === -1) continue;
    const inner = readBalancedParenContent(restFromRef, openParen);
    if (!inner) continue;

    for (const line of splitTopLevelCommaList(inner)) {
      if (!line || isTableLevelConstraint(line)) continue;
      if (/\blike\s+/i.test(line)) {
        out.push({
          reason: `${parsed.schema}.${parsed.name}: CREATE TABLE with LIKE cannot be verified for json/jsonb columns`,
          statement,
        });
        continue;
      }
      if (fragmentDeclaresJsonType(line)) {
        out.push({
          reason: `${parsed.schema}.${parsed.name}: CREATE TABLE defines json/jsonb column`,
          statement,
        });
      }
    }
    createRe.lastIndex = afterRef;
  }
}

/**
 * @param {string} text
 * @param {number} openParenIndex
 */
function readBalancedParenContent(text, openParenIndex) {
  if (text[openParenIndex] !== '(') return null;
  let depth = 0;
  for (let i = openParenIndex; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return text.slice(openParenIndex + 1, i);
    }
  }
  return null;
}

/**
 * @param {string} code
 * @param {JsonbGameplayViolation[]} out
 * @param {string} statement
 */
function checkSelectInto(code, out, statement) {
  const re = /\bselect\b/gi;
  let match;
  while ((match = re.exec(code))) {
    const slice = code.slice(match.index);
    const intoMatch = /\binto\s+(?:temp\s+|temporary\s+)?(?:only\s+)?/i.exec(slice);
    if (!intoMatch) continue;
    const afterInto = slice.slice(intoMatch.index + intoMatch[0].length);
    const refMatch = new RegExp(`^(${QUALIFIED_TABLE_REF_FRAGMENT})`, 'i').exec(afterInto);
    if (!refMatch) continue;
    const parsed = parsePublicTableRef(refMatch[1]);
    if (!parsed || !isGameplayPublicTable(parsed.schema, parsed.name)) continue;
    out.push({
      reason: `${parsed.schema}.${parsed.name}: SELECT ... INTO cannot be verified for json/jsonb columns`,
      statement,
    });
  }
}

/**
 * @param {string} code
 * @param {JsonbGameplayViolation[]} out
 * @param {string} statement
 */
function checkAlterTable(code, out, statement) {
  const re = /\balter\s+table\s+(?:only\s+)?/gi;
  let match;
  while ((match = re.exec(code))) {
    let i = match.index + match[0].length;
    const refMatch = new RegExp(`^(${QUALIFIED_TABLE_REF_FRAGMENT})`, 'i').exec(code.slice(i));
    if (!refMatch) continue;
    const parsed = parsePublicTableRef(refMatch[1]);
    if (!parsed || !isGameplayPublicTable(parsed.schema, parsed.name)) {
      re.lastIndex = i + refMatch[0].length;
      continue;
    }
    const stmtEnd = code.indexOf(';', i);
    const clause = code.slice(i, stmtEnd === -1 ? code.length : stmtEnd);

    const addCol = /\badd\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?/i.exec(clause);
    if (addCol) {
      const afterAdd = clause.slice(addCol.index + addCol[0].length);
      if (fragmentDeclaresJsonType(afterAdd)) {
        out.push({
          reason: `${parsed.schema}.${parsed.name}: ALTER TABLE ADD COLUMN json/jsonb`,
          statement,
        });
      }
    }

    const alterCol = /\balter\s+(?:column\s+)?(?:if\s+exists\s+)?/i.exec(clause);
    if (alterCol && /\b(?:set\s+data\s+)?type\b/i.test(clause)) {
      const typeIdx = clause.search(/\b(?:set\s+data\s+)?type\b/i);
      const afterType = clause.slice(typeIdx);
      if (fragmentDeclaresJsonType(afterType)) {
        out.push({
          reason: `${parsed.schema}.${parsed.name}: ALTER COLUMN TYPE json/jsonb`,
          statement,
        });
      }
    }

    re.lastIndex = i + refMatch[0].length;
  }
}

/**
 * @param {string} code
 * @param {JsonbGameplayViolation[]} out
 * @param {string} statement
 */
function checkDomainAndType(code, out, statement) {
  const domainRe = /\bcreate\s+domain\s+(?:if\s+not\s+exists\s+)?/gi;
  let match;
  while ((match = domainRe.exec(code))) {
    const stmtEnd = code.indexOf(';', match.index);
    const frag = code.slice(match.index, stmtEnd === -1 ? code.length : stmtEnd);
    if (/\bas\s+(?:pg_catalog\.)?jsonb?\b/i.test(frag)) {
      out.push({
        reason: 'CREATE DOMAIN based on json/jsonb is not allowed for gameplay migrations',
        statement,
      });
    }
  }

  const typeRe = /\bcreate\s+type\s+(?:if\s+not\s+exists\s+)?/gi;
  while ((match = typeRe.exec(code))) {
    const stmtEnd = code.indexOf(';', match.index);
    const frag = code.slice(match.index, stmtEnd === -1 ? code.length : stmtEnd);
    const parenStart = frag.search(/\bas\s*\(/i);
    if (parenStart === -1) continue;
    const openIdx = frag.indexOf('(', parenStart);
    const inner = openIdx === -1 ? null : readBalancedParenContent(frag, openIdx);
    if (inner && fragmentDeclaresJsonType(inner)) {
      out.push({
        reason: 'CREATE TYPE composite field json/jsonb is not allowed for gameplay migrations',
        statement,
      });
    }
  }
}

/**
 * @param {string} body sanitized plpgsql body (EXECUTE literals may be «S…» tokens)
 * @param {string} rawBody
 * @returns {string[]}
 */
function extractExecuteSqlLiterals(body, rawBody) {
  /** @type {string[]} */
  const statements = [];
  const sanRe = /\bexecute\s+«S([0-9a-f]+)»\s*;/gi;
  let sanMatch;
  while ((sanMatch = sanRe.exec(body))) {
    statements.push(Buffer.from(sanMatch[1], 'hex').toString('utf8').trim());
  }
  const rawRe = /\bexecute\s+((?:'(?:''|[^'])*'|\$[a-zA-Z0-9_]*\$[\s\S]*?\$[a-zA-Z0-9_]*\$))\s*;/gi;
  let rawMatch;
  while ((rawMatch = rawRe.exec(rawBody))) {
    const frag = rawMatch[1].trim();
    if (/^\s*format\s*\(/i.test(frag) || /^\s*[a-z_][a-z0-9_]*\s*$/i.test(frag)) continue;
    let literal = '';
    if (frag.startsWith("'")) {
      literal = frag.slice(1, -1).replace(/''/g, "'").trim();
    } else {
      const delim = frag.match(/^\$([a-zA-Z0-9_]*)\$/);
      if (!delim) continue;
      const close = `$${delim[1]}$`;
      const end = frag.lastIndexOf(close);
      if (end <= delim[0].length) continue;
      literal = frag.slice(delim[0].length, end).trim();
    }
    if (!literal || /\bformat\s*\(/i.test(literal)) continue;
    statements.push(literal);
  }
  return statements;
}

/**
 * @param {string} sql literal or fragment
 * @param {JsonbGameplayViolation[]} out
 * @param {string} statement
 */
function checkGameplaySqlFragment(sql, out, statement) {
  const code = sqlCodeWithoutCommentsAndLiterals(sql);
  checkCreateTableStatements(code, out, statement);
  checkSelectInto(code, out, statement);
  checkAlterTable(code, out, statement);
}

/**
 * @param {string[]} bodies sanitized
 * @param {string[]} rawBodies
 * @param {JsonbGameplayViolation[]} out
 * @param {string} statement
 */
function checkDynamicSqlBodies(bodies, rawBodies, out, statement) {
  for (let i = 0; i < bodies.length; i += 1) {
    const body = bodies[i] ?? '';
    const rawBody = rawBodies[i] ?? body;
    if (!/\bexecute\b/i.test(body) && !/\bexecute\b/i.test(rawBody)) continue;
    const literals = extractExecuteSqlLiterals(body, rawBody);
    for (const literal of literals) {
      const innerViolations = [];
      checkGameplaySqlFragment(literal, innerViolations, literal);
      for (const v of innerViolations) {
        out.push({
          reason: `dynamic SQL (EXECUTE): ${v.reason}`,
          statement: statement || literal,
        });
      }
      const code = sqlCodeWithoutCommentsAndLiterals(literal);
      if (
        /\bcreate\s+table\b/i.test(code) &&
        (/\bas\b/i.test(code) ||
          /\(\s*like\s+/i.test(code) ||
          /\binherits\s*\(/i.test(code) ||
          /\bpartition\s+of\s+/i.test(code))
      ) {
        const refAfter = /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?([^;\s(]+)/i.exec(code);
        const parsed = refAfter ? parsePublicTableRef(refAfter[1]) : null;
        if (parsed && isGameplayPublicTable(parsed.schema, parsed.name)) {
          out.push({
            reason: `dynamic SQL (EXECUTE): unverifiable CREATE TABLE DDL on ${parsed.schema}.${parsed.name}`,
            statement: statement || literal,
          });
        }
      }
    }
  }
}

/**
 * @param {string} sql
 * @param {string} [filename]
 * @returns {JsonbGameplayViolation[]}
 */
export function checkMigrationSql(sql, filename = '') {
  /** @type {JsonbGameplayViolation[]} */
  const violations = [];
  const statement = filename ? `-- ${filename}` : '';

  const {
    code,
    topLevelDoBodies,
    functionBodies,
    allPlpgsqlDoBodies,
    allPlpgsqlFunctionBodies,
    rawFunctionBodies,
  } = buildEffectiveSanitizedCode(sql);

  const rawDoBodies = topLevelDoBodies;
  checkCreateTableStatements(code, violations, statement);
  checkSelectInto(code, violations, statement);
  checkAlterTable(code, violations, statement);
  checkDomainAndType(code, violations, statement);

  checkDynamicSqlBodies(topLevelDoBodies, rawDoBodies, violations, statement);
  checkDynamicSqlBodies(functionBodies, rawFunctionBodies, violations, statement);
  checkDynamicSqlBodies(allPlpgsqlDoBodies, allPlpgsqlDoBodies, violations, statement);
  checkDynamicSqlBodies(allPlpgsqlFunctionBodies, rawFunctionBodies, violations, statement);

  const seen = new Set();
  return violations.filter((v) => {
    const key = `${v.reason}\0${v.statement}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
