/**
 * XML Request Builder for Trafikverket API
 * Constructs XML queries following the Trafikverket API specification
 */

export enum FilterOperation {
  EQUAL = "EQ",
  NOT_EQUAL = "NE",
  GREATER_THAN = "GT",
  GREATER_THAN_EQUAL = "GTE",
  LESS_THAN = "LT",
  LESS_THAN_EQUAL = "LTE",
  EXISTS = "EXISTS",
  LIKE = "LIKE",
  NOT_LIKE = "NOTLIKE",
  WITHIN = "WITHIN",
  NOT_IN = "NOTIN",
}

export interface Filter {
  toXML(): string;
}

export class FieldFilter implements Filter {
  constructor(
    private operation: FilterOperation,
    private name: string,
    private value?: string | number | boolean,
  ) {}

  toXML(): string {
    if (this.operation === FilterOperation.EXISTS) {
      return `<${this.operation} name="${this.escapeXml(this.name)}" />`;
    }
    return `<${this.operation} name="${this.escapeXml(this.name)}" value="${this.escapeXml(String(this.value))}" />`;
  }

  private escapeXml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }
}

export class AndFilter implements Filter {
  constructor(private filters: Filter[]) {}

  toXML(): string {
    const inner = this.filters.map((f) => f.toXML()).join("\n    ");
    return `<AND>\n    ${inner}\n  </AND>`;
  }
}

export class OrFilter implements Filter {
  constructor(private filters: Filter[]) {}

  toXML(): string {
    const inner = this.filters.map((f) => f.toXML()).join("\n    ");
    return `<OR>\n    ${inner}\n  </OR>`;
  }
}

export interface QueryOptions {
  objectType: string;
  schemaVersion: string;
  fields: string[];
  filters?: Filter[];
  limit?: number;
  orderBy?: string;
}

export class XMLRequestBuilder {
  constructor(private apiKey: string) {}

  /**
   * Build a complete XML request for the Trafikverket API
   */
  buildRequest(options: QueryOptions): string {
    const { objectType, schemaVersion, fields, filters, limit, orderBy } = options;

    let query = `  <QUERY objecttype="${objectType}" schemaversion="${schemaVersion}"`;
    if (limit) {
      query += ` limit="${limit}"`;
    }
    if (orderBy) {
      query += ` orderby="${orderBy}"`;
    }
    query += ">\n";

    // Add INCLUDE elements for each field
    fields.forEach((field) => {
      query += `    <INCLUDE>${field}</INCLUDE>\n`;
    });

    // Add FILTER if provided
    if (filters && filters.length > 0) {
      query += "    <FILTER>\n";
      if (filters.length === 1) {
        query += `      ${filters[0].toXML()}\n`;
      } else {
        // Multiple filters wrapped in AND by default
        query += `      ${new AndFilter(filters).toXML()}\n`;
      }
      query += "    </FILTER>\n";
    }

    query += "  </QUERY>\n";

    return `<REQUEST>\n  <LOGIN authenticationkey="${this.apiKey}"/>\n${query}</REQUEST>`;
  }

  /**
   * Build request for WeatherMeasurepoint (current weather at locations)
   */
  buildWeatherMeasurepointRequest(stationName?: string, limit = 1): string {
    const fields = [
      "Id",
      "Name",
      "Geometry.WGS84",
      "Geometry.SWEREF99TM",
      "ModifiedTime",
      "Observation.Sample",
      "Observation.Air.Temperature.Value",
      "Observation.Air.Dewpoint.Value",
      "Observation.Air.RelativeHumidity.Value",
      "Observation.Air.VisibleDistance.Value",
      "Observation.Surface.Temperature.Value",
      "Observation.Surface.Ice",
      "Observation.Surface.IceDepth.Value",
      "Observation.Surface.Snow",
      "Observation.Surface.SnowDepth.Solid.Value",
      "Observation.Surface.SnowDepth.WaterEquivalent.Value",
      "Observation.Surface.Water",
      "Observation.Surface.WaterDepth.Value",
      "Observation.Wind.Speed.Value",
      "Observation.Wind.Direction.Value",
      "Observation.Wind.Height",
      "Observation.Weather.Precipitation",
      "Observation.Aggregated30minutes.Precipitation.Rain",
      "Observation.Aggregated30minutes.Precipitation.Snow",
      "Observation.Aggregated30minutes.Precipitation.TotalWaterEquivalent.Value",
      "Observation.Aggregated30minutes.Wind.SpeedMax.Value",
    ];

    const filters: Filter[] = [];
    if (stationName) {
      filters.push(new FieldFilter(FilterOperation.EQUAL, "Name", stationName));
    }

    return this.buildRequest({
      objectType: "WeatherMeasurepoint",
      schemaVersion: "2.1",
      fields,
      filters,
      limit,
    });
  }

