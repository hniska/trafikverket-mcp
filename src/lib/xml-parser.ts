/**
 * XML Response Parser for Trafikverket API
 * Parses XML responses and transforms them to TypeScript types
 */

import { XMLParser } from "fast-xml-parser";
import type {
  TrafikverketResponse,
  WeatherMeasurepoint,
  WeatherObservation,
  TrafficSafetyCamera,
  WeatherStationInfo,
  CameraInfo,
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
      for (const result of parsed.RESPONSE.RESULT) {
        if (result.ERROR) {
          throw new TrafikverketAPIError(
            result.ERROR.MESSAGE || "Unknown API error",
            result.ERROR.SOURCE,
          );
        }
      }
    }

    return parsed;
  }

  /**
   * Parse WeatherMeasurepoint response
   */
  parseWeatherMeasurepoints(xmlResponse: string): WeatherMeasurepoint[] {
    const response = this.parse<"WeatherMeasurepoint">(xmlResponse);
    const result = response.RESPONSE.RESULT[0];
    return result.WeatherMeasurepoint || [];
  }

  /**
   * Parse WeatherObservation response
   */
  parseWeatherObservations(xmlResponse: string): WeatherObservation[] {
    const response = this.parse<"WeatherObservation">(xmlResponse);
    const result = response.RESPONSE.RESULT[0];
    return result.WeatherObservation || [];
  }

  /**
   * Parse TrafficSafetyCamera response
   */
  parseTrafficSafetyCameras(xmlResponse: string): TrafficSafetyCamera[] {
    const response = this.parse<"TrafficSafetyCamera">(xmlResponse);
    const result = response.RESPONSE.RESULT[0];
    return result.TrafficSafetyCamera || [];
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
   * Transform TrafficSafetyCamera to simplified CameraInfo
   */
  transformToCameraInfo(camera: TrafficSafetyCamera): CameraInfo {
    return {
      id: camera.Id || "",
      name: camera.Name || "",
      bearing: camera.Bearing,
      roadNumber: camera.RoadNumber,
      counties: camera.CountyNo,
      location: {
        wgs84: camera.Geometry?.WGS84,
        sweref99tm: camera.Geometry?.SWEREF99TM,
      },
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
