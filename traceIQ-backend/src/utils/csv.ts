// One CSV cell. Quotes are doubled (the CSV rule for a quote inside a quoted cell).
// Event fields come from customers' systems, so a value starting with = + - @ (or a tab
// or carriage return) would run as a FORMULA when the export is opened in Excel or
// Sheets — "CSV injection", e.g. a resource_id of =HYPERLINK(...). A leading ' makes the
// spreadsheet show it as plain text instead.
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}
