---
date: 2025-10-22
topic: "Available Trafikverket API Object Types and Current Tool Coverage"
status: research-complete
---

# Available Trafikverket API Object Types

**Date**: 2025-10-22
**Research Topic**: What data is available from Trafikverket API and what tools do we currently have?

## Research Question

Are our current MCP tools arbitrary, or are we missing important data types that should be exposed? What other object types are available from the Trafikverket API?

## Summary

The Trafikverket API provides **40+ object types** covering weather, traffic, trains, ferries, and road infrastructure. Our current implementation covers **3 object types** focused on weather and road cameras. We are missing several highly relevant object types for road conditions, traffic situations, and real-time traffic flow.

## Current Tool Coverage

### ✅ Implemented Tools (4 tools)

| Tool Name | Object Type | Schema Version | Description |
|-----------|-------------|----------------|-------------|
| `get_weather_station` | `WeatherMeasurepoint` | v2.1 | Get current weather for ONE station by exact name |
| `list_weather_stations` | `WeatherMeasurepoint` | v2.1 | List/search all 854 weather stations with client-side filtering |
| `get_cameras` | `TrafficSafetyCamera` | v1 | Get traffic safety camera information and locations |
| `get_weather_observations` | `WeatherObservation` | v2.1 | Get historical weather observations for a measurement point |

**Implementation Status:**
- Client-side caching for 854 weather stations (1-hour TTL)
- Flexible wildcard search with `%` patterns
- Full integration tests passing (10/10)

## Available Object Types from Trafikverket API

### Road & Weather (Partial Coverage)

| Object Type | Status | Priority | Description |
|-------------|--------|----------|-------------|
| `WeatherMeasurepoint` | ✅ Implemented | - | Current weather at road stations |
| `WeatherObservation` | ✅ Implemented | - | Historical weather observations |
| `TrafficSafetyCamera` | ✅ Implemented | - | Camera locations and bearings |
| `Weather` | ❌ Missing | Medium | Alternative weather data endpoint |
| `RoadCondition` | ❌ Missing | **HIGH** | Current road condition status (ice, snow, water) |
| `RoadConditionOverview` | ❌ Missing | **HIGH** | Regional overview of road conditions |
| `Icon` | ❌ Missing | Low | Icon resources for visualization |
| `Situation` | ❌ Missing | **HIGH** | Traffic situations, disturbances, accidents, road closures |

**Analysis:**
- `RoadCondition` and `Situation` are **critical missing pieces** for a road weather/traffic MCP
- These complement our weather data with actionable road status
- High priority for implementation

### Traffic Flow & Travel Time (Not Covered)

| Object Type | Status | Priority | Description |
|-------------|--------|----------|-------------|
| `TrafficFlow` | ❌ Missing | **HIGH** | Real-time vehicle counts and speeds at measurement points |
| `TravelTimeRoute` | ❌ Missing | Medium | Current and historical travel times on specific routes |

**Analysis:**
- `TrafficFlow` provides real-time traffic density data
- Very useful for route planning and congestion awareness
- Common use case: "Is E4 congested right now?"

### Train & Railway (Not Covered)

| Object Type | Status | Priority | Description |
|-------------|--------|----------|-------------|
| `TrainAnnouncement` | ❌ Missing | Medium | Train timetables and schedules |
| `TrainMessage` | ❌ Missing | Medium | Traffic announcements for trains (delays, cancellations) |
| `TrainStation` | ❌ Missing | Low | Available train stations |
| `RailCrossing` | ❌ Missing | Low | Railway crossing data |
| `ReasonCode` | ❌ Missing | Low | Reason codes for train delays |

**Analysis:**
- Train data is a separate domain from road weather
- Would expand MCP to be "transportation" focused, not just "road weather"
- Could be valuable but requires scope decision

### Ferry (Not Covered)

| Object Type | Status | Priority | Description |
|-------------|--------|----------|-------------|
| `FerryAnnouncement` | ❌ Missing | Low | Ferry schedules and timetables |
| `FerryRoute` | ❌ Missing | Low | Ferry route information |

**Analysis:**
- Less relevant for road weather use case
- Useful for comprehensive transportation planning
- Low priority unless expanding scope

### Road Database - NVDB (Not Covered)

| Object Type | Status | Priority | Description |
|-------------|--------|----------|-------------|
| `PavementData` | ❌ Missing | Low | Pavement condition measurements |
| `RoadData` | ❌ Missing | Low | Detailed road infrastructure data |
| `RoadGeometry` | ❌ Missing | Low | Road geometry data |
| `MeasurementData20` | ❌ Missing | Low | Road surface measurements (20m intervals) |
| `MeasurementData100` | ❌ Missing | Low | Road surface measurements (100m intervals) |

**Analysis:**
- Very specialized data for road engineering/maintenance
- Not relevant for typical end-user weather/traffic queries
- Low priority for MCP use case

