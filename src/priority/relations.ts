import type { ConceptRelation } from "../contracts/priority";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";

function add(index: Map<string, Set<string>>, from: string, to: string): boolean {
  const existing = index.get(from);
  if (!existing) {
    index.set(from, new Set([to]));
    return true;
  }
  if (existing.has(to)) {
    return false;
  }
  existing.add(to);
  return true;
}

// Sets normalize duplicate edges, including reversed confusable pairs, and count each
// due neighbor once even when two relation kinds connect the same concepts.
export function relatedDueCounts(
  concepts: ReadonlySet<string>,
  due: ReadonlySet<string>,
  relations: readonly ConceptRelation[],
): Result<ReadonlyMap<string, number>> {
  const outgoing = new Map<string, Set<string>>();
  const indegree = new Map<string, number>();
  const neighbors = new Map<string, Set<string>>();
  for (const { kind, fromConceptId: from, toConceptId: to } of relations) {
    if (kind === "prerequisite" && add(outgoing, from, to)) {
      indegree.set(to, (indegree.get(to) ?? 0) + 1);
    }
    if (due.has(from) && due.has(to)) {
      add(neighbors, from, to);
      if (kind === "confusable") {
        add(neighbors, to, from);
      }
    }
  }
  // Kahn's algorithm checks the entire prerequisite graph, including non-due concepts.
  const queue = [...concepts].filter((id) => !indegree.has(id));
  let visited = 0;
  for (const id of queue) {
    visited += 1;
    for (const dependent of outgoing.get(id) ?? []) {
      const remaining = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, remaining);
      if (remaining === 0) {
        queue.push(dependent);
      }
    }
  }
  if (visited !== concepts.size) {
    return failure("INVALID_RELATION", "relations");
  }
  const counts = new Map<string, number>();
  for (const [id, related] of neighbors) {
    counts.set(id, Math.min(1000, related.size));
  }
  return success(counts);
}
