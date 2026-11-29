const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

export type CsvPrimitive = string | number | boolean | null | undefined;

export function sanitizeCsvCell(value: CsvPrimitive): string {
  const str = value === null || value === undefined ? '' : String(value);
  const formulaInjected = FORMULA_PREFIX_REGEX.test(str);
  const safeValue = formulaInjected ? `'${str}` : str;
  const needsQuotes =
    formulaInjected ||
    safeValue.includes(',') ||
    safeValue.includes('"') ||
    safeValue.includes('\n') ||
    safeValue.includes('\r');

  if (!needsQuotes) {
    return safeValue;
  }

  return `"${safeValue.replaceAll('"', '""')}"`;
}

export function buildCsv(headers: string[], rows: CsvPrimitive[][]): string {
  const lines = [
    headers.map((header) => sanitizeCsvCell(header)).join(','),
    ...rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(',')),
  ];
  return `${lines.join('\r\n')}\r\n`;
}
