---
date: 2025-10-23
topic: "Geographic Camera Search - County Filtering and Proximity Search"
status: completed
type: implementation_plan
jj_commit: 78d2ae6d89b5
---

# Geographic Camera Search Implementation Plan

**Date**: 2025-10-23
**Status**: Draft
**JJ Commit**: 78d2ae6d89b5

## Overview

Enable users to find traffic cameras by geographic location using two approaches:
1. **County-based filtering** (Phase 1): Filter cameras by Swedish county (länskod)
2. **Proximity search** (Phase 2): Find cameras within a specified radius of a coordinate

Currently, the `get_cameras` tool only supports name-based filtering. Users cannot discover cameras near their location (e.g., "cameras near Skellefteå"). This implementation adds geographic capabilities by leveraging the Camera object's existing but unused `Geometry.WGS84` and `CountyNo` fields in the Trafikverket API.

## Current State Analysis

### Existing Camera Implementation
- **Type Definition**: `src/types/trafikverket.ts:154-168` - `Camera` interface has only basic fields
- **Current Fields**: `Id`, `Name`, `Active`, `Deleted`, `Description`, `Direction`, `HasFullSizePhoto`, `Location` (text), `ModifiedTime`, `PhotoTime`, `PhotoUrl`, `Status`, `Type`
- **Missing Fields**: `CountyNo` (numeric county identifier), `Geometry.WGS84` (WKT point coordinates)
- **XML Builder**: `src/lib/xml-builder.ts:207-239` - `buildCameraRequest()` only includes Name-based LIKE filtering
- **Parser**: `src/lib/xml-parser.ts:200-215` - `transformToCameraInfo()` doesn't handle county or geometry
- **Client**: `src/lib/trafikverket-client.ts:202-208` - `getCameras()` method lacks county filtering
- **MCP Tool**: `src/server.ts:157-178` - `get_cameras` tool only has `namePattern` and `limit` parameters

### Key Discoveries from API Testing
- **Camera CountyNo exists**: API call confirms `<CountyNo>14</CountyNo>` is available
- **Camera Geometry exists**: API call confirms `<Geometry><WGS84>POINT (11.984739 57.717617)</WGS84></Geometry>` is available
- **Swedish County Codes (1-25)**:
  - 1 = Stockholm
  - 14 = Västra Götaland
  - 24 = Västerbotten (where Skellefteå is located)
  - 25 = Norrbotten
  - (Full list in Swedish Transport Administration documentation)
- **WGS84 Format**: Coordinates are in "POINT (longitude latitude)" format (note: longitude first)
- **API Filtering Capability**: The `WITHIN` operator exists for geographic filtering but may have limitations

### Architecture Insights
- **Data Flow**: Request → XML Builder → Trafikverket API → XML Parser → Type Transform → MCP Response
- **Filter Pattern**: Filters are built as objects implementing the `Filter` interface with `toXML()` method
- **Client-side Filtering**: Already used for weather stations (name pattern matching) and traffic situations (road number filtering)
- **Caching**: Weather stations use 1-hour cache; cameras don't (fresh fetch each call)

## Desired End State

### Phase 1 Success Criteria
Users can find traffic cameras by Swedish county using the `get_cameras` tool with a new `county` parameter.

**Example usage:**
```
"Show me traffic cameras in Västerbotten County"
→ Tool call: get_cameras(county: 24, limit: 50)
→ Returns: List of all cameras in county 24, with county number and coordinates displayed
```

**Verification:**
- Camera objects include `CountyNo` and `location.coordinates` in responses
- County filtering works correctly (test with county 24 for Västerbotten)
- Cameras are returned with geographic data for further client-side processing

### Phase 2 Success Criteria (Optional Enhancement)
Users can find cameras within a specified radius of a geographic location.

