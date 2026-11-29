import { BadRequestException } from '@nestjs/common';
import type { BankTxDirection } from '@jute/contracts';
import { parse as parseCsv } from 'csv-parse/sync';
import Decimal from 'decimal.js';
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import * as XLSX from 'xlsx';

export const BANK_PARSER_VERSION = 'v1.0';
const MAX_STATEMENT_BYTES = 5 * 1024 * 1024;

export interface ParsedBankRow {
  rowNumber: number;
  transactionDate: string;
  description: string;
  referenceNo: string | null;
  direction: BankTxDirection;
  amount: string;
}

export interface ParsedBankStatementResult {
  ext: 'csv' | 'xlsx';
  parserVersion: string;
  totalRows: number;
  rows: ParsedBankRow[];
  invalidRows: Array<{ rowNumber: number; error: string }>;
}

function cellToString(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') {
    return String(raw).trim();
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  return '';
}

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseStatementDate(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const str = cellToString(raw);
  if (!str) {
    throw new Error('Missing transaction date');
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(str);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  throw new Error(`Unsupported date format "${str}" (expected YYYY-MM-DD or DD/MM/YYYY)`);
}

function parseAmountCell(raw: unknown): Decimal | null {
  const cleaned = cellToString(raw).replaceAll('₹', '').replaceAll(',', '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '--') {
    return null;
  }
  try {
    const d = new Decimal(cleaned);
    if (!d.isFinite()) return null;
    return d;
  } catch {
    throw new Error(`Invalid numeric amount "${cleaned}"`);
  }
}

function assertSafeStatementUpload(
  buffer: Buffer,
  fileName: string,
  mimeType?: string,
): 'csv' | 'xlsx' {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestException({
      code: 'EMPTY_STATEMENT_FILE',
      message: 'Statement file is empty',
    });
  }
  if (buffer.length > MAX_STATEMENT_BYTES) {
    throw new BadRequestException({
      code: 'FILE_TOO_LARGE',
      message: 'Bank statement file must not exceed 5 MB',
    });
  }

  const ext = path.extname(fileName || '').toLowerCase();
  const isExe = buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a; // MZ
  const isElf =
    buffer.length >= 4 &&
    buffer[0] === 0x7f &&
    buffer[1] === 0x45 &&
    buffer[2] === 0x4c &&
    buffer[3] === 0x46;
  const isPdf = buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';

  if (isExe || isElf || isPdf) {
    throw new BadRequestException({
      code: 'UNSUPPORTED_STATEMENT_FORMAT',
      message: 'Executable or PDF binaries cannot be imported as tabular bank statements',
    });
  }

  if (
    ext === '.xlsx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    const isZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;
    if (!isZip) {
      throw new BadRequestException({
        code: 'INVALID_XLSX_FILE',
        message: 'Uploaded .xlsx file does not have a valid ZIP/OpenXML header',
      });
    }
    return 'xlsx';
  }

  if (ext === '.csv' || !ext || mimeType === 'text/csv' || mimeType === 'application/csv') {
    if (buffer.includes(0x00)) {
      throw new BadRequestException({
        code: 'INVALID_CSV_FILE',
        message: 'Binary NUL bytes are not valid inside CSV bank statements',
      });
    }
    return 'csv';
  }

  throw new BadRequestException({
    code: 'UNSUPPORTED_STATEMENT_FORMAT',
    message: 'Only .csv and .xlsx bank statements are supported',
  });
}

