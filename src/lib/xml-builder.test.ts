import { describe, it, expect } from "vitest";
import {
  FilterOperation,
  FieldFilter,
  AndFilter,
  OrFilter,
  XMLRequestBuilder,
} from "./xml-builder.js";

describe("FieldFilter", () => {
  it("should create EQ filter with proper XML format", () => {
    const filter = new FieldFilter(FilterOperation.EQUAL, "Name", "TestStation");
    const xml = filter.toXML();
    expect(xml).toBe(
      '<EQ name="Name" value="TestStation" />'
    );
  });

  it("should create EXISTS filter without value attribute", () => {
    const filter = new FieldFilter(FilterOperation.EXISTS, "SomeField");
    const xml = filter.toXML();
    expect(xml).toBe('<EXISTS name="SomeField" />');
  });

  it("should handle numeric values in filters", () => {
    const filter = new FieldFilter(FilterOperation.EQUAL, "Id", 12345);
    const xml = filter.toXML();
    expect(xml).toBe('<EQ name="Id" value="12345" />');
  });

  it("should properly escape XML special characters in name", () => {
    const filter = new FieldFilter(FilterOperation.EQUAL, 'Name"With"Quotes', "value");
    const xml = filter.toXML();
    expect(xml).toContain('&quot;');
    expect(xml).not.toContain('"With"');
  });

  it("should properly escape XML special characters in value", () => {
    const filter = new FieldFilter(FilterOperation.EQUAL, "Name", 'Value<>&"');
    const xml = filter.toXML();
    expect(xml).toContain("&lt;");
    expect(xml).toContain("&gt;");
    expect(xml).toContain("&amp;");
    expect(xml).toContain("&quot;");
  });

  it("should handle apostrophe escaping", () => {
    const filter = new FieldFilter(FilterOperation.EQUAL, "Name", "Value's");
    const xml = filter.toXML();
    expect(xml).toContain("&apos;");
  });

  it("should create LIKE filters for pattern matching", () => {
    const filter = new FieldFilter(FilterOperation.LIKE, "Name", "Stock%");
    const xml = filter.toXML();
    expect(xml).toBe('<LIKE name="Name" value="Stock%" />');
  });

  it("should create GT (greater than) filters", () => {
    const filter = new FieldFilter(FilterOperation.GREATER_THAN, "Temperature", 0);
    const xml = filter.toXML();
    expect(xml).toBe('<GT name="Temperature" value="0" />');
  });

  it("should create LT (less than) filters", () => {
    const filter = new FieldFilter(FilterOperation.LESS_THAN, "Temperature", 10);
    const xml = filter.toXML();
    expect(xml).toBe('<LT name="Temperature" value="10" />');
  });
});

describe("AndFilter", () => {
  it("should combine multiple filters with AND logic", () => {
    const filter1 = new FieldFilter(FilterOperation.EQUAL, "Name", "Station");
    const filter2 = new FieldFilter(FilterOperation.GREATER_THAN, "Temp", 0);
    const andFilter = new AndFilter([filter1, filter2]);
    const xml = andFilter.toXML();

    expect(xml).toContain("<AND>");
    expect(xml).toContain('</AND>');
    expect(xml).toContain('EQ name="Name"');
    expect(xml).toContain('GT name="Temp"');
  });

  it("should format AND filter with proper indentation", () => {
    const filter1 = new FieldFilter(FilterOperation.EQUAL, "A", "1");
    const andFilter = new AndFilter([filter1]);
    const xml = andFilter.toXML();

    expect(xml).toMatch(/<AND>\n\s+<EQ/);
    expect(xml).toMatch(/\/>\n\s+<\/AND>/);
  });

  it("should handle empty filters array", () => {
    const andFilter = new AndFilter([]);
    const xml = andFilter.toXML();
    expect(xml).toContain("<AND>");
    expect(xml).toContain("</AND>");
  });
});

