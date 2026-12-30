"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  DEFAULT_VEHICLE_LOOK,
  getColorOption,
  getWheelOption,
  type VehicleLook,
} from "@/lib/vehicle-look";
import type { UiStyle } from "@/lib/ui-style";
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
  desktopStage = false,
  variant = "glass",
}: {
  look?: VehicleLook | null;
  theme: "light" | "dark";
  charging?: boolean;
  compact?: boolean;
  desktopStage?: boolean;
  variant?: UiStyle;
}) {
  const reduced = useReducedMotion();
  const isPad = variant === "bmw-pad";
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

  return (
    <div
      className={`relative mx-auto flex items-center justify-center w-full ${
        compact
          ? "max-w-[320px] lg:max-w-[440px]"
          : isPad && desktopStage
          ? "max-w-[500px] md:max-w-[640px] lg:max-w-[700px] xl:max-w-[760px]"
          : desktopStage
          ? "max-w-[480px] lg:max-w-[620px] xl:max-w-[680px]"
          : "max-w-[480px]"
      }`}
    >
      {/* My BMW PAD Architectural Showroom Stage (floor platform + light sweep + charging ripple) */}
      {!compact && isPad && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden>
          {/* Overhead studio gallery light beam */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={
              reduced
                ? { opacity: 0.7 }
                : { opacity: [0.55, 0.88, 0.55], x: ["-5%", "5%", "-5%"] }
            }
            transition={{ duration: 7.5, repeat: Infinity, ease: "easeInOut" }}
            style={{
              position: "absolute",
              inset: "-10% 8% 12%",
              background: charging
                ? "radial-gradient(58% 60% at 50% 42%, rgba(34,197,94,0.22), rgba(28,105,212,0.16) 45%, transparent 74%)"
                : theme === "dark"
                ? "radial-gradient(58% 60% at 50% 42%, rgba(28,105,212,0.24), rgba(0,160,227,0.08) 48%, transparent 75%)"
                : "radial-gradient(58% 60% at 50% 42%, rgba(28,105,212,0.13), rgba(0,160,227,0.04) 48%, transparent 75%)",
              filter: "blur(16px)",
            }}
          />

          {/* Architectural elliptical showroom turntable rings */}
          <motion.svg
            viewBox="0 0 800 180"
            preserveAspectRatio="none"
            className="absolute left-0 right-0 bottom-[-6px] w-full h-[38%]"
            initial={{ opacity: 0, scaleX: reduced ? 1 : 0.78 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ duration: 0.75, ease: EASE_OUT_EXPO }}
          >
            <defs>
              <linearGradient id="x5-pad-ring" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="transparent" />
                <stop offset="22%" stopColor={charging ? "#22C55E" : "#1C69D4"} stopOpacity={theme === "dark" ? 0.55 : 0.35} />
                <stop offset="50%" stopColor={charging ? "#38BDF8" : "#00A0E3"} stopOpacity={theme === "dark" ? 0.8 : 0.55} />
                <stop offset="78%" stopColor={charging ? "#22C55E" : "#1C69D4"} stopOpacity={theme === "dark" ? 0.55 : 0.35} />
                <stop offset="100%" stopColor="transparent" />
              </linearGradient>
              <radialGradient id="x5-pad-floor" cx="50%" cy="55%" r="50%">
                <stop offset="0%" stopColor={charging ? "#22C55E" : "#1C69D4"} stopOpacity={theme === "dark" ? 0.22 : 0.12} />
                <stop offset="70%" stopColor="transparent" />
              </radialGradient>
            </defs>
            <ellipse cx="400" cy="112" rx="355" ry="52" fill="url(#x5-pad-floor)" />
            <ellipse cx="400" cy="112" rx="348" ry="48" fill="none" stroke="url(#x5-pad-ring)" strokeWidth="1.6" />
            <ellipse
              cx="400"
              cy="112"
              rx="290"
              ry="34"
              fill="none"
              stroke={theme === "dark" ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)"}
              strokeWidth="1"
              strokeDasharray="6 6"
            />
          </motion.svg>

          {/* Animated charging energy pulse along the showroom platform */}
          {charging && !reduced && (
            <motion.div
              animate={{ scale: [0.86, 1.05, 0.86], opacity: [0.18, 0.52, 0.18] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
              style={{
                position: "absolute",
                left: "12%",
                right: "12%",
                bottom: "4%",
                height: "24%",
                borderRadius: "50%",
                border: "1.5px solid rgba(34,197,94,0.55)",
                boxShadow: "0 0 24px rgba(34,197,94,0.28)",
              }}
            />
          )}
        </div>
      )}

      {/* Ambient studio halo (Liquid Glass mode) */}
      {!compact && !isPad && (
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

      {/* Exact 1100x551 aspect-locked stage so OEM paint render, wheel overlay and plate align pixel-perfectly */}
      <motion.div
        initial={
          reduced
            ? { opacity: 1 }
            : isPad && !compact
            ? { opacity: 0, x: -16, scale: 0.965 }
            : { opacity: 0, scale: 0.97 }
        }
        animate={{ opacity: 1, x: 0, scale: 1 }}
        whileHover={isPad && !compact && !reduced ? { y: -3, scale: 1.01 } : undefined}
        transition={{ duration: isPad ? 0.62 : 0.4, ease: EASE_OUT_EXPO }}
        className={`relative z-10 w-full select-none ${
          compact
            ? "max-h-[156px] max-w-[311px] lg:max-h-[210px] lg:max-w-[419px]"
            : isPad && desktopStage
            ? "max-h-[230px] max-w-[459px] md:max-h-[285px] md:max-w-[569px] lg:max-h-[320px] lg:max-w-[638px] xl:max-h-[350px] xl:max-w-[698px]"
            : desktopStage
            ? "max-h-[220px] max-w-[439px] lg:max-h-[290px] lg:max-w-[579px] xl:max-h-[324px] xl:max-w-[647px]"
            : "max-h-[220px] max-w-[439px]"
        }`}
        style={{
          aspectRatio: `${HERO_W} / ${HERO_H}`,
          filter:
            theme === "dark"
              ? isPad
                ? "drop-shadow(0 22px 32px rgba(0,0,0,0.82))"
                : "drop-shadow(0 16px 24px rgba(0,0,0,0.75))"
              : isPad
              ? "drop-shadow(0 18px 26px rgba(15,23,42,0.22))"
              : "drop-shadow(0 12px 20px rgba(15,23,42,0.20))",
        }}
      >
        {/* Photorealistic studio render for selected BMW OEM paint (native 741M Bicolor base) */}
        <img
          src={paint.heroUrl}
          alt={`BMW X5 xDrive45e — ${paint.name.en}`}
          draggable={false}
          className="absolute inset-0 w-full h-full block"
          style={{ objectFit: "fill" }}
        />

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

        {/* Perspective-aligned Front Bumper License Plate + BMW M Motorsport Emblem */}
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
            <linearGradient id="x5-m-metal-dark" x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="48%" stopColor="#DCE4EF" />
              <stop offset="100%" stopColor="#94A3B8" />
            </linearGradient>
            <linearGradient id="x5-m-metal-light" x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="50%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
            <linearGradient id="x5-m-sheen" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <clipPath id="x5-m-clip">
              <polygon points="15.5,2 27,2 11.5,40 0,40" />
              <polygon points="27,2 38.5,2 23,40 11.5,40" />
              <polygon points="38.5,2 50,2 34.5,40 23,40" />
              <polygon points="36.5,40 52,2 65.5,2 65.5,21.5 73.5,2 90,2 90,40 78.5,40 78.5,16.5 68.9,40 56.5,40 56.5,18 47.5,40" />
            </clipPath>
            <filter id="x5-m-shadow" x="-15%" y="-15%" width="135%" height="145%">
              <feDropShadow
                dx="0"
                dy="3"
                stdDeviation="3.2"
                floodColor={theme === "dark" ? "#000000" : "#0F172A"}
                floodOpacity={theme === "dark" ? "0.65" : "0.22"}
              />
            </filter>
          </defs>

          {/* Iconic BMW ///M Emblem on the vehicle studio photo (upper-left above hood) */}
          <g
            transform={compact ? "translate(22 18) scale(1.12)" : "translate(24 20) scale(1.32)"}
            filter="url(#x5-m-shadow)"
          >
            {/* Three parallel slanted BMW M Motorsport stripes */}
            <polygon points="15.5,2 27,2 11.5,40 0,40" fill="#00A0E3" />
            <polygon points="27,2 38.5,2 23,40 11.5,40" fill="#1C69D4" />
            <polygon points="38.5,2 50,2 34.5,40 23,40" fill="#E2231A" />
            {/* Precision geometric BMW M letterform (slanted left/mid stems, vertical inner & outer right walls) */}
            <polygon
              points="36.5,40 52,2 65.5,2 65.5,21.5 73.5,2 90,2 90,40 78.5,40 78.5,16.5 68.9,40 56.5,40 56.5,18 47.5,40"
              fill={theme === "dark" ? "url(#x5-m-metal-dark)" : "url(#x5-m-metal-light)"}
              stroke={theme === "dark" ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.35)"}
              strokeWidth="0.8"
              strokeLinejoin="miter"
            />
            {/* Subtle metallic light sweep clipped strictly to the ///M emblem in My BMW PAD mode */}
            {isPad && !compact && !reduced && (
              <g clipPath="url(#x5-m-clip)">
                <motion.rect
                  y="0"
                  width="34"
                  height="44"
                  fill="url(#x5-m-sheen)"
                  initial={{ x: -44 }}
                  animate={{ x: [-44, 118] }}
                  transition={{ duration: 1.5, repeat: Infinity, repeatDelay: 5.5, ease: "easeInOut" }}
                />
              </g>
            )}
          </g>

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
