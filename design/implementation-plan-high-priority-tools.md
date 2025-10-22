---
date: 2025-10-22
topic: "Implementation Plan for High Priority Traffic Tools"
status: planning
---

# Implementation Plan: High Priority Traffic Tools

## Overview

This document outlines the implementation plan for three high-priority tools to complete the road/traffic coverage of the Trafikverket MCP server.

**Priority Order:**
1. `Situation` - Traffic incidents and road closures (HIGHEST)
2. `TrafficFlow` - Real-time traffic congestion data
3. `RoadCondition` - Road condition status by segment

## Tool 1: Traffic Situations (`Situation`)

### Priority: ⭐⭐⭐ HIGHEST

### Use Cases
- "Are there any accidents on E4?"
- "Is the road to Kiruna closed?"
- "What traffic incidents are happening near Stockholm?"
- "Any road closures on Route 45?"

### API Object Type
- **Object:** `Situation`
- **Schema Version:** Check Trafikverket docs (likely v1.2 or v1.5)
- **Description:** Traffic incidents, accidents, road closures, disturbances, roadwork

### Data Fields to Query

Based on typical situation data, we should request:
```
Id
Deviation.Id
Deviation.Header
Deviation.Message
Deviation.MessageCode
Deviation.MessageType
Deviation.StartTime
Deviation.EndTime
Deviation.Severity
Deviation.LocationDescriptor
Deviation.IconId
Geometry.WGS84
RoadNumber
ModifiedTime
Deleted
```

### Implementation Steps

1. **Get Schema** (~10 min)
   - Fetch `Situation` schema from Trafikverket API documentation
   - Save to `design/schemas/response_Situation_vX.X.xsd`

