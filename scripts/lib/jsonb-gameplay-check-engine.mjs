/**
 * Block new JSON/JSONB columns on public gameplay tables (token-stream checker).
 */
import { splitStatementTokenGroups, tokenize } from './sql-lexer.mjs';

/** @typedef {{ reason: string, statement: string }} JsonbGameplayViolation */

const UNRESOLVED_FORMAT_TABLE = '__unresolved_format_placeholder__';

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
function isSqlConcat(toks, i) {
  return toks[i]?.text === '|' && toks[i + 1]?.text === '|';
}

/** @param {import('./sql-lexer.mjs').SqlToken} t */
function isPgCatalogToken(t) {
  if (!t) return false;
  if (t.kind === 'word' && t.value === 'pg_catalog') return true;
  return t.kind === 'qident' && t.value.toLowerCase() === 'pg_catalog';
}

/** @param {import('./sql-lexer.mjs').SqlToken | undefined} t */
function languageName(t) {
  if (!t) return null;
  if (t.kind === 'word') return t.value ?? null;
  if (t.kind === 'qident' || t.kind === 'string') return (t.value ?? '').toLowerCase();
  return null;
}

/**
 * LANGUAGE may appear before or after the routine body.
 * @param {import('./sql-lexer.mjs').SqlToken[]} toks
 * @param {number} [from]
 */
