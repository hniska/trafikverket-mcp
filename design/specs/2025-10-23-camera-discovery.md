---
date: 2025-10-23T09:45:00+02:00
title: "Camera Discovery Enhancements"
status: draft
type: design_spec
jj_commit: 9fb83644
---

# Design: Camera Discovery Enhancements

**Date**: 2025-10-23
**Status**: Draft
**Author**: Chief Niska & GPT-5 Codex

## Problem Statement

The current `get_cameras` MCP tool only supports substring searches on camera names. Users asking for cameras "near Skellefteå" or referencing road segments get empty or misleading responses when no camera name matches verbatim. Without geometry, county metadata, or distance heuristics, the MCP client cannot guide users toward nearby alternatives, and broader workflows (mapping, proximity alerts) remain blocked.

## Goals

- Accept free-form place or road queries and return a structured list of relevant Trafikverket cameras.
- Enrich camera data with geometry (WGS84 and SWEREF99TM), county numbers, and road numbers for downstream use.
- Provide deterministic fallback behaviour: proximity-based suggestions when exact matches are missing, followed by a polite refinement request.
- Keep the workflow fast for conversational clients by caching reusable data and limiting Trafikverket API calls.

## Non-Goals

- Building a full geocoding service or storing large global gazetteers beyond Swedish coverage.
- Delivering UI-specific map rendering; the MCP output remains text+structured data.
- Replacing existing tools for weather or traffic situations (they continue unchanged).

## User Experience

1. **Free-form query**: User asks, e.g., "Show cameras near Skellefteå".
2. **Place resolution**: `resolve_place` converts the text into a `ResolvedPlace` (canonical name, centroid coordinates, county numbers, confidence, optional alternatives).
3. **Nearby search**: `find_nearby_cameras` uses that place to locate cameras via county filters and distance ranking, auto-expanding the search radius when needed.
4. **Structured response**: MCP returns a header summary and an array of camera objects with name, type, status, timestamps, distance, bearing, county numbers, road number, and both coordinate systems.
5. **Fallback**: If no cameras fall within the default radius (50 km), the system re-runs with an expanded radius (100 km). Persistent failure yields an informative message plus suggestions to refine the request.

This flow keeps interaction conversational yet deterministic, enabling clients to display tables, maps, or quick actions.

## Technical Design

### Architecture Overview

- **Existing client** (`TrafikverketClient`) continues handling XML calls but gains additional camera fields and coordinate parsing.
- **New helper tools** sit beside existing MCP tools:
  - `resolve_place`: semantic interpretation of user query into `ResolvedPlace` objects.
  - `find_nearby_cameras`: orchestrates place resolution (if needed), county filtering, distance calculations, and fallback logic.
- **Caching layer**: camera metadata and pre-parsed coordinates are cached in memory with TTL to minimize Trafikverket API calls.

### Data Model Updates

- Extend `Camera`/`CameraInfo` with:
  - `geometry?: { wgs84?: string; sweref99tm?: string; lat?: number; lon?: number }`
  - `countyNumbers?: number[]`
  - `roadNumber?: string`
- Introduce `ResolvedPlace` type including `query`, `name`, `{ lat, lon }`, `sweref99tm`, `counties`, `confidence`, `alternatives?`, and optional bounding box.
- Define `NearbyCameraInfo` extending `CameraInfo` with `distanceKm`, `bearingDegrees`, and `matchSource` (e.g., `name`, `county`, `proximity`).

### API & Tool Surface

- **`resolve_place`**
  - Input: `{ query: string }`
  - Output: `{ place: ResolvedPlace; alternatives?: ResolvedPlace[] }`
- **`find_nearby_cameras`**
  - Input: `{ query?: string; place?: ResolvedPlace; radiusKm?: number; limit?: number }`
  - Behaviour: if `query` provided, internally calls `resolve_place`; otherwise uses supplied `place`.
  - Output: `{ place: ResolvedPlace; cameras: NearbyCameraInfo[]; radiusUsedKm: number; expanded: boolean }`
- **Enhanced `get_cameras`** retains existing signature but now returns enriched fields, allowing advanced clients to run custom searches.

### Implementation Plan

1. **Camera metadata enrichment**
   - Update XML builder fields (`Geometry.WGS84`, `Geometry.SWEREF99TM`, `CountyNo`, `RoadNumber`).
   - Extend types and parser transformations; add WKT → lat/long helper.
   - Surface new fields in tool output.
2. **Place resolution tool**
   - Create heuristics using camera names, weather stations, and county aliases.
   - Structure confidence scoring and alternative suggestions.
3. **Nearby search tool**
   - Implement distance calculations (haversine), radius expansion, and result formatting.
   - Integrate caching and configuration knobs (`DEFAULT_RADIUS_KM`, `MAX_RADIUS_KM`, `DEFAULT_LIMIT`).
4. **Documentation & tests**
   - Update README/tool descriptions.
   - Add unit/integration tests for new tools and fallbacks.

### Detailed Behaviour

#### `resolve_place`

