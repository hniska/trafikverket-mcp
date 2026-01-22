/**
 * XML Response Parser for Trafikverket API
 * Parses XML responses and transforms them to TypeScript types
 */

import { XMLParser } from "fast-xml-parser";
import type {
  TrafikverketResponse,
  WeatherMeasurepoint,
  WeatherObservation,
  Camera,
  WeatherStationInfo,
  CameraInfo,
  Situation,
  SituationInfo,
  TrafficFlow,
  TrafficFlowInfo,
  RoadCondition,
  RoadConditionInfo,
} from "../types/trafikverket.js";

export class TrafikverketAPIError extends Error {
  constructor(
    message: string,
    public source?: string,
  ) {
    super(message);
    this.name = "TrafikverketAPIError";
  }
}

export class XMLResponseParser {
  private parser: XMLParser;

  constructor() {
    this.parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
      textNodeName: "#text",
      parseAttributeValue: true,
      trimValues: true,
    });
  }

  /**
   * Parse XML response and check for errors
   */
  parse<T extends string>(xmlResponse: string): TrafikverketResponse<T> {
    const parsed = this.parser.parse(xmlResponse) as TrafikverketResponse<T>;

    // Check for API errors
    if (parsed.RESPONSE?.RESULT) {
      const result = parsed.RESPONSE.RESULT;

      // Handle both single object and array cases
      if (result && typeof result === "object") {
        if ("ERROR" in result) {
          // Single result with error
          const error = result as unknown as { ERROR: { MESSAGE?: string; SOURCE?: string } };
          throw new TrafikverketAPIError(
            error.ERROR.MESSAGE || "Unknown API error",
            error.ERROR.SOURCE,
          );
        }

        // Check if it's an array of results
        if (Array.isArray(result)) {
          for (const item of result) {
            if (item && item.ERROR) {
              throw new TrafikverketAPIError(
                item.ERROR.MESSAGE || "Unknown API error",
                item.ERROR.SOURCE,
              );
            }
          }
        }
      }
    }

    return parsed;
  }

  /**
   * Extract result object from RESULT (handles both single object and array)
   */
  private getResultObject<T extends string>(response: TrafikverketResponse<T>): Record<string, unknown> | null {
    const result = response.RESPONSE?.RESULT;
    if (!result) return null;

    // Handle array of results (multi-query responses)
    if (Array.isArray(result)) {
      return result[0] ?? null;
    }

    // Single object result
    return result as Record<string, unknown>;
  }

  /**
   * Parse WeatherMeasurepoint response
   */
  parseWeatherMeasurepoints(xmlResponse: string): WeatherMeasurepoint[] {
    const response = this.parse<"WeatherMeasurepoint">(xmlResponse);
    const result = this.getResultObject(response);

    if (!result) {
      return [];
    }

    // If result has WeatherMeasurepoint property
    if ("WeatherMeasurepoint" in result) {
      const wp = result.WeatherMeasurepoint as WeatherMeasurepoint | WeatherMeasurepoint[];
      return Array.isArray(wp) ? wp : wp ? [wp] : [];
    }

    return [];
  }

  /**
   * Parse WeatherObservation response
   */
  parseWeatherObservations(xmlResponse: string): WeatherObservation[] {
    const response = this.parse<"WeatherObservation">(xmlResponse);
    const result = this.getResultObject(response);

    if (!result) {
      return [];
    }

    if ("WeatherObservation" in result) {
      const wo = result.WeatherObservation as WeatherObservation | WeatherObservation[];
      return Array.isArray(wo) ? wo : wo ? [wo] : [];
    }

    return [];
  }

  /**
   * Parse Camera response
   */
  parseCameras(xmlResponse: string): Camera[] {
    const response = this.parse<"Camera">(xmlResponse);
    const result = this.getResultObject(response);

    if (!result) {
      return [];
    }

    if ("Camera" in result) {
      const cameras = result.Camera as Camera | Camera[];
      return Array.isArray(cameras) ? cameras : cameras ? [cameras] : [];
    }

    return [];
  }

  /**
   * Transform WeatherMeasurepoint to simplified WeatherStationInfo
   */
  transformToWeatherStationInfo(measurepoint: WeatherMeasurepoint): WeatherStationInfo {
    const obs = measurepoint.Observation;

    return {
      id: measurepoint.Id || "",
      name: measurepoint.Name || "",
      location: {
        wgs84: measurepoint.Geometry?.WGS84,
        sweref99tm: measurepoint.Geometry?.SWEREF99TM,
      },
      observation: obs
        ? {
            sampleTime: obs.Sample,
            airTemp: obs.Air?.Temperature?.Value,
            roadTemp: obs.Surface?.Temperature?.Value,
            dewpoint: obs.Air?.Dewpoint?.Value,
            humidity: obs.Air?.RelativeHumidity?.Value,
            visibility: obs.Air?.VisibleDistance?.Value,
            wind:
              obs.Wind && obs.Wind.length > 0
                ? {
                    speed: obs.Wind[0].Speed?.Value,
                    speedMax: obs.Aggregated30minutes?.Wind?.SpeedMax?.Value,
                    direction: obs.Wind[0].Direction?.Value,
                    height: obs.Wind[0].Height,
                  }
                : undefined,
            precipitation: {
              type: obs.Weather?.Precipitation,
              amount: obs.Aggregated30minutes?.Precipitation?.TotalWaterEquivalent?.Value,
              raining: obs.Aggregated30minutes?.Precipitation?.Rain,
              snowing: obs.Aggregated30minutes?.Precipitation?.Snow,
            },
            roadConditions: {
              ice: obs.Surface?.Ice,
              iceDepth: obs.Surface?.IceDepth?.Value,
              snow: obs.Surface?.Snow,
              snowDepth: obs.Surface?.SnowDepth?.Solid?.Value,
              water: obs.Surface?.Water,
              waterDepth: obs.Surface?.WaterDepth?.Value,
            },
          }
        : undefined,
      modifiedTime: measurepoint.ModifiedTime,
    };
  }

  /**
   * Transform Camera to simplified CameraInfo
   */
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

  /**
   * Parse Situation response
   */
  parseSituations(xmlResponse: string): Situation[] {
    const response = this.parse<"Situation">(xmlResponse);
    const result = this.getResultObject(response);

    if (!result) {
      return [];
    }

    if ("Situation" in result) {
      const situations = result.Situation as Situation | Situation[];
      return Array.isArray(situations) ? situations : situations ? [situations] : [];
    }

    return [];
  }

  /**
   * Transform Situation to simplified SituationInfo
   */
  transformToSituationInfo(situation: Situation): SituationInfo[] {
    const devs = situation.Deviation;
    const deviations = Array.isArray(devs) ? devs : devs ? [devs] : [];

    // Each deviation becomes a separate SituationInfo
    return deviations.map((dev) => ({
      id: situation.Id || "",
      header: dev.Header || "No information",
      message: dev.Message,
      type: dev.MessageType || "Annat",
      severity: dev.SeverityCode,
      roadNumber: dev.RoadNumber,
      location: dev.LocationDescriptor,
      startTime: dev.StartTime,
      endTime: dev.EndTime,
      coordinates: situation.Geometry?.WGS84,
    }));
  }

  /**
   * Parse TrafficFlow response
   */
  parseTrafficFlows(xmlResponse: string): TrafficFlow[] {
    const response = this.parse<"TrafficFlow">(xmlResponse);
    const result = this.getResultObject(response);

    if (!result) {
      return [];
    }

    if ("TrafficFlow" in result) {
      const flows = result.TrafficFlow as TrafficFlow | TrafficFlow[];
      return Array.isArray(flows) ? flows : flows ? [flows] : [];
    }

    return [];
  }

  /**
   * Transform TrafficFlow to simplified TrafficFlowInfo
   */
  transformToTrafficFlowInfo(flow: TrafficFlow): TrafficFlowInfo {
    return {
      id: flow.Id || "",
      siteId: flow.SiteId,
      measurementTime: flow.MeasurementTime,
      vehicleFlowRate: flow.VehicleFlowRate,
      averageSpeed: flow.AverageVehicleSpeed,
      vehicleType: flow.VehicleType,
      lane: flow.SpecificLane,
      measurementSide: flow.MeasurementSide,
    };
  }

  /**
   * Parse RoadCondition response
   */
  parseRoadConditions(xmlResponse: string): RoadCondition[] {
    const response = this.parse<"RoadCondition">(xmlResponse);
    const result = this.getResultObject(response);

    if (!result) {
      return [];
    }

    if ("RoadCondition" in result) {
      const conditions = result.RoadCondition as RoadCondition | RoadCondition[];
      return Array.isArray(conditions) ? conditions : conditions ? [conditions] : [];
    }

    return [];
  }

  /**
   * Transform RoadCondition to simplified RoadConditionInfo
   */
  transformToRoadConditionInfo(condition: RoadCondition): RoadConditionInfo {
    return {
      id: condition.Id || "",
      roadNumber: condition.RoadNumber,
      location: condition.LocationText,
      startLength: condition.StartContinuousLength,
      endLength: condition.EndContinuousLength,
      temperature: condition.Temp?.Value,
      surface: condition.Surface
        ? {
            ice: condition.Surface.Ice,
            iceDepth: condition.Surface.IceDepth?.Value,
            snow: condition.Surface.Snow,
            snowDepth: condition.Surface.SnowDepth?.Solid?.Value,
            water: condition.Surface.Water,
            waterDepth: condition.Surface.WaterDepth?.Value,
          }
        : undefined,
      precipitation: condition.Weather?.Precipitation,
      wind:
        condition.Wind && condition.Wind.length > 0
          ? {
              speed: condition.Wind[0].Speed?.Value,
              direction: condition.Wind[0].Direction?.Value,
            }
          : undefined,
    };
  }

  /**
   * Format weather direction from degrees to cardinal direction
   */
  formatWindDirection(degrees?: number): string {
    if (degrees === undefined) return "Unknown";

    const directions = [
      "North",
      "North-Northeast",
      "Northeast",
      "East-Northeast",
      "East",
      "East-Southeast",
      "Southeast",
      "South-Southeast",
      "South",
      "South-Southwest",
      "Southwest",
      "West-Southwest",
      "West",
      "West-Northwest",
      "Northwest",
      "North-Northwest",
    ];

    const index = Math.round(degrees / 22.5) % 16;
    return directions[index];
  }
}
