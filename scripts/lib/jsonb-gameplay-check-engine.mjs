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

const JSON_TYPE_NAME_RE =
  /^(?:(?:pg_catalog\.)?(?:jsonb?(?:\s*\[\])?|json(?:\s*\[\])?|json\s+array|jsonb\s+array))$/i;

const JSON_TYPE_TOKEN_RE =
  /\b(?:(?:pg_catalog\.)?(?:jsonb?(?:\s*\[\])?|json(?:\s*\[\])?|json\s+array|jsonb\s+array))\b/i;

const QUALIFIED_TABLE_REF_FRAGMENT =
  '(?:(?:«Q[0-9a-f]+»|public)\\s*\\.\\s*)?(?:«Q[0-9a-f]+»|[a-z_][a-z0-9_]*)';

const QUOTED_ID_TOKEN_RE = /«Q([0-9a-f]+)»/gi;

/**
 * @param {string} fragment
 */
function decodeQuotedIdentifiersInFragment(fragment) {
  return fragment.replace(QUOTED_ID_TOKEN_RE, (_, hex) => Buffer.from(hex, 'hex').toString('utf8'));
}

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
 * @param {string} typeText
 */
function normalizedTypeDeclaresJson(typeText) {
  const decoded = decodeQuotedIdentifiersInFragment(typeText).replace(/\s+/g, ' ').trim();
  const withoutArray = decoded.replace(/\s+array$/i, '[]').replace(/\s*\[\s*\]\s*$/, '[]');
  if (JSON_TYPE_NAME_RE.test(withoutArray)) return true;
  if (JSON_TYPE_TOKEN_RE.test(decoded)) {
    const tokens = withoutArray.split(/\s+/);
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const lower = tok.toLowerCase();
      if (lower === 'json' || lower === 'jsonb' || /^jsonb?\[\]$/.test(lower)) return true;
      if (lower === 'pg_catalog' && tokens[i + 1]) {
        const next = tokens[i + 1].replace(/\.$/, '').toLowerCase();
        if (next === 'json' || next === 'jsonb') return true;
      }
    }
  }
  return false;
}

/**
 * @param {string} fragment
 */
export function fragmentDeclaresJsonType(fragment) {
  return normalizedTypeDeclaresJson(fragment);
}

/**
 * @param {string} addColumnTail text after ADD [COLUMN] [IF NOT EXISTS]
 */
function addColumnTailDeclaresJson(addColumnTail) {
  const trimmed = addColumnTail.trim();
  const colNameMatch = /^(?:«Q[0-9a-f]+»|[a-z_][a-z0-9_]*)\s+/i.exec(trimmed);
  if (!colNameMatch) return fragmentDeclaresJsonType(trimmed);
  const typePart = trimmed.slice(colNameMatch[0].length);
  return fragmentDeclaresJsonType(typePart);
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
  return /^\s*(?:constraint\s+\S+\s+)?(?:primary\s+key|unique|check|foreign\s+key|exclude|inherits|partition)\b/i.test(
    line,
  );
}

/**
 * @param {string} restFromRef
 * @returns {boolean}
 */
function createTableHasUnverifiableAsClause(restFromRef) {
  const i = skipCreateTableTailBeforeAs(restFromRef);
  return /^\s*as\b/i.test(restFromRef.slice(i));
}

/**
 * @param {string} rest
 * @returns {number} index in rest where tail ends (before AS if present)
 */
