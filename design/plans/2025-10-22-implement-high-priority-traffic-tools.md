---
date: 2025-10-22
topic: "Implement High-Priority Traffic Tools (Situation, TrafficFlow, RoadCondition)"
status: draft
type: implementation_plan
jj_commit: e590c175
---

# Implement High-Priority Traffic Tools

**Date**: 2025-10-22
**Status**: Draft
**JJ Commit**: e590c175 (current work revision)

## Overview

This plan adds three high-priority tools to complete the road/traffic coverage of the Trafikverket MCP server. These tools provide critical information about traffic incidents, congestion, and road conditions that complement the existing weather data.

**Why This Matters:**
- Situation tool answers "Are there accidents?" - essential for route planning
- TrafficFlow tool answers "Is it congested?" - enables congestion avoidance
- RoadCondition tool answers "What's the road condition?" - complements weather data
- Together they provide comprehensive real-time Swedish road information

## Current State Analysis

### Existing Implementation Pattern

The codebase has established a clear, repeatable pattern for adding new API tools (verified in current commit e590c175):

1. **Type definitions** (`src/types/trafikverket.ts`):
   - API response interfaces (e.g., `Camera`, `WeatherMeasurepoint`)
   - Simplified info interfaces for MCP responses (e.g., `CameraInfo`)

2. **XML builder** (`src/lib/xml-builder.ts`):
   - Methods to construct XML requests
   - Field selection and filtering logic
   - Examples: `buildCameraRequest()` at line 206, `buildWeatherMeasurepointRequest()` at line 118

3. **XML parser** (`src/lib/xml-parser.ts`):
   - Parse XML responses: `parseCameras()`, `parseWeatherMeasurepoints()`
   - Transform API objects to info objects: `transformToCameraInfo()`, `transformToWeatherStationInfo()`

4. **Client** (`src/lib/trafikverket-client.ts`):
   - Public async methods combining builder + parser
   - Example: `getCameras()` at line 197

5. **Server** (`src/server.ts`):
   - Zod validation schemas
   - Tool definitions in TOOLS array
   - Case handlers in tool invocation switch statement

6. **Tests**:
   - Unit tests in `src/lib/*.test.ts`
   - Existing test patterns in xml-builder.test.ts, xml-parser.test.ts, server.test.ts

### Key Discoveries

1. **TrafikverketResponse type** supports new object types via generic:
   ```typescript
   // Line 190-209 in src/types/trafikverket.ts
   export interface TrafikverketResponse<T> {
     RESPONSE: {
       RESULT: Array<{
         Camera?: T extends "Camera" ? Camera[] : never;
         WeatherMeasurepoint?: T extends "WeatherMeasurepoint" ? WeatherMeasurepoint[] : never;
         // Pattern: Add new union types here
       }>
     }
   }
   ```

2. **FilterOperation enum** is comprehensive for Trafikverket API (line 6-18 in xml-builder.ts):
   - EQUAL, NOT_EQUAL, LIKE, NOT_LIKE, EXISTS, WITHIN, NOTIN, GT, GTE, LT, LTE

3. **AndFilter and OrFilter** handle complex filter logic (line 48-64 in xml-builder.ts)

4. **Test patterns established** in all test files with @vitest describe/it structure

## Desired End State

### What Success Looks Like

After this plan is complete:

1. **Situation Tool** (`get_traffic_situations`)
   - Returns active traffic incidents with severity
   - Filters by road number and/or county
   - Shows location, times, incident type

2. **TrafficFlow Tool** (`get_traffic_flow`)
   - Returns current traffic speeds and vehicle counts
   - Filters by location
   - Shows measurement time and vehicle types

3. **RoadCondition Tool** (`get_road_conditions`)
   - Returns road surface condition status
   - Filters by road number
   - Shows ice/snow/water presence and depth

### Success Verification

