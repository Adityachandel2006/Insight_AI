import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse';
import ExcelJS from 'exceljs';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DEFAULT_MAX_ROWS = Number(process.env.MAX_BATCH_ROWS || 2000);
const MAX_REVIEW_LENGTH = 5000;

export function sanitizeFilename(rawName = 'upload') {
  const base = path.basename(String(rawName)).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'upload';
}

export function sanitizeHeader(rawHeader, fallbackIndex) {
  const cleaned = String(rawHeader ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 64);
  if (!cleaned || FORBIDDEN_KEYS.has(cleaned.toLowerCase())) {
    return `column_${fallbackIndex + 1}`;
  }
  return cleaned;
}

export function sanitizeCellValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (value.text) return String(value.text).trim();
    if (value.result !== undefined) return String(value.result).trim();
    return '';
  }
  return String(value).replace(/\0/g, '').trim();
}

export function escapeCsvCell(value) {
  const raw = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function validateFileType(originalname = '', mimetype = '') {
  const ext = path.extname(originalname).toLowerCase();
  const allowedCsvMimes = new Set([
    'text/csv',
    'application/csv',
    'application/vnd.ms-excel',
    'text/plain',
  ]);
  const allowedXlsxMimes = new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
  ]);

  if (ext === '.csv' && (!mimetype || allowedCsvMimes.has(mimetype) || mimetype.includes('csv'))) {
    return 'csv';
  }
  if (ext === '.xlsx' && (!mimetype || allowedXlsxMimes.has(mimetype) || mimetype.includes('sheet'))) {
    return 'xlsx';
  }
  return null;
}

async function parseCsvStreaming(filePath, maxRows) {
  return new Promise((resolve, reject) => {
    const columns = [];
    const rows = [];
    let headerCaptured = false;
    let totalSeen = 0;

    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const parser = parse({
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    });

    parser.on('data', (record) => {
      if (!headerCaptured) {
        headerCaptured = true;
        const used = new Set();
        record.forEach((h, idx) => {
          let header = sanitizeHeader(h, idx);
          while (used.has(header)) {
            header = `${header}_${idx + 1}`;
          }
          used.add(header);
          columns.push(header);
        });
        return;
      }

      totalSeen += 1;
      if (totalSeen > maxRows) {
        stream.destroy();
        parser.destroy();
        reject(new Error(`Row count exceeds the maximum limit of ${maxRows.toLocaleString()} rows.`));
        return;
      }

      const rowObj = {};
      columns.forEach((col, idx) => {
        rowObj[col] = sanitizeCellValue(record[idx]);
      });
      rows.push(rowObj);
    });

    parser.on('error', (err) => reject(new Error(`Malformed CSV file: ${err.message}`)));
    stream.on('error', (err) => reject(err));
    parser.on('end', () => resolve({ columns, rows }));

    stream.pipe(parser);
  });
}

async function parseXlsxStreaming(filePath, maxRows) {
  const columns = [];
  const rows = [];
  let headerCaptured = false;
  let totalSeen = 0;

  const workbookReader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
    entries: 'emit',
    sharedStrings: 'cache',
    worksheets: 'emit',
  });

  for await (const worksheetReader of workbookReader) {
    for await (const row of worksheetReader) {
      // ExcelJS row.values is 1-indexed (index 0 is undefined)
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      const hasAnyValue = values.some((v) => sanitizeCellValue(v) !== '');
      if (!hasAnyValue) continue;

      if (!headerCaptured) {
        headerCaptured = true;
        const used = new Set();
        values.forEach((h, idx) => {
          let header = sanitizeHeader(sanitizeCellValue(h), idx);
          while (used.has(header)) {
            header = `${header}_${idx + 1}`;
          }
          used.add(header);
          columns.push(header);
        });
        continue;
      }

      totalSeen += 1;
      if (totalSeen > maxRows) {
        throw new Error(`Row count exceeds the maximum limit of ${maxRows.toLocaleString()} rows.`);
      }

      const rowObj = {};
      columns.forEach((col, idx) => {
        rowObj[col] = sanitizeCellValue(values[idx]);
      });
      rows.push(rowObj);
    }
    // Only parse the first worksheet
    break;
  }

  return { columns, rows };
}

export async function parseUploadedFile(filePath, fileType, maxRows = DEFAULT_MAX_ROWS) {
  if (fileType === 'csv') {
    return parseCsvStreaming(filePath, maxRows);
  }
  if (fileType === 'xlsx') {
    return parseXlsxStreaming(filePath, maxRows);
  }
  throw new Error('Unsupported file format. Only CSV and XLSX are allowed.');
}

export function validateAndPartitionRows(rows, reviewColumn, productColumn = '', defaultProduct = '') {
  const validRecords = [];
  const invalidRecords = [];
  const seenKeys = new Set();

  rows.forEach((row, index) => {
    const rowNumber = index + 1;
    const rawText = sanitizeCellValue(row[reviewColumn]);
    const prod = productColumn ? sanitizeCellValue(row[productColumn]) : defaultProduct;

    if (!rawText) {
      invalidRecords.push({
        rowIndex: rowNumber,
        reason: 'Missing review text',
        rawPreview: '',
      });
      return;
    }

    if (rawText.length < 3) {
      invalidRecords.push({
        rowIndex: rowNumber,
        reason: 'Review text shorter than 3 characters',
        rawPreview: rawText,
      });
      return;
    }

    if (rawText.length > MAX_REVIEW_LENGTH) {
      invalidRecords.push({
        rowIndex: rowNumber,
        reason: `Exceeds ${MAX_REVIEW_LENGTH} characters`,
        rawPreview: `${rawText.slice(0, 60)}...`,
      });
      return;
    }

    const finalProduct = prod || defaultProduct || '';
    const dedupKey = `${finalProduct.trim().toLowerCase()}|${rawText.replace(/\s+/g, ' ').toLowerCase()}`;
    if (seenKeys.has(dedupKey)) {
      invalidRecords.push({
        rowIndex: rowNumber,
        reason: 'Duplicate review row within uploaded file',
        rawPreview: rawText.slice(0, 60),
      });
      return;
    }
    seenKeys.add(dedupKey);

    validRecords.push({
      rowIndex: rowNumber,
      text: rawText,
      productName: finalProduct,
    });
  });

  return { validRecords, invalidRecords };
}