- **Inputs**: required `query` string (1–100 chars). Optional flags may follow later (e.g., `preferCountyMatch`, `maxAlternatives`).
- **Processing order**:
  1. **Direct camera match** – run a case-insensitive LIKE query against cached camera names and locations. Exact match → confidence `1.0`.
  2. **Weather station lookup** – reuse the cached list of 854 stations for fuzzy matching; station centroid becomes the place location. Confidence ranges `0.7–0.9` depending on Levenshtein score.
  3. **County alias table** – map known county names/abbreviations to county centroids (precomputed from geometry or static data). Confidence `0.6`.
  4. **Fallback gazetteer** – optional CSV/GeoJSON of Swedish towns with population weighting. Confidence `0.4–0.8`.
- **Output**: `{ place, alternatives? }` where `place` contains:
  - `query`: original text.
  - `name`: canonical label (e.g., "Skellefteå, Västerbottens län").
  - `coordinates`: `{ lat, lon }` plus derived `sweref99tm` if conversion available.
  - `counties`: array of county numbers (primary first).
  - `confidence`: 0–1 float.
  - `source`: which strategy produced the match.
- **Alternatives**: when best confidence <0.75, return up to three additional candidates sorted by score. Client can prompt user to disambiguate.
- **Caching**: LRU cache keyed by lowercased query; TTL 15 minutes to balance responsiveness with memory usage.

#### `find_nearby_cameras`

- **Inputs**: either raw `query` (string) or pre-resolved `place`. Optional `radiusKm` (default 50, max 150) and `limit` (default 20, max 50).
- **Workflow**:
  1. If `query` supplied, call `resolve_place`. If it returns alternatives with `confidence < 0.5`, propagate `isAmbiguous` flag and halt unless caller overrides.
  2. Fetch cached camera list (populated via `get_cameras` with enriched fields). Refresh cache if older than 1 hour.
  3. **Pre-filter** by county numbers when available to prune the search set (fast array filter).
  4. **Distance computation**: for each candidate with numeric coordinates, compute haversine distance to place centroid and initial bearing for directional messaging. Cameras lacking coordinates fall back to a penalty distance (treated as 9999 km) but still appear if they matched by name.
  5. **Ranking**: sort by distance ascending; tie-break by match source priority (`name` > `county` > `proximity`). Apply `limit`.
  6. **Expansion logic**: if result count < `minResults` (default 3) and radius < `MAX_RADIUS_KM`, double the radius once (e.g., 50 → 100). Record `expanded: true` and re-run steps 3–5.
  7. **Response**: `{ place, cameras, radiusUsedKm, expanded, notes? }`, where each camera entry contains `distanceKm`, `bearingDegrees`, `matchSource`, and enriched metadata.
- **Edge cases**:
  - If no camera has coordinates, return empty `cameras` with note "No geo-tagged cameras available".
  - When `resolve_place` fails entirely, return error message advising user to refine request.
- **Caching**: share camera cache with other tools; optionally memoize results for `(placeId, radius)` pairs to accelerate repeated lookups.

#### Geometry & Utilities

- **WKT Parsing**: implement a lightweight parser that handles `POINT (lon lat)` and optional Z coordinate. Store lat/lon as floats rounded to 6 decimals.
- **Bearing**: compute using `Math.atan2` approach and convert to degrees within `[0, 360)`.
- **County centroids**: derive from Trafikverket data or maintain a static map (JSON) checked into repo.
- **Configuration**: centralize defaults (`DEFAULT_RADIUS_KM`, `MAX_RADIUS_KM`, `MIN_RESULTS`, `CACHE_TTL_MS`) in a `config.ts` module to avoid magic numbers.

## Configuration & Caching

- Environment-driven defaults for radius and limit.
- Optional feature flag to bypass automatic radius expansion.
- Camera lists cached for an hour (existing weather-station caching pattern reused).

## Testing Strategy

- Unit tests for WKT parsing, distance calculations, and confidence scoring.
- Integration tests simulating:
  - Direct name hit (e.g., "Göteborgsbacken").
  - Nearby fallback ("Skellefteå" → cameras in Örnsköldsvik).
  - Radius expansion leading to suggestions.
  - Ambiguous queries returning alternatives.
- Manual validation against live API for edge cases (northern Sweden, road-only queries).

## Alternatives Considered

- **Pure client-side logic**: rejected because MCP should offer consistent discovery behaviour across clients.
- **Relying solely on external geocoders**: introduces dependency and potential API keys; chosen approach keeps core capability in-repo with optional external enrichment later.
- **Adding map rendering**: out of scope; structured data output lets clients choose their own visualization.

## Open Questions

- Should we ship a lightweight bundled gazetteer (e.g., major Swedish towns) or depend solely on live data sources?
- How aggressively should we expand the radius before prompting the user (two steps vs configurable multi-step)?
- Do we expose county-level summaries in the response, or leave that to future enhancements?

## Next Steps

1. Implement Step 1 (camera metadata enrichment) with tests.
2. Build `resolve_place` MVP, iterate on heuristics with sampled queries.
3. Deliver `find_nearby_cameras`, ensuring graceful fallbacks.
4. Update documentation and communicate the new workflow to MCP client consumers.