describe("OrFilter", () => {
  it("should combine multiple filters with OR logic", () => {
    const filter1 = new FieldFilter(FilterOperation.EQUAL, "Name", "Station1");
    const filter2 = new FieldFilter(FilterOperation.EQUAL, "Name", "Station2");
    const orFilter = new OrFilter([filter1, filter2]);
    const xml = orFilter.toXML();

    expect(xml).toContain("<OR>");
    expect(xml).toContain("</OR>");
    expect(xml).toContain('EQ name="Name" value="Station1"');
    expect(xml).toContain('EQ name="Name" value="Station2"');
  });

  it("should format OR filter with proper indentation", () => {
    const filter1 = new FieldFilter(FilterOperation.EQUAL, "A", "1");
    const orFilter = new OrFilter([filter1]);
    const xml = orFilter.toXML();

    expect(xml).toMatch(/<OR>\n\s+<EQ/);
    expect(xml).toMatch(/\/>\n\s+<\/OR>/);
  });
});

describe("XMLRequestBuilder", () => {
  const builder = new XMLRequestBuilder("test-api-key");

  it("should initialize with API key", () => {
    expect(() => {
      new XMLRequestBuilder("valid-key");
    }).not.toThrow();
  });

  it("should build basic XML request with LOGIN and QUERY", () => {
    const xml = builder.buildRequest({
      objectType: "WeatherMeasurepoint",
      schemaVersion: "2.1",
      fields: ["Id", "Name"],
    });

    expect(xml).toContain('<REQUEST>');
    expect(xml).toContain('</REQUEST>');
    expect(xml).toContain('authenticationkey="test-api-key"');
    expect(xml).toContain('objecttype="WeatherMeasurepoint"');
    expect(xml).toContain('schemaversion="2.1"');
    expect(xml).toContain('<INCLUDE>Id</INCLUDE>');
    expect(xml).toContain('<INCLUDE>Name</INCLUDE>');
  });

  it("should add FILTER section when filters provided", () => {
    const filter = new FieldFilter(FilterOperation.EQUAL, "Name", "TestStation");
    const xml = builder.buildRequest({
      objectType: "WeatherMeasurepoint",
      schemaVersion: "2.1",
      fields: ["Id"],
      filters: [filter],
    });

    expect(xml).toContain('<FILTER>');
    expect(xml).toContain('</FILTER>');
    expect(xml).toContain('EQ name="Name"');
  });

  it("should wrap multiple filters in AND by default", () => {
    const filter1 = new FieldFilter(FilterOperation.EQUAL, "Name", "Station");
    const filter2 = new FieldFilter(FilterOperation.EXISTS, "Data");
    const xml = builder.buildRequest({
      objectType: "WeatherMeasurepoint",
      schemaVersion: "2.1",
      fields: ["Id"],
      filters: [filter1, filter2],
    });

    expect(xml).toContain("<AND>");
    expect(xml).toContain("</AND>");
  });

  it("should add LIMIT attribute when specified", () => {
    const xml = builder.buildRequest({
      objectType: "WeatherMeasurepoint",
      schemaVersion: "2.1",
      fields: ["Id"],
      limit: 50,
    });

    expect(xml).toContain('limit="50"');
  });

  it("should add ORDERBY attribute when specified", () => {
    const xml = builder.buildRequest({
      objectType: "WeatherMeasurepoint",
      schemaVersion: "2.1",
      fields: ["Id"],
      orderBy: "Name",
    });

    expect(xml).toContain('orderby="Name"');
  });

  it("should include both LIMIT and ORDERBY when both specified", () => {
    const xml = builder.buildRequest({
      objectType: "WeatherMeasurepoint",
      schemaVersion: "2.1",
      fields: ["Id"],
      limit: 100,
      orderBy: "ModifiedTime desc",
    });

    expect(xml).toContain('limit="100"');
    expect(xml).toContain('orderby="ModifiedTime desc"');
  });

  describe("buildWeatherMeasurepointRequest", () => {
    it("should build weather measurepoint request without filters", () => {
      const xml = builder.buildWeatherMeasurepointRequest();

      expect(xml).toContain('objecttype="WeatherMeasurepoint"');
      expect(xml).toContain('schemaversion="2.1"');
      expect(xml).toContain("<INCLUDE>Name</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Observation.Wind.Speed.Value</INCLUDE>");
    });

    it("should build weather measurepoint request with station name filter", () => {
      const xml = builder.buildWeatherMeasurepointRequest("Stockholm");

      expect(xml).toContain('EQ name="Name" value="Stockholm"');
      expect(xml).toContain('limit="1"');
    });

    it("should include all required weather fields", () => {
      const xml = builder.buildWeatherMeasurepointRequest();

      expect(xml).toContain("<INCLUDE>Id</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Observation.Sample</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Observation.Air.Temperature.Value</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Observation.Wind.Speed.Value</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Observation.Surface.Ice</INCLUDE>");
    });

    it("should respect custom limit parameter", () => {
      const xml = builder.buildWeatherMeasurepointRequest(undefined, 10);

      expect(xml).toContain('limit="10"');
    });
  });

  describe("buildWeatherObservationRequest", () => {
    it("should build weather observation request without filters", () => {
      const xml = builder.buildWeatherObservationRequest();

      expect(xml).toContain('objecttype="WeatherObservation"');
      expect(xml).toContain('schemaversion="2.1"');
      expect(xml).toContain('limit="10"');
      expect(xml).toContain('orderby="Sample desc"');
    });

    it("should build weather observation request with measurepoint ID", () => {
      const xml = builder.buildWeatherObservationRequest(12345);

      expect(xml).toContain('EQ name="Measurepoint.Id" value="12345"');
    });

    it("should include observation-specific fields", () => {
      const xml = builder.buildWeatherObservationRequest();

      expect(xml).toContain("<INCLUDE>Sample</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Air.Temperature.Value</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Surface.Ice</INCLUDE>");
    });

    it("should respect custom limit and orderBy parameters", () => {
      const xml = builder.buildWeatherObservationRequest(123, 20, "ModifiedTime");

      expect(xml).toContain('limit="20"');
      expect(xml).toContain('orderby="ModifiedTime"');
    });
  });

  describe("buildCameraRequest", () => {
    it("should build camera request without filters", () => {
      const xml = builder.buildCameraRequest();

      expect(xml).toContain('objecttype="Camera"');
      expect(xml).toContain('schemaversion="1.0"');
      expect(xml).toContain('limit="10"');
    });

    it("should build camera request with name pattern filter", () => {
      const xml = builder.buildCameraRequest("Stockholm");

      expect(xml).toContain('LIKE name="Name" value="Stockholm"');
    });

    it("should include camera-specific fields with photo URLs", () => {
      const xml = builder.buildCameraRequest();

      expect(xml).toContain("<INCLUDE>Id</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Name</INCLUDE>");
      expect(xml).toContain("<INCLUDE>PhotoUrl</INCLUDE>");
      expect(xml).toContain("<INCLUDE>PhotoTime</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Direction</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Location</INCLUDE>");
    });

    it("should respect custom limit parameter", () => {
      const xml = builder.buildCameraRequest(undefined, undefined, 50);

      expect(xml).toContain('limit="50"');
    });

    it("should include county filter when provided", () => {
      const xml = builder.buildCameraRequest(undefined, 24);

      expect(xml).toContain('CountyNo');
      expect(xml).toContain('value="24"');
    });

    it("should include geographic fields in request", () => {
      const xml = builder.buildCameraRequest();

      expect(xml).toContain("<INCLUDE>Geometry.WGS84</INCLUDE>");
      expect(xml).toContain("<INCLUDE>CountyNo</INCLUDE>");
    });
  });

  describe("buildListStationsRequest", () => {
    it("should build list stations request without filters", () => {
      const xml = builder.buildListStationsRequest();

      expect(xml).toContain('objecttype="WeatherMeasurepoint"');
      expect(xml).toContain('schemaversion="2.1"');
      expect(xml).toContain('limit="100"');
      expect(xml).toContain('orderby="Name"');
    });

    it("should build list stations request with name pattern", () => {
      const xml = builder.buildListStationsRequest("Stock%");

      // % wildcards should be converted to * for Trafikverket API
      expect(xml).toContain('LIKE name="Name" value="Stock*"');
    });

    it("should include minimal station fields", () => {
      const xml = builder.buildListStationsRequest();

      expect(xml).toContain("<INCLUDE>Id</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Name</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Geometry.WGS84</INCLUDE>");
      expect(xml).toContain("<INCLUDE>ModifiedTime</INCLUDE>");
    });

    it("should respect custom limit parameter", () => {
      const xml = builder.buildListStationsRequest(undefined, 50);

      expect(xml).toContain('limit="50"');
    });

    it("should have ordered by Name", () => {
      const xml = builder.buildListStationsRequest();

      expect(xml).toContain('orderby="Name"');
    });
  });

  describe("buildSituationRequest", () => {
    it("should query Situation in the road.trafficinfo namespace with schema 1.6", () => {
      // Regression: without the namespace the API rejects Situation ("ObjectType does not exist" / HTTP 400)
      const xml = builder.buildSituationRequest();

      expect(xml).toContain('objecttype="Situation"');
      expect(xml).toContain('namespace="road.trafficinfo"');
      expect(xml).toContain('schemaversion="1.6"');
      expect(xml).toContain('limit="50"');
    });

    it("should filter road number on Deviation.RoadNumberNumeric", () => {
      // API stores road numbers as "E 4" / "Väg 45", so match on the numeric part
      expect(builder.buildSituationRequest("E4")).toContain('EQ name="Deviation.RoadNumberNumeric" value="4"');
      expect(builder.buildSituationRequest("Väg 45")).toContain('EQ name="Deviation.RoadNumberNumeric" value="45"');
    });

    it("should filter county on Deviation.CountyNo", () => {
      const xml = builder.buildSituationRequest(undefined, 1);

      expect(xml).toContain('EQ name="Deviation.CountyNo" value="1"');
    });

    it("should always include Deleted=false filter", () => {
      const xml = builder.buildSituationRequest();

      expect(xml).toContain('EQ name="Deleted" value="false"');
    });

    it("should include situation fields", () => {
      const xml = builder.buildSituationRequest();

      expect(xml).toContain("<INCLUDE>Id</INCLUDE>");
      expect(xml).toContain("<INCLUDE>Deviation</INCLUDE>");
    });

    it("should respect custom limit parameter", () => {
      const xml = builder.buildSituationRequest(undefined, undefined, 100);

      expect(xml).toContain('limit="100"');
    });

    it("should wrap multiple filters in AND", () => {
      const xml = builder.buildSituationRequest("E4", 1);

      expect(xml).toContain("<AND>");
      expect(xml).toContain("</AND>");
    });
  });

  describe("buildTrafficFlowRequest", () => {
    it("should include measurement fields (INCLUDE restricts the API response)", () => {
      const xml = builder.buildTrafficFlowRequest();

      for (const field of [
        "SiteId",
        "MeasurementTime",
        "VehicleFlowRate",
        "AverageVehicleSpeed",
        "VehicleType",
        "SpecificLane",
        "MeasurementSide",
      ]) {
        expect(xml).toContain(`<INCLUDE>${field}</INCLUDE>`);
      }
    });
  });

  describe("buildRoadConditionRequest", () => {
    it("should include condition fields (INCLUDE restricts the API response)", () => {
      const xml = builder.buildRoadConditionRequest();

      for (const field of ["RoadNumber", "LocationText", "ConditionText", "ConditionInfo", "StartTime"]) {
        expect(xml).toContain(`<INCLUDE>${field}</INCLUDE>`);
      }
    });

    it("should filter road number on RoadNumberNumeric", () => {
      // Regression: API stores "E 4", so EQ RoadNumber="E4" never matched
      const xml = builder.buildRoadConditionRequest("E4");

      expect(xml).toContain('EQ name="RoadNumberNumeric" value="4"');
      expect(xml).not.toContain('EQ name="RoadNumber" value="E4"');
    });
  });
});
