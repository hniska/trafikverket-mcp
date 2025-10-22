---
date: 2025-10-22
topic: "Vagverket Vader - Trafikverket Data Fetching Implementation"
status: complete
git_commit: 9132072
---

# Research: Trafikverket Data Fetching Implementation

**Date**: 2025-10-22
**Research Topic**: How Trafikverket data fetching works in vagverket-vader
**Git Commit**: 9132072

## Research Question
Summarize how the Trafikverket data fetching works for building new tools.

## Summary
The Trafikverket data fetching is handled through `vagverket-vader.py`, which uses the `pytrafikverket` library to fetch real-time road weather data and camera images from the Swedish Road Traffic Authority API. The system reads station configurations, asynchronously fetches weather and camera data, stores measurements in SQLite, and outputs results in human-readable or Claude XML format.

## Detailed Findings

### Command-Line Interface (`vagverket-vader.py:262-310`)

**Arguments:**
- `--station NAME` - Fetch data for a single Trafikverket station
- `--file PATH` - Fetch data for multiple stations from a file
- `--no-images` - Skip camera image downloads (default: downloads images)
- `--config PATH` - Path to configuration file (default: `config.yaml`)
- `--claude-format` - Format output as Claude XML instead of human-readable text

**Entry Point:**
- Validates `TRAFIK_API` environment variable for API key
- Initializes `DatabaseManager` with config file
- Creates async HTTP session
- Processes each station through `process_station()`

### Station Configuration System (`vagverket-vader.py:15-53`)

**Station Data Structure (`Station` NamedTuple, lines 15-24):**
```python
class Station(NamedTuple):
    name: str              # Official Trafikverket station name
    alias: Optional[str]   # User-friendly display name
```

**Configuration File Format:**
- Text file with comma-separated values
- Format: `"Official Name","User Friendly Alias"` or just `"Official Name"`
- Example: `"Riksväg 45 Norsälven","Norsälven"`

**Station Parsing (`parse_station_line()`, lines 26-37):**
- Splits line on comma
- Strips whitespace and quotes
- Creates Station object with name and optional alias

**Station Reading (`read_stations()`, lines 39-53):**
- Opens and reads station file
- Filters out empty lines
- Returns list of Station objects

### Core Data Fetching (`process_station()`, lines 119-260)

**Function Signature:**
```python
async def process_station(
    session: aiohttp.ClientSession,
    station: Station,
    api_key: str,
    db_manager: DatabaseManager,
    download_images: bool = True,
    claude_format: bool = False
) -> None
```

**Weather Data Fetching (lines 139-184):**

1. Creates `TrafikverketWeather` API client from `pytrafikverket` library
2. Calls `async_get_weather(station.name)` to fetch real-time weather data
3. Receives weather object with properties:
   - Identification: `station_id`, `station_name`
   - Timestamps: `measure_time`, `modified_time`
   - Temperatures: `air_temp`, `road_temp`, `dew_point`
   - Wind: `winddirection`, `windforce`, `windforcemax`, `wind_height`
   - Atmospheric: `humidity`, `visible_distance`, `precipitationtype`, `precipitation_amount`
   - Conditions: `raining`, `snowing`
   - Road surface: `road_ice`, `road_ice_depth`, `road_snow`, `road_snow_depth`, `road_water`, `road_water_depth`

**Database Storage (lines 143-184):**

Station storage:
- Creates `StationRecord` with `station_id`, `name`, `alias`
- Stores in `stations` table
- Catches `IntegrityError` if station already exists (expected behavior)

Weather measurement storage:
- Creates `WeatherMeasurement` with all 21 weather attributes
- Stores in `weather_measurements` table
- Catches `IntegrityError` on duplicate (unique constraint: `station_id + measure_time`)
- Silent failure for duplicates (handles polling at same time)

**Output Formatting (lines 186-227):**

Claude Format (lines 188-189):
- Calls `print_claude_format()` for XML-style output
- Wraps data in semantic tags (`<station>`, `<temperatures>`, `<atmospheric>`)
- Uses alias for display name if available