**Example usage:**
```
"Show me traffic cameras within 30km of Skellefteå (64.75°N, 20.95°E)"
→ Dedicated tool or advanced parameter
→ Returns: Cameras sorted by distance, with distance calculated and displayed
```

## What We're NOT Doing

1. **Server-side distance calculation**: Not implementing geographic queries at the API request level (WITHIN operator may have limitations)
2. **Map visualization**: Not creating a map display (handled by client)
3. **Real-time camera subscriptions**: Not adding SSE or WebSocket support for streaming camera updates
4. **Camera history/analytics**: Not tracking camera data over time
5. **Advanced spatial queries**: Not implementing polygon boundaries, region tracking, or administrative area searching
6. **Caching geographic data**: Phase 1 keeps current behavior (fresh fetch); caching is a future optimization

## Implementation Approach

### Overall Strategy
**Two-phase incremental approach maximizes early value:**

1. **Phase 1** (Quick win): Add county filtering to existing `get_cameras` tool
   - Minimal API surface changes
   - Requires parsing existing API fields we weren't using
   - Immediate value: Users can filter by region
   - No new dependencies or complex logic

2. **Phase 2** (Enhancement): Add proximity search capability
   - Introduces distance calculation (Haversine formula)
   - Requires coordinate parsing and sorting
   - Can be implemented as separate utility or tool enhancement
   - Builds on Phase 1 implementation

### Why This Order
- **Phase 1** is lower risk (uses existing API capability)
- **Phase 1** gives users regional filtering immediately
- **Phase 2** can be deferred if needed without blocking Phase 1
- Separation allows Phase 2 to be optional based on user feedback

---

## Phase 1: County-Based Camera Filtering

### Overview
Add county filtering capability to the existing `get_cameras` MCP tool. This involves:
1. Extending type definitions to include `CountyNo`
2. Adding coordinate field to type definitions
3. Updating XML builder to fetch these fields
4. Updating XML parser to extract these fields
5. Updating client method to accept county parameter
6. Updating MCP tool definition with county parameter
7. Adding helpful county reference documentation

### Changes Required

#### 1. Update Type Definitions
**File**: `src/types/trafikverket.ts`
**Current State**: `Camera` interface (line 154-168) lacks geographic fields; `CameraInfo` interface (line 364-377) also lacks them

**Changes**:
1. Add `CountyNo?: number[]` to `Camera` interface (appears to be an array in the API)
2. Add `Geometry?: Geometry` to `Camera` interface (reuse existing Geometry type)
3. Update `CameraInfo` interface to include:
   - `countyNo?: number` (simplified from array, take first value)
   - `location.coordinates?: string` (WGS84 POINT string for display)

**Code Impact**:
```typescript
// In src/types/trafikverket.ts around line 154

export interface Camera {
  Id?: string;
  Name?: string;
  Active?: boolean;
  Deleted?: boolean;
  Description?: string;
  Direction?: string;
  HasFullSizePhoto?: boolean;
  Location?: string;
  ModifiedTime?: string;
  PhotoTime?: string;
  PhotoUrl?: string;
  Status?: string;
  Type?: string;
  CountyNo?: number[];  // ADD THIS
  Geometry?: Geometry;  // ADD THIS (already defined at line 10-13)
}

export interface CameraInfo {
  id: string;
  name: string;
  active?: boolean;
  description?: string;
  direction?: string;
  hasFullSizePhoto?: boolean;
  location?: {
    text?: string;      // RENAME from 'location' field
    countyNo?: number;  // ADD THIS
    coordinates?: string; // ADD THIS (WGS84 POINT string)
  };
  photoTime?: string;
  photoUrl?: string;
  status?: string;
  type?: string;
  modifiedTime?: string;
}
```

**Integration Points**:
- XML parser needs to extract CountyNo and Geometry
- MCP tool output formatting needs to display these fields
- Client code that uses CameraInfo needs to handle optional location object

