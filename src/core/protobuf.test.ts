import { describe, expect, it } from 'vitest';

import { readFields } from './protobuf';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('protobuf reader', () => {
  it('reads varint and length-delimited fields in order', () => {
    // Field 1 = 150 (the example from the protobuf encoding guide), field 2 = "hi".
    expect(readFields(bytes(0x08, 0x96, 0x01, 0x12, 0x02, 0x68, 0x69))).toEqual([
      { field: 1, value: 150 },
      { field: 2, value: bytes(0x68, 0x69) },
    ]);
  });

  it('skips fixed-width fields', () => {
    const fixed64 = [0x09, 0, 0, 0, 0, 0, 0, 0, 0];
    const fixed32 = [0x15, 0, 0, 0, 0];
    expect(readFields(bytes(...fixed64, ...fixed32, 0x18, 0x07))).toEqual([
      { field: 3, value: 7 },
    ]);
  });

  it('gets past a negative number, which takes ten bytes', () => {
    const minusOne = [0x08, ...Array<number>(9).fill(0xff), 0x01];
    const fields = readFields(bytes(...minusOne, 0x10, 0x02));
    expect(fields[1]).toEqual({ field: 2, value: 2 });
  });

  it('rejects messages that end too early or never end a number', () => {
    expect(() => readFields(bytes(0x08))).toThrow(/ends too early/);
    expect(() => readFields(bytes(0x0a, 0x05, 0x01))).toThrow(/ends too early/);
    expect(() => readFields(bytes(0x09, 0x00))).toThrow(/ends too early/);
    expect(() => readFields(bytes(...Array<number>(12).fill(0xff)))).toThrow(/too long/);
  });

  it('rejects wire types it does not know', () => {
    expect(() => readFields(bytes(0x0b))).toThrow(/wire type 3/);
  });
});
