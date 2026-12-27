(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BMW_HUD_RENDERER = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function drawSpeedLimitSign(ctx, cx, cy, r, limit) {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = Math.max(5, r * 0.22);
        ctx.strokeStyle = '#DC2626';
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#111827';
        ctx.font = '800 ' + Math.round(r * 0.98) + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(limit || 50), cx, cy + 1);
        ctx.restore();
    }

    function drawSteeringWheel(ctx, cx, cy, r, active) {
        ctx.save();
        var col = active ? '#22C55E' : 'rgba(203, 213, 225, 0.45)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        if (active) {
            ctx.shadowColor = 'rgba(34, 197, 94, 0.55)';
            ctx.shadowBlur = 10;
        }
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        // Spokes
        ctx.beginPath();
        ctx.moveTo(cx - r + 2, cy - 1);
        ctx.lineTo(cx + r - 2, cy - 1);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy + r - 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.restore();
    }

    function drawLeadCarWireframe(ctx, cx, cy, scale, color) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        // SUV rear silhouette (BMW X5 G05 proportions)
        ctx.beginPath();
        ctx.moveTo(-28, 18);
        ctx.lineTo(-28, 2);
        ctx.lineTo(-22, -14);
        ctx.lineTo(22, -14);
        ctx.lineTo(28, 2);
        ctx.lineTo(28, 18);
        ctx.closePath();
        ctx.stroke();
        // Rear glass
        ctx.beginPath();
        ctx.moveTo(-19, -11);
        ctx.lineTo(19, -11);
        ctx.lineTo(23, -1);
        ctx.lineTo(-23, -1);
        ctx.closePath();
        ctx.stroke();
        // Tail lights
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-25, 4, 10, 4);
        ctx.fillRect(15, 4, 10, 4);
        // Wheels
        ctx.fillStyle = color;
        ctx.fillRect(-26, 18, 8, 5);
        ctx.fillRect(18, 18, 8, 5);
        ctx.restore();
    }

    function drawTurnArrow(ctx, cx, cy, turn, color) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;

        if (turn === 'right') {
            ctx.beginPath();
            ctx.moveTo(-18, 34);
            ctx.lineTo(-18, -4);
            ctx.quadraticCurveTo(-18, -18, -4, -18);
            ctx.lineTo(24, -18);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(32, -18);
            ctx.lineTo(14, -30);
            ctx.lineTo(14, -6);
            ctx.closePath();
            ctx.fill();
        } else if (turn === 'left') {
            ctx.beginPath();
            ctx.moveTo(18, 34);
            ctx.lineTo(18, -4);
            ctx.quadraticCurveTo(18, -18, 4, -18);
            ctx.lineTo(-24, -18);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-32, -18);
            ctx.lineTo(-14, -30);
            ctx.lineTo(-14, -6);
            ctx.closePath();
            ctx.fill();
        } else {
            ctx.beginPath();
            ctx.moveTo(0, 34);
            ctx.lineTo(0, -22);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, -34);
            ctx.lineTo(-13, -15);
            ctx.lineTo(13, -15);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }

    function drawLaneGuidance(ctx, x, y, distM, color, accentCyan) {
        ctx.save();
        // 3 lanes + exit lane
        for (var i = 0; i < 4; i++) {
            var lx = x + i * 32;
            var isExit = i === 3;
            ctx.strokeStyle = isExit ? accentCyan : 'rgba(248, 250, 252, 0.38)';
            ctx.lineWidth = isExit ? 4.5 : 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(lx, y + 36);
            ctx.lineTo(lx, y - 4);
            if (isExit) {
                ctx.lineTo(lx + 14, y - 18);
            }
            ctx.stroke();
            // Arrow head
            ctx.fillStyle = ctx.strokeStyle;
            ctx.beginPath();
            if (isExit) {
                ctx.moveTo(lx + 19, y - 23);
                ctx.lineTo(lx + 6, y - 19);
                ctx.lineTo(lx + 16, y - 9);
            } else {
                ctx.moveTo(lx, y - 14);
                ctx.lineTo(lx - 6, y - 2);
                ctx.lineTo(lx + 6, y - 2);
            }
            ctx.closePath();
            ctx.fill();
        }
        // Vertical countdown bar
        var barX = x + 136;
        var barH = 74;
        ctx.fillStyle = 'rgba(248, 250, 252, 0.18)';
        ctx.fillRect(barX, y - 26, 8, barH);
        var pct = Math.max(0.15, Math.min(1, 1 - (distM || 500) / 1000));
        ctx.fillStyle = accentCyan;
        ctx.fillRect(barX, y - 26 + barH * (1 - pct), 8, barH * pct);
        ctx.restore();
    }

    function renderHUD(ctx, s, tokens) {
        var W = 800, H = 480;
        var T = (tokens && tokens.OEM_HUD) || {};
        var isNight = s.hudBackdrop !== 'day';
        var mainCol = isNight ? (T.nightText || '#FF9E3D') : (T.dayText || '#F8FAFC');
        var horizonCol = isNight ? (T.horizonNight || 'rgba(255,158,61,0.35)') : (T.horizonDay || 'rgba(248,250,252,0.35)');
        var accCol = T.accGreen || '#22C55E';
        var lkaCol = T.lkaGreen || '#34D399';
        var cyanCol = T.navCyan || '#38BDF8';

        // Transparent additive canvas (zero gray trapezoid)
        ctx.clearRect(0, 0, W, H);

        // === ZONE 1: LEFT-TOP (LKA Lanes + Lead Car + Steering) ===
        ctx.save();
        var laneCol = s.lkaActive ? lkaCol : 'rgba(203, 213, 225, 0.28)';
        ctx.strokeStyle = laneCol;
        ctx.lineWidth = s.lkaActive ? 3 : 1.8;
        if (s.lkaActive) {
            ctx.shadowColor = 'rgba(52, 211, 153, 0.55)';
            ctx.shadowBlur = 10;
        }
        ctx.beginPath();
        ctx.moveTo(165, 224);
        ctx.lineTo(198, 148);
        ctx.moveTo(275, 224);
        ctx.lineTo(242, 148);
        ctx.stroke();
        ctx.restore();

        if (s.leadCarDist != null && s.leadCarDist > 0) {
            var carScale = Math.max(0.6, Math.min(0.95, 1.05 - s.leadCarDist / 160));
            drawLeadCarWireframe(ctx, 220, 178, carScale, s.accActive ? accCol : mainCol);
        }
        drawSteeringWheel(ctx, 220, 224, 12, !!(s.accActive && s.lkaActive));

        // === ZONE 2: BOTTOM-LEFT / CENTER (Exact OEM BMW HUD: Speed Limit + Bold Speed + ACC) ===
        drawSpeedLimitSign(ctx, 134, 344, 28, s.speedLimit || 50);

        ctx.save();
        ctx.fillStyle = mainCol;
        ctx.shadowColor = isNight ? 'rgba(255, 158, 61, 0.65)' : 'rgba(248, 250, 252, 0.65)';
        ctx.shadowBlur = 18;
        ctx.font = '800 84px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(String(Math.round(s.speed || 0)), 284, 368);

        ctx.shadowBlur = 0;
        ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('km/h', 290, 326);

        if (s.accActive) {
            ctx.fillStyle = accCol;
            ctx.shadowColor = 'rgba(34, 197, 94, 0.60)';
            ctx.shadowBlur = 8;
            ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.fillText('↓ ' + String(s.accSetSpeed || 70), 290, 366);
        }
        ctx.restore();

        // === ZONE 3: RIGHT (Turn-by-turn OR Highway Exit Lane Guidance) ===
        ctx.save();
        if (s.navExitBar || s.navTurn === 'exit') {
            drawLaneGuidance(ctx, 515, 290, s.navDistM || 500, mainCol, cyanCol);
        } else {
            drawTurnArrow(ctx, 565, 290, s.navTurn || 'right', mainCol);
        }

        ctx.fillStyle = mainCol;
        ctx.shadowColor = isNight ? 'rgba(255, 158, 61, 0.45)' : 'rgba(248, 250, 252, 0.45)';
        ctx.shadowBlur = 10;
        ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(s.navDistM || 800) + ' m', 565, 364);
        ctx.restore();
    }

    return {
        renderHUD: renderHUD
    };
}));
