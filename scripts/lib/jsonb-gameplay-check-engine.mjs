/**
 * Block new JSON/JSONB columns on public gameplay tables (token-stream checker).
 */
import { splitStatementTokenGroups, tokenize } from './sql-lexer.mjs';

/** @typedef {{ reason: string, statement: string }} JsonbGameplayViolation */

export const NON_GAMEPLAY_PUBLIC_TABLES = new Set([
  'admin_role_audit',
  'codex_change_logs',
  'realms_images',
  'realms_image_categories',
  'usernames',
  'user_profiles',
]);

/** @param {string} schema @param {string} name */
export function isGameplayPublicTable(schema, name) {
  return schema === 'public' && !NON_GAMEPLAY_PUBLIC_TABLES.has(name.toLowerCase());
}

/** @param {import('./sql-lexer.mjs').SqlToken} t */
function isEof(t) {
  return t?.value === '__eof__';
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i @param {string} word */
function isKw(toks, i, word) {
  return toks[i]?.kind === 'word' && toks[i].value === word;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i */
function parseQualifiedName(toks, i) {
  let schema = 'public';
  /** @type {string | null} */
  let name = null;
  if (toks[i]?.kind === 'qident' || toks[i]?.kind === 'word') {
    const first = toks[i].kind === 'qident' ? toks[i].value : toks[i].text.toLowerCase();
    if (toks[i + 1]?.text === '.') {
      schema = first.toLowerCase();
      i += 2;
    } else {
      name = first;
      return { schema: 'public', name: name.toLowerCase(), next: i + 1 };
    }
  }
  if (toks[i]?.kind === 'qident') {
    name = toks[i].value;
    i += 1;
  } else if (toks[i]?.kind === 'word' && toks[i].value !== 'if') {
    name = toks[i].text.toLowerCase();
    i += 1;
  }
  return name ? { schema: schema.toLowerCase(), name, next: i } : null;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} from */
function isJsonTypeAt(toks, from) {
  let i = from;
  if (isKw(toks, i, 'pg_catalog') && toks[i + 1]?.text === '.') i += 2;
  const t = toks[i];
  if (!t || isEof(t)) return false;
  let base = '';
  if (t.kind === 'qident') base = t.value.toLowerCase();
  else if (t.kind === 'word') base = t.value ?? '';
  else return false;
  if (base !== 'json' && base !== 'jsonb') return false;
  if (toks[i + 1]?.text === '[' && toks[i + 2]?.text === ']') return true;
  if (isKw(toks, i + 1, 'array')) return true;
  return base === 'json' || base === 'jsonb';
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} start */
function typeStartsAt(toks, start) {
  for (let j = start; j < toks.length; j += 1) {
    if (isEof(toks[j])) break;
    if (
      isKw(toks, j, 'default') ||
      isKw(toks, j, 'not') ||
      isKw(toks, j, 'null') ||
      isKw(toks, j, 'primary') ||
      isKw(toks, j, 'unique') ||
      isKw(toks, j, 'check') ||
      isKw(toks, j, 'references') ||
      isKw(toks, j, 'constraint') ||
      isKw(toks, j, 'collate') ||
      isKw(toks, j, 'generated')
    ) {
      break;
    }
    if (isJsonTypeAt(toks, j)) return true;
    if (toks[j].kind === 'punct' && toks[j].text === ',') break;
  }
  return false;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} openParen */
function parenInnerTokens(toks, openParen) {
  if (toks[openParen]?.text !== '(') return null;
  let depth = 0;
  const start = openParen + 1;
  for (let j = openParen; j < toks.length; j += 1) {
    if (toks[j].text === '(') depth += 1;
    else if (toks[j].text === ')') {
      depth -= 1;
      if (depth === 0) return toks.slice(start, j);
    }
  }
  return null;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} inner @param {string} tableLabel @param {JsonbGameplayViolation[]} out @param {string} stmt @param {string} jsonReason */
function scanColumnList(inner, tableLabel, out, stmt, jsonReason) {
  let clauseStart = 0;
  let depth = 0;
  const flush = (end) => {
    const clause = inner.slice(clauseStart, end);
    if (!clause.some((t) => !isEof(t))) return;
    const firstWordIdx = clause.findIndex((t) => t.kind === 'word' || t.kind === 'qident');
    if (firstWordIdx === -1) return;
  if (clause[firstWordIdx].kind === 'word' && clause[firstWordIdx].value === 'like') {
      out.push({
        reason: `${tableLabel}: CREATE TABLE with LIKE cannot be verified for json/jsonb columns`,
        statement: stmt,
      });
      return;
    }
    const colTypeAt = firstWordIdx + 1;
    if (typeStartsAt(clause, colTypeAt)) {
      out.push({ reason: jsonReason, statement: stmt });
    }
  };
  for (let j = 0; j < inner.length; j += 1) {
    if (inner[j].text === '(') depth += 1;
    else if (inner[j].text === ')') depth = Math.max(0, depth - 1);
    else if (inner[j].text === ',' && depth === 0) {
      flush(j);
      clauseStart = j + 1;
    }
  }
  flush(inner.length);
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i */
function skipCreateTailBeforeAs(toks, i) {
  while (i < toks.length && !isEof(toks[i])) {
    if (toks[i].text === '(') {
      let depth = 0;
      const start = i;
      for (; i < toks.length; i += 1) {
        if (toks[i].text === '(') depth += 1;
        if (toks[i].text === ')') {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
      }
      if (depth !== 0) return start;
      continue;
    }
    if (isKw(toks, i, 'with') && toks[i + 1]?.text === '(') {
      i += 2;
      while (i < toks.length && toks[i].text !== ')') i += 1;
      i += 1;
      continue;
    }
    if (isKw(toks, i, 'on') && isKw(toks, i + 1, 'commit')) {
      while (i < toks.length && !isKw(toks, i, 'as') && !isEof(toks[i])) i += 1;
      continue;
    }
    if (isKw(toks, i, 'tablespace')) {
      i += 2;
      continue;
    }
    if (isKw(toks, i, 'as')) return i;
    if (isKw(toks, i, 'inherits') || (isKw(toks, i, 'partition') && isKw(toks, i + 1, 'of'))) return i;
    i += 1;
  }
  return i;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {JsonbGameplayViolation[]} out @param {string} stmt */
function walkStatement(toks, out, stmt) {
  let i = 0;
  while (i < toks.length && isEof(toks[i])) i += 1;

  if (isKw(toks, i, 'create')) {
    let j = i + 1;
    if (isKw(toks, j, 'or') && isKw(toks, j + 1, 'replace')) j += 2;
    if (isKw(toks, j, 'temp') || isKw(toks, j, 'temporary') || isKw(toks, j, 'unlogged')) j += 1;

    if (isKw(toks, j, 'table')) {
      j += 1;
      if (isKw(toks, j, 'if') && isKw(toks, j + 1, 'not') && isKw(toks, j + 2, 'exists')) j += 3;
      const ref = parseQualifiedName(toks, j);
      if (ref && isGameplayPublicTable(ref.schema, ref.name)) {
        const label = `${ref.schema}.${ref.name}`;
        j = ref.next;
        if (toks[j]?.text === '(') {
          const inner = parenInnerTokens(toks, j);
          if (inner) {
            scanColumnList(
              inner,
              label,
              out,
              stmt,
              `${label}: CREATE TABLE defines json/jsonb column`,
            );
          }
          let depth = 0;
          for (; j < toks.length; j += 1) {
            if (toks[j].text === '(') depth += 1;
            if (toks[j].text === ')') {
              depth -= 1;
              if (depth === 0) {
                j += 1;
                break;
              }
            }
          }
        }
        if (isKw(toks, skipCreateTailBeforeAs(toks, j), 'as')) {
          out.push({
            reason: `${label}: CREATE TABLE ... AS cannot be verified for json/jsonb columns`,
            statement: stmt,
          });
        }
        const joined = toks.map((t) => t.text).join(' ').toLowerCase();
        if (joined.includes('inherits')) {
          out.push({
            reason: `${label}: CREATE TABLE ... INHERITS cannot be verified for json/jsonb columns`,
            statement: stmt,
          });
        }
        if (joined.includes(' partition of ')) {
          out.push({
            reason: `${label}: CREATE TABLE ... PARTITION OF cannot be verified for json/jsonb columns`,
            statement: stmt,
          });
        }
      }
    } else if (isKw(toks, j, 'domain')) {
      const asIdx = toks.findIndex((t, idx) => idx > j && t.kind === 'word' && t.value === 'as');
      if (asIdx !== -1 && isJsonTypeAt(toks, asIdx + 1)) {
        out.push({
          reason: 'CREATE DOMAIN based on json/jsonb is not allowed for gameplay migrations',
          statement: stmt,
        });
      }
    } else if (isKw(toks, j, 'type')) {
      const asIdx = toks.findIndex((t, idx) => idx > j && t.kind === 'word' && t.value === 'as');
      if (asIdx !== -1 && toks[asIdx + 1]?.text === '(') {
        const inner = parenInnerTokens(toks, asIdx + 1);
        if (inner) {
          scanColumnList(
            inner,
            'composite',
            out,
            stmt,
            'CREATE TYPE composite field json/jsonb is not allowed for gameplay migrations',
          );
        }
      }
    } else if (isKw(toks, j, 'function') || isKw(toks, j, 'procedure')) {
      scanRoutineBody(toks, j, out, stmt);
    }
  }

  if (isKw(toks, i, 'alter') && isKw(toks, i + 1, 'table')) {
    let j = i + 2;
    if (isKw(toks, j, 'if') && isKw(toks, j + 1, 'exists')) j += 2;
    if (isKw(toks, j, 'only')) j += 1;
    const ref = parseQualifiedName(toks, j);
    if (ref && isGameplayPublicTable(ref.schema, ref.name)) {
      const label = `${ref.schema}.${ref.name}`;
      if (isKw(toks, ref.next, 'add')) {
        let k = ref.next + 1;
        if (isKw(toks, k, 'column')) k += 1;
        if (isKw(toks, k, 'if')) k += 3;
        k += 1;
        if (typeStartsAt(toks, k)) {
          out.push({ reason: `${label}: ALTER TABLE ADD COLUMN json/jsonb`, statement: stmt });
        }
      }
      const alterCol = toks.findIndex(
        (t, idx) => idx >= ref.next && t.kind === 'word' && t.value === 'alter',
      );
      if (alterCol !== -1) {
        const typeIdx = toks.findIndex(
          (t, idx) => idx > alterCol && t.kind === 'word' && t.value === 'type',
        );
        if (typeIdx !== -1 && isJsonTypeAt(toks, typeIdx + 1)) {
          out.push({ reason: `${label}: ALTER COLUMN TYPE json/jsonb`, statement: stmt });
        }
      }
    }
  }

  if (isKw(toks, i, 'select')) {
    const intoIdx = toks.findIndex((t, idx) => idx > i && t.kind === 'word' && t.value === 'into');
    if (intoIdx !== -1) {
      let j = intoIdx + 1;
      if (isKw(toks, j, 'temp') || isKw(toks, j, 'temporary') || isKw(toks, j, 'only')) j += 1;
      const ref = parseQualifiedName(toks, j);
      if (ref && isGameplayPublicTable(ref.schema, ref.name)) {
        out.push({
          reason: `${ref.schema}.${ref.name}: SELECT ... INTO cannot be verified for json/jsonb columns`,
          statement: stmt,
        });
      }
    }
  }

  if (isKw(toks, i, 'do')) scanDoBody(toks, i + 1, out, stmt);
  scanExecuteLiterals(toks, out, stmt);
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i */
function scanDoBody(toks, i, out, stmt) {
  while (i < toks.length && !isEof(toks[i])) {
    if (isKw(toks, i, 'language')) {
      i += 2;
      continue;
    }
    if (toks[i].kind === 'string' || toks[i].kind === 'dollar') {
      scanEmbeddedSql(toks[i].value ?? '', out, stmt);
      return;
    }
    i += 1;
  }
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} from */
function scanRoutineBody(toks, from, out, stmt) {
  const asIdx = toks.findIndex((t, idx) => idx >= from && t.kind === 'word' && t.value === 'as');
  if (asIdx === -1) return;
  const bodyTok = toks[asIdx + 1];
  if (bodyTok?.kind === 'string' || bodyTok?.kind === 'dollar') {
    scanEmbeddedSql(bodyTok.value ?? '', out, stmt);
  }
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks */
function scanExecuteLiterals(toks, out, stmt) {
  for (let i = 0; i < toks.length; i += 1) {
    if (!isKw(toks, i, 'execute')) continue;
    const lit = toks[i + 1];
    if (lit?.kind !== 'string' && lit?.kind !== 'dollar') continue;
    const inner = lit.value ?? '';
    scanEmbeddedSql(inner, out, stmt);
  }
}

/** @param {string} sql @param {JsonbGameplayViolation[]} out @param {string} stmt */
function scanEmbeddedSql(sql, out, stmt) {
  const groups = splitStatementTokenGroups(tokenize(sql));
  for (const group of groups) walkStatement(group, out, stmt || sql);
}

/**
 * @param {string} sql
 * @param {string} [filename]
 * @returns {JsonbGameplayViolation[]}
 */
export function checkMigrationSql(sql, filename = '') {
  /** @type {JsonbGameplayViolation[]} */
  const violations = [];
  const stmtLabel = filename ? `-- ${filename}` : '';
  for (const group of splitStatementTokenGroups(tokenize(sql))) {
    walkStatement(group, violations, stmtLabel);
  }

  const seen = new Set();
  return violations.filter((v) => {
    const key = `${v.reason}\0${v.statement}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}