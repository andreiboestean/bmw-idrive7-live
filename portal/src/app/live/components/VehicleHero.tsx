"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  DEFAULT_VEHICLE_LOOK,
  getColorOption,
  getWheelOption,
  type VehicleLook,
} from "@/lib/vehicle-look";
import { EASE_OUT_EXPO } from "./NativeChrome";

const HERO_W = 1100;
const HERO_H = 551;

/**
 * Studio BMW X5 G05 Hero with live customizable exterior paint, photorealistic OEM BMW wheel overlays,
 * and perspective-aligned front bumper license plate.
 */
export function VehicleHero({
  look,
  theme,
  charging = false,
  compact = false,
}: {
  look?: VehicleLook | null;
  theme: "light" | "dark";
  charging?: boolean;
  compact?: boolean;
}) {
  const active = look || DEFAULT_VEHICLE_LOOK;
  const paint = getColorOption(active.color);
  const wheel = getWheelOption(active.wheels);

  const hasCustomPlate = Boolean(active.plate && active.plate.trim().length > 0);
  const plateText = hasCustomPlate ? active.plate.trim() : "X5 45e";
  const showCountry = hasCustomPlate && Boolean(active.plateCountry);

  // Fit plate font cleanly inside the 110x32 bumper frame
  const textAreaW = showCountry ? 90 : 102;
  const plateFontSize =
    plateText.length <= 6 ? 19 : plateText.length <= 8 ? 16.5 : plateText.length <= 10 ? 14 : 11.8;

  const maskStyle: React.CSSProperties = {
    maskImage: "url(/x5-body-mask.png)",
    WebkitMaskImage: "url(/x5-body-mask.png)",
    maskSize: "100% 100%",
    WebkitMaskSize: "100% 100%",
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
  };

  return (
    <div
      className="relative mx-auto flex items-center justify-center"
      style={{
        width: "100%",
        maxWidth: compact ? 320 : 480,
      }}
    >
      {/* Ambient studio halo */}
      {!compact && (
        <motion.div
          aria-hidden
          animate={
            charging
              ? { opacity: [0.65, 1, 0.65], scale: [0.97, 1.03, 0.97] }
              : { opacity: 0.9, scale: 1 }
          }
          transition={
            charging
              ? { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
              : { duration: 0.4 }
          }
          style={{
            position: "absolute",
            inset: "10% 3% 0%",
            background: charging
              ? "radial-gradient(62% 58% at 50% 62%, var(--chargeGlow), var(--glow) 45%, transparent 74%)"
              : "radial-gradient(62% 58% at 50% 62%, var(--glow), transparent 72%)",
            filter: "blur(14px)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* Exact 1100x551 aspect-locked stage so body mask, OEM wheel overlay and plate align pixel-perfectly */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
        className="relative w-full select-none"
        style={{
          aspectRatio: `${HERO_W} / ${HERO_H}`,
          maxHeight: compact ? 156 : 220,
          maxWidth: compact ? Math.round((156 * HERO_W) / HERO_H) : Math.round((220 * HERO_W) / HERO_H),
          filter:
            theme === "dark"
              ? "drop-shadow(0 16px 24px rgba(0,0,0,0.75))"
              : "drop-shadow(0 12px 20px rgba(15,23,42,0.20))",
        }}
      >
        {/* Base photorealistic studio render (plate-free x5-hero.png with native 741M Bicolor) */}
        <img
          src="/x5-hero.png"
          alt="BMW X5 xDrive45e"
          draggable={false}
          className="absolute inset-0 w-full h-full block"
          style={{ objectFit: "fill" }}
        />

        {/* Masked exterior paint transformation (preserves glass, headlights, grille, wheels & brakes) */}
        {paint.mode !== "native" && (
          <div className="absolute inset-0 pointer-events-none" style={maskStyle}>
            {paint.filter && (
              <img
                src="/x5-hero.png"
                alt=""
                aria-hidden
                draggable={false}
                className="absolute inset-0 w-full h-full block"
                style={{ objectFit: "fill", filter: paint.filter }}
              />
            )}
            {paint.tintHex && (
              <div
                className="absolute inset-0"
                style={{
                  backgroundColor: paint.tintHex,
                  mixBlendMode: "color",
                  opacity: paint.tintAlpha ?? 0.8,
                }}
              />
            )}
            {paint.softHex && (
              <div
                className="absolute inset-0"
                style={{
                  backgroundColor: paint.softHex,
                  mixBlendMode: "soft-light",
                  opacity: paint.softAlpha ?? 0.25,
                }}
              />
            )}
          </div>
        )}

        {/* Photorealistic OEM BMW G05 Wheel Overlay (1100x551 alpha-masked front & rear rims) */}
        {wheel.overlayUrl && (
          <img
            src={wheel.overlayUrl}
            alt=""
            aria-hidden
            draggable={false}
            className="absolute inset-0 w-full h-full block pointer-events-none"
            style={{ objectFit: "fill" }}
          />
        )}

        {/* Perspective-aligned Front Bumper License Plate */}
        <svg
          viewBox={`0 0 ${HERO_W} ${HERO_H}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden
        >
          <defs>
            <linearGradient id="x5-plate-shine" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="65%" stopColor="#e8edf3" />
              <stop offset="100%" stopColor="#cbd4df" />
            </linearGradient>
          </defs>

          <g transform="matrix(1 0.059 0 1 76 338)">
            {hasCustomPlate ? (
              <>
                <rect
                  x="0"
                  y="0"
                  width="110"
                  height="32"
                  rx="2.6"
                  fill="url(#x5-plate-shine)"
                  stroke="#1c2330"
                  strokeWidth="1.4"
                />
                {showCountry && (
                  <g>
                    <path
                      d="M 1.2 1.2 L 15 1.2 L 15 30.8 L 1.2 30.8 Z"
                      fill="#0b3d91"
                    />
                    <circle
                      cx="8.1"
                      cy="9.5"
                      r="3.6"
                      fill="none"
                      stroke="#ffd43b"
                      strokeWidth="1"
                      strokeDasharray="1.3 1.4"
                    />
                    <text
                      x="8.1"
                      y="25.5"
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="7.8"
                      fontWeight="800"
                      fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
                    >
                      {active.plateCountry}
                    </text>
                  </g>
                )}
                <text
                  x={showCountry ? 15 + textAreaW / 2 : 55}
                  y="22.8"
                  textAnchor="middle"
                  fill="#0f141c"
                  fontSize={plateFontSize}
                  fontWeight="800"
                  letterSpacing="0.4"
                  textLength={plateText.length > 9 ? textAreaW - 4 : undefined}
                  lengthAdjust={plateText.length > 9 ? "spacingAndGlyphs" : undefined}
                  fontFamily="ui-monospace, 'SF Pro Condensed', -apple-system, sans-serif"
                >
                  {plateText}
                </text>
              </>
            ) : (
              <>
                <rect
                  x="0"
                  y="0"
                  width="110"
                  height="32"
                  rx="2.6"
                  fill="#10151e"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1.2"
                />
                <text
                  x="55"
                  y="21.5"
                  textAnchor="middle"
                  fill="#cbd5e1"
                  fontSize="15.5"
                  fontWeight="700"
                  letterSpacing="1.6"
                  fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
                >
                  X5 45e
                </text>
              </>
            )}
          </g>
        </svg>
      </motion.div>
    </div>
  );
}
