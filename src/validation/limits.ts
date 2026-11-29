export const LIMITS = Object.freeze({
  distinctEvents: 10_000,
  rawEvents: 20_000,
  concepts: 1_000,
  relations: 10_000,
  calendarTransitions: 4_096,
  jsonDepth: 12,
  stringLength: 256,
  aggregateStringLength: 4_000_000,
  identifierLength: 128,
  intervals: 64,
  misses: 1_000,
  weight: 1_000,
});

export function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function identifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= LIMITS.identifierLength &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value)
  );
}

export function label(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= LIMITS.stringLength;
}

// Read only own enumerable data properties. Never evaluate an accessor or copy unknown fields.
export function record(
  value: unknown,
  required: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return null;
  }
  // Reject unexpected enumerable keys before allocating an explicit full own-key list.
  // Engines may still enumerate keys internally; this bounds our inspection, not theirs.
  let count = 0;
  for (const key in value) {
    if (Object.hasOwn(value, key)) {
      count += 1;
      if (count > required.length + optional.length) {
        return null;
      }
      if (!required.includes(key) && !optional.includes(key)) {
        return null;
      }
    }
  }
  if (count < required.length) {
    return null;
  }
  // Full reflection remains necessary to detect hidden and symbol properties.
  const keys = Reflect.ownKeys(value);
  if (keys.length !== count) {
    return null;
  }
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    if (typeof key !== "string" || (!required.includes(key) && !optional.includes(key))) {
      return null;
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
      return null;
    }
    Object.defineProperty(result, key, {
      value: descriptor.value,
      enumerable: true,
    });
  }
  if (!required.every((key) => Object.hasOwn(result, key))) {
    return null;
  }
  return result;
}

// Length is inspected before traversing entries; sparse, exotic or extended arrays are invalid.
export function arrayLength(value: unknown): number | null {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
    return null;
  }
  const length: unknown = Object.getOwnPropertyDescriptor(value, "length")?.value;
  return integer(length, 0, 4_294_967_295) ? length : null;
}

export function array(value: unknown, max: number): unknown[] | null {
  const length = arrayLength(value);
  if (length === null || length > max || !Array.isArray(value)) {
    return null;
  }
  let count = 0;
  for (const key in value) {
    if (Object.hasOwn(value, key)) {
      if (key.length > 10) {
        return null;
      }
      const index = Number(key);
      if (!integer(index, 0, length - 1) || String(index) !== key) {
        return null;
      }
      count += 1;
    }
  }
  if (count !== length || Reflect.ownKeys(value).length !== length + 1) {
    return null;
  }
  const result: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
      return null;
    }
    result.push(descriptor.value);
  }
  return result;
}