function skipCreateTableTailBeforeAs(rest) {
  let i = 0;
  const n = rest.length;
  while (i < n) {
    while (i < n && /\s/.test(rest[i])) i += 1;
    if (i >= n) break;

    if (rest[i] === '(') {
      const innerEnd = readBalancedParenEnd(rest, i);
      if (innerEnd === -1) break;
      i = innerEnd + 1;
      continue;
    }

    const slice = rest.slice(i);
    if (/^with\s*\(/i.test(slice)) {
      const open = rest.indexOf('(', i);
      const innerEnd = readBalancedParenEnd(rest, open);
      if (innerEnd === -1) break;
      i = innerEnd + 1;
      continue;
    }
    if (/^on\s+commit\b/i.test(slice)) {
      const asIdx = slice.search(/\s+as\b/i);
      if (asIdx === -1) {
        i = n;
        break;
      }
      i += asIdx;
      break;
    }
    if (/^tablespace\b/i.test(slice)) {
      i += 'tablespace'.length;
      while (i < n && /\s/.test(rest[i])) i += 1;
      const idMatch = /^(?:«Q[0-9a-f]+»|[a-z_][a-z0-9_]*)/i.exec(rest.slice(i));
      if (idMatch) i += idMatch[0].length;
      continue;
    }
    if (/^as\b/i.test(slice)) break;

    break;
  }
  return i;
}

/**
 * @param {string} text
 * @param {number} openParenIndex
 * @returns {number} index of closing `)` or -1
 */
function readBalancedParenEnd(text, openParenIndex) {
  if (text[openParenIndex] !== '(') return -1;
  let depth = 0;
  for (let i = openParenIndex; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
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

    if (createTableHasUnverifiableAsClause(restFromRef)) {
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
      if (!line) continue;
      if (/^\s*like\s+/i.test(line)) {
        out.push({
          reason: `${parsed.schema}.${parsed.name}: CREATE TABLE with LIKE cannot be verified for json/jsonb columns`,
          statement,
        });
        continue;
      }
      if (isTableLevelConstraint(line)) continue;
      const colType = columnDefinitionTypePortion(line);
      if (colType && fragmentDeclaresJsonType(colType)) {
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
 * Column type portion: skip name, take through base type (incl. pg_catalog.qual).
 *
 * @param {string} line
 */
function columnDefinitionTypePortion(line) {
  let rest = line.trim();
  if (/^\s*like\s+/i.test(rest)) return null;
  const colMatch = /^(?:«Q[0-9a-f]+»|[a-z_][a-z0-9_]*)\s+/i.exec(rest);
  if (!colMatch) return rest;
  rest = rest.slice(colMatch[0].length);
  const constraintIdx = rest.search(
    /\s+(?:constraint|default|not\s+null|null|primary\s+key|unique|check|references|collate|generated)\b/i,
  );
  return constraintIdx === -1 ? rest.trim() : rest.slice(0, constraintIdx).trim();
}

/**
 * @param {string} text
 * @param {number} openParenIndex
 */
function readBalancedParenContent(text, openParenIndex) {
  const end = readBalancedParenEnd(text, openParenIndex);
  if (end === -1) return null;
  return text.slice(openParenIndex + 1, end);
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
  const re = /\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?/gi;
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
      if (addColumnTailDeclaresJson(afterAdd)) {
        out.push({
          reason: `${parsed.schema}.${parsed.name}: ALTER TABLE ADD COLUMN json/jsonb`,
          statement,
        });
      }
    }

    const alterCol = /\balter\s+(?:column\s+)?(?:if\s+exists\s+)?/i.exec(clause);
    if (alterCol && /\b(?:set\s+data\s+)?type\b/i.test(clause)) {
      const typeIdx = clause.search(/\b(?:set\s+data\s+)?type\b/i);
      const afterType = clause.slice(typeIdx).replace(/^\s*(?:set\s+data\s+)?type\s+/i, '');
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
 * @param {string} frag
 */
function domainAsClauseDeclaresJson(frag) {
  const asMatch = /\bas\s+/i.exec(frag);
  if (!asMatch) return false;
  const tail = frag.slice(asMatch.index + asMatch[0].length).trim();
  const endMatch = tail.search(/\s+(?:default|not\s+null|check|constraint|collate)\b/i);
  const typePart = endMatch === -1 ? tail : tail.slice(0, endMatch);
  return fragmentDeclaresJsonType(typePart);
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
    if (domainAsClauseDeclaresJson(frag)) {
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
    if (inner) {
      for (const field of splitTopLevelCommaList(inner)) {
        const typePart = columnDefinitionTypePortion(field);
        if (typePart && fragmentDeclaresJsonType(typePart)) {
          out.push({
            reason: 'CREATE TYPE composite field json/jsonb is not allowed for gameplay migrations',
            statement,
          });
          break;
        }
      }
    }
  }
}

/**
 * @param {string} sql
 * @param {number} start index of quote (or E before quote)
 */
function readPostgresStringLiteral(sql, start) {
  let i = start;
  const escapeSyntax = (sql[i] === 'e' || sql[i] === 'E') && sql[i + 1] === "'";
  if (escapeSyntax) i += 2;
  else if (sql[i] === "'") i += 1;
  else return null;

  let out = '';
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'" && sql[i + 1] === "'") {
      out += "'";
      i += 2;
      continue;
    }
    if (escapeSyntax && ch === '\\' && i + 1 < sql.length) {
      out += sql[i + 1];
      i += 2;
      continue;
    }
    if (ch === "'") {
      return { value: out, end: i + 1 };
    }
    out += ch;
    i += 1;
  }
  return null;
}

/**
 * @param {string} sql
 * @param {number} keywordIndex
 */
function extractRawDollarBodyAfterKeyword(sql, keywordIndex) {
  const slice = sql.slice(keywordIndex);
  const tagMatch = /^\s*(\$[A-Za-z0-9_]*\$)/.exec(slice);
  if (!tagMatch) return null;
  const tag = tagMatch[1];
  const bodyStart = keywordIndex + tagMatch[0].length;
  const closeIdx = sql.indexOf(tag, bodyStart);
  if (closeIdx === -1) return null;
  return { body: sql.slice(bodyStart, closeIdx), end: closeIdx + tag.length };
}

/**
 * @param {string} sql
 * @returns {string[]}
 */
function extractRawTopLevelDoBodies(sql) {
  /** @type {string[]} */
  const bodies = [];
  const re = /\bDO\b/gi;
  let match;
  while ((match = re.exec(sql))) {
    const extracted = extractRawDollarBodyAfterKeyword(sql, match.index + match[0].length);
    if (!extracted) continue;
    bodies.push(extracted.body);
    re.lastIndex = extracted.end;
  }
  return bodies;
}

/**
 * @param {string} sql
 * @returns {string[]}
 */
function extractSingleQuotedPlpgsqlBodies(sql) {
  /** @type {string[]} */
  const bodies = [];

  const doRe = /\bdo\b/gi;
  let doMatch;
  while ((doMatch = doRe.exec(sql))) {
    let cursor = doMatch.index + doMatch[0].length;
    while (cursor < sql.length && /\s/.test(sql[cursor])) cursor += 1;
    const langMatch = /^language\s+[a-z_][a-z0-9_]*\s+/i.exec(sql.slice(cursor));
    if (langMatch) cursor += langMatch[0].length;
    while (cursor < sql.length && /\s/.test(sql[cursor])) cursor += 1;
    if (sql[cursor] === "'" || sql[cursor] === 'e' || sql[cursor] === 'E') {
      const lit = readPostgresStringLiteral(sql, cursor);
      if (lit) bodies.push(lit.value);
    }
  }

  const routineRe = /\bcreate\s+(?:or\s+replace\s+)?(?:function|procedure)\b/gi;
  let routineMatch;
  while ((routineMatch = routineRe.exec(sql))) {
    const afterHeader = sql.slice(routineMatch.index);
    const asMatch = /\bas\b/i.exec(afterHeader);
    if (!asMatch) continue;
    let cursor = routineMatch.index + asMatch.index + asMatch[0].length;
    while (cursor < sql.length && /\s/.test(sql[cursor])) cursor += 1;
    if (sql[cursor] === "'") {
      const lit = readPostgresStringLiteral(sql, cursor);
      if (lit) bodies.push(lit.value);
    } else if (sql[cursor] === 'e' || sql[cursor] === 'E') {
      const lit = readPostgresStringLiteral(sql, cursor);
      if (lit) bodies.push(lit.value);
    }
  }

  return bodies;
}

/**
 * @param {string} body sanitized plpgsql body (EXECUTE literals may be «S…» tokens)
 * @param {string} rawBody
 * @returns {string[]}
 */
function extractExecuteSqlLiterals(body, rawBody) {
  /** @type {string[]} */
  const statements = [];
  const sanRe =
    /\bexecute\s+«S([0-9a-f]+)»(?:\s+(?:into|strict|using)\b[\s\S]*?)?\s*;/gi;
  let sanMatch;
  while ((sanMatch = sanRe.exec(body))) {
    statements.push(Buffer.from(sanMatch[1], 'hex').toString('utf8').trim());
  }

  const rawRe =
    /\bexecute\s+((?:[eE]'(?:''|\\.|[^'\\])*'|'(?:''|[^'])*'|\$[a-zA-Z0-9_]*\$[\s\S]*?\$[a-zA-Z0-9_]*\$))(?:\s+(?:into|strict|using)\b[\s\S]*?)?\s*;/gi;
  let rawMatch;
  while ((rawMatch = rawRe.exec(rawBody))) {
    const frag = rawMatch[1].trim();
    if (/^\s*format\s*\(/i.test(frag) || /^\s*[a-z_][a-z0-9_]*\s*$/i.test(frag)) continue;
    let literal = '';
    if (/^['eE]/i.test(frag)) {
      const lit = readPostgresStringLiteral(frag, 0);
      if (lit) literal = lit.value.trim();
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
      if (dynamicExecuteCtAsUnverifiable(code)) {
        const refAfter = /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?/i.exec(code);
        let parsed = null;
        if (refAfter) {
          const after = code.slice(refAfter.index + refAfter[0].length).trim();
          const refPart = new RegExp(`^(${QUALIFIED_TABLE_REF_FRAGMENT})`, 'i').exec(after);
          if (refPart) parsed = parsePublicTableRef(refPart[1]);
        }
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
 * @param {string} code full sanitized migration
 */
function dynamicExecuteCtAsUnverifiable(code) {
  if (!/\bcreate\s+table\b/i.test(code)) return false;
  const createIdx = code.search(/\bcreate\s+table\b/i);
  const afterCreate = code.slice(createIdx);
  const refMatch = /\bcreate\s+(?:temp\s+|temporary\s+|unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?/i.exec(
    afterCreate,
  );
  if (!refMatch) return false;
  let pos = refMatch.index + refMatch[0].length;
  const refPart = new RegExp(`^(${QUALIFIED_TABLE_REF_FRAGMENT})`, 'i').exec(afterCreate.slice(pos));
  if (!refPart) return false;
  pos += refPart[0].length;
  if (createTableHasUnverifiableAsClause(afterCreate.slice(pos))) return true;
  return (
    /\(\s*like\s+/i.test(afterCreate.slice(pos)) ||
    /\binherits\s*\(/i.test(afterCreate) ||
    /\bpartition\s+of\s+/i.test(afterCreate)
  );
}

/**
 * @param {string} sql
 * @param {JsonbGameplayViolation[]} violations
 * @param {string} filename
 * @param {number} [depth]
 */
function analyzeMigrationSql(sql, violations, filename, depth = 0) {
  if (depth > 8) return;
  const statement = filename ? `-- ${filename}` : '';

  const {
    code,
    topLevelDoBodies,
    functionBodies,
    allPlpgsqlDoBodies,
    allPlpgsqlFunctionBodies,
    rawFunctionBodies,
  } = buildEffectiveSanitizedCode(sql);

  const rawDoBodies = extractRawTopLevelDoBodies(sql);
  checkCreateTableStatements(code, violations, statement);
  checkSelectInto(code, violations, statement);
  checkAlterTable(code, violations, statement);
  checkDomainAndType(code, violations, statement);

  checkDynamicSqlBodies([code], [sql], violations, statement);
  for (let d = 0; d < topLevelDoBodies.length; d += 1) {
    const sanitizedDo = topLevelDoBodies[d] ?? '';
    const rawDo = rawDoBodies[d] ?? sanitizedDo;
    checkDynamicSqlBodies([sanitizedDo], [rawDo], violations, statement);
  }
  checkDynamicSqlBodies(functionBodies, rawFunctionBodies, violations, statement);
  checkDynamicSqlBodies(allPlpgsqlDoBodies, allPlpgsqlDoBodies, violations, statement);
  checkDynamicSqlBodies(allPlpgsqlFunctionBodies, rawFunctionBodies, violations, statement);

  for (const quotedBody of extractSingleQuotedPlpgsqlBodies(sql)) {
    analyzeMigrationSql(quotedBody, violations, filename, depth + 1);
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
  analyzeMigrationSql(sql, violations, filename);

  const seen = new Set();
  return violations.filter((v) => {
    const key = `${v.reason}\0${v.statement}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}