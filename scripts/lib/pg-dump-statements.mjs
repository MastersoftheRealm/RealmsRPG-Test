/**
 * Split a pg_dump script into SQL statements.
 * Dollar quotes, single quotes and double quotes hide semicolons.
 * Line comments are kept inside the statement text.
 */

/** @param {string} sql */
export function stripPgDumpNoise(sql) {
  return sql
    .split(/\r?\n/)
    .filter((line) => !/^\\(un)?restrict\b/.test(line))
    .join('\n');
}

/** @param {string} sql */
export function splitSqlStatements(sql) {
  /** @type {string[]} */
  const out = [];
  const n = sql.length;
  let start = 0;
  let i = 0;
  /** @type {string | null} */
  let dollar = null;

  while (i < n) {
    if (dollar) {
      if (sql.startsWith(dollar, i)) {
        i += dollar.length;
        dollar = null;
        continue;
      }
      i += 1;
      continue;
    }

    if (sql.startsWith('--', i)) {
      const nl = sql.indexOf('\n', i);
      i = nl === -1 ? n : nl + 1;
      continue;
    }

    const ch = sql[i];
    if (ch === "'") {
      i += 1;
      while (i < n) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (ch === '"') {
      i += 1;
      while (i < n) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i += 2;
          continue;
        }
        if (sql[i] === '"') {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    const dollarMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
    if (dollarMatch) {
      dollar = dollarMatch[0];
      i += dollar.length;
      continue;
    }

    if (ch === ';') {
      const stmt = sql.slice(start, i + 1).trim();
      if (statementBody(stmt)) out.push(stmt);
      i += 1;
      start = i;
      continue;
    }

    i += 1;
  }

  return out;
}

/** SQL with leading comment lines removed, for classification. @param {string} stmt */
export function statementBody(stmt) {
  const lines = stmt.split('\n').filter((line) => {
    const trimmed = line.trim();
    return trimmed && !trimmed.startsWith('--');
  });
  return lines.join('\n').trim();
}