1. **All tools compile**: `npm run build` passes
2. **All tests pass**: `npm test` shows 100% passing
3. **No regressions**: Existing weather/camera tools still work
4. **Real API integration**: Tools work against actual Trafikverket API
5. **Documentation**: Tool descriptions are clear and accurate

## What We're NOT Doing

- **NOT** implementing train/ferry tools (out of scope, different domain)
- **NOT** creating UI/frontend (MCP server only)
- **NOT** implementing geographic radius filtering (v2 enhancement)
- **NOT** caching responses (stateless MCP server design)
- **NOT** implementing historical data queries (current data focus)

## Implementation Approach

### Phasing Strategy

We implement in priority order to deliver value incrementally:

1. **Phase 1: Situation tool** (highest user value for route planning)
2. **Phase 2: TrafficFlow tool** (complements situation data)
3. **Phase 3: RoadCondition tool** (complements weather data)

Each phase follows the same pattern, so later phases are faster.

### Technical Approach

- Follow existing code patterns exactly for consistency
- Implement types → builder → parser → client → server → tests
- Test against real API after each tool
- Keep changes focused and reviewable

---

## Phase 1: Traffic Situations Tool (`Situation`)

### Overview

Add tool to query traffic incidents, accidents, and road closures. This is the highest value tool as it directly answers "Are there problems on this road?"

### Changes Required

#### 1. Update TrafikverketResponse Type
**File**: `src/types/trafikverket.ts`

Add `Situation` interface and update response union:

```typescript
// Add after Camera interface (around line 168)

// ============================================================================
// Traffic Situation (incidents, accidents, closures)
// ============================================================================

export interface Situation {
  Id?: string;
  Deleted?: boolean;
  Deviation?: Deviation[];
  Geometry?: Geometry;
  RoadNumber?: string;
  ModifiedTime?: string; // ISO datetime
}

export interface Deviation {
  Id?: string;
  Header?: string;
  Message?: string;
  MessageCode?: string;
  MessageType?: string;
  StartTime?: string; // ISO datetime
  EndTime?: string; // ISO datetime
  Severity?: number; // 1-5, where 5 is most severe
  LocationDescriptor?: string;
  IconId?: string;
}

export interface SituationInfo {
  id: string;
  header: string;
  message?: string;
  type: string;
  severity?: number;
  roadNumber?: string;
  location?: string;
  startTime?: string;
  endTime?: string;
  coordinates?: string;
}
```

Update TrafikverketResponse at line 195 to add:
```typescript
Situation?: T extends "Situation" ? Situation[] : never;
```

#### 2. Add XML Builder Method
**File**: `src/lib/xml-builder.ts`

Add after `buildCameraRequest()` (around line 238):

```typescript
/**
 * Build request for Traffic Situations (incidents, closures, accidents)
 */
buildSituationRequest(
  roadNumber?: string,
  county?: number,
  limit = 50
): string {
  const fields = [
    "Id",
    "Deleted",
    "Deviation.Id",
    "Deviation.Header",
    "Deviation.Message",
    "Deviation.MessageCode",
    "Deviation.MessageType",
    "Deviation.StartTime",
    "Deviation.EndTime",
    "Deviation.Severity",
    "Deviation.LocationDescriptor",
    "Deviation.IconId",
    "Geometry.WGS84",
    "RoadNumber",
    "ModifiedTime",
  ];

  const filters: Filter[] = [];

  // Only get active situations (not deleted)
  filters.push(new FieldFilter(FilterOperation.EQUAL, "Deleted", false));

  if (roadNumber) {
    filters.push(new FieldFilter(FilterOperation.EQUAL, "RoadNumber", roadNumber));
  }

  if (county !== undefined) {
    filters.push(new FieldFilter(FilterOperation.EQUAL, "CountyNo", county));
  }

  return this.buildRequest({
    objectType: "Situation",
    schemaVersion: "1.5",
    fields,
    filters,
    limit,
  });
}
```