2. **Add TypeScript Types** (~20 min)
   ```typescript
   // src/types/trafikverket.ts

   export interface Situation {
     Id?: string;
     Deleted?: boolean;
     Deviation?: Deviation[];
     Geometry?: Geometry;
     RoadNumber?: string;
     ModifiedTime?: string;
   }

   export interface Deviation {
     Id?: string;
     Header?: string;
     Message?: string;
     MessageCode?: string;
     MessageType?: DeviationMessageType;
     StartTime?: string;
     EndTime?: string;
     Severity?: number; // 1-5, where 5 is most severe
     LocationDescriptor?: string;
     IconId?: string;
   }

   export type DeviationMessageType =
     | "Olycka" // Accident
     | "Vägarbete" // Roadwork
     | "Hinder" // Obstacle
     | "Vädervarning" // Weather warning
     | "Annat"; // Other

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

3. **Add XML Builder Method** (~15 min)
   ```typescript
   // src/lib/xml-builder.ts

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
       schemaVersion: "1.5", // Update based on actual schema
       fields,
       filters,
       limit,
     });
   }
   ```

4. **Add XML Parser Method** (~20 min)
   ```typescript
   // src/lib/xml-parser.ts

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

   transformToSituationInfo(situation: Situation): SituationInfo[] {
     const deviations = situation.Deviation || [];

     // Each deviation becomes a separate SituationInfo
     return deviations.map(dev => ({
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

5. **Add Client Method** (~10 min)
   ```typescript
   // src/lib/trafikverket-client.ts

   async getTrafficSituations(
     roadNumber?: string,
     county?: number,
     limit = 50
   ): Promise<SituationInfo[]> {
     const xmlRequest = this.xmlBuilder.buildSituationRequest(
       roadNumber,
       county,
       limit
     );
     const xmlResponse = await this.makeRequest(xmlRequest);
     const situations = this.xmlParser.parseSituations(xmlResponse);

     // Flatten all deviations from all situations
     return situations.flatMap(s =>
       this.xmlParser.transformToSituationInfo(s)
     );
   }
   ```

6. **Add MCP Tool** (~20 min)
   ```typescript
   // src/server.ts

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

   // Add to TOOLS array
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
   }

   // Add case handler
   case "get_traffic_situations": {
     const { roadNumber, county, limit } = GetTrafficSituationsSchema.parse(args);
     const situations = await client.getTrafficSituations(roadNumber, county, limit);

     if (situations.length === 0) {
       return {
         content: [{
           type: "text",
           text: "No active traffic situations found",
         }],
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

7. **Add Tests** (~20 min)
   - Unit tests for XML builder
   - Unit tests for XML parser
   - Unit tests for transformer
   - Integration test with real API

**Estimated Time:** 2 hours

---

## Tool 2: Traffic Flow (`TrafficFlow`)

### Priority: ⭐⭐⭐ HIGH

### Use Cases
- "Is E4 through Göteborg congested?"
- "What's the traffic speed on Route 40 right now?"
- "How many cars are passing through Malmö?"
- "Show me traffic density on E20"

### API Object Type
- **Object:** `TrafficFlow`
- **Schema Version:** Check Trafikverket docs (likely v1.4)
- **Description:** Real-time vehicle counts and average speeds at measurement points

### Data Fields to Query

```
Id
SiteId
MeasurementSide
MeasurementTime
VehicleFlowRate
AverageVehicleSpeed
VehicleType
SpecificLane
Deleted
ModifiedTime
```

### Implementation Steps

Follow the same pattern as Situation:

1. **Get Schema** (~10 min)
2. **Add TypeScript Types** (~25 min)
   ```typescript
   export interface TrafficFlow {
     Id?: string;
     SiteId?: number;
     MeasurementSide?: string;
     MeasurementTime?: string;
     VehicleFlowRate?: number; // vehicles per hour
     AverageVehicleSpeed?: number; // km/h
     VehicleType?: string;
     SpecificLane?: number;
     Deleted?: boolean;
     ModifiedTime?: string;
   }

   export interface TrafficFlowInfo {
     siteId: number;
     measurementTime: string;
     vehicleFlowRate?: number;
     averageSpeed?: number;
     vehicleType?: string;
     lane?: number;
   }
   ```

3. **Add XML Builder Method** (~15 min)
4. **Add XML Parser Method** (~20 min)
5. **Add Client Method** (~10 min)
6. **Add MCP Tool** (~25 min)
7. **Add Tests** (~20 min)

**Estimated Time:** 2.5 hours

---

## Tool 3: Road Conditions (`RoadCondition`)

### Priority: ⭐⭐ MEDIUM-HIGH

### Use Cases
- "What's the road condition on Route 45?"
- "Any ice on E4 between Stockholm and Uppsala?"
- "Show road conditions near Kiruna"

### API Object Type
- **Object:** `RoadCondition`
- **Schema Version:** Check Trafikverket docs
- **Description:** Current road condition status (ice, snow, water) by road segment

### Data Fields to Query

```
Id
LocationText
RoadNumber
StartContinuousLength
EndContinuousLength
Temp
Surface
Wind
Weather
Deleted
ModifiedTime
```

### Implementation Steps

Follow the same pattern as above.

**Estimated Time:** 2.5 hours

---

## Implementation Order & Timeline

### Recommended Order
1. **Situation** (Day 1, ~2 hours) - Highest user value
2. **TrafficFlow** (Day 1-2, ~2.5 hours) - Complements situation data
3. **RoadCondition** (Day 2, ~2.5 hours) - Complements weather data

### Total Estimated Time
**7 hours** total for all three tools

### Day 1 (4-5 hours)
- Morning: Implement `Situation` tool
- Afternoon: Start `TrafficFlow` tool

### Day 2 (3 hours)
- Morning: Complete `TrafficFlow` tool
- Afternoon: Implement `RoadCondition` tool

---

## Testing Strategy

### Unit Tests
Each tool needs:
- XML builder tests (request format)
- XML parser tests (response parsing)
- Transformer tests (data mapping)

### Integration Tests
- Real API calls to verify:
  - Request format accepted by API
  - Response parsing works with real data
  - Data transformations produce correct output

### Manual Testing
Test with real queries:
```bash
# Situation
get_traffic_situations(roadNumber="E4")
get_traffic_situations(county=1)  # Stockholm

# TrafficFlow
get_traffic_flow(roadNumber="E4")
get_traffic_flow(county=14)  # Västra Götaland

# RoadCondition
get_road_conditions(roadNumber="45")
get_road_conditions(roadNumber="E4")
```

---

## Risk Assessment

### Low Risk
- All three APIs use same pattern as existing tools
- Well-documented API endpoints
- Similar data structures to what we've already implemented

### Medium Risk
- Schema versions may have changed
- Field names might differ from expectations
- Some APIs might have rate limits

### Mitigation
1. Verify schema versions from Trafikverket docs first
2. Test with small result sets initially
3. Add proper error handling for missing fields
4. Document any API quirks discovered

---

## Success Criteria

### Situation Tool
- ✅ Returns active traffic incidents
- ✅ Filters by road number work
- ✅ Severity levels displayed correctly
- ✅ Location information included

### TrafficFlow Tool
- ✅ Returns current traffic speeds
- ✅ Vehicle counts are accurate
- ✅ Time information is recent

### RoadCondition Tool
- ✅ Returns road surface conditions
- ✅ Ice/snow/water status clear
- ✅ Location mapping works

---

## Future Enhancements

After implementing these three tools:

1. **Geographic filtering** - Filter by lat/lon radius
2. **Severity filtering** - Only show high-severity incidents
3. **Time-based queries** - Historical traffic patterns
4. **Aggregation** - Summary statistics by region
5. **Alerts** - MCP resources for active monitoring

---

## Documentation Updates Needed

After implementation:
1. Update README.md with new tool examples
2. Add API examples to design/research/
3. Update available-api-object-types.md
4. Create user guide for traffic tools
