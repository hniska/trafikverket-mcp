/**
 * TypeScript type definitions for Trafikverket API
 * Based on XML schemas v2.1
 */

// ============================================================================
// Common Types
// ============================================================================

export interface Geometry {
  SWEREF99TM?: string; // Well-Known Text format
  WGS84?: string; // Well-Known Text format
}

export interface ValueMetadata {
  Origin?: "calculated" | "measured" | "estimated";
  SensorNames?: string;
}

export interface MeasureValue<T> extends ValueMetadata {
  Value?: T;
}

export type PrecipitationType = "no" | "rain" | "freezing_rain" | "snow" | "sleet" | "yes";

// ============================================================================
// Weather Measurement Point (Location)
// ============================================================================

export interface WeatherMeasurepoint {
  Id?: string;
  Name?: string;
  Geometry?: Geometry;
  Observation?: Observation;
  Deleted?: boolean;
  ModifiedTime?: string; // ISO datetime
}

// ============================================================================
// Weather Observation (Time-series data)
// ============================================================================

export interface WeatherObservation extends ObservationBase {
  Id?: string;
  Measurepoint?: Location;
  Deleted?: boolean;
  ModifiedTime?: string; // ISO datetime
}

export interface Location {
  Id?: number;
  Name?: string;
  Geometry?: Geometry;
}

// ============================================================================
// Observation Base (shared structure)
// ============================================================================

export interface ObservationBase {
  Sample?: string; // ISO datetime
  Weather?: Weather;
  Surface?: SurfaceCondition;
  Air?: AirCondition;
  Wind?: WindCondition[]; // maxOccurs: 2
  DeicingChemical?: DeicingChemical;
  Subsurface?: SubsurfaceCondition;
  Aggregated5minutes?: AggregatedData;
  Aggregated10minutes?: AggregatedData;
  Aggregated30minutes?: AggregatedData;
}

export interface Observation extends ObservationBase {
  Id?: string;
}

// ============================================================================
// Weather Conditions
// ============================================================================

export interface Weather {
  Precipitation?: PrecipitationType;
}

export interface SurfaceCondition {
  Temperature?: MeasureValue<number>; // Celsius
  Water?: boolean;
  Ice?: boolean;
  Snow?: boolean;
  Grip?: MeasureValue<number>; // 0-1
  WaterDepth?: MeasureValue<number>; // millimeters
  IceDepth?: MeasureValue<number>; // millimeters
  SnowDepth?: SnowAmount;
}

export interface SnowAmount {
  Solid?: MeasureValue<number>; // millimeters
  WaterEquivalent?: MeasureValue<number>; // millimeters
}

export interface AirCondition {
  Temperature?: MeasureValue<number>; // Celsius
  Dewpoint?: MeasureValue<number>; // Celsius
  RelativeHumidity?: MeasureValue<number>; // Percentage 0-100
  VisibleDistance?: MeasureValue<number>; // meters
}

export interface WindCondition {
  Height?: 6 | 10; // Wind sensor height in meters
  Speed?: MeasureValue<number>; // meters per second
  Direction?: MeasureValue<number>; // degrees 0-360
}

export interface DeicingChemical {
  Amount?: MeasureValue<number>; // grams per square meter
}

export interface SubsurfaceCondition {
  Ground?: GroundCondition[];
}

export interface GroundCondition {
  Depth?: MeasureValue<number>; // centimeters (negative values)
  Temperature?: MeasureValue<number>; // Celsius
}

// ============================================================================
// Aggregated Data (5/10/30 minute intervals)
// ============================================================================

export interface AggregatedData {
  Wind?: WindConditionAggregated;
  Precipitation?: PrecipitationConditionAggregated;
}

export interface WindConditionAggregated {
  Height?: 6 | 10;
  SpeedMax?: MeasureValue<number>; // m/s
  SpeedAverage?: MeasureValue<number>; // m/s
}

export interface PrecipitationConditionAggregated {
  Rain?: boolean;
  Snow?: boolean;
  RainSum?: MeasureValue<number>; // millimeters
  SnowSum?: SnowAmount;
  TotalWaterEquivalent?: MeasureValue<number>; // millimeters
}

// ============================================================================
// Camera (with photo URLs)
// ============================================================================

export interface Camera {
  Id?: string;
  Name?: string;
  Active?: boolean;
  Deleted?: boolean;
  Description?: string;
  Direction?: string; // compass direction (e.g., "N", "S", "E", "W")
  HasFullSizePhoto?: boolean;
  Location?: string;
  ModifiedTime?: string; // ISO datetime
  PhotoTime?: string; // ISO datetime - when photo was taken
  PhotoUrl?: string; // URL to camera image
  Status?: string;
  Type?: string; // camera type
  CountyNo?: number[];
  Geometry?: Geometry;
}

// ============================================================================
// Traffic Safety Camera
// ============================================================================