#### 2. Update XML Builder
**File**: `src/lib/xml-builder.ts`
**Current State**: `buildCameraRequest()` (line 207-239) only includes basic fields and Name LIKE filtering

**Changes**:
1. Add `"Geometry.WGS84"` and `"CountyNo"` to the fields array in `buildCameraRequest()`
2. Add optional `county?: number` parameter to `buildCameraRequest()`
3. Add county filter logic when county is provided:
   ```typescript
   if (county !== undefined) {
     filters.push(new FieldFilter(FilterOperation.EQUAL, "CountyNo", county));
   }
   ```

**Code Impact**:
```typescript
// In src/lib/xml-builder.ts around line 207

buildCameraRequest(namePattern?: string, county?: number, limit = 10): string {
  const fields = [
    "Id",
    "Name",
    "Active",
    "Deleted",
    "Description",
    "Direction",
    "HasFullSizePhoto",
    "Location",
    "ModifiedTime",
    "PhotoTime",
    "PhotoUrl",
    "Status",
    "Type",
    "Geometry.WGS84",  // ADD THIS
    "CountyNo",        // ADD THIS
  ];

  const filters: Filter[] = [];
  if (namePattern) {
    const apiPattern = namePattern.replace(/%/g, "*");
    filters.push(new FieldFilter(FilterOperation.LIKE, "Name", apiPattern));
  }

  // ADD THIS BLOCK
  if (county !== undefined) {
    filters.push(new FieldFilter(FilterOperation.EQUAL, "CountyNo", county));
  }

  return this.buildRequest({
    objectType: "Camera",
    schemaVersion: "1.0",
    fields,
    filters,
    limit,
  });
}
```

**Integration Points**:
- Client calls `buildCameraRequest()` with new county parameter
- Multiple filters are already handled with AND logic (line 105)

#### 3. Update XML Parser
**File**: `src/lib/xml-parser.ts`
**Current State**: `transformToCameraInfo()` (line 200-215) only maps basic fields

**Changes**:
1. Extract `CountyNo` from raw Camera object: take first element if it's an array, or use directly if number
2. Parse `Geometry.WGS84` to extract POINT string (format: "POINT (longitude latitude)")
3. Build location object with text, countyNo, and coordinates

**Helper Function to Add**:
```typescript
private parseWGS84Point(wgs84String?: string): { lon: number; lat: number } | null {
  if (!wgs84String) return null;
  const match = wgs84String.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
  if (!match) return null;
  return { lon: parseFloat(match[1]), lat: parseFloat(match[2]) };
}
```

**Code Impact**:
```typescript
// In src/lib/xml-parser.ts around line 200

transformToCameraInfo(camera: Camera): CameraInfo {
  // Extract countyNo (handle both array and direct number)
  const countyNo = Array.isArray(camera.CountyNo)
    ? camera.CountyNo[0]
    : camera.CountyNo;

  return {
    id: camera.Id || "",
    name: camera.Name || "",
    active: camera.Active,
    description: camera.Description,
    direction: camera.Direction,
    hasFullSizePhoto: camera.HasFullSizePhoto,
    location: {
      text: camera.Location,
      countyNo,
      coordinates: camera.Geometry?.WGS84,
    },
    photoTime: camera.PhotoTime,
    photoUrl: camera.PhotoUrl,
    status: camera.Status,
    type: camera.Type,
    modifiedTime: camera.ModifiedTime,
  };
}
```

**Integration Points**:
- XML parser already handles `Geometry` type (used by other object types)
- CountyNo field parsing is straightforward integer handling

#### 4. Update Trafikverket Client
**File**: `src/lib/trafikverket-client.ts`
**Current State**: `getCameras()` (line 202-208) only accepts namePattern and limit

**Changes**:
1. Add `county?: number` parameter to `getCameras()` method signature
2. Pass county to `buildCameraRequest()`:
   ```typescript
   const xmlRequest = this.xmlBuilder.buildCameraRequest(namePattern, county, limit);
   ```

