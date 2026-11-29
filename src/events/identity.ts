import type { ReviewEvent } from "../contracts/events";
import type { Policy } from "../contracts/policies";

type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

// Internal encoder for bounded, already validated JSON. No user objects or accessors reach it.
// Explicit key encoding also avoids JSON.stringify's special enumeration order for integer keys.
export function canonicalJson(value: JsonValue): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item: JsonValue) => canonicalJson(item)).join(",")}]`;
  }
  const object = value as { readonly [key: string]: JsonValue };
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key] as JsonValue)}`)
    .join(",")}}`;
}

export function policyIdentity(policy: Policy): string {
  return canonicalJson(policy);
}

export function eventIdentity(event: ReviewEvent): string {
  return canonicalJson(event);
}