Human Format (lines 191-227):
- Displays structured text output with sections:
  - **Temperatures**: Air, road, dew point
  - **Wind Conditions**: Direction with compass, speed, max speed, height
  - **Atmospheric Conditions**: Humidity, visibility, precipitation type/amount, rain/snow status
  - **Road Conditions**: Ice/snow/water presence and depths
  - **Timestamps**: Measurement and modification times

**Weather Data Object Structure:**

From `pytrafikverket.trafikverket_weather.TrafikverketWeather`:
```
weather.station_id          # String identifier
weather.station_name        # Display name from Trafikverket
weather.measure_time        # datetime - when measured
weather.modified_time       # datetime - last update
weather.air_temp            # float - degrees Celsius
weather.road_temp           # float - degrees Celsius
weather.dew_point           # float - degrees Celsius
weather.winddirection       # float - degrees (0-359)
weather.windforce           # float - m/s
weather.windforcemax        # float - m/s (max gusts)
weather.wind_height         # float - measurement height in meters
weather.humidity            # int - percentage (0-100)
weather.visible_distance    # int - meters
weather.precipitationtype   # string - type of precipitation
weather.precipitation_amount # float - millimeters
weather.raining             # boolean
weather.snowing             # boolean
weather.road_ice            # boolean
weather.road_ice_depth      # float or None - millimeters
weather.road_snow           # boolean
weather.road_snow_depth     # float or None - millimeters
weather.road_water          # boolean
weather.road_water_depth    # float or None - millimeters
```

### Camera Image Handling (`vagverket-vader.py:228-256`)

**Camera Fetching (lines 228-256):**

Conditional execution:
- Only runs if `download_images` is True
- Skipped when `--no-images` flag provided

Process:
1. Creates `TrafikverketCamera` API client from `pytrafikverket`
2. Calls `async_get_cameras(station.name)` to get list of cameras
3. For each camera with `photourl`:
   - Downloads image asynchronously via `download_image()`
   - Saves to `weather_images/` directory
   - Filename: `{station_alias_or_name}_camera{i}_{timestamp}.jpg`
   - Logs success/failure

**Camera Object Properties:**
```
camera.camera_name     # string - display name
camera.camera_id       # string - identifier
camera.camera_type     # string - type of camera
camera.direction       # string - compass direction it faces
camera.status          # string - operational status
camera.phototime       # datetime - when photo was taken
camera.photourl        # string - URL to current image
```

**Async Image Download (`download_image()`, lines 69-79):**
```python
async def download_image(session, url, output_path):
    # Creates output directory if needed
    # Uses aiohttp session to fetch image
    # Returns True on HTTP 200, False otherwise
```

- Non-blocking I/O with aiohttp
- Creates parent directories automatically
- Returns boolean success/failure
- Errors logged but don't stop processing

### Output Formatting

**Claude XML Format (`print_claude_format()`, lines 81-117):**

Structure:
```xml
<station>
Station: [display_name]

<temperatures>
Air Temperature: [value]°C
</temperatures>

<atmospheric>
Visibility: [value] m
Precipitation Amount: [value] mm
Raining: [boolean]
Snowing: [boolean]
</atmospheric>

<forecast>
[If forecast data attached to weather object]
Date: [value]
Type: [value]
Total precipitation: [value] mm
Max intensity: [value] mm/h
Average frozen percentage: [value]%
</forecast>
</station>
```

Design:
- Uses Rich library for console output
- Semantic XML tags for LLM parsing
- Alias system for user-friendly display
- Forecast data included if available on weather object

**Wind Direction Conversion (`get_wind_direction()`, lines 55-67):**

Conversion algorithm:
```python
def get_wind_direction(degrees):
    directions = [
        "North", "North-Northeast", "Northeast", "East-Northeast",
        "East", "East-Southeast", "Southeast", "South-Southeast",
        "South", "South-Southwest", "Southwest", "West-Southwest",
        "West", "West-Northwest", "Northwest", "North-Northwest"
    ]
    index = round(float(degrees) / 22.5) % 16
    return directions[index]
```