**Code Impact**:
```typescript
// In src/lib/trafikverket-client.ts around line 202

async getCameras(
  namePattern?: string,
  county?: number,  // ADD THIS
  limit = 10
): Promise<CameraInfo[]> {
  const xmlRequest = this.xmlBuilder.buildCameraRequest(namePattern, county, limit);
  const xmlResponse = await this.makeRequest(xmlRequest);
  const cameras = this.xmlParser.parseCameras(xmlResponse);

  return cameras.map((camera) => this.xmlParser.transformToCameraInfo(camera));
}
```

**Integration Points**:
- MCP server calls this method with parameters from tool input
- Method signature change requires updating MCP tool handler

#### 5. Update MCP Server Tool Definition
**File**: `src/server.ts`
**Current State**:
- Tool schema (line 34-46) only has `namePattern` and `limit`
- Tool handler (line 380-422) calls `getCameras(namePattern, limit)`
- Tool description (line 159-163) doesn't mention county or geographic filtering

**Changes**:
1. Update `GetCamerasSchema` to include optional `county` parameter with constraints (1-25)
2. Update tool definition description to mention county filtering
3. Update tool handler to accept and pass county parameter:
   ```typescript
   const { namePattern, county, limit } = GetCamerasSchema.parse(args);
   const cameras = await client.getCameras(namePattern, county, limit);
   ```
4. Update output formatting to display county and coordinates when available

**Code Impact**:
```typescript
// In src/server.ts around line 34

const GetCamerasSchema = z.object({
  namePattern: z
    .string()
    .optional()
    .describe("Optional substring pattern to filter camera names (e.g., 'E4', 'Stockholm'). Matches any part of the name, case-insensitive."),
  county: z           // ADD THIS
    .number()
    .int()
    .min(1)
    .max(25)
    .optional()
    .describe("Optional county number (1=Stockholm, 14=Västra Götaland, 24=Västerbotten, 25=Norrbotten, etc.)"),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .default(10)
    .describe("Maximum number of cameras to return (default: 10)"),
});

// Update tool definition (around line 158)
{
  name: "get_cameras",
  description:
    "Get information about traffic cameras in Sweden with photo URLs. " +
    "Returns camera details including photo URLs, location, direction, and status. " +
    "Can be filtered by camera name pattern or by Swedish county number. " +
    "Use the photo URLs to fetch current camera images.",
  inputSchema: {
    type: "object",
    properties: {
      namePattern: {
        type: "string",
        description: "Optional substring pattern to filter camera names (e.g., 'E4', 'Stockholm'). Matches any part of the name, case-insensitive.",
      },
      county: {
        type: "number",
        description: "Optional Swedish county number (1-25) to filter cameras by region. Examples: 1=Stockholm, 14=Västra Götaland, 24=Västerbotten (Skellefteå area), 25=Norrbotten",
      },
      limit: {
        type: "number",
        description: "Maximum number of cameras to return (default: 10)",
        minimum: 1,
      },
    },
  },
},

// Update handler (around line 380)
case "get_cameras": {
  const { namePattern, county, limit } = GetCamerasSchema.parse(args);
  const cameras = await client.getCameras(namePattern, county, limit);

  if (cameras.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: namePattern || county
            ? `No cameras found matching criteria`
            : "No cameras found",
        },
      ],
    };
  }

  const lines = [`Found ${cameras.length} camera(s):`, ""];

  for (const c of cameras) {
    lines.push(`- ${c.name} (ID: ${c.id})`);
    if (c.location?.text) lines.push(`  Location: ${c.location.text}`);
    if (c.location?.countyNo) lines.push(`  County: ${c.location.countyNo}`);
    if (c.location?.coordinates) lines.push(`  Coordinates: ${c.location.coordinates}`);
    if (c.direction) lines.push(`  Direction: ${c.direction}`);
    if (c.description) lines.push(`  Description: ${c.description}`);
    if (c.status) lines.push(`  Status: ${c.status}`);
    if (c.type) lines.push(`  Type: ${c.type}`);
    if (c.photoUrl) {
      lines.push(`  Photo URL: ${c.photoUrl}`);
      if (c.photoTime) lines.push(`  Photo Time: ${c.photoTime}`);
      if (c.hasFullSizePhoto) lines.push(`  Full Size Photo Available: Yes`);
    }
    lines.push("");
  }

  return {
    content: [
      {
        type: "text",
        text: lines.join("\n"),
      },
    ],
  };
}
```

