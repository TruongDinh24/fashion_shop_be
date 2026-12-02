/**
 * Minimal ZIP writer for tests: builds archives that exceljs would never produce (a .docx-like
 * package, thousands of entries, a compression bomb, headers that lie about sizes).
 */
import { crc32, deflateRawSync } from 'node:zlib';

export interface ZipEntrySpec {
  readonly name: string;
  readonly data: Buffer;
  /** Store instead of deflate. */
  readonly store?: boolean;
  /** Uncompressed size written in the headers instead of the real one. */
  readonly declaredSize?: number;
}

const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const VERSION = 20;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
/** 1980-01-01 in MS-DOS date format. */
const DOS_DATE = 33;
const LOCAL_HEADER_SIZE = 30;
const CENTRAL_HEADER_SIZE = 46;
const END_RECORD_SIZE = 22;

interface Prepared {
  readonly name: Buffer;
  readonly payload: Buffer;
  readonly method: number;
  readonly crc: number;
  readonly size: number;
  readonly offset: number;
}

function localHeader(entry: Prepared): Buffer {
  const header = Buffer.alloc(LOCAL_HEADER_SIZE);
  header.writeUInt32LE(LOCAL_SIGNATURE, 0);
  header.writeUInt16LE(VERSION, 4);
  header.writeUInt16LE(entry.method, 8);
  header.writeUInt16LE(DOS_DATE, 12);
  header.writeUInt32LE(entry.crc, 14);
  header.writeUInt32LE(entry.payload.length, 18);
  header.writeUInt32LE(entry.size, 22);
  header.writeUInt16LE(entry.name.length, 26);
  return Buffer.concat([header, entry.name]);
}

function centralHeader(entry: Prepared): Buffer {
  const header = Buffer.alloc(CENTRAL_HEADER_SIZE);
  header.writeUInt32LE(CENTRAL_SIGNATURE, 0);
  header.writeUInt16LE(VERSION, 4);
  header.writeUInt16LE(VERSION, 6);
  header.writeUInt16LE(entry.method, 10);
  header.writeUInt16LE(DOS_DATE, 14);
  header.writeUInt32LE(entry.crc, 16);
  header.writeUInt32LE(entry.payload.length, 20);
  header.writeUInt32LE(entry.size, 24);
  header.writeUInt16LE(entry.name.length, 28);
  header.writeUInt32LE(entry.offset, 42);
  return Buffer.concat([header, entry.name]);
}

/** A ZIP archive holding `entries`, in order. */
export function buildZip(entries: readonly ZipEntrySpec[]): Buffer {
  const locals: Buffer[] = [];
  const prepared: Prepared[] = [];
  let offset = 0;
  for (const spec of entries) {
    const payload = spec.store === true ? spec.data : deflateRawSync(spec.data);
    const entry: Prepared = {
      name: Buffer.from(spec.name, 'utf8'),
      payload,
      method: spec.store === true ? METHOD_STORE : METHOD_DEFLATE,
      crc: crc32(spec.data),
      size: spec.declaredSize ?? spec.data.length,
      offset,
    };
    const local = Buffer.concat([localHeader(entry), payload]);
    locals.push(local);
    prepared.push(entry);
    offset += local.length;
  }
  const central = Buffer.concat(prepared.map(centralHeader));
  const end = Buffer.alloc(END_RECORD_SIZE);
  end.writeUInt32LE(END_SIGNATURE, 0);
  end.writeUInt16LE(prepared.length, 8);
  end.writeUInt16LE(prepared.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

const CONTENT_TYPES = '[Content_Types].xml';
const SMALL_XML = Buffer.from('<?xml version="1.0"?><x/>');

/** The two parts every SpreadsheetML package has, plus `extra`. */
export function xlsxLikeEntries(extra: readonly ZipEntrySpec[] = []): readonly ZipEntrySpec[] {
  return [
    { name: CONTENT_TYPES, data: SMALL_XML },
    { name: 'xl/workbook.xml', data: SMALL_XML },
    ...extra,
  ];
}

/** A Word package: a valid ZIP with content types but no workbook. */
export function docxLikeZip(): Buffer {
  return buildZip([
    { name: CONTENT_TYPES, data: SMALL_XML },
    { name: 'word/document.xml', data: SMALL_XML },
  ]);
}
