import { NextResponse } from "next/server";
import { getSecurityUserContext, logSecurityAudit } from "@/lib/security/cloudflare-auth";
import {
  validateRemotePreconditioningCommand,
  validateCanBusWritePermission,
  updateCurrentMotionState,
} from "@/lib/vehicle/safety-boundary";

export async function POST(request: Request) {
  try {
    const user = await getSecurityUserContext();
    const body = await request.json();

    const { command, confirmationToken } = body;

    // Safety checks
    const safetyCheck = validateRemotePreconditioningCommand(
      {
        command,
        confirmationToken,
        userEmail: user.email,
      },
      "CONFIRM_HV_CLIMATE_RUN"
    );

    if (!safetyCheck.allowed) {
      await logSecurityAudit("REMOTE_COMMAND_REJECTED", safetyCheck.reason);
      return NextResponse.json(
        { success: false, error: safetyCheck.reason },
        { status: safetyCheck.statusCode }
      );
    }

    // Secondary CAN write guard check
    const canCheck = validateCanBusWritePermission("IHKA_CLIMATE_ECU", "0x31_ROUTINE_CONTROL");
    if (!canCheck.allowed) {
      await logSecurityAudit("CAN_WRITE_BLOCKED", canCheck.reason);
      return NextResponse.json(
        { success: false, error: canCheck.reason },
        { status: canCheck.statusCode }
      );
    }

    // Process valid remote command
    let message = "";
    if (command === "START_CLIMATE") {
      message = "High-Voltage Pre-Conditioning Activated: Electric A/C compressor initiated (Target: 21.5°C, Duration: 30 min).";
      await logSecurityAudit("REMOTE_CLIMATE_STARTED", `Initiated by ${user.email}`);
    } else if (command === "STOP_CLIMATE") {
      message = "Pre-Conditioning stopped.";
      await logSecurityAudit("REMOTE_CLIMATE_STOPPED", `Stopped by ${user.email}`);
    }

    return NextResponse.json({
      success: true,
      message,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process remote command" },
      { status: 500 }
    );
  }
}
