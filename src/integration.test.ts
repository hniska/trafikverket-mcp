/**
 * Integration tests for Trafikverket API
 * These tests run against the real Trafikverket API to verify functionality
 *
 * Run with: TRAFIKVERKET_API_KEY=your_key npx tsx src/integration.test.ts
 */

import { TrafikverketClient } from "./lib/trafikverket-client.js";

// ANSI color codes for console output
const colors = {
  reset: "\x1b[0m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
};

let passed = 0;
let failed = 0;

function log(message: string) {
  console.log(message);
}

function success(message: string) {
  console.log(`${colors.green}✓${colors.reset} ${message}`);
  passed++;
}

function error(message: string) {
  console.log(`${colors.red}✗${colors.reset} ${message}`);
  failed++;
}

function info(message: string) {
  console.log(`${colors.blue}ℹ${colors.reset} ${message}`);
}

function section(title: string) {
  console.log(`\n${colors.yellow}${title}${colors.reset}`);
  console.log("=".repeat(60));
}

async function runTests() {
  const apiKey = process.env.TRAFIKVERKET_API_KEY;
  if (!apiKey) {
    console.error(
      `${colors.red}Error: TRAFIKVERKET_API_KEY environment variable is not set${colors.reset}`,
    );
    process.exit(1);
  }

  const client = new TrafikverketClient({ apiKey });

  section("Test 1: Get Weather Station (1005 Galtsjön Fjärryta)");
  try {
    info("Fetching weather data for station 1005 Galtsjön Fjärryta...");
    const station = await client.getWeatherStation("1005 Galtsjön Fjärryta");

    if (!station) {
      error("No station found for 1005 Galtsjön Fjärryta");
    } else {
      success(`Found station: ${station.name}`);
      info(`Station ID: ${station.id}`);

      if (station.observation) {
        info("Observation data:");
        if (station.observation.airTemp !== undefined) {
          info(`  - Air Temperature: ${station.observation.airTemp.toFixed(1)}°C`);
        }
        if (station.observation.roadTemp !== undefined) {
          info(`  - Road Temperature: ${station.observation.roadTemp.toFixed(1)}°C`);
        }
        if (station.observation.humidity !== undefined) {
          info(`  - Humidity: ${station.observation.humidity.toFixed(0)}%`);
        }
        if (station.observation.wind?.speed !== undefined) {
          info(`  - Wind Speed: ${station.observation.wind.speed.toFixed(1)} m/s`);
        }
        success("Weather observation data retrieved successfully");
      } else {
        error("No observation data available");
      }
    }
  } catch (err) {
    error(`Failed to get weather station: ${err instanceof Error ? err.message : String(err)}`);
  }

  section("Test 2: Get Weather Station (1302 Kullavik Fjärryta)");
  try {
    info("Fetching weather data for station 1302 Kullavik Fjärryta...");
    const station = await client.getWeatherStation("1302 Kullavik Fjärryta");

    if (!station) {
      error("No station found for 1302 Kullavik Fjärryta");
    } else {
      success(`Found station: ${station.name}`);
      info(`Station ID: ${station.id}`);

      if (station.observation) {
        success("Weather observation data retrieved successfully");
      } else {
        error("No observation data available");
      }
    }
  } catch (err) {
    error(`Failed to get weather station: ${err instanceof Error ? err.message : String(err)}`);
  }

  section("Test 3: List Weather Stations (no filter)");
  try {
    info("Listing first 10 weather stations...");
    const stations = await client.listWeatherStations(undefined, 10);

    if (stations.length === 0) {
      error("No stations returned");
    } else {
      success(`Retrieved ${stations.length} weather stations`);
      info("Sample stations:");
      stations.slice(0, 5).forEach((s) => {
        info(`  - ${s.name} (ID: ${s.id})`);
      });
    }
  } catch (err) {
    error(`Failed to list stations: ${err instanceof Error ? err.message : String(err)}`);
  }

  section("Test 4: List Weather Stations (with name pattern filter)");
  try {
    info("Testing client-side pattern filter with '%Fjärryta' (wildcard at start)");
    info("Note: Client-side filtering supports wildcards anywhere in the pattern");
    const stations = await client.listWeatherStations("%Fjärryta", 10);

    if (stations.length === 0) {
      error("Pattern '%Fjärryta' should match stations ending with Fjärryta");
    } else {
      success(`Retrieved ${stations.length} station(s) matching pattern '%Fjärryta'`);
      stations.slice(0, 5).forEach((s) => {
        info(`  - ${s.name} (ID: ${s.id})`);
      });
    }
  } catch (err) {
    error(`Failed to list stations with filter: ${err instanceof Error ? err.message : String(err)}`);
  }

  section("Test 5: Get Traffic Safety Cameras (no filter)");
  try {
    info("Fetching first 10 traffic cameras...");
    const cameras = await client.getCameras(undefined, 10);

    if (cameras.length === 0) {
      error("No cameras returned");
    } else {
      success(`Retrieved ${cameras.length} camera(s)`);
      info("Sample cameras:");
      cameras.slice(0, 5).forEach((c) => {
        info(`  - ${c.name} (ID: ${c.id})`);
        if (c.roadNumber) {
          info(`    Road: ${c.roadNumber}`);
        }
        if (c.bearing !== undefined) {
          info(`    Bearing: ${c.bearing}°`);
        }
      });
    }
  } catch (err) {
    error(`Failed to get cameras: ${err instanceof Error ? err.message : String(err)}`);
  }

  section("Test 6: Get Traffic Safety Cameras (with pattern filter)");
  try {
    info("Fetching cameras matching pattern 'E4%' (wildcard at end)...");
    info("Note: Wildcards at start (*E4) are not supported by Trafikverket API");
    const cameras = await client.getCameras("E4%", 5);

    if (cameras.length === 0) {
      info("No cameras starting with 'E4' found");
      success("Filter request executed successfully");
    } else {
      success(`Retrieved ${cameras.length} camera(s) matching pattern`);
      cameras.forEach((c) => {
        info(`  - ${c.name} (ID: ${c.id})`);
      });
    }
  } catch (err) {
    error(`Failed to get cameras with filter: ${err instanceof Error ? err.message : String(err)}`);
  }

  section("Test 7: Get Weather Observations (using known station ID)");
  try {
    // First, get a station to get its ID
    info("Getting station ID from 1005 Galtsjön Fjärryta...");
    const station = await client.getWeatherStation("1005 Galtsjön Fjärryta");

    if (!station) {
      error("Could not get station for observations test");
    } else {
      const stationId = parseInt(station.id, 10);
      info(`Using station ID: ${stationId}`);
      info("Fetching historical observations...");

      const observations = await client.getWeatherObservations(stationId, 5);

      if (observations.length === 0) {
        error("No observations returned");
      } else {
        success(`Retrieved ${observations.length} observation(s)`);
        info("Sample observations:");
        observations.slice(0, 3).forEach((obs, idx) => {
          info(`  Observation ${idx + 1}:`);
          if (obs.observation?.sampleTime) {
            info(`    Time: ${obs.observation.sampleTime}`);
          }
          if (obs.observation?.airTemp !== undefined) {
            info(`    Air Temp: ${obs.observation.airTemp.toFixed(1)}°C`);
          }
          if (obs.observation?.roadTemp !== undefined) {
            info(`    Road Temp: ${obs.observation.roadTemp.toFixed(1)}°C`);
          }
        });
      }
    }
  } catch (err) {
    error(
      `Failed to get observations: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  section("Test 8: Formatted Weather Output");
  try {
    info("Testing human-readable weather format...");
    const station = await client.getWeatherStation("1005 Galtsjön Fjärryta");

    if (!station) {
      error("Could not get station for formatting test");
    } else {
      const formatted = client.formatWeatherStation(station);
      success("Successfully formatted weather data");
      log("\nFormatted output:");
      log("---");
      log(formatted);
      log("---");
    }
  } catch (err) {
    error(`Failed to format weather: ${err instanceof Error ? err.message : String(err)}`);
  }

  section("Test Summary");
  const total = passed + failed;
  log(`\nTotal: ${total} tests`);
  log(`${colors.green}Passed: ${passed}${colors.reset}`);
  if (failed > 0) {
    log(`${colors.red}Failed: ${failed}${colors.reset}`);
  }

  if (failed === 0) {
    log(`\n${colors.green}All tests passed! ✓${colors.reset}`);
    process.exit(0);
  } else {
    log(`\n${colors.red}Some tests failed ✗${colors.reset}`);
    process.exit(1);
  }
}

// Run tests
runTests().catch((err) => {
  console.error(`Fatal error: ${err}`);
  process.exit(1);
});