#### 3. Add XML Parser Methods
**File**: `src/lib/xml-parser.ts`

Import Situation types:
```typescript
// Update line 11 imports
import type {
  ...
  Situation,
  SituationInfo,
} from "../types/trafikverket.js";
```

Add parser methods after `parseCameras()` (around line 139):

```typescript
/**
 * Parse Situation response
 */
parseSituations(xmlResponse: string): Situation[] {
  const response = this.parse<"Situation">(xmlResponse);
  const result = response.RESPONSE?.RESULT;

  if (!result || typeof result !== "object") {
    return [];
  }

  if ("Situation" in result) {
    const situations = result.Situation;
    return Array.isArray(situations) ? situations : situations ? [situations] : [];
  }

  return [];
}

/**
 * Transform Situation to simplified SituationInfo
 */
transformToSituationInfo(situation: Situation): SituationInfo[] {
  const deviations = situation.Deviation || [];

  // Each deviation becomes a separate SituationInfo
  return deviations.map((dev) => ({
    id: situation.Id || "",
    header: dev.Header || "No information",
    message: dev.Message,
    type: dev.MessageType || "Annat",
    severity: dev.Severity,
    roadNumber: situation.RoadNumber,
    location: dev.LocationDescriptor,
    startTime: dev.StartTime,
    endTime: dev.EndTime,
    coordinates: situation.Geometry?.WGS84,
  }));
}
```

#### 4. Add Client Method
**File**: `src/lib/trafikverket-client.ts`

Add after `getCameras()` (around line 203):

```typescript
/**
 * Get traffic situations (accidents, closures, disturbances)
 */
async getTrafficSituations(
  roadNumber?: string,
  county?: number,
  limit = 50
): Promise<SituationInfo[]> {
  const xmlRequest = this.xmlBuilder.buildSituationRequest(roadNumber, county, limit);
  const xmlResponse = await this.makeRequest(xmlRequest);
  const situations = this.xmlParser.parseSituations(xmlResponse);

  // Flatten all deviations from all situations
  return situations.flatMap((s) =>
    this.xmlParser.transformToSituationInfo(s)
  );
}
```

#### 5. Add MCP Tool Definition
**File**: `src/server.ts`

Add validation schema after line 61:

```typescript
const GetTrafficSituationsSchema = z.object({
  roadNumber: z
    .string()
    .optional()
    .describe("Road number to filter (e.g., 'E4', '45')"),
  county: z
    .number()
    .int()
    .min(0)
    .max(25)
    .optional()
    .describe("County number (1-25) to filter"),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .default(50)
    .describe("Maximum number of situations to return (default: 50)"),
});
```

Add tool definition to TOOLS array (around line 126, after get_cameras):

```typescript
{
  name: "get_traffic_situations",
  description:
    "Get current traffic situations including accidents, roadwork, closures, and incidents in Sweden. " +
    "Returns active traffic disturbances with severity levels, locations, and time information. " +
    "Can be filtered by road number or county.",
  inputSchema: {
    type: "object",
    properties: {
      roadNumber: {
        type: "string",
        description: "Optional road number (e.g., 'E4', '45', 'E20')",
      },
      county: {
        type: "number",
        description: "Optional county number (1=Stockholm, 14=Västra Götaland, etc.)",
      },
      limit: {
        type: "number",
        description: "Maximum number of situations to return (default: 50)",
        minimum: 1,
      },
    },
  },
},
```

Add case handler in switch statement (around line 290, after get_cameras):