export interface TrafficSafetyCamera {
  Id?: string;
  Name?: string;
  Bearing?: number; // degrees from north (clockwise)
  CountyNo?: number[];
  Geometry?: Geometry;
  IconId?: string;
  RoadNumber?: string;
  Deleted?: boolean;
  ModifiedTime?: string; // ISO datetime
}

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
  SeverityCode?: number; // 1-5, where 5 is most severe
  LocationDescriptor?: string;
  IconId?: string;
  RoadNumber?: string; // e.g., "Väg 274", "E 4"
  RoadNumberNumeric?: number; // e.g., 274, 4
  CountyNo?: number | number[];
  Geometry?: Geometry;
}

export interface SituationInfo {
  id: string;
  header: string;
  message?: string;
  type: string;
  severity?: number;
  roadNumber?: string;
  roadNumberNumeric?: number;
  location?: string;
  startTime?: string;
  endTime?: string;
  coordinates?: string;
}

// ============================================================================
// Traffic Flow (real-time speeds and vehicle counts)
// ============================================================================

export interface TrafficFlow {
  Id?: string;
  SiteId?: number;
  MeasurementSide?: string;
  MeasurementTime?: string; // ISO datetime
  VehicleFlowRate?: number; // vehicles per hour
  AverageVehicleSpeed?: number; // km/h
  VehicleType?: string;
  SpecificLane?: string; // e.g., "lane1"
  Deleted?: boolean;
  ModifiedTime?: string; // ISO datetime
}

export interface TrafficFlowInfo {
  id: string;
  siteId?: number;
  measurementTime?: string;
  vehicleFlowRate?: number;
  averageSpeed?: number;
  vehicleType?: string;
  lane?: string;
  measurementSide?: string;
}

// ============================================================================
// Road Condition (ice, snow, water on road surface)
// ============================================================================

export interface RoadCondition {
  Id?: string;
  RoadNumber?: string; // e.g., "E 4"
  RoadNumberNumeric?: number;
  LocationText?: string;
  ConditionCode?: number; // 1=Normal, 2=Difficult, 3=Very difficult, 4=Ice/snow
  ConditionText?: string; // e.g., "Normalt"
  ConditionInfo?: string[]; // e.g., ["Torrt"]
  StartTime?: string; // ISO datetime
  EndTime?: string; // ISO datetime
  CountyNo?: number | number[];
  Deleted?: boolean;
  ModifiedTime?: string; // ISO datetime
}

export interface RoadConditionInfo {
  id: string;
  roadNumber?: string;
  location?: string;
  condition?: string;
  conditionCode?: number;
  conditionInfo?: string[];
  startTime?: string;
  endTime?: string;
}

// ============================================================================
// API Response Structure
// ============================================================================

// RESULT can be a single object or an array depending on query structure
// Most single-query responses return an object with the data type as a property
type ResultItem<T> = {
  WeatherMeasurepoint?: T extends "WeatherMeasurepoint" ? WeatherMeasurepoint | WeatherMeasurepoint[] : never;
  WeatherObservation?: T extends "WeatherObservation" ? WeatherObservation | WeatherObservation[] : never;
  Camera?: T extends "Camera" ? Camera | Camera[] : never;
  TrafficSafetyCamera?: T extends "TrafficSafetyCamera" ? TrafficSafetyCamera | TrafficSafetyCamera[] : never;
  Situation?: T extends "Situation" ? Situation | Situation[] : never;
  TrafficFlow?: T extends "TrafficFlow" ? TrafficFlow | TrafficFlow[] : never;
  RoadCondition?: T extends "RoadCondition" ? RoadCondition | RoadCondition[] : never;
  ERROR?: {
    SOURCE?: string;
    MESSAGE?: string;
  };
  INFO?: {
    LASTMODIFIED?: { datetime?: string };
    LASTCHANGEID?: string;
    EVALRESULT?: unknown[];
    SSEURL?: string;
  };
};

export interface TrafikverketResponse<T> {
  RESPONSE?: {
    RESULT?: ResultItem<T> | ResultItem<T>[];
  };
}

// ============================================================================
// Simplified Types for MCP Tool Responses
// ============================================================================

export interface WeatherStationInfo {
  id: string;
  name: string;
  location?: {
    wgs84?: string;
    sweref99tm?: string;
  };
  observation?: {
    sampleTime?: string;
    airTemp?: number;
    roadTemp?: number;
    dewpoint?: number;
    humidity?: number;
    visibility?: number;
    wind?: {
      speed?: number;
      speedMax?: number; // maximum wind speed (gusts) over 30 minutes
      direction?: number;
      height?: number;
    };
    precipitation?: {
      type?: PrecipitationType;
      amount?: number;
      raining?: boolean;
      snowing?: boolean;
    };
    roadConditions?: {
      ice?: boolean;
      iceDepth?: number;
      snow?: boolean;
      snowDepth?: number;
      water?: boolean;
      waterDepth?: number;
    };
  };
  modifiedTime?: string;
}

export interface CameraInfo {
  id: string;
  name: string;
  active?: boolean;
  description?: string;
  direction?: string;
  hasFullSizePhoto?: boolean;
  location?: {
    text?: string;
    countyNo?: number;
    coordinates?: string;
  };
  photoTime?: string;
  photoUrl?: string;
  status?: string;
  type?: string;
  modifiedTime?: string;
}
