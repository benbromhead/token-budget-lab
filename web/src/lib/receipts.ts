import type { EvidenceReceipt } from '../types';

export function normalizeText(raw: string): string {
  return raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function codePointLength(text: string): number {
  return Array.from(text).length;
}

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function deriveLineRange(
  normalizedText: string,
  start: number,
  end: number,
): [number, number] {
  const cps = Array.from(normalizedText);
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    throw new Error('start and end must be integers');
  }
  if (!(0 <= start && start < end && end <= cps.length)) {
    throw new Error(`Invalid half-open span [${start}, ${end}) for text length ${cps.length}`);
  }
  let lineStart = 1;
  for (let i = 0; i < start; i += 1) {
    if (cps[i] === '\n') lineStart += 1;
  }
  let lineEnd = lineStart;
  for (let i = start; i < end - 1; i += 1) {
    if (cps[i] === '\n') lineEnd += 1;
  }
  return [lineStart, lineEnd];
}

export function verifyReceiptSync(
  normalizedText: string,
  expectedDigest: string,
  receipt: Omit<EvidenceReceipt, 'line_start' | 'line_end' | 'is_valid_slice' | 'validation_error'>,
): EvidenceReceipt {
  if (receipt.submitted_text_digest !== expectedDigest) {
    return {
      ...receipt,
      line_start: null,
      line_end: null,
      is_valid_slice: false,
      validation_error: 'digest_mismatch',
    };
  }
  const cps = Array.from(normalizedText);
  if (
    !Number.isInteger(receipt.char_start) ||
    !Number.isInteger(receipt.char_end) ||
    !(0 <= receipt.char_start && receipt.char_start < receipt.char_end && receipt.char_end <= cps.length)
  ) {
    return {
      ...receipt,
      line_start: null,
      line_end: null,
      is_valid_slice: false,
      validation_error: 'offsets_out_of_bounds',
    };
  }
  const actualSlice = cps.slice(receipt.char_start, receipt.char_end).join('');
  if (actualSlice !== receipt.quoted_text) {
    return {
      ...receipt,
      line_start: null,
      line_end: null,
      is_valid_slice: false,
      validation_error: 'slice_text_mismatch',
    };
  }
  const [lineStart, lineEnd] = deriveLineRange(
    normalizedText,
    receipt.char_start,
    receipt.char_end,
  );
  return {
    ...receipt,
    line_start: lineStart,
    line_end: lineEnd,
    is_valid_slice: true,
    validation_error: null,
  };
}