function findRoutineLanguage(toks, from = 0) {
  for (let i = from; i < toks.length; i += 1) {
    if (!isKw(toks, i, 'language')) continue;
    const name = languageName(toks[i + 1]);
    if (name) return name;
  }
  return null;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i */
function parseQualifiedName(toks, i) {
  if (toks[i]?.text === '%' && toks[i + 1]?.kind === 'word' && (toks[i + 1].value === 'i' || toks[i + 1].value === 's')) {
    return { schema: 'public', name: UNRESOLVED_FORMAT_TABLE, next: i + 2 };
  }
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
  if (isPgCatalogToken(toks[i]) && toks[i + 1]?.text === '.') i += 2;
  const t = toks[i];
  if (!t || isEof(t)) return false;
  let base = '';
  if (t.kind === 'qident') base = t.value.toLowerCase();
  else if (t.kind === 'word') base = t.value ?? '';
  else return false;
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

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} start */
function splitTopLevelCommaClauses(toks, start) {
  /** @type {import('./sql-lexer.mjs').SqlToken[][]} */
  const clauses = [];
  let clauseStart = start;
  let depth = 0;
  const flush = (end) => {
    const slice = toks.slice(clauseStart, end).filter((t) => !isEof(t));
    if (slice.length) clauses.push(slice);
  };
  for (let j = start; j < toks.length; j += 1) {
    if (toks[j].text === '(') depth += 1;
    else if (toks[j].text === ')') depth = Math.max(0, depth - 1);
    else if (toks[j].text === ',' && depth === 0) {
      flush(j);
      clauseStart = j + 1;
    }
  }
  flush(toks.length);
  return clauses;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} inner @param {string} tableLabel @param {JsonbGameplayViolation[]} out @param {string} stmt @param {string} jsonReason */
function scanColumnList(inner, tableLabel, out, stmt, jsonReason) {
  for (const clause of splitTopLevelCommaClauses(inner, 0)) {
    const firstWordIdx = clause.findIndex((t) => t.kind === 'word' || t.kind === 'qident');
    if (firstWordIdx === -1) continue;
    if (clause[firstWordIdx].kind === 'word' && clause[firstWordIdx].value === 'like') {
      out.push({
        reason: `${tableLabel}: CREATE TABLE with LIKE cannot be verified for json/jsonb columns`,
        statement: stmt,
      });
      continue;
    }
    if (typeStartsAt(clause, firstWordIdx + 1)) {
      out.push({ reason: jsonReason, statement: stmt });
    }
  }
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i */
function skipCreateTailBeforeAs(toks, i) {
  while (i < toks.length && !isEof(toks[i])) {
    if (toks[i].text === '(') {
      let depth = 0;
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

/** @param {import('./sql-lexer.mjs').SqlToken[]} action @param {string} label @param {JsonbGameplayViolation[]} out @param {string} stmt */
function scanAlterAction(action, label, out, stmt) {
  let i = 0;
  if (isKw(action, i, 'add')) {
    i += 1;
    if (isKw(action, i, 'column')) i += 1;
    if (isKw(action, i, 'if') && isKw(action, i + 1, 'not') && isKw(action, i + 2, 'exists')) i += 3;
    if (action[i] && (action[i].kind === 'word' || action[i].kind === 'qident')) i += 1;
    if (typeStartsAt(action, i)) {
      out.push({ reason: `${label}: ALTER TABLE ADD COLUMN json/jsonb`, statement: stmt });
    }
    return;
  }
  const alterIdx = action.findIndex((t) => t.kind === 'word' && t.value === 'alter');
  if (alterIdx !== -1) {
    const typeIdx = action.findIndex(
      (t, idx) => idx > alterIdx && t.kind === 'word' && t.value === 'type',
    );
    if (typeIdx !== -1 && isJsonTypeAt(action, typeIdx + 1)) {
      out.push({ reason: `${label}: ALTER COLUMN TYPE json/jsonb`, statement: stmt });
    }
  }
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i @param {JsonbGameplayViolation[]} out @param {string} stmt */
function walkAlterTableAt(toks, i, out, stmt) {
  let j = i + 2;
  if (isKw(toks, j, 'if') && isKw(toks, j + 1, 'exists')) j += 2;
  if (isKw(toks, j, 'only')) j += 1;
  const ref = parseQualifiedName(toks, j);
  if (!ref || !isGameplayPublicTable(ref.schema, ref.name)) return;
  const label = `${ref.schema}.${ref.name}`;
  for (const action of splitTopLevelCommaClauses(toks, ref.next)) {
    scanAlterAction(action, label, out, stmt);
  }
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i @param {JsonbGameplayViolation[]} out @param {string} stmt */
function walkCreateAt(toks, i, out, stmt) {
  let j = i + 1;
  if (isKw(toks, j, 'or') && isKw(toks, j + 1, 'replace')) j += 2;
  if (isKw(toks, j, 'global') || isKw(toks, j, 'local')) j += 1;
  const isTempTable = isKw(toks, j, 'temp') || isKw(toks, j, 'temporary');
  if (isTempTable || isKw(toks, j, 'unlogged')) j += 1;

  if (isKw(toks, j, 'table')) {
    // TEMP/TEMPORARY tables live in pg_temp for the session; they are not permanent gameplay tables.
    if (isTempTable) return;
    j += 1;
    if (isKw(toks, j, 'if') && isKw(toks, j + 1, 'not') && isKw(toks, j + 2, 'exists')) j += 3;
    const ref = parseQualifiedName(toks, j);
    if (!ref || !isGameplayPublicTable(ref.schema, ref.name)) return;
    const label = `${ref.schema}.${ref.name}`;
    j = ref.next;
    if (toks[j]?.text === '(') {
      const inner = parenInnerTokens(toks, j);
      if (inner) {
        scanColumnList(inner, label, out, stmt, `${label}: CREATE TABLE defines json/jsonb column`);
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
    return;
  }
  if (isKw(toks, j, 'domain')) {
    const asIdx = toks.findIndex((t, idx) => idx > j && t.kind === 'word' && t.value === 'as');
    if (asIdx !== -1 && isJsonTypeAt(toks, asIdx + 1)) {
      out.push({
        reason: 'CREATE DOMAIN based on json/jsonb is not allowed for gameplay migrations',
        statement: stmt,
      });
    }
    return;
  }
  if (isKw(toks, j, 'type')) {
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
    return;
  }
  if (isKw(toks, j, 'function') || isKw(toks, j, 'procedure')) {
    scanRoutineBody(toks, j, out, stmt);
  }
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i @param {JsonbGameplayViolation[]} out @param {string} stmt */
function walkSelectIntoAt(toks, i, out, stmt) {
  const intoIdx = toks.findIndex((t, idx) => idx >= i && t.kind === 'word' && t.value === 'into');
  if (intoIdx === -1) return;
  let j = intoIdx + 1;
  if (isKw(toks, j, 'temp') || isKw(toks, j, 'temporary')) return;
  if (isKw(toks, j, 'only')) j += 1;
  const ref = parseQualifiedName(toks, j);
  if (ref && isGameplayPublicTable(ref.schema, ref.name)) {
    out.push({
      reason: `${ref.schema}.${ref.name}: SELECT ... INTO cannot be verified for json/jsonb columns`,
      statement: stmt,
    });
  }
}

/**
 * @param {import('./sql-lexer.mjs').SqlToken[]} toks
 * @param {JsonbGameplayViolation[]} out
 * @param {string} stmt
 * @param {{ skipSelectInto?: boolean }} [opts]
 *   skipSelectInto: PL/pgSQL SELECT ... INTO assigns local variables, it does not create tables.
 */
function scanTokensForDdl(toks, out, stmt, opts = {}) {
  for (let i = 0; i < toks.length; i += 1) {
    if (isKw(toks, i, 'alter') && isKw(toks, i + 1, 'table')) walkAlterTableAt(toks, i, out, stmt);
    if (isKw(toks, i, 'create')) walkCreateAt(toks, i, out, stmt);
    if (!opts.skipSelectInto && isKw(toks, i, 'select')) walkSelectIntoAt(toks, i, out, stmt);
  }
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {JsonbGameplayViolation[]} out @param {string} stmt */
function walkStatement(toks, out, stmt) {
  scanTokensForDdl(toks, out, stmt);
  if (isKw(toks, 0, 'do')) scanDoBody(toks, 1, out, stmt);
  scanExecuteLiterals(toks, out, stmt);
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} i */
function scanDoBody(toks, i, out, stmt) {
  // DO defaults to plpgsql. LANGUAGE may appear before or after the body.
  const language = findRoutineLanguage(toks, i) ?? 'plpgsql';
  const plpgsqlBody = language === 'plpgsql';
  while (i < toks.length && !isEof(toks[i])) {
    if (isKw(toks, i, 'language')) {
      i += 2;
      continue;
    }
    if (toks[i].kind === 'string' || toks[i].kind === 'dollar') {
      scanEmbeddedSql(toks[i].value ?? '', out, stmt, { plpgsqlBody });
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
    // SELECT ... INTO creates a table in LANGUAGE sql; it assigns locals only in plpgsql.
    const plpgsqlBody = findRoutineLanguage(toks, from) === 'plpgsql';
    scanEmbeddedSql(bodyTok.value ?? '', out, stmt, { plpgsqlBody });
  }
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} openIdx */
function collectFormatCall(toks, openIdx) {
  let depth = 0;
  /** @type {string | null} */
  let template = null;
  /** @type {string[]} */
  const args = [];
  for (let j = openIdx; j < toks.length; j += 1) {
    const t = toks[j];
    if (t.text === '(') depth += 1;
    else if (t.text === ')') {
      depth -= 1;
      if (depth === 0) break;
    } else if (depth === 1) {
      if (t.text === ',') continue;
      if (template === null && (t.kind === 'string' || t.kind === 'dollar')) {
        template = t.value ?? '';
      } else if (template !== null && (t.kind === 'string' || t.kind === 'dollar')) {
        args.push(t.value ?? '');
      } else if (template !== null && (t.kind === 'word' || t.kind === 'qident')) {
        args.push(t.kind === 'qident' ? t.value : t.text);
      }
    }
  }
  return template == null ? null : { template, args };
}

/** @param {string} template @param {string[]} args */
function substitutePgFormat(template, args) {
  let out = '';
  let argIdx = 0;
  for (let c = 0; c < template.length; c += 1) {
    if (template[c] !== '%' || c + 1 >= template.length) {
      out += template[c];
      continue;
    }
    const spec = template[c + 1];
    if (spec === '%') {
      out += '%';
      c += 1;
      continue;
    }
    if (spec === 'I' || spec === 's') {
      const val = args[argIdx++];
      if (val === undefined) {
        out += UNRESOLVED_FORMAT_TABLE;
      } else if (spec === 'I') {
        out += /^[a-z_][a-z0-9_]*$/i.test(val) ? val : `"${val.replace(/"/g, '""')}"`;
      } else {
        out += val;
      }
      c += 1;
      continue;
    }
    out += template[c];
  }
  return out;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks @param {number} execIdx */
function executeSqlFragments(toks, execIdx) {
  /** @type {string[]} */
  const frags = [];
  let i = execIdx + 1;
  if (i >= toks.length) return frags;

  if (isKw(toks, i, 'format')) {
    i += 1;
    if (toks[i]?.text === '(') {
      const call = collectFormatCall(toks, i);
      if (call) frags.push(substitutePgFormat(call.template, call.args));
    }
    return frags;
  }

  while (i < toks.length && !isEof(toks[i])) {
    if (toks[i].kind === 'string' || toks[i].kind === 'dollar') {
      frags.push(toks[i].value ?? '');
      i += 1;
      if (isSqlConcat(toks, i)) {
        i += 2;
        continue;
      }
      if (isKw(toks, i, 'using') || isKw(toks, i, 'into')) break;
      if (toks[i]?.text === ';') break;
      continue;
    }
    if (isKw(toks, i, 'using') || isKw(toks, i, 'into')) break;
    if (toks[i]?.text === ';') break;
    i += 1;
  }
  return frags;
}

/** @param {import('./sql-lexer.mjs').SqlToken[]} toks */
function scanExecuteLiterals(toks, out, stmt) {
  for (let i = 0; i < toks.length; i += 1) {
    if (!isKw(toks, i, 'execute')) continue;
    const frags = executeSqlFragments(toks, i);
    if (frags.length === 0) continue;
    scanEmbeddedSql(frags.join(''), out, stmt);
  }
}

/**
 * @param {string} sql
 * @param {JsonbGameplayViolation[]} out
 * @param {string} stmt
 * @param {{ plpgsqlBody?: boolean }} [opts]
 */
function scanEmbeddedSql(sql, out, stmt, opts = {}) {
  const toks = tokenize(sql);
  scanTokensForDdl(toks, out, stmt || sql, { skipSelectInto: Boolean(opts.plpgsqlBody) });
  scanExecuteLiterals(toks, out, stmt || sql);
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