```typescript
case "get_traffic_situations": {
  const { roadNumber, county, limit } = GetTrafficSituationsSchema.parse(args);
  const situations = await client.getTrafficSituations(roadNumber, county, limit);

  if (situations.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: "No active traffic situations found",
        },
      ],
    };
  }

  const lines = [`Found ${situations.length} traffic situation(s):`, ""];

  for (const s of situations) {
    const severity = s.severity ? `[Severity ${s.severity}/5]` : "";
    lines.push(`${severity} ${s.header}`);
    if (s.roadNumber) lines.push(`  Road: ${s.roadNumber}`);
    if (s.location) lines.push(`  Location: ${s.location}`);
    if (s.message) lines.push(`  ${s.message}`);
    if (s.startTime) lines.push(`  Start: ${s.startTime}`);
    if (s.endTime) lines.push(`  End: ${s.endTime}`);
    lines.push("");
  }

  return {
    content: [{ type: "text", text: lines.join("\n") }],
  };
}
```

#### 6. Add Tests
**File**: `src/lib/xml-builder.test.ts`

Add test cases for `buildSituationRequest()` following the pattern of existing camera tests.

**File**: `src/lib/xml-parser.test.ts`

Add test cases for `parseSituations()` and `transformToSituationInfo()`.

**File**: `src/server.test.ts`

Add test case verifying tool is registered and can be called.

### Success Criteria

#### Automated Verification
- [x] Build succeeds: `npm run build`
- [x] All tests pass: `npm test` (138 tests passing)
- [x] Type checking passes
- [x] No new ESLint warnings

#### Manual Verification
- [ ] `get_traffic_situations()` returns valid incidents from real API
- [ ] `get_traffic_situations(roadNumber="E4")` filters correctly
- [ ] `get_traffic_situations(county=1)` filters correctly
- [ ] Severity levels display correctly (1-5 scale)
- [ ] Empty result handled gracefully

---

## Phase 2: Traffic Flow Tool (`TrafficFlow`)

### Overview

Add tool to query real-time traffic speeds and vehicle counts. This complements situation data to show congestion levels.

### Changes Required

#### 1-6. Same Pattern as Phase 1 ✅ COMPLETE

1. ✅ Add `TrafficFlow` and `TrafficFlowInfo` types in `src/types/trafikverket.ts`
2. ✅ Add `buildTrafficFlowRequest()` in `src/lib/xml-builder.ts`
3. ✅ Add `parseTrafficFlows()` and `transformToTrafficFlowInfo()` in `src/lib/xml-parser.ts`
4. ✅ Add `getTrafficFlow()` client method in `src/lib/trafikverket-client.ts`
5. ✅ Add tool definition, validation schema, and handler in `src/server.ts`
6. ✅ Add tests in test files

### Key Differences from Situation

- Different API fields: SiteId, MeasurementTime, VehicleFlowRate, AverageVehicleSpeed
- Simpler structure: no nested Deviation objects
- Focus on numeric data: speeds in km/h, vehicle counts per hour

### Success Criteria

#### Automated Verification
- [x] Build succeeds: `npm run build`
- [x] All tests pass (138 tests)
- [x] No type checking issues

#### Manual Verification
- [ ] `get_traffic_flow()` returns valid speed data from real API
- [ ] Speeds are in expected range (0-120+ km/h)
- [ ] Vehicle counts are reasonable numbers
- [ ] Measurement time reflects current data

---

## Phase 3: Road Condition Tool (`RoadCondition`)

### Overview

Add tool to query road surface conditions (ice, snow, water) by road segment. This complements weather station data with location-specific road status.

### Changes Required

#### 1-6. Same Pattern as Phase 1 and 2 ✅ COMPLETE

1. ✅ Add `RoadCondition` and `RoadConditionInfo` types
2. ✅ Add `buildRoadConditionRequest()` in xml-builder
3. ✅ Add `parseRoadConditions()` and `transformToRoadConditionInfo()` in xml-parser
4. ✅ Add `getRoadConditions()` client method
5. ✅ Add tool definition, schema, and handler in server
6. ✅ Add tests

### Key Differences

- Fields include: LocationText, Surface conditions, Temp, Wind, Weather
- Location-specific data (StartContinuousLength, EndContinuousLength for road segments)
- Boolean fields for ice/snow/water presence

### Success Criteria