  /**
   * Build request for WeatherObservation (historical observations)
   */
  buildWeatherObservationRequest(
    measurepointId?: number,
    limit = 10,
    orderBy = "Sample desc",
  ): string {
    const fields = [
      "Id",
      "Sample",
      "Measurepoint.Id",
      "Measurepoint.Name",
      "Measurepoint.Geometry.WGS84",
      "ModifiedTime",
      "Air.Temperature.Value",
      "Air.Dewpoint.Value",
      "Air.RelativeHumidity.Value",
      "Surface.Temperature.Value",
      "Surface.Ice",
      "Surface.Snow",
      "Surface.Water",
      "Wind.Speed.Value",
      "Wind.Direction.Value",
      "Weather.Precipitation",
    ];

    const filters: Filter[] = [];
    if (measurepointId !== undefined) {
      filters.push(new FieldFilter(FilterOperation.EQUAL, "Measurepoint.Id", measurepointId));
    }

    return this.buildRequest({
      objectType: "WeatherObservation",
      schemaVersion: "2.1",
      fields,
      filters,
      limit,
      orderBy,
    });
  }

  /**
   * Build request for Camera (with photo URLs)
   */
  buildCameraRequest(namePattern?: string, limit = 10): string {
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
    ];

    const filters: Filter[] = [];
    if (namePattern) {
      // Convert SQL-style % wildcards to Trafikverket API's * wildcards
      const apiPattern = namePattern.replace(/%/g, "*");
      // Use LIKE for partial matching on camera names or locations
      filters.push(new FieldFilter(FilterOperation.LIKE, "Name", apiPattern));
    }

    return this.buildRequest({
      objectType: "Camera",
      schemaVersion: "1.0",
      fields,
      filters,
      limit,
    });
  }

  /**
   * List all weather stations (with optional filtering)
   */
  buildListStationsRequest(namePattern?: string, limit = 100): string {
    const fields = ["Id", "Name", "Geometry.WGS84", "ModifiedTime"];

    const filters: Filter[] = [];
    if (namePattern) {
      // Convert SQL-style % wildcards to Trafikverket API's * wildcards
      const apiPattern = namePattern.replace(/%/g, "*");
      filters.push(new FieldFilter(FilterOperation.LIKE, "Name", apiPattern));
    }

    return this.buildRequest({
      objectType: "WeatherMeasurepoint",
      schemaVersion: "2.1",
      fields,
      filters,
      limit,
      orderBy: "Name",
    });
  }

  /**
   * Build request for Traffic Situations (incidents, closures, accidents)
   */
  buildSituationRequest(
    roadNumber?: string,
    county?: number,
    limit = 50,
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

  /**
   * Build request for Traffic Flow (vehicle counts and speeds)
   */
  buildTrafficFlowRequest(limit = 50): string {
    const fields = [
      "Id",
      "SiteId",
      "MeasurementSide",
      "MeasurementTime",
      "VehicleFlowRate",
      "AverageVehicleSpeed",
      "VehicleType",
      "SpecificLane",
      "Deleted",
      "ModifiedTime",
    ];

    const filters: Filter[] = [];

    // Only get active traffic flow (not deleted)
    filters.push(new FieldFilter(FilterOperation.EQUAL, "Deleted", false));

    return this.buildRequest({
      objectType: "TrafficFlow",
      schemaVersion: "1.4",
      fields,
      filters,
      limit,
    });
  }

  /**
   * Build request for Road Condition (ice, snow, water status)
   */
  buildRoadConditionRequest(roadNumber?: string, limit = 50): string {
    const fields = [
      "Id",
      "RoadNumber",
      "LocationText",
      "StartContinuousLength",
      "EndContinuousLength",
      "Temp.Value",
      "Surface.Ice",
      "Surface.IceDepth.Value",
      "Surface.Snow",
      "Surface.SnowDepth.Solid.Value",
      "Surface.Water",
      "Surface.WaterDepth.Value",
      "Weather.Precipitation",
      "Wind.Speed.Value",
      "Wind.Direction.Value",
      "Deleted",
      "ModifiedTime",
    ];

    const filters: Filter[] = [];

    // Only get active road conditions (not deleted)
    filters.push(new FieldFilter(FilterOperation.EQUAL, "Deleted", false));

    if (roadNumber) {
      filters.push(new FieldFilter(FilterOperation.EQUAL, "RoadNumber", roadNumber));
    }

    return this.buildRequest({
      objectType: "RoadCondition",
      schemaVersion: "1.1",
      fields,
      filters,
      limit,
    });
  }
}