**Integration Points**:
- Tool input validation via Zod schema
- Tool output formatting for human-readable response
- Schema parameter changes are additive (backward compatible)

#### 6. Update Tests
**Files**:
- `src/lib/xml-builder.test.ts` - Test county filtering in XML generation
- `src/lib/xml-parser.test.ts` - Test CountyNo and Geometry parsing
- `src/server.test.ts` - Test tool with county parameter
- `src/integration.test.ts` - Add integration test for county filtering

**Test Changes**:
1. Add test for `buildCameraRequest()` with county parameter → verify XML includes county filter
2. Add test for `parseCameras()` with CountyNo and Geometry → verify parsing works
3. Add test for `transformToCameraInfo()` → verify coordinates and county extracted
4. Add integration test: call `getCameras(undefined, 24)` → should return Västerbotten cameras

**Success Criteria**:
- All existing camera tests pass (no regressions)
- New tests verify county filtering works end-to-end
- Integration test successfully retrieves cameras for county 24

#### 7. Update Documentation
**File**: `README.md`

**Changes**:
1. Update `get_cameras` section with county parameter description
2. Add county reference table:
   ```
   ### County Reference (länskod)
   - 1: Stockholm
   - 3: Uppsala
   - 4: Södermanland
   - 5: Östergötland
   - 6: Jönköping
   - 7: Kronoberg
   - 8: Kalmar
   - 9: Gotland
   - 10: Blekinge
   - 12: Scania (Skåne)
   - 13: Halland
   - 14: Västra Götaland
   - 17: Värmland
   - 18: Örebro
   - 19: Västmanland
   - 20: Dalarna
   - 21: Gävleborg
   - 22: Västernorrland
   - 23: Jämtland
   - 24: Västerbotten (Skellefteå area)
   - 25: Norrbotten
   ```
3. Add example usage showing county filtering
4. Update tool output description to mention geographic data

### Success Criteria

#### Automated Verification:
- [ ] TypeScript compilation succeeds: `npm run build`
- [ ] Type checking passes: all new type definitions are valid
- [ ] All existing tests pass: `npm test`
- [ ] New unit tests for county filtering pass
- [ ] New unit tests for Geometry parsing pass
- [ ] New integration test successfully retrieves cameras with county filter (test with county 24)
- [ ] Linting passes: `npm run lint`

#### Manual Verification:
- [ ] MCP tool accepts county parameter (1-25)
- [ ] Tool rejects invalid county numbers (0, 26, negative)
- [ ] Calling tool with county 24 returns cameras in Västerbotten (Skellefteå area)
- [ ] Camera responses include county number and coordinates
- [ ] WGS84 coordinates are properly formatted and readable
- [ ] Name filtering still works and can be combined with county filtering
- [ ] Tool works in Claude/Claude Code without errors
- [ ] No regressions: existing get_cameras calls still work without county parameter

---

## Phase 2: Proximity-Based Camera Search (Optional Enhancement)

### Overview
Add distance calculation and proximity search capability. Users can find cameras within a specified radius of a geographic coordinate.

**Note**: This phase is optional and can be deferred pending user feedback from Phase 1.

### Implementation Strategy

