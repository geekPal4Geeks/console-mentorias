// Arma un archivo de Excel (.xlsx) con una o varias hojas. Solo servidor.
// Cada hoja: { name, rows, columns: [{ header, value(row), width?, format? }] }.
// `format`: 'number' | 'date' | 'datetime' | 'text' (por defecto, se deja el valor tal cual).
import ExcelJS from 'exceljs';

const toCell = (value, format) => {
  if (value === null || value === undefined || value === '') return null;
  if (format === 'number') {
    const n = Number(value);
    return Number.isFinite(n) ? n : value;
  }
  if (format === 'date') return new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (format === 'datetime') return new Date(value);
  return value;
};

export async function buildWorkbook(sheets) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Panel de seguimiento 4Geeks';
  workbook.created = new Date();
  for (const sheet of sheets) {
    const ws = workbook.addWorksheet(sheet.name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = sheet.columns.map((c) => ({
      header: c.header,
      key: c.header,
      width: c.width ?? Math.min(48, Math.max(12, c.header.length + 4)),
      style: c.format === 'date' ? { numFmt: 'dd/mm/yyyy' } : c.format === 'datetime' ? { numFmt: 'dd/mm/yyyy hh:mm' } : {},
    }));
    for (const row of sheet.rows) {
      ws.addRow(Object.fromEntries(sheet.columns.map((c) => [c.header, toCell(c.value(row), c.format)])));
    }
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C6CF2' } };
    header.alignment = { vertical: 'middle' };
    header.height = 22;
    if (sheet.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columns.length } };
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Respuesta HTTP que descarga el archivo. */
export function xlsxResponse(buffer, filename) {
  return new Response(buffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