- 16 cardinal/intercardinal directions
- Formula: `round(degrees / 22.5) % 16`
- Handles edge cases with modulo (360°+ wraps correctly)
- Returns "Unknown" for None input


### Error Handling

**API Errors (lines 138-260):**
- Top-level try-except in `process_station()`
- `IntegrityError` from duplicate station insert - silently caught (expected)
- `IntegrityError` from duplicate measurement insert - silently caught (expected)
- Other exceptions logged with station name and error message

**HTTP Session:**
- Shared aiohttp session across all requests
- Connection pooling for efficiency
- Timeout handled by aiohttp defaults

**File Operations:**
- Image download failures logged but don't stop processing
- File system errors handled in `download_image()`

## Code References

### Primary Files
- `vagverket-vader.py` - Main Trafikverket data fetching script
- `database.py` - SQLite database management

### Key Functions
- `vagverket-vader.py:262` - `main()` - Entry point and async orchestration
- `vagverket-vader.py:119` - `process_station()` - Core data fetching function
- `vagverket-vader.py:81` - `print_claude_format()` - XML output formatting
- `vagverket-vader.py:55` - `get_wind_direction()` - Wind direction conversion
- `vagverket-vader.py:69` - `download_image()` - Async image download
- `vagverket-vader.py:39` - `read_stations()` - Station file parsing
- `database.py:171` - `store_station()` - Station storage
- `database.py:211` - `store_weather_measurement()` - Measurement storage

### Configuration
- `config.yaml` - Database path configuration
- Station list files - Text format with station names and aliases

## Architecture

### Data Flow

```
Command Line Arguments
        ↓
Environment Variables (TRAFIK_API key)
        ↓
Configuration Files (station list)
        ↓
Async Station Processing Loop
        ├→ Trafikverket Weather API
        ├→ Trafikverket Camera API
        ├→ Async Image Downloads
        └→ Database Storage
        ↓
Output Formatting
        ├→ Human-readable text
        └→ Claude XML format
```

### Async Execution

- `aiohttp.ClientSession` created once in `main()`
- Shared across all `process_station()` calls
- Image downloads happen concurrently within each station's processing
- No explicit rate limiting (relies on API endpoint rate limits)


## Implementation Patterns

### Configuration System
- Environment variable for API key (`TRAFIK_API`)
- YAML for database settings
- Text files for human-editable station lists
- Alias system for user-friendly display names

