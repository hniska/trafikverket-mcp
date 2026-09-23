import { describe, it, expect } from "vitest";
import { TOOLS } from "./server.js";

// Collect boolean exclusiveMinimum/exclusiveMaximum (draft-4/OpenAPI 3.0 style),
// which the Anthropic API rejects, causing clients to drop the tool.
function findBooleanExclusiveBounds(schema: unknown, path = ""): string[] {
  if (!schema || typeof schema !== "object") return [];
  const found: string[] = [];
  for (const [key, value] of Object.entries(schema)) {
    if ((key === "exclusiveMinimum" || key === "exclusiveMaximum") && typeof value === "boolean") {
      found.push(`${path}/${key}`);
    }
    found.push(...findBooleanExclusiveBounds(value, `${path}/${key}`));
  }
  return found;
}

describe("tool input schemas", () => {
  it.each(TOOLS.map((t) => [t.name, t] as const))(
    "%s should not use boolean exclusive bounds",
    (_name, tool) => {
      expect(findBooleanExclusiveBounds(tool.inputSchema)).toEqual([]);
    },
  );
});