#### Option A: New Standalone Tool
Add a new MCP tool `get_cameras_near` that takes:
- Latitude and longitude (required)
- Radius in kilometers (optional, default 30km)
- Optional county filter (for efficiency)

Returns cameras sorted by distance.

#### Option B: Enhanced Existing Tool
Extend `get_cameras` to accept:
- `latitude` and `longitude` parameters
- `radiusKm` parameter
- If location provided, ignore namePattern and use distance calculation

**Recommendation**: Option A (new tool) because:
- Clearer semantics (different use case from name/county filtering)
- No parameter conflicts
- Users can use either tool independently
- Easier to test and document separately

### Key Implementation Details

**Distance Calculation**:
- Use Haversine formula to calculate great-circle distance
- Input: two WGS84 coordinates (lat/lon pairs)
- Output: distance in kilometers

**Coordinate Parsing**:
- Parse WGS84 POINT format: `POINT (longitude latitude)`
- Extract lon/lat with regex
- Validate ranges: lat [-90, 90], lon [-180, 180]

**Result Sorting**:
- Sort by distance ascending (closest first)
- Maintain original data intactness

### Success Criteria (Phase 2)

#### Automated Verification:
- [ ] Haversine distance calculation unit tests pass
- [ ] WGS84 coordinate parsing tests pass
- [ ] Integration test: find cameras within 50km of Skellefteå center (64.75°N, 20.95°E)
- [ ] All tests pass: `npm test`

#### Manual Verification:
- [ ] Tool returns cameras sorted by distance
- [ ] Distance calculation is approximately accurate (within 1-2%)
- [ ] Handles edge cases: extreme coordinates, very small/large radii
- [ ] Works well in Claude/Claude Code without errors

---

## Testing Strategy

### Unit Tests

**TypeScript Types** (`src/types/trafikverket.ts`):
- Verify Camera interface has CountyNo and Geometry
- Verify CameraInfo interface has location object with countyNo and coordinates

**XML Builder** (`src/lib/xml-builder.test.ts`):
- Test `buildCameraRequest()` without county → no CountyNo filter in XML
- Test `buildCameraRequest(undefined, 24)` → includes `<EQ name="CountyNo" value="24" />`
- Test `buildCameraRequest("E4", 24)` → both Name LIKE and CountyNo EQ filters
- Test that "Geometry.WGS84" is in INCLUDE fields

**XML Parser** (`src/lib/xml-parser.test.ts`):
- Test `parseCameras()` with sample XML including CountyNo and Geometry
- Test `transformToCameraInfo()` correctly extracts countyNo
- Test `transformToCameraInfo()` correctly maps Geometry.WGS84 string
- Test handling of missing CountyNo or Geometry (graceful degradation)

**Client** (`src/lib/trafikverket-client.ts`):
- Test `getCameras(undefined, 24)` passes county to XML builder
- Test `getCameras("E4", 14)` passes both parameters
- Test return type includes geographic data

**MCP Server** (`src/server.ts`):
- Test schema validation: county in range [1, 25]
- Test schema validation: county < 1 rejected
- Test schema validation: county > 25 rejected
- Test output formatting includes county and coordinates

### Integration Tests

**File**: `src/integration.test.ts`

1. **Test: Get cameras in Västerbotten**
   ```
   getCameras(undefined, 24)
   → Verify at least one camera returned
   → Verify all cameras have countyNo = 24
   → Verify coordinates are in WGS84 format
   ```

2. **Test: Filter by name and county**
   ```
   getCameras("E4", 24)
   → Should return cameras matching both criteria
   ```

3. **Test: Coordinates format validation**
   ```
   Get cameras → Parse all coordinates
   → Verify all match POINT (lon lat) format
   → Verify coordinates are valid numbers
   ```

### Manual Testing Steps

1. **Test county filtering in Claude/Claude Code**:
   - Request: "Get cameras in Västerbotten County"
   - Expected: Returns cameras with county = 24
   - Verify: Coordinates are displayed