function mapRawRow(rawRow: Record<string, unknown>, rowNumber: number): ParsedBankRow {
  const byNormKey = new Map<string, unknown>();
  for (const [k, v] of Object.entries(rawRow)) {
    byNormKey.set(normalizeHeader(k), v);
  }

  const getFirst = (...candidates: string[]): unknown => {
    for (const c of candidates) {
      if (byNormKey.has(c)) {
        const val = byNormKey.get(c);
        if (cellToString(val) !== '') {
          return val;
        }
      }
    }
    return undefined;
  };

  const dateRaw = getFirst('date', 'transactiondate', 'txndate', 'valuedate', 'postingdate');
  const transactionDate = parseStatementDate(dateRaw);

  const descRaw = getFirst('narration', 'description', 'particulars', 'remarks', 'details');
  const description = cellToString(descRaw);
  if (!description) {
    throw new Error('Missing transaction description/narration');
  }

  const refRaw = getFirst('referenceno', 'reference', 'refno', 'utr', 'chqno', 'chequeno', 'txnid');
  const referenceStr = cellToString(refRaw);
  const referenceNo = referenceStr ? referenceStr.slice(0, 120) : null;

  const debitRaw = getFirst('debit', 'withdrawal', 'withdrawalamt', 'dr', 'debitamount');
  const creditRaw = getFirst('credit', 'deposit', 'depositamt', 'cr', 'creditamount');
  const signedAmountRaw = getFirst('amount', 'txnamount', 'transactionamount');
  const drCrFlagRaw = getFirst('drcr', 'type', 'direction');

  let direction: BankTxDirection | null = null;
  let amountDec: Decimal | null = null;

  const debitDec = parseAmountCell(debitRaw);
  const creditDec = parseAmountCell(creditRaw);

  if (debitDec && debitDec.gt(0) && (!creditDec || creditDec.eq(0))) {
    direction = 'DEBIT';
    amountDec = debitDec;
  } else if (creditDec && creditDec.gt(0) && (!debitDec || debitDec.eq(0))) {
    direction = 'CREDIT';
    amountDec = creditDec;
  } else if (debitDec && creditDec && debitDec.gt(0) && creditDec.gt(0)) {
    throw new Error('Row contains both non-zero Debit and Credit amounts');
  } else if (signedAmountRaw !== undefined) {
    const parsedSigned = parseAmountCell(signedAmountRaw);
    if (!parsedSigned || parsedSigned.eq(0)) {
      throw new Error('Row amount must be non-zero');
    }
    const drCrFlag = cellToString(drCrFlagRaw).toUpperCase();
    if (drCrFlag === 'DR' || drCrFlag === 'DEBIT' || parsedSigned.isNegative()) {
      direction = 'DEBIT';
      amountDec = parsedSigned.abs();
    } else {
      direction = 'CREDIT';
      amountDec = parsedSigned.abs();
    }
  } else {
    throw new Error('Row must provide a valid non-zero Debit, Credit, or Amount value');
  }

  return {
    rowNumber,
    transactionDate,
    description: description.slice(0, 500),
    referenceNo,
    direction,
    amount: amountDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
  };
}

export function parseBankStatementBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType?: string,
): ParsedBankStatementResult {
  const ext = assertSafeStatementUpload(buffer, fileName, mimeType);

  let rawRecords: Array<Record<string, unknown>> = [];
  if (ext === 'csv') {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    rawRecords = parseCsv<Record<string, unknown>>(text, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    });
  } else {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new BadRequestException({
        code: 'EMPTY_WORKBOOK',
        message: 'XLSX file contains no worksheets',
      });
    }
    const sheet = workbook.Sheets[firstSheetName];
    rawRecords = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      raw: false,
      defval: '',
    });
  }

  const rows: ParsedBankRow[] = [];
  const invalidRows: Array<{ rowNumber: number; error: string }> = [];

  rawRecords.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // 1-based header + data row offset
    try {
      rows.push(mapRawRow(rawRow, rowNumber));
    } catch (err) {
      invalidRows.push({
        rowNumber,
        error: err instanceof Error ? err.message : 'Malformed statement row',
      });
    }
  });

  return {
    ext,
    parserVersion: BANK_PARSER_VERSION,
    totalRows: rawRecords.length,
    rows,
    invalidRows,
  };
}

export function computeBankDedupeFingerprint(
  bankAccountId: string,
  row: Pick<
    ParsedBankRow,
    'transactionDate' | 'description' | 'referenceNo' | 'direction' | 'amount'
  >,
): string {
  const normDesc = row.description.toLowerCase().replace(/\s+/g, ' ').trim();
  const normRef = (row.referenceNo ?? '').toLowerCase().replace(/\s+/g, '').trim();
  const payload = `${bankAccountId}|${row.transactionDate}|${row.direction}|${row.amount}|${normRef}|${normDesc}`;
  return createHash('sha256').update(payload).digest('hex');
}
