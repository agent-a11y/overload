import { parseProgramJson } from './json';
import { parseSheets, programName, readCsv, readXlsx } from './spreadsheet';
import { ImportError, type ParsedProgram } from './types';

/** Reads a program file of any supported type. The contents decide, not only the extension. */
export async function readProgram(fileName: string, buffer: ArrayBuffer): Promise<ParsedProgram> {
  if (/\.numbers$/i.test(fileName)) throw new ImportError('This is a Numbers file. Open it in Numbers, export it as Excel, then import that.');
  const head = new Uint8Array(buffer.slice(0, 4));
  if (head[0] === 0x50 && head[1] === 0x4b) return parseSheets(await readXlsx(buffer), fileName);
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new ImportError('This is an old .xls file. Open it and save it as .xlsx, then import that.');
  if (/\.json$/i.test(fileName)) return parseProgramJson(new TextDecoder().decode(buffer), fileName);
  if (/\.xlsx$/i.test(fileName)) throw new ImportError('The file could not be opened. Save it again as .xlsx and retry.');
  return parseSheets([readCsv(buffer, programName(fileName))], fileName);
}