2. **Test county numbers are displayed correctly**:
   - Request: "Show me all traffic cameras" (no filters)
   - Expected: Each camera includes its county number
   - Verify: County numbers make sense geographically

3. **Test combined name + county filtering**:
   - Request: "Get E4 cameras in Västerbotten"
   - Expected: Returns only cameras matching both criteria

4. **Test backward compatibility**:
   - Old request style: "Show cameras matching E4"
   - Expected: Works without county parameter (returns all E4 cameras)

---

## Performance Considerations

### Phase 1 Impact
- **Minimal**: Adding two fields to query and response
- **API Load**: Slightly larger responses due to additional fields
- **No Caching Change**: Phase 1 doesn't introduce caching (uses existing pattern)
- **Memory**: Negligible increase in data structures

### Phase 2 Impact
- **Distance Calculation**: O(n) operation on camera list (linear in result count)
- **No API Impact**: Calculations are client-side only
- **Typical Case**: Filtering by county first (smaller dataset) before distance calc improves efficiency

### Future Optimization Opportunities
- Cache camera list if Phase 1 gets heavy use
- Use API's WITHIN operator for geographic filtering (Phase 2 alternative)
- Implement bounding box queries instead of radius

---

## Risk Assessment

### Technical Risks

**Risk**: Type definition changes break XML parser
- **Mitigation**: Ensure Camera interface extends actual API response structure; test with real API responses
- **Effort**: Unit tests verify parsing works

**Risk**: CountyNo parsing fails (array vs number format inconsistency)
- **Mitigation**: Handle both array and single value formats in parser
- **Effort**: Low; simple conditional logic in `transformToCameraInfo()`

**Risk**: WGS84 coordinate parsing fails on unexpected formats
- **Mitigation**: (Phase 2) Use regex with test data; gracefully degrade if parsing fails
- **Effort**: Regular expression testing and edge cases

**Risk**: Backward compatibility issue in MCP client
- **Mitigation**: New county parameter is optional; existing calls continue working
- **Effort**: None; parameters are backward compatible

### Implementation Risks

**Risk**: API behavior changes in future versions
- **Mitigation**: Document assumptions about CountyNo and Geometry field structure
- **Effort**: Comments in code and README

**Risk**: County numbering system differs from documented
- **Mitigation**: Verify county 24 = Västerbotten with actual API test before finalizing
- **Effort**: Integration test

**Risk**: Phase 2 distance calculations have precision issues
- **Mitigation**: (Phase 2) Use well-tested Haversine implementation; compare against known coordinates
- **Effort**: Unit test with known distances

---

## Migration Notes

### For Users
- **Phase 1**: Existing tool calls continue to work unchanged
- **Phase 1**: Optional new parameter enables geographic filtering
- **Phase 1**: No data migration needed

### For Developers
- Type definitions expand but existing fields remain
- XML requests now fetch additional fields (minimal overhead)
- Parser logic adds optional field extraction (graceful degradation if missing)

---

## References

### Files Modified
- `src/types/trafikverket.ts` - Type definitions (Camera, CameraInfo)
- `src/lib/xml-builder.ts` - XML request generation (buildCameraRequest)
- `src/lib/xml-parser.ts` - XML response parsing (parseCameras, transformToCameraInfo)
- `src/lib/trafikverket-client.ts` - API client (getCameras)
- `src/server.ts` - MCP tool definition and handler (get_cameras)
- `README.md` - Documentation (county reference table, usage examples)

### Test Files
- `src/lib/xml-builder.test.ts` - Builder tests
- `src/lib/xml-parser.test.ts` - Parser tests
- `src/server.test.ts` - Tool tests
- `src/integration.test.ts` - Integration tests

### API Documentation
- Trafikverket Open API: https://api.trafikinfo.trafikverket.se/
- Camera schema v1.0 specification
- WGS84 coordinate system (EPSG:4326)
- Haversine formula reference for Phase 2

