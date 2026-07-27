/**
 * Parser for the English Wikipedia article "Battle of Trafalgar order of battle".
 *
 * We deliberately parse the *wikitext* obtained from the supported MediaWiki
 * Action API (action=query&prop=revisions&rvslots=main) rather than scraping
 * rendered HTML. The output is an intermediate, machine-checkable structure; the
 * curated dataset in `data/curated/` is what the application actually ships, and
 * `scripts/validate-data.mjs` cross-checks the curated values against this
 * import so that silent drift is impossible.
 */

/**
 * Remove `{{name|...}}` templates including nested braces.
 * @param {string} s
 * @param {RegExp} nameRe matched against the template name
 */
export function stripTemplates(s, nameRe) {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === '{' && s[i + 1] === '{') {
      // Find the matching close brace.
      let depth = 0;
      let j = i;
      for (; j < s.length; j += 1) {
        if (s[j] === '{' && s[j + 1] === '{') {
          depth += 1;
          j += 1;
        } else if (s[j] === '}' && s[j + 1] === '}') {
          depth -= 1;
          j += 1;
          if (depth === 0) break;
        }
      }
      const body = s.slice(i + 2, j - 1);
      const name = body.split('|')[0].trim();
      if (nameRe.test(name)) {
        i = j;
        continue;
      }
      out += s.slice(i, j + 1);
      i = j;
      continue;
    }
    out += s[i];
  }
  return out;
}

/** Strip wiki markup down to readable plain text. */
export function plain(wikitext) {
  let s = wikitext ?? '';
  // Drop references, efn notes, sfn/harvnb citations and page-needed templates.
  s = s.replace(/<ref[^>]*\/>/g, '');
  s = s.replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '');
  s = stripTemplates(s, /^(efn|refn|sfn|harvnb|page needed|citation needed|cite\b)/i);
  s = s.replace(/\{\{sfn\|[^{}]*\}\}/g, '');
  s = s.replace(/\{\{harvnb\|[^{}]*\}\}/g, '');
  s = s.replace(/\{\{page needed\|[^{}]*\}\}/gi, '');
  s = s.replace(/\{\{citation needed\|[^{}]*\}\}/gi, '');
  // Templates we care about, reduced to a marker or their text.
  s = s.replace(/\{\{KIA\}\}/gi, ' [killed in action]');
  s = s.replace(/\{\{DOW\}\}/gi, ' [died of wounds]');
  s = s.replace(/\{\{WIA\}\}/gi, ' [wounded in action]');
  s = s.replace(/\{\{flagicon\|([^|}]+)[^{}]*\}\}/gi, (_m, c) => `FLAG:${c.trim()}`);
  s = s.replace(/\{\{HMS\|([^|}]+)[^{}]*\}\}/g, (_m, c) => c.trim());
  // Remaining templates: keep nothing.
  let prev;
  do {
    prev = s;
    s = s.replace(/\{\{[^{}]*\}\}/g, '');
  } while (s !== prev);
  s = s.replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1');
  s = s.replace(/\[\[([^\]]*)\]\]/g, '$1');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<sup>|<\/sup>/gi, '');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/'''''|'''|''/g, '');
  s = s.replace(/&nbsp;/g, ' ');
  s = s.replace(/[ \t]+/g, ' ');
  return s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

/** Extract the article link target for the first wikilink in a cell. */
export function firstLinkTarget(wikitext) {
  const m = /\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/.exec(wikitext ?? '');
  return m ? m[1].trim() : null;
}

function splitRowCells(rowText) {
  // A table row's cells start on their own line with `|` or inline with `||`.
  const lines = rowText.split('\n');
  /** @type {string[]} */
  const cells = [];
  let current = null;
  for (const line of lines) {
    if (line.startsWith('|') && !line.startsWith('|-') && !line.startsWith('|+')) {
      if (current !== null) cells.push(current);
      current = line.slice(1);
    } else if (current !== null) {
      current += `\n${line}`;
    }
  }
  if (current !== null) cells.push(current);
  // Remove per-cell style/attribute prefixes such as `align= left |` or
  // `style="white-space: nowrap;" align= left |`.
  return cells.map((c) => {
    const idx = c.indexOf('|');
    if (idx > -1) {
      const head = c.slice(0, idx);
      if (/^[\s]*(align|style|colspan|rowspan|bgcolor|valign|width|class)\s*=/i.test(head)) {
        return c.slice(idx + 1).trim();
      }
    }
    return c.trim();
  });
}

