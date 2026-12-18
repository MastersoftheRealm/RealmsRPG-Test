/**
 * Minimal Postgres SQL lexer for migration static checks (comments, strings, identifiers).
 * @typedef {{ kind: 'word' | 'qident' | 'string' | 'dollar' | 'punct', text: string, value?: string }} SqlToken
 */

/** @param {string} sql */
export function tokenize(sql) {
  /** @type {SqlToken[]} */
  const out = [];
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const c = sql[i];
    if (/\s/.test(c)) {
      i += 1;
      continue;
    }
    if (c === '-' && sql[i + 1] === '-') {
      i += 2;
      while (i < n && sql[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && sql[i + 1] === '*') {
      i += 2;
      while (i < n - 1 && !(sql[i] === '*' && sql[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (c === '$') {
      const tagMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (tagMatch) {
        const tag = tagMatch[0];
        const bodyStart = i + tag.length;
        const close = sql.indexOf(tag, bodyStart);
        const body = close === -1 ? sql.slice(bodyStart) : sql.slice(bodyStart, close);
        out.push({ kind: 'dollar', text: tag, value: body });
        i = close === -1 ? n : close + tag.length;
        continue;
      }
    }
    if (c === "'" || ((c === 'e' || c === 'E') && sql[i + 1] === "'")) {
      const parsed = readString(sql, i);
      out.push({ kind: 'string', text: parsed.raw, value: parsed.value });
      i = parsed.end;
      continue;
    }
    if (c === '"') {
      const parsed = readQuotedIdent(sql, i);
      out.push({ kind: 'qident', text: parsed.raw, value: parsed.value });
      i = parsed.end;
      continue;
    }
    if (/[(),;.]/.test(c)) {
      out.push({ kind: 'punct', text: c });
      i += 1;
      continue;
    }
    if (c === '[') {
      out.push({ kind: 'punct', text: '[' });
      i += 1;
      continue;
    }
    if (c === ']') {
      out.push({ kind: 'punct', text: ']' });
      i += 1;
      continue;
    }
    const wordMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(sql.slice(i));
    if (wordMatch) {
      const text = wordMatch[0];
      out.push({ kind: 'word', text, value: text.toLowerCase() });
      i += wordMatch[0].length;
      continue;
    }
    out.push({ kind: 'punct', text: c });
    i += 1;
  }
  out.push({ kind: 'word', text: '', value: '__eof__' });
  return out;
}

/** @param {string} sql @param {number} start */
function readString(sql, start) {
  let i = start;
  const escape = (sql[i] === 'e' || sql[i] === 'E') && sql[i + 1] === "'";
  if (escape) i += 2;
  else i += 1;
  const rawStart = start;
  let value = '';
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'" && sql[i + 1] === "'") {
      value += "'";
      i += 2;
      continue;
    }
    if (escape && ch === '\\' && i + 1 < sql.length) {
      value += sql[i + 1];
      i += 2;
      continue;
    }
    if (ch === "'") {
      return { raw: sql.slice(rawStart, i + 1), value, end: i + 1 };
    }
    value += ch;
    i += 1;
  }
  return { raw: sql.slice(rawStart), value, end: sql.length };
}

/** @param {string} sql @param {number} start */
function readQuotedIdent(sql, start) {
  let i = start + 1;
  let value = '';
  while (i < sql.length) {
    if (sql[i] === '"' && sql[i + 1] === '"') {
      value += '"';
      i += 2;
      continue;
    }
    if (sql[i] === '"') {
      return { raw: sql.slice(start, i + 1), value, end: i + 1 };
    }
    value += sql[i];
    i += 1;
  }
  return { raw: sql.slice(start), value, end: sql.length };
}

/** @param {SqlToken[]} tokens */
export function splitStatementTokenGroups(tokens) {
  /** @type {SqlToken[][]} */
  const groups = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.kind === 'punct') {
      if (t.text === '(') depth += 1;
      else if (t.text === ')') depth = Math.max(0, depth - 1);
      else if (t.text === ';' && depth === 0) {
        if (i > start) groups.push(tokens.slice(start, i));
        start = i + 1;
      }
    }
  }
  if (start < tokens.length) {
    const tail = tokens.slice(start).filter((t) => t.value !== '__eof__');
    if (tail.length) groups.push(tail);
  }
  return groups;
}