#### Automated Verification
- [x] Build succeeds: `npm run build`
- [x] All tests pass (138 tests)
- [x] Type checking passes

#### Manual Verification
- [ ] `get_road_conditions()` returns valid condition data
- [ ] Ice/snow/water status displays correctly
- [ ] Location information is clear
- [ ] Depth measurements (if present) are reasonable

---

## Overall Testing Strategy

### Unit Tests for Each Tool

For each new tool, add tests covering:

1. **XML Builder Tests**
   - Request format with filters
   - Request format without filters
   - Custom limit parameter
   - Multiple filter combinations

2. **XML Parser Tests**
   - Parse valid response
   - Parse empty response
   - Transform data correctly
   - Handle missing optional fields

3. **Server Tests**
   - Tool is registered in TOOLS array
   - Tool description exists
   - Tool can be called with valid arguments

### Integration Tests

After implementation, manually test:

```bash
# Situation
curl -X POST http://localhost:3000 -d '{"method": "get_traffic_situations", "params": {"roadNumber": "E4"}}'
curl -X POST http://localhost:3000 -d '{"method": "get_traffic_situations", "params": {"county": 1}}'

# TrafficFlow
curl -X POST http://localhost:3000 -d '{"method": "get_traffic_flow", "params": {}}'

# RoadCondition
curl -X POST http://localhost:3000 -d '{"method": "get_road_conditions", "params": {"roadNumber": "45"}}'
```

### Real API Verification

Test each tool works with actual Trafikverket API data.

---

## Performance Considerations

- **Default limits**: Situation (50), TrafficFlow (50), RoadCondition (50)
- **Request size**: Similar to existing weather requests, no optimization needed
- **Response time**: API calls typically complete in <2 seconds
- **No caching**: MCP stateless design, each call is fresh

---

## Risk Assessment

### Technical Risks

1. **API Schema Changes**: Fields might differ from expected
   - **Mitigation**: Test against real API immediately after implementation
   - **Fallback**: Make field parsing defensive with optional chaining

2. **Filter Format**: Trafikverket might use different filter syntax than expected
   - **Mitigation**: Use same FilterOperation pattern as existing tools
   - **Fallback**: Test with real API calls early

3. **Response Structure**: XML structure might vary from expectations
   - **Mitigation**: Follow same parsing pattern as Camera/Weather tools
   - **Fallback**: Use defensive parsing with proper null checks

### Implementation Risks

1. **Complexity**: Three tools is a lot at once
   - **Mitigation**: Implement Phase 1 completely before starting Phase 2
   - **Fallback**: Can split across multiple days if needed

2. **Test Coverage**: Need comprehensive test coverage
   - **Mitigation**: Follow existing test patterns exactly
   - **Fallback**: Manual testing against real API

### Mitigation Strategy

- Test Phase 1 completely against real API before starting Phase 2
- Use existing code patterns to minimize deviation
- Keep changes focused and reviewable
- Run full test suite after each phase

---

## References

- Original research: `./design/research/2025-10-22-available-api-object-types.md`
- Planning document: `./design/implementation-plan-high-priority-tools.md`
- Weather tool example: `src/lib/trafikverket-client.ts` lines 80-91
- Camera tool example: `src/lib/trafikverket-client.ts` lines 197-203
- Similar test patterns: `src/lib/xml-builder.test.ts`, `src/lib/xml-parser.test.ts`

---

## Timeline Estimate

**Phase 1 (Situation)**: 2 hours
- 30 min: Types + Builder + Parser
- 30 min: Client + Server integration
- 30 min: Tests
- 30 min: Real API testing and fixes

**Phase 2 (TrafficFlow)**: 1.5 hours (faster, same pattern)
- 20 min: Types + Builder + Parser
- 20 min: Client + Server
- 20 min: Tests
- 30 min: Real API testing

**Phase 3 (RoadCondition)**: 1.5 hours
- Same pace as Phase 2

**Total**: 5 hours estimated
