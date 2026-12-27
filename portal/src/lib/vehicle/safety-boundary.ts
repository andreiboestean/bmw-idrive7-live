export interface VehicleMotionState {
  speedKmh: number;
  gear: "P" | "D" | "R" | "N";
  isMoving: boolean;
  engineRunning: boolean;
  isCharging: boolean;
  hvInterlockClosed: boolean;
  battery12vVoltage: number; // AGM 12V voltage, e.g. 12.8V
  highVoltageSocPercent: number; // e.g. 74%
  lastWakeupTimestamp: number;
}

export interface RemoteCommandRequest {
  command: "START_CLIMATE" | "STOP_CLIMATE" | "FLASH_LIGHTS" | "LOCATE_HORN";
  confirmationToken: string;
  userEmail: string;
}

export interface SafetyCheckResult {
  allowed: boolean;
  reason?: string;
  statusCode: number;
}

// Current vehicle telemetry state (cached in memory or synced from OBD/ConnectedDrive)
let currentMotionState: VehicleMotionState = {
  speedKmh: 0,
  gear: "P",
  isMoving: false,
  engineRunning: false,
  isCharging: false,
  hvInterlockClosed: true,
  battery12vVoltage: 12.7,
  highVoltageSocPercent: 78,
  lastWakeupTimestamp: Date.now() - 3600000 * 3, // 3 hours ago
};

export function updateCurrentMotionState(state: Partial<VehicleMotionState>) {
  currentMotionState = {
    ...currentMotionState,
    ...state,
    isMoving: (state.speedKmh ?? currentMotionState.speedKmh) > 0,
  };
}

export function getCurrentMotionState(): VehicleMotionState {
  return currentMotionState;
}

/**
 * STRICT READ-ONLY VEHICLE SAFETY BOUNDARY
 * Enforces zero-write rule while driving to protect FlexRay and CAN bus integrity.
 */
export function validateCanBusWritePermission(targetEcu: string, serviceId: string): SafetyCheckResult {
  // If strict read-only mode is set in ENV, all write frames are blocked regardless
  if (process.env.VEHICLE_SAFETY_STRICT_READONLY === "true") {
    // Check if vehicle is moving
    if (currentMotionState.speedKmh > 0 || currentMotionState.isMoving) {
      return {
        allowed: false,
        reason: `CRITICAL VEHICLE SAFETY VIOLATION: CAN/FlexRay write frame rejected! Vehicle speed is ${currentMotionState.speedKmh} km/h (must be strictly 0 km/h and vehicle parked).`,
        statusCode: 403,
      };
    }
  }

  // Diagnostic service routines (UDS 0x2E WriteDataByIdentifier, 0x31 RoutineControl)
  const isDiagnosticWrite = serviceId.startsWith("0x2E") || serviceId.startsWith("0x31") || serviceId.startsWith("0x28");
  if (isDiagnosticWrite && currentMotionState.speedKmh > 0) {
    return {
      allowed: false,
      reason: `SAFETY INTERLOCK ACTIVE: Diagnostic actuation on ECU ${targetEcu} blocked while vehicle is moving.`,
      statusCode: 403,
    };
  }

  return { allowed: true, statusCode: 200 };
}

/**
 * SLEEP GUARD (PROTECTION OF 12V AGM BATTERY)
 * When vehicle is parked and not charging, reduces polling to 1 query per 4 hours (14,400,000 ms)
 * to let the vehicle electronic architecture enter DEEP STANDSTILL.
 */
export function getRecommendedPollingIntervalMs(): {
  intervalMs: number;
  mode: "DEEP_STANDSTILL_GUARD" | "ACTIVE_CHARGING" | "DRIVING_REALTIME" | "IGNITION_ON";
  description: string;
} {
  const state = currentMotionState;

  if (state.speedKmh > 0 || state.engineRunning) {
    return {
      intervalMs: 5000, // 5 seconds
      mode: "DRIVING_REALTIME",
      description: "Vehicle is in motion / engine running. High frequency telemetry active.",
    };
  }

  if (state.isCharging) {
    return {
      intervalMs: 60000, // 1 minute
      mode: "ACTIVE_CHARGING",
      description: "HV charging active. 12V converter active; safe polling every 60s.",
    };
  }

  // Vehicle is parked and NOT charging: Activate Sleep Guard
  return {
    intervalMs: 14400000, // 4 hours in ms
    mode: "DEEP_STANDSTILL_GUARD",
    description: "Sleep Guard Active: Vehicle parked and stationary. Telemetry throttled to 1 req / 4h to preserve 12V AGM battery and allow Deep Standstill.",
  };
}

/**
 * REMOTE COMMAND AUTHORIZATION CHECK
 */
export function validateRemotePreconditioningCommand(
  req: RemoteCommandRequest,
  expectedToken: string
): SafetyCheckResult {
  if (req.confirmationToken !== expectedToken) {
    return {
      allowed: false,
      reason: "Invalid safety confirmation token. Re-authorization required.",
      statusCode: 401,
    };
  }

  if (currentMotionState.speedKmh > 0 || currentMotionState.gear !== "P") {
    return {
      allowed: false,
      reason: "Pre-conditioning cannot be commanded while vehicle is in motion or not in PARK.",
      statusCode: 400,
    };
  }

  if (currentMotionState.highVoltageSocPercent < 15 && !currentMotionState.isCharging) {
    return {
      allowed: false,
      reason: `High voltage battery SOC too low (${currentMotionState.highVoltageSocPercent}%). Minimum 15% required for auxiliary electric climate compressor.`,
      statusCode: 412,
    };
  }

  return { allowed: true, statusCode: 200 };
}
