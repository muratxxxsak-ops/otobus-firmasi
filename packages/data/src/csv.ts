/** Basit CSV okuyucu: virgülle ayrılmış, tırnaksız alanlar (veri dosyalarımız bu biçimde). */
export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const header = (lines.shift() ?? "").split(",");
  return lines.map((line, i) => {
    const cells = line.split(",");
    if (cells.length !== header.length) {
      throw new Error(`CSV satır ${i + 2}: ${cells.length} alan var, ${header.length} bekleniyordu`);
    }
    const row: Record<string, string> = {};
    header.forEach((h, j) => (row[h] = (cells[j] ?? "").trim()));
    return row;
  });
}
