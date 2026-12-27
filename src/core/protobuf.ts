/**
 * Minimal reader for the protobuf wire format: just enough to walk the fields of a small
 * message without a schema compiler. See https://protobuf.dev/programming-guides/encoding/
 */
export interface ProtoField {
  field: number;
  /** A number for varints; the raw bytes for strings, bytes and nested messages. */
  value: number | Uint8Array;
}

const WIRE = { varint: 0, fixed64: 1, bytes: 2, fixed32: 5 } as const;
const MAX_VARINT_BYTES = 10;

/**
 * Lists the fields of a message in the order they were written. Fixed-width fields are
 * skipped, and varints above 2^53 (such as negative numbers) lose precision.
 */
export function readFields(message: Uint8Array): ProtoField[] {
  let offset = 0;

  const take = (length: number): Uint8Array => {
    if (offset + length > message.length) throw new Error('Message ends too early');
    offset += length;
    return message.subarray(offset - length, offset);
  };

  const readVarint = (): number => {
    let value = 0;
    // Seven bits per byte, lowest first. Multiplying avoids the 32-bit limit of `<<`.
    for (let i = 0; i < MAX_VARINT_BYTES; i++) {
      const [byte] = take(1);
      value += (byte & 0x7f) * 2 ** (7 * i);
      if (byte < 0x80) return value;
    }
    throw new Error('Number is too long');
  };

  const fields: ProtoField[] = [];
  while (offset < message.length) {
    const tag = readVarint();
    const field = Math.floor(tag / 8);
    const wireType = tag % 8;
    switch (wireType) {
      case WIRE.varint:
        fields.push({ field, value: readVarint() });
        break;
      case WIRE.bytes:
        fields.push({ field, value: take(readVarint()) });
        break;
      case WIRE.fixed64:
        take(8);
        break;
      case WIRE.fixed32:
        take(4);
        break;
      default:
        throw new Error(`Unsupported wire type ${wireType}`);
    }
  }
  return fields;
}