## Assessment: Are Our Tools Arbitrary?

### Answer: **No, but focused and incomplete**

**What We Did Right:**
1. ✅ Focused on weather data (matches MCP name: "Trafikverket MCP Server for road weather")
2. ✅ Included cameras (visual road conditions)
3. ✅ Historical observations (trend analysis)
4. ✅ Comprehensive station listing (854 stations with search)

**What We're Missing (Critical Gaps):**
1. ❌ **`Situation`** - Traffic incidents, accidents, road closures
   - **Why critical:** Users asking "is E4 open?" can't get answers
   - **Implementation effort:** Low (same pattern as existing tools)

2. ❌ **`RoadCondition`** - Current road status
   - **Why critical:** Complements weather with actual road state
   - **Implementation effort:** Low (same pattern)

3. ❌ **`TrafficFlow`** - Real-time traffic density
   - **Why critical:** "Is this route congested?" is common query
   - **Implementation effort:** Low (same pattern)

**What We Could Add (Nice to Have):**
4. ❌ Train data - Expands from "road weather" to "transportation"
5. ❌ Ferry data - Further transportation expansion
6. ❌ NVDB data - Specialized engineering data (low value for MCP)

## Recommended Next Steps

### Phase 1: High Priority Additions (Same Domain)

**Add these 3 tools to complete road/traffic coverage:**

1. **`get_traffic_situations`**
   - ObjectType: `Situation`
   - Use case: "Are there any accidents on E4?"
   - Returns: Incidents, road closures, disturbances

2. **`get_road_conditions`**
   - ObjectType: `RoadCondition`
   - Use case: "What's the road condition on Route 45?"
   - Returns: Ice/snow/water status by road segment

3. **`get_traffic_flow`**
   - ObjectType: `TrafficFlow`
   - Use case: "Is E4 through Göteborg congested?"
   - Returns: Vehicle counts, average speeds

**Implementation Effort:** ~2-3 hours per tool (following existing pattern)

### Phase 2: Expansion to Transportation (Scope Decision)

**Question:** Should we expand from "road weather" to "Swedish transportation"?

If YES, add:
- Train announcements (`TrainAnnouncement`)
- Train stations (`TrainStation`)
- Train messages (`TrainMessage`)

If NO, keep focused on road/traffic/weather

### Phase 3: Specialized Data (Low Priority)

Only add if specific user need identified:
- NVDB road database tools
- Ferry data
- Road geometry/pavement tools

## Implementation Pattern

All new tools follow the same pattern we've already established:

1. **Get/create XSD schema** from Trafikverket documentation
2. **Add TypeScript types** in `src/types/trafikverket.ts`
3. **Add XML builder method** in `src/lib/xml-builder.ts`
4. **Add XML parser method** in `src/lib/xml-parser.ts`
5. **Add client method** in `src/lib/trafikverket-client.ts`
6. **Register MCP tool** in `src/server.ts`
7. **Add integration test** in `src/integration.test.ts`

Estimated time per tool: **2-3 hours** (following existing pattern)

## Data Sources

### Documentation URLs
- Main API Portal: https://api.trafikinfo.trafikverket.se/
- Data Model (requires JavaScript): https://data.trafikverket.se/documentation/datacache/data-model
- Trafiklab Documentation: https://www.trafiklab.se/api/other-apis/trafikverket/

### Available Schemas (Local)
- `design/schemas/response_WeatherMeasurepoint_v2.1.xsd`
- `design/schemas/response_WeatherObservation_v2.1.xsd`
- `design/schemas/response_TrafficSafetyCamera_v1.xsd`

### Needed Schemas (To Fetch)
- `Situation` schema
- `RoadCondition` schema
- `TrafficFlow` schema
- `TrainAnnouncement` schema (if expanding scope)

## API Coverage Summary

**Object Type Categories:**
- Total available: **40+ object types**
- Implemented: **3 object types** (7.5% coverage)
- High priority missing: **3 object types** (Situation, RoadCondition, TrafficFlow)
- Medium priority: **5 object types** (Train data)
- Low priority: **29+ object types** (NVDB, specialized data)

**Current Focus:**
- ✅ Weather data: **Complete**
- ⚠️ Road/Traffic: **Incomplete** (missing conditions, situations, flow)
- ❌ Transportation: **Not covered** (no train/ferry data)
- ❌ Infrastructure: **Not covered** (no NVDB data)

## Conclusion

Our current tools are **not arbitrary** - they're focused on weather data, which matches the stated purpose. However, we have **critical gaps** in road condition and traffic situation data that should be added to provide a complete road weather/traffic solution.

**Recommendation:** Implement Phase 1 (3 tools: Situation, RoadCondition, TrafficFlow) to complete the road/traffic coverage before deciding on broader transportation scope.
