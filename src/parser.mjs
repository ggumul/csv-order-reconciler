/**
 * RFC 4180 compliant CSV parser with UTF-8 BOM stripping and CRLF/LF support.
 * Zero runtime dependencies.
 */

export function parseCsvRows(input) {
  const text = input.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error("Unterminated quoted field in CSV input.");
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export function parseCsv(input) {
  const rows = parseCsvRows(input);
  if (rows.length === 0) {
    return { headers: [], records: [] };
  }
  const headers = rows[0].map((h) => h.trim());
  const records = rows.slice(1).map((values) => {
    const rec = {};
    for (let i = 0; i < headers.length; i++) {
      rec[headers[i]] = (values[i] ?? "").trim();
    }
    return rec;
  });
  return { headers, records };
}

export function escapeCsvCell(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}