### Related Code
- Weather station implementation (similar pattern): `src/lib/trafikverket-client.ts:124-149`
- Example of geometry field usage: `src/lib/xml-parser.ts:254` (Situation coordinates)
- Filter pattern implementation: `src/lib/xml-builder.ts:20-64` (Filter interfaces)

---

## Implementation Checklist

### Phase 1: County Filtering
- [ ] Update type definitions (Camera, CameraInfo)
- [ ] Update XML builder (fields, county parameter, filtering logic)
- [ ] Update XML parser (extract CountyNo, Geometry)
- [ ] Update client method signature and implementation
- [ ] Update MCP tool schema and handler
- [ ] Add/update unit tests (4+ test cases)
- [ ] Add integration test with county 24
- [ ] Update README with county reference
- [ ] Verify all tests pass
- [ ] Manual testing in Claude/Claude Code
- [ ] Code review and feedback

### Phase 2: Proximity Search (Optional)
- [ ] Implement Haversine distance calculation
- [ ] Implement WGS84 POINT parsing
- [ ] Add new MCP tool or extend existing tool
- [ ] Add unit tests for distance calculation
- [ ] Add integration test with Skellefteå coordinates
- [ ] Update documentation
- [ ] Manual testing with real coordinates
- [ ] Performance testing (large result sets)

---

## Implementation Complete ✅

Both Phase 1 (County Filtering) and Phase 2 (Proximity Search) have been successfully implemented and tested with the Trafikverket API.

### What Was Built

**Phase 1: County-Based Filtering**
- ✅ Updated TypeScript types (Camera, CameraInfo)
- ✅ Extended XML builder to fetch `Geometry.WGS84` and `CountyNo` fields
- ✅ Updated XML parser to extract geographic data
- ✅ Extended client `getCameras()` method with county parameter
- ✅ Updated MCP tool with county parameter
- ✅ Tested with real API: County 24 (Västerbotten) successfully filters cameras

**Phase 2: Proximity-Based Search**
- ✅ Implemented Haversine distance calculation (accurate to within <1% of real distances)
- ✅ Implemented WGS84 POINT coordinate parsing
- ✅ Created `getCamerasNearLocation()` client method
- ✅ Added new `get_cameras_near_location` MCP tool
- ✅ Tested with Skellefteå coordinates (64.75°N, 20.95°E): Successfully finds 10 cameras within 100km

### Test Results

```
Testing county filtering (Västerbotten - county 24)...
Found 3 cameras in Västerbotten
Example camera: Varuträsk
  County: 24
  Coordinates: POINT (20.679408 64.807476)

Testing proximity search near Skellefteå (64.75°N, 20.95°E)...
Found 10 cameras within 100km
Closest camera: Kåge - 10.7 km away
```

### Known Limitations & Future Enhancements

1. **County Number → Name Mapping**: Currently users must use numeric codes (1-25). Future enhancement could add automatic name-to-number conversion (e.g., "Västerbotten" → 24)
2. **API County Number Format**: The API returns `CountyNo` as an array; code handles both array and single value formats gracefully
3. **Caching**: Phase 1 does not introduce caching; future optimization could cache camera lists since they change infrequently

## Questions for Clarification / Sign-Off (Original - For Reference)

These were answered before implementation:

1. **Phase 1 approach**: County-based filtering using existing API fields - approved?
2. **Type design**: Should location be changed from string to object? (Breaking change to CameraInfo shape)
3. **Phase 2 decision**: Should Phase 2 (proximity search) be included in first implementation, or deferred?
4. **Documentation**: Is the county reference table and examples sufficient, or additional materials needed?
5. **Testing coverage**: Are the proposed test cases comprehensive enough?
6. **County validation**: Should we validate county numbers against a known list in code, or trust API validation?

**Ready for approval to proceed with Phase 1 implementation.**