/** @returns {{caption: string, rows: {group: string|null, cells: string[]}[]}[]} */
export function parseTables(wikitext) {
  const tables = [];
  const re = /\{\|[\s\S]*?\n\|\}/g;
  let m;
  while ((m = re.exec(wikitext)) !== null) {
    const body = m[0];
    const capMatch = /\n\|\+([^\n]*)/.exec(body);
    const caption = capMatch ? plain(capMatch[1]) : '';
    const chunks = body.split(/\n\|-[^\n]*/);
    let group = null;
    const rows = [];
    for (const chunk of chunks) {
      const trimmed = chunk.trim();
      if (!trimmed) continue;
      const groupMatch = /^!\s*colspan="?\d+"?[^|]*\|\s*(.+)$/m.exec(trimmed);
      if (groupMatch && !trimmed.includes('\n|')) {
        group = plain(groupMatch[1]);
        continue;
      }
      if (trimmed.startsWith('!') || trimmed.startsWith('{|')) continue;
      const cells = splitRowCells(trimmed);
      if (cells.length < 5) continue;
      rows.push({ group, cells });
    }
    tables.push({ caption, rows });
  }
  return tables;
}

const NUM = (s) => {
  const t = plain(s).replace(/,/g, '');
  const m = /(\d+)/.exec(t);
  return m ? Number(m[1]) : null;
};

function nationFromFlagCell(cell) {
  const t = cell ?? '';
  if (/Naval Ensign of the United Kingdom|flagicon\|GBR/i.test(t)) return 'British';
  if (/flagicon\|Spain/i.test(t)) return 'Spanish';
  if (/flagicon\|FRA|flagicon\|France/i.test(t)) return 'French';
  return null;
}

/**
 * Extract ships of the line and attached vessels from the article wikitext.
 * @param {string} wikitext
 */
export function extractOrderOfBattle(wikitext) {
  const british = wikitext.slice(
    wikitext.indexOf('==British fleet=='),
    wikitext.indexOf('==Franco-Spanish fleet=='),
  );
  const allied = wikitext.slice(
    wikitext.indexOf('==Franco-Spanish fleet=='),
    wikitext.indexOf('==Losses=='),
  );

  /** @type {any[]} */
  const ships = [];

  const readTable = (section, defaultNation) => {
    const tables = parseTables(section);
    for (const table of tables) {
      for (const row of table.rows) {
        const [nameCell, typeCell, gunsCell, fleetCell, , cmdCell, complementCell, killedCell, woundedCell, totalCell] =
          row.cells;
        const name = plain(nameCell);
        if (!name || name.length > 60) continue;
        const attached = (row.group ?? '').toLowerCase() === 'attached';
        ships.push({
          name,
          wikipediaTitle: firstLinkTarget(nameCell),
          typeRaw: plain(typeCell),
          guns: NUM(gunsCell),
          nation: nationFromFlagCell(fleetCell) ?? defaultNation,
          group: row.group,
          attached,
          commanders: plain(cmdCell)
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          complement: NUM(complementCell),
          killed: NUM(killedCell),
          wounded: NUM(woundedCell),
          casualtiesTotal: NUM(totalCell),
          outcome: row.cells.length > 11 ? plain(row.cells[11]) : null,
        });
      }
    }
  };

  readTable(british, 'British');
  readTable(allied, null);

  return ships;
}

/**
 * Extract selected fields from a `{{Infobox ship ...}}` block in article wikitext.
 * Returns raw wikitext values; callers should run them through `plain()`.
 * @param {string} wikitext
 */
export function parseShipInfobox(wikitext) {
  /** @type {Record<string, string>} */
  const fields = {};
  const re = /\n\s*\|\s*([A-Za-z0-9 _()-]+?)\s*=\s*([\s\S]*?)(?=\n\s*\||\n\}\})/g;
  let m;
  while ((m = re.exec(wikitext)) !== null) {
    const key = m[1].trim().toLowerCase();
    if (!(key in fields)) fields[key] = m[2].trim();
  }
  const pick = (...keys) => {
    for (const k of keys) {
      const v = fields[k];
      if (!v) continue;
      const text = plain(v).split('\n')[0].trim();
      // Reject fragments produced by unparsed adjacent infobox parameters.
      if (!text || text.startsWith('|') || text.includes('=')) continue;
      return text;
    }
    return null;
  };
  const launched = pick('ship launched', 'launched');
  const yearMatch = launched ? /(1[5-9]\d{2})/.exec(launched) : null;
  return {
    launched,
    launchYear: yearMatch ? Number(yearMatch[1]) : null,
    shipClass: pick('ship class', 'class'),
    builder: pick('ship builder', 'builder', 'ship laid down place'),
    fate: pick('ship fate', 'fate'),
    honours: pick('ship honours', 'ship honors'),
  };
}
