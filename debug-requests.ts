import { XMLRequestBuilder } from "./src/lib/xml-builder.js";

const builder = new XMLRequestBuilder("test-key");

console.log("=== Situation Request ===");
console.log(builder.buildSituationRequest(undefined, undefined, 5));

console.log("\n=== Traffic Flow Request ===");
console.log(builder.buildTrafficFlowRequest(5));

console.log("\n=== Road Condition Request ===");
console.log(builder.buildRoadConditionRequest(undefined, 5));