### Error Resilience
- Silent failure for expected duplicates (polling scenario)
- Graceful handling of missing images
- Per-station error isolation (one station failure doesn't stop others)
- No data loss on API temporary failures (measurements unique per time)

### Output Flexibility
- Dual format support (human-readable + Claude XML)
- Alias-based display names without modifying stored data
- Rich library for enhanced console output
- Optional forecast data support

### Asynchronous Processing
- Single session for connection pooling
- Parallel image downloads within station processing
- No blocking I/O operations
- Automatic retry/timeout via aiohttp defaults

## Integration Points for New Tools

### 1. Direct API Access
```python
from pytrafikverket.trafikverket_weather import TrafikverketWeather
import aiohttp

async with aiohttp.ClientSession() as session:
    weather_api = TrafikverketWeather(session, api_key)
    weather = await weather_api.async_get_weather('Station Name')
```

### 2. New Output Formats
- Follow `print_claude_format()` pattern
- Accept `station` and `weather` objects as input
- Use Rich library or custom formatting

## Technical Specifications

### Weather Data Fields
- **Temperature**: `air_temp`, `road_temp`, `dew_point` (°C)
- **Wind**: `winddirection` (degrees), `windforce` (m/s), `windforcemax` (m/s), `wind_height` (m)
- **Atmospheric**: `humidity` (%), `visible_distance` (m), `precipitationtype` (string), `precipitation_amount` (mm)
- **Conditions**: `raining`, `snowing` (boolean)
- **Road Surface**: `road_ice`, `road_snow`, `road_water` (boolean), `road_ice_depth`, `road_snow_depth`, `road_water_depth` (mm)
- **Timestamps**: `measure_time`, `modified_time` (ISO format)

### API Requirements
- **Trafikverket API Key**: Required via `TRAFIK_API` environment variable
- **Library**: `pytrafikverket` Python package
- **Session**: Requires `aiohttp.ClientSession` for async operations
- **Station Names**: Must match official Trafikverket station names


## Deep Dive: pytrafikverket Library Architecture

This section details the internal structure and data fetching mechanisms of the `pytrafikverket` library, which is critical for rebuilding this functionality in JavaScript.

### 1. Overall Architecture

**Core Components:**
- `trafikverket.py` - Base API client handling HTTP communication and request/response management
- `trafikverket_weather.py` - Weather-specific queries and data parsing
- `trafikverket_camera.py` - Camera queries and image URL retrieval
- `filters.py` - Query filtering system (FilterOperation, FieldFilter, AndFilter, OrFilter, FieldSort)
- `helpers.py` - XML parsing utilities (NodeHelper class)
- `models.py` - TypeScript-like dataclasses for structured response data
- `exceptions.py` - Domain-specific exception classes

### 2. Request/Response Flow

#### **Complete Data Fetching Pipeline**

```
User Code (async_get_weather)
    ↓
FieldFilter Objects Created
    ↓
XML Request Generation (_generate_request_data)
    ↓
HTTP POST to https://api.trafikinfo.trafikverket.se/v2/data.xml
    ↓
XML Response Received
    ↓
Error Node Detection
    ↓
XPath Selection of Result Nodes (/RESPONSE/RESULT/WeatherMeasurepoint)
    ↓
XML → Python Object Transformation (weather_from_xml_node)
    ↓
Dataclass Returned to User
```

### 3. Authentication Mechanism

**API Key Handling:**
- API key embedded in XML request payload: `<LOGIN authenticationkey="YOUR_API_KEY"/>`
- Not a bearer token or standard HTTP header auth
- Single HTTP header: `{"content-type": "text/xml"}`

**API Endpoint:**
- Single endpoint for all operations: `https://api.trafikinfo.trafikverket.se/v2/data.xml`
- All query types (weather, train, camera, ferry) use same endpoint
- Differentiation via `objecttype` parameter in XML

### 4. XML Request Structure

The library generates requests in this format:

```xml
<REQUEST>
  <LOGIN authenticationkey="[API_KEY]"/>
  <QUERY objecttype="WeatherMeasurepoint" schemaversion="2.0">
    <INCLUDE>Name</INCLUDE>
    <INCLUDE>Id</INCLUDE>
    <INCLUDE>ModifiedTime</INCLUDE>
    <!-- ... all required fields ... -->
    <FILTER>
      <EQ name="Name" value="Kiruna"/>
    </FILTER>
  </QUERY>
</REQUEST>
```

**Request Components:**
- `<LOGIN>` - API authentication
- `<QUERY>` - Main query element with objecttype and schema version
- `<INCLUDE>` - Field specification (must explicitly list fields to return)
- `<FILTER>` - Filtering conditions (can be nested with AND/OR logic)

### 5. Filter System (Critical for JavaScript Rebuild)

#### **FilterOperation Enum**
```
EQUAL (EQ)
NOT_EQUAL (NE)
GREATER_THAN (GT)
GREATER_THAN_EQUAL (GTE)
LESS_THAN (LT)
LESS_THAN_EQUAL (LTE)
EXISTS
LIKE
NOT_LIKE
WITH_IN
NOT_IN
```

#### **Filter Classes**

**FieldFilter** - Single condition:
```python
FieldFilter(FilterOperation.EQUAL, "Name", "Kiruna")
→ <EQ name="Name" value="Kiruna"/>
```

**OrFilter** - Multiple conditions (at least one must match):
```python
OrFilter([
    FieldFilter(FilterOperation.LIKE, "Name", "Stockholm"),
    FieldFilter(FilterOperation.LIKE, "Name", "Kiruna"),
])
→ <OR>
    <LIKE name="Name" value="Stockholm"/>
    <LIKE name="Name" value="Kiruna"/>
  </OR>
```

**AndFilter** - Multiple conditions (all must match):
```python
AndFilter([
    FieldFilter(FilterOperation.EQUAL, "Advertised", "true"),
    FieldFilter(FilterOperation.GT, "Temperature", "0"),
])
→ <AND>
    <EQ name="Advertised" value="true"/>
    <GT name="Temperature" value="0"/>
  </AND>
```

**FieldSort** - Result ordering:
```python
FieldSort("AdvertisedTimeAtLocation", SortOrder.ASCENDING)
→ orderby="AdvertisedTimeAtLocation asc"
```

### 6. XML → Python Object Transformation

#### **NodeHelper Class** (XPath Wrapper)

Safe XML extraction utility:

```python
class NodeHelper:
    def get_text(field: str) -> str | None
        # Extracts text from XPath

    def get_number(field: str) -> float | None
        # Extracts and converts to float

    def get_bool(field: str) -> bool | None
        # Extracts boolean ("true" case-insensitive)

    def get_datetime(field: str) -> datetime | None
        # Parses ISO datetime with timezone conversion
```

#### **Data Transformation Pattern**

For each XML node returned:
1. Create NodeHelper wrapper
2. Extract fields using XPath paths (e.g., "Observation/Air/Temperature/Value")
3. Apply type conversion (text → float, string → bool, string → datetime)
4. Apply business logic transformations (e.g., precipitation rate conversion: 30min → hourly)
5. Create dataclass instance with extracted values

**Example: Weather Parsing**

```python
async def weather_from_xml_node(node) -> WeatherStationInfoModel:
    node_helper = NodeHelper(node)

    station_name = node_helper.get_text("Name")
    station_id = node_helper.get_text("Id")
    air_temp = node_helper.get_number("Observation/Air/Temperature/Value")
    road_temp = node_helper.get_number("Observation/Road/Temperature/Value")
    humidity = node_helper.get_number("Observation/Air/RelativeHumidity/Value")
    measure_time = node_helper.get_datetime("MeasureTime")
    modified_time = node_helper.get_datetime("ModifiedTime")

    # Precipitation rate conversion: 30min data → hourly
    precipitation_amount = node_helper.get_number(
        "Observation/Aggregated30minutes/Precipitation/TotalWaterEquivalent/Value"
    )
    if precipitation_amount:
        precipitation_amount = precipitation_amount * 2

    # ... extract all other 18 fields ...

    return WeatherStationInfoModel(
        station_name=station_name,
        station_id=station_id,
        air_temp=air_temp,
        road_temp=road_temp,
        humidity=humidity,
        measure_time=measure_time,
        modified_time=modified_time,
        precipitation_amount=precipitation_amount,
        # ... 18 more fields ...
    )
```

### 7. HTTP Session Management

**Session Pattern (Critical for Concurrency):**

```python
# Create once per application
async with aiohttp.ClientSession() as session:
    # Reuse for all API calls
    weather_api = TrafikverketWeather(session, api_key)
    train_api = TrafikverketTrain(session, api_key)

    # Each call shares session for connection pooling
    weather = await weather_api.async_get_weather("Station 1")
    cameras = await train_api.async_get_cameras("Station 1")
```

**Key Points:**
- Single session instance created once
- Session passed to each API client constructor
- All HTTP requests use this shared session
- Automatic connection pooling and reuse
- Timeout handling via aiohttp defaults

### 8. Error Handling Strategy

#### **Error Detection Flow**

All responses checked for ERROR nodes before processing:

```python
# Parse XML response
response_tree = etree.fromstring(content)

# Check for errors
error_nodes = response_tree.xpath("/RESPONSE/RESULT/ERROR")

if len(error_nodes) > 0:
    error_node = error_nodes[0]
    helper = NodeHelper(error_node)
    source = helper.get_text("SOURCE")
    message = helper.get_text("MESSAGE")

    if response.status == 401:
        raise InvalidAuthentication(f"Source: {source}, message: {message}")
    raise UnknownError(f"Source: {source}, message: {message}")
```

#### **Exception Hierarchy**

**Authentication Errors:**
- `InvalidAuthentication` - 401 status (bad API key)

**API Errors:**
- `UnknownError` - General API errors with SOURCE and MESSAGE from response

**Data Not Found:**
- `NoWeatherStationFound`
- `NoTrainStationFound`
- `NoCameraFound`
- `NoFerryFound`

**Duplicate Results:**
- `MultipleWeatherStationsFound`
- `MultipleTrainStationsFound`
- `MultipleCamerasFound`

### 9. Timezone Handling

**Timezone Conversion Pattern:**

```python
# All timestamps converted to Sweden timezone
zoneinfo = await aiozoneinfo.async_get_time_zone("Europe/Stockholm")

if measure_time:
    measure_time = measure_time.replace(tzinfo=zoneinfo)

if modified_time:
    modified_time = modified_time.replace(tzinfo=zoneinfo)
```

**Format Constant:**
```python
DATE_TIME_FORMAT = "%Y-%m-%dT%H:%M:%S"  # ISO format from API
```

### 10. Data Models (Dataclass Pattern)

**WeatherStationInfoModel Example:**

```python
@dataclass
class WeatherStationInfoModel:
    # Identification
    station_name: str
    station_id: str

    # Temperature (°C)
    air_temp: float | None
    road_temp: float | None
    dew_point: float | None

    # Wind (m/s or degrees)
    windforce: float | None
    windforcemax: float | None
    winddirection: float | None
    wind_height: float | None

    # Atmospheric (%, m, mm)
    humidity: float | None
    visible_distance: float | None
    precipitation_amount: float | None
    precipitationtype: str | None

    # Conditions (boolean)
    raining: bool | None
    snowing: bool | None

    # Road Surface (boolean + optional depth in mm)
    road_ice: bool | None
    road_ice_depth: float | None
    road_snow: bool | None
    road_snow_depth: float | None
    road_water: bool | None
    road_water_depth: float | None

    # Timestamps (datetime with timezone)
    measure_time: datetime | None
    modified_time: datetime | None
```

### 11. Camera Data Model

```python
@dataclass
class CameraInfoModel:
    camera_name: str
    camera_id: str
    camera_type: str
    direction: str           # Compass direction
    status: str              # Operational status
    photourl: str | None     # Direct URL to image
    phototime: datetime | None
    location: LocationDataModel  # Lat/long coordinates
```

### 12. Integration Pattern for JavaScript Rebuild

**Essential Steps to Replicate:**

1. **XML Builder** - Create utility to build XML request strings with:
   - Authentication block
   - Query object type and schema version
   - Dynamic field inclusion
   - Recursive filter building (AND/OR nesting)

2. **Filter Classes** - Implement FilterOperation enum and filter classes:
   - FieldFilter
   - AndFilter
   - OrFilter
   - FieldSort
   - Generate XML representation

3. **XML Parser** - Parse responses using:
   - DOMParser or XML library
   - XPath queries to extract nodes
   - NodeHelper equivalent for safe field extraction

4. **Data Models** - Use TypeScript interfaces for:
   - WeatherStationInfoModel
   - CameraInfoModel
   - Train/Ferry models as needed

5. **Session Management** - Implement async HTTP client:
   - Reusable session with connection pooling
   - Single endpoint: `https://api.trafikinfo.trafikverket.se/v2/data.xml`
   - Error handling for ERROR nodes in responses
   - Timezone conversion to Europe/Stockholm

6. **Async Pattern** - Use Promise-based async/await:
   - Top-level async function for each API query type
   - Proper error handling with try/catch
   - Return typed data objects (TypeScript interfaces)

### 13. Key Differences from Traditional REST APIs

**XML-Based (Not JSON):**
- Request and response both XML
- Requires XPath for data extraction instead of simple property access
- Field specification more verbose (explicit INCLUDE elements)

**Single Endpoint:**
- All query types hit same endpoint
- Differentiation via objecttype and schema version

**Explicit Field Specification:**
- Must list all fields you want returned
- No wildcard or default field sets
- Reduces data transfer but requires knowing available fields

**Complex Filtering:**
- Support for AND/OR nesting
- Multiple filter operators beyond simple equality
- Filter objects build XML structure programmatically

**Schema Versioning:**
- Each object type has schema version (e.g., "2.0")
- Version required in request, may affect field availability

