(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BMW_KOMBI_RENDERER = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function drawSpeedLimitSign(ctx, cx, cy, r, limit) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = Math.max(4, r * 0.2);
        ctx.strokeStyle = '#DC2626';
        ctx.stroke();
        ctx.fillStyle = '#111827';
        ctx.font = '800 ' + Math.round(r * 0.96) + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(limit || 50), cx, cy + 1);
        ctx.restore();
    }

    function drawMiniArc(ctx, cx, cy, r, startDeg, endDeg, pct, accent, labelTop, labelMid, labelBot, unitText) {
        var sRad = (startDeg * Math.PI) / 180;
        var eRad = (endDeg * Math.PI) / 180;
        var clamped = Math.max(0, Math.min(1, pct));
        var valRad = eRad + (sRad - eRad) * clamped;

        ctx.save();
        // Track
        ctx.beginPath();
        ctx.arc(cx, cy, r, sRad, eRad, false);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 4;
        ctx.stroke();

        // Active fill (bottom-up)
        ctx.beginPath();
        ctx.arc(cx, cy, r, valRad, eRad, false);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 5;
        ctx.stroke();

        // Labels
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(labelTop, cx, cy - r - 10);
        ctx.fillText(labelMid, cx + (startDeg > 180 ? -r - 16 : r + 16), cy + 5);
        ctx.fillText(labelBot, cx, cy + r + 20);
        if (unitText) {
            ctx.fillStyle = '#94A3B8';
            ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.fillText(unitText, cx, cy + r + 40);
        }
        ctx.restore();
    }

    function drawCenterMap(ctx, s, modeCfg) {
        ctx.save();
        // Hexagonal/trapezoidal OEM center clip
        ctx.beginPath();
        ctx.moveTo(648, 134);
        ctx.lineTo(1272, 134);
        ctx.lineTo(1338, 300);
        ctx.lineTo(1338, 430);
        ctx.lineTo(1272, 594);
        ctx.lineTo(648, 594);
        ctx.lineTo(582, 430);
        ctx.lineTo(582, 300);
        ctx.closePath();
        ctx.fillStyle = '#070E18';
        ctx.fill();
        ctx.clip();

        // Subtle dark-slate vector road grid
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 3;
        var roads = [
            [[590, 210], [820, 260], [1080, 195], [1330, 240]],
            [[610, 410], [880, 355], [1160, 430], [1320, 385]],
            [[760, 140], [790, 340], [740, 590]],
            [[1130, 140], [1110, 360], [1175, 590]]
        ];
        for (var i = 0; i < roads.length; i++) {
            ctx.beginPath();
            ctx.moveTo(roads[i][0][0], roads[i][0][1]);
            for (var j = 1; j < roads[i].length; j++) {
                ctx.lineTo(roads[i][j][0], roads[i][j][1]);
            }
            ctx.stroke();
        }

        // Active route / road spline
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.88)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(960, 594);
        ctx.lineTo(960, 415);
        ctx.lineTo(925, 305);
        ctx.lineTo(995, 195);
        ctx.lineTo(1065, 140);
        ctx.stroke();

        // Route highlight
        ctx.strokeStyle = modeCfg.accent;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(960, 594);
        ctx.lineTo(960, 465);
        ctx.stroke();

        // OEM orange/red position chevron
        ctx.save();
        ctx.translate(960, 468);
        ctx.fillStyle = '#EF4444';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.lineTo(15, 14);
        ctx.lineTo(0, 6);
        ctx.lineTo(-15, 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.restore();
    }

    function drawAngularBrackets(ctx, modeCfg, s) {
        var accent = modeCfg.accent;
        var glow = modeCfg.glow;
        var soft = modeCfg.accentSoft || 'rgba(0, 210, 255, 0.16)';

        // === LEFT ANGULAR '<' BRACKET (Speedometer + OEM wing glow) ===
        ctx.save();
        var lGrad = ctx.createLinearGradient(185, 360, 580, 360);
        lGrad.addColorStop(0, soft);
        lGrad.addColorStop(1, 'rgba(3, 6, 12, 0.0)');
        ctx.fillStyle = lGrad;
        ctx.beginPath();
        ctx.moveTo(645, 134);
        ctx.lineTo(310, 146);
        ctx.lineTo(192, 255);
        ctx.lineTo(186, 445);
        ctx.lineTo(295, 578);
        ctx.lineTo(540, 588);
        ctx.lineTo(582, 430);
        ctx.lineTo(582, 300);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = accent;
        ctx.shadowColor = glow;
        ctx.shadowBlur = 18;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(645, 134);
        ctx.lineTo(310, 146);
        ctx.lineTo(192, 255);
        ctx.lineTo(186, 445);
        ctx.lineTo(295, 578);
        ctx.lineTo(540, 588);
        ctx.stroke();

        // Chrome inner bevel
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(648, 148);
        ctx.lineTo(322, 160);
        ctx.lineTo(208, 263);
        ctx.lineTo(202, 438);
        ctx.lineTo(306, 562);
        ctx.lineTo(535, 572);
        ctx.stroke();

        // Speed scale labels along left polygonal rail
        var speedTicks = [
            [295, 545, '0'],
            [248, 465, '20'],
            [225, 385, '40'],
            [232, 305, '60'],
            [274, 230, '100'],
            [355, 184, '140'],
            [455, 174, '200'],
            [565, 170, '260']
        ];
        ctx.fillStyle = '#E2E8F0';
        ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var i = 0; i < speedTicks.length; i++) {
            ctx.fillText(speedTicks[i][2], speedTicks[i][0], speedTicks[i][1]);
        }

        // Live speed progress segment along left rail
        var spd = Math.max(0, Math.min(260, s.speed || 0));
        if (spd > 2) {
            var frac = Math.min(1, spd / 260);
            ctx.strokeStyle = accent;
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(295, 578);
            ctx.lineTo(186, 445);
            if (frac > 0.25) ctx.lineTo(192, 255);
            if (frac > 0.5) ctx.lineTo(310, 146);
            if (frac > 0.75) ctx.lineTo(310 + (645 - 310) * ((frac - 0.75) / 0.25), 134);
            ctx.stroke();
        }
        // OEM white speedometer needle along left scale
        var nFrac = Math.min(1, spd / 260);
        var nx = 295 - nFrac * 95;
        var ny = 545 - nFrac * 365;
        ctx.strokeStyle = '#FFFFFF';
        ctx.shadowColor = 'rgba(255,255,255,0.65)';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(nx - 22, ny + 18);
        ctx.lineTo(nx + 12, ny - 10);
        ctx.stroke();
        ctx.restore();

        // === RIGHT ANGULAR '>' BRACKET (eDrive / Tachometer + OEM wing glow) ===
        ctx.save();
        var rGrad = ctx.createLinearGradient(1735, 360, 1340, 360);
        rGrad.addColorStop(0, soft);
        rGrad.addColorStop(1, 'rgba(3, 6, 12, 0.0)');
        ctx.fillStyle = rGrad;
        ctx.beginPath();
        ctx.moveTo(1275, 134);
        ctx.lineTo(1610, 146);
        ctx.lineTo(1728, 255);
        ctx.lineTo(1734, 445);
        ctx.lineTo(1625, 578);
        ctx.lineTo(1380, 588);
        ctx.lineTo(1338, 430);
        ctx.lineTo(1338, 300);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = accent;
        ctx.shadowColor = glow;
        ctx.shadowBlur = 18;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(1275, 134);
        ctx.lineTo(1610, 146);
        ctx.lineTo(1728, 255);
        ctx.lineTo(1734, 445);
        ctx.lineTo(1625, 578);
        ctx.lineTo(1380, 588);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(1272, 148);
        ctx.lineTo(1598, 160);
        ctx.lineTo(1712, 263);
        ctx.lineTo(1718, 438);
        ctx.lineTo(1614, 562);
        ctx.lineTo(1385, 572);
        ctx.stroke();

        if (modeCfg.rightMode === 'edrive') {
            var eTicks = [
                [1355, 170, 'eBOOST'],
                [1465, 174, '100'],
                [1565, 184, '80'],
                [1642, 226, '60'],
                [1682, 294, '40'],
                [1690, 360, '20'],
                [1685, 424, '0'],
                [1662, 472, 'READY'],
                [1610, 526, 'CHARGE']
            ];
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (var j = 0; j < eTicks.length; j++) {
                var lbl = eTicks[j][2];
                ctx.fillStyle = lbl === 'eBOOST' || lbl === 'CHARGE' ? accent : '#E2E8F0';
                ctx.font = (lbl === 'eBOOST' || lbl === 'READY' || lbl === 'CHARGE')
                    ? '700 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
                    : '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                ctx.fillText(lbl, eTicks[j][0], eTicks[j][1]);
            }
            ctx.fillStyle = '#94A3B8';
            ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText('Power %', 1585, 548);
        } else {
            var rpmTicks = [
                [1625, 545, '0'],
                [1672, 465, '1'],
                [1695, 385, '2'],
                [1688, 305, '3'],
                [1646, 230, '4'],
                [1565, 184, '5'],
                [1465, 174, '6'],
                [1355, 170, '7']
            ];
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (var k = 0; k < rpmTicks.length; k++) {
                ctx.fillStyle = k >= 6 ? '#EF4444' : '#E2E8F0';
                ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                ctx.fillText(rpmTicks[k][2], rpmTicks[k][0], rpmTicks[k][1]);
            }
            ctx.fillStyle = '#94A3B8';
            ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText('x1000 1/min', 1585, 548);
        }
        ctx.restore();
    }

    // One BC selection across drive modes. Trip counters and media are demo fixtures.
    const bcPages = [
        ['factory', 'Din fabrică'], ['trip', 'De la pornire'],
        ['refuel', 'De la alimentare'], ['individual', 'Individual'],
        ['consumption', 'Consum'], ['energy', 'Energie'], ['media', 'Muzică'],
        ['sport', 'Sport · HP / Nm'], ['off', 'Off']
    ];

    function drawRightWidget(ctx, s, page, fullscreen) {
        if (page === 'off') return;
        if (page === 'sport') return drawSportBC(ctx, s);
        if (page === 'consumption') return drawConsumptionBC(ctx, s);
        if (page === 'media') return drawMediaBC(ctx);
        ctx.save();
        ctx.translate(fullscreen ? 1280 : 1320, 0);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.shadowColor = '#020713';
        ctx.shadowBlur = 7;
        ctx.shadowOffsetY = 2;
        function line(text, y, size, color) {
            ctx.fillStyle = color || '#f8fbff';
            ctx.font = '600 ' + size + 'px sans-serif';
            ctx.fillText(text, 0, y, 270);
        }
        const cyan = '#74edff';
        const odo = Math.round(s.odo || 76504);
        // The photographed BC page has a wide odometer header and inset rows.
        // Values are simulated.
        const distance = {
            factory: ['Din fabrică', odo + '.2', '8.9 l/100 km'],
            trip: ['De la pornire', '24.9', '17.1'],
            refuel: ['De la alimentare', '718.2', '436.5'],
            individual: ['Individual', '119.0', '73.5']
        };
        if (distance[page]) {
            const values = distance[page];
            ctx.translate(1204 - (fullscreen ? 1280 : 1320), 0);
            ctx.shadowColor = '#010612';
            ctx.shadowBlur = 8;
            ctx.fillStyle = '#fff';
            ctx.font = '400 30px sans-serif';
            ctx.fillText('Kilometraj', 0, 241, 139);
            ctx.font = '700 34px sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(String(odo), 246, 241);
            ctx.font = '400 26px sans-serif';
            ctx.fillText('km', 292, 241);
            ctx.fillRect(0, 254, 308, 3);
            ctx.textAlign = 'left';
            ctx.font = '400 25px sans-serif';
            ctx.fillText('Date călătorie', 74, 303);
            ctx.font = '600 34px sans-serif';
            ctx.fillText(values[0], 74, 342, 225);
            function metric(y, value, electric) {
                ctx.save();
                ctx.translate(84, y);
                ctx.fillStyle = ctx.strokeStyle = electric ? '#89f0ff' : '#fff';
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';
                ctx.lineWidth = 3;
                if (electric) {
                    ctx.stroke(new Path2D('M1 -9 L6 -17 H31 L37 -9 V0 H1 Z M3 -9 H35 M5 0 V4 M32 0 V4'));
                    ctx.fill(new Path2D('M20 -10 L13 -3 H19 L16 4 L25 -5 H20 Z'));
                } else {
                    ctx.stroke(new Path2D('M1 -11 H29 M19 -19 L29 -11 L19 -3 M36 -21 V-1'));
                }
                ctx.textAlign = 'right';
                ctx.font = '600 35px sans-serif';
                ctx.fillText(value, 159, 0, 111);
                ctx.font = '400 25px sans-serif';
                ctx.fillText('km', 205, 0);
                ctx.restore();
            }
            metric(392, values[1], false);
            if (page !== 'factory') metric(439, values[2], true);
            else {
                ctx.fillStyle = cyan;
                ctx.font = '500 26px sans-serif';
                ctx.fillText(values[2], 84, 439, 207);
            }
            ctx.restore();
            return;
        } else if (page === 'energy') {
            line('Autonomie', 252, 25);
            line((s.range || 0) + ' km', 324, 36);
            line('Electric', 372, 21);
            line((s.rangeEl || 0) + ' km   ·   ' + (s.soc || 0) + '%', 415, 28, cyan);
        }
        ctx.fillStyle = '#f1f6ffbb';
        ctx.fillRect(0, 265, 268, 2);
        ctx.restore();
    }

    // Project a vertical scale onto the curved inner edge of the right dial.
    function dialX(t) {
        return 52 * Math.sin(Math.PI * t);
    }

    function drawBand(ctx, x, top, height, width, from, to, paint) {
        ctx.beginPath();
        for (let side = 0; side < 2; side++) {
            for (let i = 0; i <= 32; i++) {
                const t = from + (to - from) * (side ? 32 - i : i) / 32;
                const px = x + dialX(t) + side * width;
                if (!side && !i) ctx.moveTo(px, top + t * height);
                else ctx.lineTo(px, top + t * height);
            }
        }
        ctx.closePath();
        ctx.fillStyle = paint;
        ctx.fill();
    }

    function drawSportBC(ctx, s) {
        ctx.save();
        ctx.textBaseline = 'middle';
        ctx.shadowColor = '#010510';
        ctx.shadowBlur = 5;
        function meter(x, value, unit, max) {
            const top = 226, height = 214;
            const level = 1 - Math.min(1, Math.max(0, value / max));
            const steel = ctx.createLinearGradient(0, top, 0, top + height);
            steel.addColorStop(0, '#89919b');
            steel.addColorStop(.5, '#424c58');
            steel.addColorStop(1, '#242832');
            drawBand(ctx, x, top, height, 29, 0, 1, steel);
            drawBand(ctx, x+27, top, height, 3, 0, 1, '#fff');
            drawBand(ctx, x, top, height, 26, level, 1, '#ed1236');
            ctx.fillStyle = '#fff';
            for (let n=0; n<=4; n++) {
                const t=n/4;
                ctx.fillRect(x+dialX(t)+(n%4 ? 18 : 0), top+t*height, n%4 ? 12 : 31, 2);
            }
            ctx.fillRect(x+dialX(level)-4, top+level*height-2, 39, 4);
            ctx.textAlign='left';
            ctx.font='600 19px sans-serif';
            ctx.fillText(String(max),x+37,top);
            ctx.fillText('0',x+37,top+height);
            ctx.textAlign='center';
            ctx.font='600 22px sans-serif';
            ctx.fillText(unit,x+14,top+height+24);
        }
        meter(1285,s.torqueNm || 0,'Nm',600);
        meter(1420,s.powerHp || 0,'hp',400);
        ctx.restore();
    }

    function drawConsumptionBC(ctx, s) {
        ctx.save();
        ctx.shadowColor='#030815';
        ctx.shadowBlur=6;
        ctx.textBaseline='middle';
        ctx.textAlign='right';
        const x=1320, top=221, height=225;
        drawBand(ctx,x,top,height,36,0,1,'#eceee5');
        drawBand(ctx,x+2,top+3,height-6,31,0,1,'#9b9e95');
        ctx.font='600 22px sans-serif';
        for(let n=0;n<=3;n++){
            const t=n/3, xx=x+dialX(t), y=top+height*t;
            ctx.fillStyle='#fff';
            ctx.fillText(String(n*10),xx-10,y);
            ctx.fillStyle='#242b35';
            ctx.fillRect(xx,y,35,2);
        }
        const mean=8.9, mark=mean/30;
        ctx.fillStyle='#fff';
        ctx.fillRect(x+dialX(mark)-6,top+height*mark-2,53,5);
        ctx.textAlign='left';
        ctx.font='600 28px sans-serif';
        ctx.fillText('Ø 8,9',x+dialX(mark)+53,top+height*mark);
        ctx.textAlign='center';
        ctx.font='700 35px sans-serif';
        ctx.fillText(Number.isFinite(s.lPer100) && s.speed>0 ? s.lPer100.toFixed(1).replace('.',',') : '– –',1240,326);
        ctx.font='500 21px sans-serif';
        ctx.fillText('l/100 km',1240,365);
        ctx.restore();
    }

    function drawMediaBC(ctx) {
        ctx.save();
        ctx.translate(1352,267);
        // Original demo cover with a faded, enlarged echo toward the dial.
        function cover(size, alpha) {
            ctx.save();
            ctx.globalAlpha=alpha;
            ctx.scale(size/100,size/100);
            const sky=ctx.createLinearGradient(0,-50,0,50);
            sky.addColorStop(0,'#141e44');
            sky.addColorStop(.55,'#fa803c');
            sky.addColorStop(1,'#022636');
            ctx.fillStyle=sky;
            ctx.fillRect(-50,-50,100,100);
            ctx.fillStyle='#ffda77';
            ctx.beginPath(); ctx.arc(9,-8,18,0,2*Math.PI); ctx.fill();
            ctx.fillStyle='#06283f';
            ctx.fill(new Path2D('M-50 8 L-20 -9 L4 7 L27 -4 L50 6 V50 H-50Z'));
            ctx.fillStyle='#48dace';
            for(let i=0;i<8;i++) ctx.fillRect(-50,11+5*i,100,3-i*.32);
            ctx.restore();
        }
        ctx.save();
        ctx.translate(125,74);
        ctx.beginPath();ctx.arc(0,0,121,0,Math.PI*2);ctx.clip();
        cover(250,.21);
        ctx.restore();
        cover(117,1);
        ctx.strokeStyle='#c5d0dc';ctx.lineWidth=2;ctx.strokeRect(-59,-59,118,118);
        ctx.shadowColor='#010510';ctx.shadowBlur=7;
        ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='alphabetic';
        ctx.font='600 30px sans-serif';ctx.fillText('Linia de orizont',0,103);
        ctx.font='500 26px sans-serif';ctx.fillText('Ana Ceban',0,136);
        ctx.fillText('Sud-Est',0,183);
        ctx.restore();
    }

    // Static demo streets. Keep the original bezels, eDrive badge and bottom strip.
    function createMapPreview(electric, raw, prefs) {
        prefs = raw ? {} : prefs || {};
        const side = Math.max(0,Math.min(15,Number(prefs.navSide)||0))/100;
        const vertical = Math.max(0,Math.min(15,Number(prefs.navVertical)||0))/100;
        const shade = prefs.navShade == null ? 15 : Math.max(0,Math.min(75,Number(prefs.navShade)||0));
        const map = document.createElement('canvas');
        map.width = 1920;
        map.height = 720;
        const c = map.getContext('2d');
        // Trace the inside of the tick marks, leaving the camera bezel clear.
        const left = electric
            ? 'M960 157 H794 L748 114 Q510 126 420 159 C338 189 209 282 241 353 Q328 534 405 534 L714 532 L760 546'
            : 'M960 151 H796 L746 108 Q512 119 406 152 C301 198 176 285 205 355 Q295 534 374 540 L702 536 L754 550';
        const outline = new Path2D(left + ' H960 Z');
        const half = new Path2D(outline);
        outline.addPath(half, new DOMMatrix([-1,0,0,1,1920,0]));
        c.fillStyle = '#162847';
        c.fillRect(0,0,1920,720);
        c.lineJoin = 'round';
        c.lineCap = 'round';
        function road(d, color, width) {
            c.strokeStyle = color;
            c.lineWidth = width;
            c.stroke(new Path2D(d));
        }
        // Offset street grids on either side of the main avenue.
        for (let side = 0; side < 2; side++) {
            c.save();
            c.beginPath();
            c.rect(side * 960, 0, 960, 720);
            c.clip();
            c.translate(side ? 990 : 924, 362);
            c.transform(1, side ? .15 : -.17, side ? .34 : -.45, 1, 0, 0);
            for (let i = -11; i <= 11; i++) {
                const x = i * 95 + 12 * Math.sin(i);
                road('M'+x+' -600v1200', '#405a7e', i%3 ? 3 : 6);
                const y = i * 55;
                road('M-1100 '+y+'h2200', '#3b5478', 3);
                for (let j = -6; j < 6; j++) {
                    c.fillStyle = (i+3*j)%9 ? '#203756' : '#163a43';
                    c.fillRect(x+8,j*55+7,54+14*Math.cos(j*i),38);
                }
            }
            c.restore();
        }
        road('M170 473 Q520 385 732 493 T1350 451 T1800 320','#1e5184',28);
        const avenue = 'M190 251 Q553 390 814 314 T1450 325 L1780 206';
        const route = 'M960 468 L922 386 Q919 378 931 375 L1105 338 Q1115 336 1110 325 L1084 281 Q1080 274 1070 274 Q942 277 814 314 Q794 318 785 306 L651 125';
        road(avenue,'#0b1729',18);
        road(avenue,'#506888',11);
        road('M674 570 C645 395 726 377 789 306 S992 234 1140 119 M1108 325 L1210 505','#536888',7);
        road(route,'#092046',20);
        road(route,'#179bda',12);
        road(route,'#69e1ff',5);
        // Compress distant blocks toward the horizon, keeping the car anchored.
        const streets = document.createElement('canvas');
        streets.width = map.width;
        streets.height = map.height;
        streets.getContext('2d').drawImage(map,0,0);
        c.clearRect(0,0,1920,720);
        if (!raw) c.clip(outline, 'evenodd');
        for (let y=0; y<720; y+=2) {
            const depth = (468-y)/460;
            const scale = 1 + Math.max(0,depth)*.20;
            const sy = y - 34*depth*depth*Math.min(1,y/150);
            c.drawImage(streets,0,sy,1920,2.5,960*(1-scale),y,1920*scale,2);
        }
        c.font = '500 17px sans-serif';
        c.fillStyle = '#b9cce2';
        c.fillText('Parcul Central', 718, 414);
        c.fillText('Lacul Verde', 1090, 258);
        if (!raw) {
            // Only soften the perimeter. Keep streets visible across both dials.
            c.globalCompositeOperation = 'destination-in';
            const fade = c.createLinearGradient(0,0,1920,0);
            const edge = 'rgba(0,0,0,' + (1-shade/100) + ')';
            fade.addColorStop(0, edge);
            fade.addColorStop(.32, '#000');
            fade.addColorStop(.68, '#000');
            fade.addColorStop(1, edge);
            c.fillStyle = fade;
            c.fillRect(0,0,1920,720);
            c.globalCompositeOperation = 'destination-out';
            const rail = new Path2D(left + ' H960');
            rail.addPath(new Path2D(left + ' H960'), new DOMMatrix([-1,0,0,1,1920,0]));
            c.strokeStyle = 'rgba(0,0,0,' + shade/100 + ')';
            for (let width = 36; width > 0; width -= 6) {
                c.lineWidth = width;
                c.stroke(rail);
            }
            if (electric) {
                const badge = c.createRadialGradient(0,0,76,0,0,142);
                badge.addColorStop(0, '#000');
                badge.addColorStop(1, 'transparent');
                c.fillStyle = badge;
                c.save();
                c.translate(960,182);
                c.scale(1,.33);
                c.fillRect(-150,-150,300,300);
                c.restore();
            }
            c.globalCompositeOperation = 'source-over';
        }
        function card(y, width, label) {
            c.fillStyle = '#101d39bf';
            c.beginPath();
            c.roundRect(960-width/2,y,width,39,10);
            c.fill();
            c.strokeStyle = '#769dc45c';
            c.lineWidth = 1;
            c.stroke();
            c.fillStyle = '#eef6ff';
            c.font = '600 22px sans-serif';
            c.textAlign = 'center';
            c.fillText(label,960,y+27);
        }
        if (side || vertical) {
            // Shrink the visible map around the original vehicle marker, keeping the route aligned.
            const copy = document.createElement('canvas');
            copy.width=1920; copy.height=720;
            copy.getContext('2d').drawImage(map,0,0);
            c.clearRect(0,0,1920,720);
            c.drawImage(copy,1920*side,936*vertical,1920*(1-2*side),720*(1-2*vertical));
        }
        const bottom = prefs.navTurn === 'bottom';
        if (prefs.navTurn !== 'off') card(bottom ? 481 : 205+Math.round(480*vertical),266,'↰    130 m');
        if (prefs.navEta !== 'off') card(bottom ? 205+Math.round(480*vertical) : 481,360,'09:28   ·   30 min   ·   27 km');
        if (raw) {
            c.fillStyle = '#fff';
            c.fill(new Path2D('M960 434 L936 479 L960 470 L984 479 Z'));
            c.fillStyle = '#00abed';
            c.fill(new Path2D('M960 445 L944 472 L960 465 L976 472 Z'));
        }
        return map;
    }

    // Simulator estimates only. Rectangles expose the underlying scene, never redraw it.
    const panelWindows = [
        {x:0, y:0, w:1920, h:194},
        {x:0, y:520, w:1920, h:200},
        {x:0, y:194, w:340, h:326},
        {x:1580, y:194, w:340, h:326},
        {x:340, y:252, w:211, h:166},
        {x:1340, y:215, w:240, h:290},
        {x:340, y:460, w:120, h:60},
        {x:1460, y:505, w:120, h:15}
    ];

    function renderHosted(ctx, s, tokens, bc, photos, preview) {
        if (preview.noInstruments) {
            ctx.fillStyle = '#03060C';
            ctx.fillRect(0,0,1920,720);
        } else {
            renderKombi(ctx, s, tokens, bc, photos, null);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0,0,1920,720);
        panelWindows.forEach(r => ctx.rect(r.x,r.y,r.w,r.h));
        ctx.clip('evenodd');
        ctx.drawImage(preview.image,0,0);
        const overlay = preview.overlay;
        if (overlay && (overlay.getContext || (overlay.complete && overlay.naturalWidth))) ctx.drawImage(overlay,0,0,1920,720);
        ctx.restore();
        if (preview.guides) {
            ctx.save();
            ctx.strokeStyle = '#ffc65b';
            ctx.lineWidth = 2;
            ctx.setLineDash([10,7]);
            panelWindows.forEach(r => ctx.strokeRect(r.x,r.y,r.w,r.h));
            ctx.restore();
        }
    }

    // === REAL BMW NIGHT NAVIGATION MAP OF CHISINAU (bundled OSM dark map, 0 API keys, 60fps) ===
    var chisinauMapImg = (typeof Image !== 'undefined') ? new Image() : null;
    if (chisinauMapImg) chisinauMapImg.src = '/assets/map_chisinau_dark.jpg';
    function getChisinauMap(bgImages) {
        if (bgImages && bgImages.mapChisinau && bgImages.mapChisinau.complete && bgImages.mapChisinau.naturalWidth > 0) return bgImages.mapChisinau;
        return chisinauMapImg;
    }

    function buildG05Polygon(electric, cal) {
        var ix = (cal && Number(cal.insetX)) || 0;
        var ty = (cal && Number(cal.topY)) || 0;
        var by = (cal && Number(cal.botY)) || 0;
        var xMid = (electric ? 236 : 206) + ix;
        var xTop = (electric ? 420 : 406) + ix;
        var xBot = (electric ? 398 : 374) + ix;
        var yTop = (electric ? 116 : 110) + ty;
        var yCam = (electric ? 158 : 152) + ty;
        var yBot = (electric ? 542 : 548) + by;
        var p = new Path2D();
        p.moveTo(960, yCam);
        p.lineTo(794, yCam);
        p.lineTo(748, yTop);
        p.quadraticCurveTo(512, yTop + 10, xTop, yTop + 44);
        p.bezierCurveTo(xTop - 86, yTop + 76, xMid - 14, 282, xMid, 353);
        p.quadraticCurveTo(xMid + 84, yBot - 10, xBot, yBot - 8);
        p.lineTo(714, yBot - 10);
        p.lineTo(760, yBot + 4);
        p.lineTo(1160, yBot + 4);
        p.lineTo(1206, yBot - 10);
        p.lineTo(1920 - xBot, yBot - 8);
        p.quadraticCurveTo(1920 - xMid - 84, yBot - 10, 1920 - xMid, 353);
        p.bezierCurveTo(1920 - xMid + 14, 282, 1920 - xTop + 86, yTop + 76, 1920 - xTop, yTop + 44);
        p.quadraticCurveTo(1408, yTop + 10, 1172, yTop);
        p.lineTo(1126, yCam);
        p.closePath();
        return p;
    }

    // === EXACT EPSG:3857 WEB MERCATOR REAL CHISINAU ROUTE & PER-APP NAVIGATION ENGINE ===
    var REAL_TILE_Z = 15, REAL_TILE_CX = 19008, REAL_TILE_CY = 11522;
    // Exact origin tile of bundled map_chisinau_dark.jpg (7x4 OSM tiles: x=19005..19011, y=11520..11523)
    var BMW_MAP_TX0 = 19005, BMW_MAP_TY0 = 11520;
    var providerTiles = { waze: {}, google: {}, google_sat: {} };

    function latLonToWorldPx(lat, lon, z) {
        var scale = 256 * Math.pow(2, z);
        var x = ((lon + 180) / 360) * scale;
        var sinLat = Math.sin((lat * Math.PI) / 180);
        var y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
        return { x: x, y: y };
    }

    // Real OSM road centerline waypoints in Central Chisinau:
    // Bd. Stefan cel Mare si Sfant (NW) -> Right onto Str. Alexandr Puskin (NE) -> Right onto Str. Columna (SE)
    var REAL_ROUTE_GPS = [
        [47.020450, 28.838620], // Bd. Stefan cel Mare (near Str. Armeneasca)
        [47.021775, 28.836658], // Bd. Stefan cel Mare (near Str. Vasile Alecsandri)
        [47.022693, 28.835268], // Bd. Stefan cel Mare (near Str. Mihai Eminescu)
        [47.023484, 28.834097], // Approaching Str. Alexandr Puskin (~110m to turn)
        [47.023651, 28.833851], // EXACT intersection Bd. Stefan cel Mare x Str. Alexandr Puskin (McDonald's)
        [47.024528, 28.835102], // Str. Alexandr Puskin (past Catedrala)
        [47.025123, 28.835962], // Str. Alexandr Puskin
        [47.025906, 28.837063], // EXACT intersection Str. Alexandr Puskin x Str. Columna
        [47.024940, 28.838505], // Str. Columna
        [47.024034, 28.839902], // Str. Columna
        [47.023095, 28.841339], // Str. Columna (toward Str. Ismail)
    ];

    var ROUTE_PTS = [];
    var ROUTE_CUM = [0];
    var ROUTE_TOTAL_PX = 1;
    var ROUTE_STEPS = [];
    var ACTIVE_ROUTE_META = { id: 'demo_center', label: 'Demo Chișinău', km: 0.9 };
    var routePosPx = 0;
    var routeLastTs = 0;
    var smoothHeading = null;

    function loadRoutePoints(gpsList, steps, meta, startFrac) {
        if (!Array.isArray(gpsList) || gpsList.length < 2) return;
        ROUTE_PTS = gpsList.map(function (pt) { return latLonToWorldPx(pt[0], pt[1], REAL_TILE_Z); });
        ROUTE_CUM = [0];
        for (var i = 1; i < ROUTE_PTS.length; i++) {
            var dx = ROUTE_PTS[i].x - ROUTE_PTS[i - 1].x;
            var dy = ROUTE_PTS[i].y - ROUTE_PTS[i - 1].y;
            ROUTE_CUM.push(ROUTE_CUM[i - 1] + Math.sqrt(dx * dx + dy * dy));
        }
        ROUTE_TOTAL_PX = Math.max(1, ROUTE_CUM[ROUTE_CUM.length - 1]);
        ROUTE_STEPS = Array.isArray(steps) ? steps.map(function (st) {
            var wp = latLonToWorldPx(st.lat, st.lon, REAL_TILE_Z);
            // Match step to nearest cumulative px along route
            var bestD = 1e9, bestCum = 0;
            for (var k = 0; k < ROUTE_PTS.length; k++) {
                var d = Math.hypot(ROUTE_PTS[k].x - wp.x, ROUTE_PTS[k].y - wp.y);
                if (d < bestD) { bestD = d; bestCum = ROUTE_CUM[k]; }
            }
            return { cum: bestCum, name: st.name || '', type: st.type || '', mod: st.mod || '' };
        }) : [];
        ACTIVE_ROUTE_META = meta || ACTIVE_ROUTE_META;
        routePosPx = ROUTE_TOTAL_PX * (startFrac != null ? startFrac : 0.04);
        smoothHeading = null;
    }

    loadRoutePoints(REAL_ROUTE_GPS, [], { id: 'demo_center', label: 'Demo Chișinău', km: 0.9 }, 0.34);

    function setActiveRoute(routeObj) {
        if (!routeObj || !Array.isArray(routeObj.points) || routeObj.points.length < 2) {
            loadRoutePoints(REAL_ROUTE_GPS, [], { id: 'demo_center', label: 'Demo Chișinău', km: 0.9 }, 0.34);
            return;
        }
        loadRoutePoints(routeObj.points, routeObj.steps || [], {
            id: routeObj.id || 'custom',
            label: routeObj.label || 'Traseu',
            km: routeObj.km || 0,
        }, 0.02);
    }

    function resetRoute() {
        routePosPx = ROUTE_TOTAL_PX * 0.02;
        smoothHeading = null;
    }

    function getNavStatus() {
        var pct = Math.max(0, Math.min(1, routePosPx / Math.max(1, ROUTE_TOTAL_PX)));
        var remKm = Math.max(0, (ACTIVE_ROUTE_META.km || 0) * (1 - pct));
        var nextStep = null;
        for (var i = 0; i < ROUTE_STEPS.length; i++) {
            if (ROUTE_STEPS[i].cum > routePosPx + 6 && ROUTE_STEPS[i].name) {
                nextStep = ROUTE_STEPS[i];
                break;
            }
        }
        var nextDistM = nextStep ? Math.max(10, Math.round((nextStep.cum - routePosPx) * 3.25)) : Math.round(remKm * 1000);
        return {
            id: ACTIVE_ROUTE_META.id,
            label: ACTIVE_ROUTE_META.label,
            km: ACTIVE_ROUTE_META.km,
            remKm: Number(remKm.toFixed(1)),
            pct: Math.round(pct * 100),
            nextDistM: nextDistM,
            nextStreet: nextStep ? nextStep.name : '',
            nextMod: nextStep ? nextStep.mod : '',
        };
    }

    function sampleRouteAt(distPx) {
        var d = ((distPx % ROUTE_TOTAL_PX) + ROUTE_TOTAL_PX) % ROUTE_TOTAL_PX;
        for (var i = 0; i < ROUTE_PTS.length - 1; i++) {
            if (d <= ROUTE_CUM[i + 1] || i === ROUTE_PTS.length - 2) {
                var segLen = Math.max(0.001, ROUTE_CUM[i + 1] - ROUTE_CUM[i]);
                var t = Math.max(0, Math.min(1, (d - ROUTE_CUM[i]) / segLen));
                var p0 = ROUTE_PTS[i], p1 = ROUTE_PTS[i + 1];
                // Heading angle: 0 = pointing UP (North, -Y on screen), clockwise positive
                var ang = Math.atan2(p1.x - p0.x, -(p1.y - p0.y));
                return { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t, ang: ang };
            }
        }
        return { x: ROUTE_PTS[0].x, y: ROUTE_PTS[0].y, ang: 0 };
    }

    var providerNightTiles = { waze: {}, google: {} };
    function buildNightTileCanvas(img, provider) {
        try {
            var c = document.createElement('canvas');
            c.width = 256; c.height = 256;
            var g = c.getContext('2d');
            g.drawImage(img, 0, 0, 256, 256);
            var id = g.getImageData(0, 0, 256, 256);
            var d = id.data;
            var isWaze = provider === 'waze';
            for (var i = 0; i < d.length; i += 4) {
                var r = d[i], gr = d[i + 1], b = d[i + 2];
                // Preserve hue while inverting luminance into authentic CarPlay Waze Night / Google Maps Dark Mode
                var maxC = Math.max(r, gr, b), minC = Math.min(r, gr, b);
                var lum = (0.299 * r + 0.587 * gr + 0.114 * b) / 255;
                var sat = maxC > 0 ? (maxC - minC) / maxC : 0;
                var inv = 1 - lum;
                // Detect green parks, blue water, colored POI badges, or neutral road/land
                if (gr > r + 14 && gr > b + 10 && sat > 0.14) {
                    // Parks & Waze green boulevards
                    if (lum < 0.72) {
                        // Major green boulevard -> luminous slate-teal road
                        d[i] = isWaze ? 56 : 48; d[i + 1] = isWaze ? 82 : 76; d[i + 2] = isWaze ? 114 : 96;
                    } else {
                        // Park greenery -> deep dark emerald
                        d[i] = 19; d[i + 1] = 43; d[i + 2] = 38;
                    }
                } else if (b > r + 18 && b > gr + 6 && sat > 0.16) {
                    // Water / lakes -> deep night navy
                    d[i] = 18; d[i + 1] = 39; d[i + 2] = 74;
                } else if (r > b + 28 && gr > b + 16 && sat > 0.22 && lum > 0.6) {
                    // Warm yellow/orange Google main avenues -> clean muted amber-slate
                    d[i] = 72; d[i + 1] = 66; d[i + 2] = 52;
                } else {
                    // Neutral land / streets / text labels: smooth CarPlay Dark curve
                    // Land (lum ~0.95) -> #171c28 (Waze) / #1b222c (Google)
                    // Streets/outlines (lum ~0.78..0.88) -> #2c3548
                    // Street labels (lum < 0.5) -> crisp #cbd5e1
                    var t = Math.pow(Math.max(0, Math.min(1, inv * 1.18)), 1.05);
                    if (isWaze) {
                        d[i]     = Math.min(240, Math.round(21 + t * 188));
                        d[i + 1] = Math.min(244, Math.round(24 + t * 194));
                        d[i + 2] = Math.min(252, Math.round(38 + t * 204));
                    } else {
                        d[i]     = Math.min(238, Math.round(25 + t * 186));
                        d[i + 1] = Math.min(242, Math.round(32 + t * 190));
                        d[i + 2] = Math.min(248, Math.round(42 + t * 196));
                    }
                }
            }
            g.putImageData(id, 0, 0);
            return c;
        } catch (e) {
            return img;
        }
    }

    function ensureProviderTiles(provider, cxTile, cyTile) {
        var cache = providerTiles[provider];
        if (!cache) return null;
        for (var dx = -4; dx <= 4; dx++) {
            for (var dy = -3; dy <= 3; dy++) {
                var tx = cxTile + dx, ty = cyTile + dy;
                var k = tx + '_' + ty;
                if (!cache[k]) {
                    (function (prov, key) {
                        var im = new Image();
                        im.onload = function () {
                            if (providerNightTiles[prov]) {
                                providerNightTiles[prov][key] = buildNightTileCanvas(im, prov);
                            }
                        };
                        im.src = '/api/map-tile/' + prov + '/' + REAL_TILE_Z + '/' + tx + '/' + ty + '.png';
                        cache[key] = im;
                    })(provider, k);
                }
            }
        }
        return cache;
    }

    function drawRealNavigationPuck(ctx, styleKey, cx, cy) {
        ctx.save();
        ctx.translate(cx, cy);
        if (styleKey === 'google' || styleKey === 'google_sat') {
            // Authentic Google Maps: soft blue directional cone + elevated white circle + Google Blue arrow
            var cone = ctx.createRadialGradient(0, -10, 4, 0, -48, 56);
            cone.addColorStop(0, 'rgba(66, 133, 244, 0.42)');
            cone.addColorStop(1, 'rgba(66, 133, 244, 0.0)');
            ctx.fillStyle = cone;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, 62, -Math.PI * 0.72, -Math.PI * 0.28);
            ctx.closePath();
            ctx.fill();

            ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
            ctx.shadowBlur = 12;
            ctx.shadowOffsetY = 3;
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(0, 0, 24, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

            ctx.fillStyle = '#1A73E8';
            ctx.beginPath();
            ctx.moveTo(0, -14);
            ctx.lineTo(11, 10);
            ctx.lineTo(0, 4.5);
            ctx.lineTo(-11, 10);
            ctx.closePath();
            ctx.fill();
        } else if (styleKey === 'waze') {
            // Authentic Waze: crisp elevated white puck + cyan-blue Waze directional chevron
            ctx.shadowColor = 'rgba(15, 23, 42, 0.48)';
            ctx.shadowBlur = 14;
            ctx.shadowOffsetY = 4;
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, 25, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

            ctx.fillStyle = '#00B4F0';
            ctx.beginPath();
            ctx.moveTo(0, -15);
            ctx.lineTo(12.5, 11);
            ctx.lineTo(0, 5.5);
            ctx.lineTo(-12.5, 11);
            ctx.closePath();
            ctx.fill();
        } else {
            // Authentic BMW Live Cockpit Navigation 3D arrowhead
            ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
            ctx.shadowBlur = 12;
            ctx.shadowOffsetY = 4;
            ctx.fillStyle = '#0284C7';
            ctx.beginPath();
            ctx.moveTo(0, -24); ctx.lineTo(22, 22); ctx.lineTo(0, 10); ctx.lineTo(-22, 22); ctx.closePath();
            ctx.fill();
            ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
            ctx.fillStyle = '#E0F2FE';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(0, -20); ctx.lineTo(17, 17); ctx.lineTo(0, 8); ctx.lineTo(-17, 17); ctx.closePath();
            ctx.fill(); ctx.stroke();
        }
        ctx.restore();
    }

    function drawRealRoutePolyline(ctx, styleKey) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        function traceRoute() {
            ctx.beginPath();
            ctx.moveTo(ROUTE_PTS[0].x, ROUTE_PTS[0].y);
            for (var i = 1; i < ROUTE_PTS.length; i++) ctx.lineTo(ROUTE_PTS[i].x, ROUTE_PTS[i].y);
        }

        if (styleKey === 'waze') {
            // Authentic Waze purple route with dark plum casing + inner white chevrons
            traceRoute();
            ctx.strokeStyle = '#581C87';
            ctx.lineWidth = 17;
            ctx.stroke();

            traceRoute();
            ctx.strokeStyle = '#A855F7';
            ctx.lineWidth = 12;
            ctx.stroke();

            // Subtle bright Waze direction dashes along center
            traceRoute();
            ctx.strokeStyle = 'rgba(243, 232, 255, 0.72)';
            ctx.lineWidth = 3;
            ctx.setLineDash([7, 16]);
            ctx.stroke();
            ctx.setLineDash([]);
        } else if (styleKey === 'google' || styleKey === 'google_sat') {
            // Authentic Google Maps vibrant blue route + darker blue border + realistic traffic segment
            traceRoute();
            ctx.strokeStyle = '#174EA6';
            ctx.lineWidth = 16;
            ctx.stroke();

            traceRoute();
            ctx.strokeStyle = '#4285F4';
            ctx.lineWidth = 11.5;
            ctx.stroke();

            // Subtle realistic amber slow-traffic on an upcoming intersection segment
            if (ROUTE_PTS.length >= 6) {
                var ti0 = Math.floor(ROUTE_PTS.length * 0.45);
                ctx.beginPath();
                ctx.moveTo(ROUTE_PTS[ti0].x, ROUTE_PTS[ti0].y);
                ctx.lineTo(ROUTE_PTS[ti0 + 1].x, ROUTE_PTS[ti0 + 1].y);
            } else {
                ctx.beginPath();
            }
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 11.5;
            ctx.stroke();
        } else {
            // Authentic BMW Navigation luminous cyan-blue route
            traceRoute();
            ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
            ctx.shadowBlur = 14;
            ctx.strokeStyle = '#0EA5E9';
            ctx.lineWidth = 14;
            ctx.stroke();

            ctx.shadowBlur = 0;
            traceRoute();
            ctx.strokeStyle = '#E0F2FE';
            ctx.lineWidth = 4.5;
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawFullscreenLiveMap(ctx, s, electric, cal, showMask, bgImages, mapMedia) {
        var styleKey = (mapMedia && mapMedia.style && (mapMedia.style === 'waze' || mapMedia.style === 'google' || mapMedia.style === 'google_sat' || mapMedia.style === 'bmw')) ? mapMedia.style : 'waze';
        var customEl = mapMedia && mapMedia.customEl;
        var hasCustom = !!(customEl && ((customEl.videoWidth && customEl.readyState >= 2) || (customEl.naturalWidth && customEl.complete)));
        var poly = cal && cal.full ? new Path2D('M0 0H1920V720H0Z') : buildG05Polygon(electric, cal);
        var feather = (cal && typeof cal.feather === 'number') ? cal.feather : 32;

        // Advance car position smoothly along the real Chisinau street route based on live s.speed (km/h)
        var now = performance.now();
        if (routeLastTs > 0) {
            var dt = Math.min(0.1, (now - routeLastTs) / 1000);
            var spd = Math.max(0, Number(s.speed || 0));
            // At z=15 in Chisinau (lat 47°), 1 pixel ≈ 3.25 meters -> v(px/s) = (km/h / 3.6) / 3.25
            if (spd > 0.5) {
                routePosPx += (spd / 3.6 / 3.25) * dt;
                // Loop cleanly across the central scenic corridor (keep car near central tile)
                if (routePosPx > ROUTE_TOTAL_PX - 8) routePosPx = 0;
            }
        }
        routeLastTs = now;

        var car = sampleRouteAt(routePosPx);
        // Smooth angular turn interpolation so turns at intersections glide naturally
        if (smoothHeading === null) {
            smoothHeading = car.ang;
        } else {
            var diff = car.ang - smoothHeading;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            smoothHeading += diff * 0.08;
        }

        ctx.save();
        ctx.clip(poly);

        ctx.fillStyle = styleKey === 'bmw' ? '#0B1834' : '#111827';
        ctx.fillRect(0, 0, 1920, 720);

        if (hasCustom) {
            var sw = customEl.videoWidth || customEl.naturalWidth;
            var sh = customEl.videoHeight || customEl.naturalHeight;
            var full = !!(cal && cal.full), scale = full ? Math.max(1632 / sw, 640 / sh) : Math.max(1620 / sw, 520 / sh);
            var dw = sw * scale, dh = sh * scale;
            ctx.drawImage(customEl, 960 - dw / 2, (full ? 320 : 330) - dh / 2, dw, dh);
        } else {
            // Heading-up camera centered on real car GPS position at screen (960, 445), zoomed 1.28x for crisp in-car scale!
            var CAR_SX = 960, CAR_SY = 445, MAP_ZOOM = 1.28;
            ctx.save();
            ctx.translate(CAR_SX, CAR_SY);
            ctx.scale(MAP_ZOOM, MAP_ZOOM);
            ctx.rotate(-smoothHeading);
            ctx.translate(-car.x, -car.y);

            if (styleKey === 'waze' || styleKey === 'google' || styleKey === 'google_sat') {
                var cxTile = Math.floor(car.x / 256);
                var cyTile = Math.floor(car.y / 256);
                var isMapNight = (mapMedia && mapMedia.appearance) === 'night';
                var cache = ensureProviderTiles(styleKey, cxTile, cyTile);
                var nCache = isMapNight && providerNightTiles[styleKey] ? providerNightTiles[styleKey] : null;
                var drawn = 0;
                for (var dx = -4; dx <= 4; dx++) {
                    for (var dy = -3; dy <= 3; dy++) {
                        var tx = cxTile + dx, ty = cyTile + dy;
                        var key = tx + '_' + ty;
                        var im = cache[key];
                        if (im && im.complete && im.naturalWidth > 0) {
                            var srcTile = (nCache && nCache[key]) ? nCache[key] : im;
                            ctx.drawImage(srcTile, tx * 256, ty * 256, 257, 257);
                            drawn++;
                        }
                    }
                }
                if (drawn === 0) {
                    var fb = getChisinauMap(bgImages);
                    if (fb && fb.complete && fb.naturalWidth > 0) ctx.drawImage(fb, BMW_MAP_TX0 * 256, BMW_MAP_TY0 * 256, 7 * 256, 4 * 256);
                }
            } else {
                var mapImg = getChisinauMap(bgImages);
                if (mapImg && mapImg.complete && mapImg.naturalWidth > 0) {
                    ctx.drawImage(mapImg, BMW_MAP_TX0 * 256, BMW_MAP_TY0 * 256, 7 * 256, 4 * 256);
                }
            }

            // Draw the REAL GPS road route in exact world Mercator pixels (hugs Bd. Stefan cel Mare -> Str. Puskin -> Str. Columna!)
            drawRealRoutePolyline(ctx, styleKey);
            ctx.restore();

            // Subtle contrast scrim so KOMBI overlays stay crisp
            if (styleKey === 'waze' || styleKey === 'google') {
                ctx.fillStyle = 'rgba(6, 12, 24, 0.08)';
                ctx.fillRect(0, 0, 1920, 720);
            } else if (styleKey === 'google_sat') {
                ctx.fillStyle = 'rgba(6, 12, 24, 0.16)';
                ctx.fillRect(0, 0, 1920, 720);
            }

            // Draw authentic per-map navigation puck/arrow centered at car position pointing straight ahead!
            drawRealNavigationPuck(ctx, styleKey, CAR_SX, CAR_SY);
        }

        if (showMask !== false && feather > 0) {
            ctx.save();
            ctx.strokeStyle = 'rgba(3, 6, 12, 0.36)';
            for (var fw = feather * 1.5; fw >= 6; fw -= 8) {
                ctx.lineWidth = fw;
                ctx.stroke(poly);
            }
            ctx.restore();
        }
        ctx.restore();

        if (cal && cal.show) {
            ctx.save();
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([12, 8]);
            ctx.stroke(poly);
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(5, 10, 20, 0.82)';
            ctx.fillRect(680, 560, 560, 34);
            ctx.fillStyle = '#38BDF8';
            ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('CALIBRATOR: inset=' + (cal.insetX || 0) + '  top=' + (cal.topY || 0) + '  bot=' + (cal.botY || 0) + '  feather=' + feather + 'px', 960, 582);
            ctx.restore();
        }
    }

    /** BMW's green assistance icons: above the speed line (straight photo of the assisted view); in Sport below it, with ASSIST PLUS. */
    function drawAssistIcons(ctx, s, t, sport) {
        var green = '#7be02c', y = sport ? 484 : 303, x = sport ? 0 : 6;
        ctx.save(); ctx.translate(x, 0); ctx.strokeStyle = green; ctx.fillStyle = green; ctx.lineWidth = 4; ctx.lineJoin = ctx.lineCap = 'round';
        if (s.accActive) { // the car ahead, its distance bars and the gauge
            ctx.beginPath(); ctx.moveTo(376, y - 10); ctx.lineTo(382, y - 22); ctx.lineTo(406, y - 22); ctx.lineTo(412, y - 10); ctx.closePath(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(372, y - 10); ctx.lineTo(416, y - 10); ctx.lineTo(416, y - 2); ctx.lineTo(402, y + 4); ctx.lineTo(372, y + 4); ctx.closePath(); ctx.fill();
            ctx.fillRect(372, y + 9, 26, 5); ctx.fillRect(372, y + 18, 22, 5);
            ctx.beginPath(); ctx.arc(426, y + 24, 20, Math.PI * 1.02, Math.PI * 1.9); ctx.stroke(); ctx.beginPath(); ctx.moveTo(429, y + 22); ctx.lineTo(422, y + 10); ctx.stroke();
        }
        if (s.lkaActive) { // steering wheel
            ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(515, y, 30, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(488, y - 6); ctx.lineTo(542, y - 6); ctx.lineTo(539, y + 5); ctx.lineTo(527, y + 9); ctx.lineTo(522, y + 27); ctx.lineTo(508, y + 27); ctx.lineTo(503, y + 9); ctx.lineTo(491, y + 5); ctx.closePath(); ctx.fill();
            if (sport && s.accActive) { t('ASSIST', 621, y - 2, 21, green, 'center', 0.8); t('PLUS', 621, y + 18, 21, green, 'center', 0.8); }
        }
        ctx.restore();
        if (s.lkaActive) { // the lane icon outside the scale
            ctx.save(); ctx.strokeStyle = green; ctx.fillStyle = green; ctx.lineWidth = 4;
            ctx.beginPath(); ctx.moveTo(129, 160); ctx.lineTo(129, 217); ctx.stroke(); ctx.setLineDash([11, 6]); ctx.beginPath(); ctx.moveTo(87, 160); ctx.lineTo(87, 217); ctx.stroke();
            ctx.translate(112, 191); ctx.rotate(0.42); ctx.beginPath(); ctx.roundRect(-9, -20, 18, 40, 6); ctx.fill(); ctx.fillStyle = '#05070b'; ctx.fillRect(-6, -9, 12, 6); ctx.fillRect(-6, 9, 12, 4);
            ctx.restore();
        }
    }

    /** BMW's Assisted Driving View, drawn after the photo; on the car BMW's own shows through the window. */
    function drawAssistedView(ctx, s, t) {
        var on = s.accActive || s.lkaActive, g = '#74d62e', bg = '#05070b';
        var poly = function (p) { ctx.beginPath(); p.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); };
        var fade = function (x0, y0, x1, y1, stops) { var f = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(function (q) { f.addColorStop(q[0], q[1]); }); return f; };
        var clear = 'rgba(5,7,11,0)';
        ctx.save(); ctx.fillStyle = bg; ctx.fillRect(702, 284, 514, 373);
        ctx.save(); ctx.beginPath(); ctx.rect(702, 284, 514, 373); ctx.clip();
        // three lanes; they fade out to the sides, at the horizon and at the bottom
        ctx.fillStyle = fade(0, 270, 0, 600, [[0, '#15171c'], [0.45, '#2b2e36'], [0.8, '#2a2d34'], [1, bg]]);
        poly([[925, 270], [1018, 270], [1300, 600], [632, 600]]); ctx.fill();
        ctx.fillStyle = fade(0, 270, 0, 600, [[0, 'rgba(150,156,170,.10)'], [0.7, 'rgba(150,156,170,.20)'], [1, clear]]);
        poly([[952, 270], [994, 270], [1098, 600], [836, 600]]); ctx.fill();
        // green field up to the car ahead
        if (on) { ctx.fillStyle = fade(0, 385, 0, 520, [[0, 'rgba(116,214,46,0)'], [0.35, 'rgba(116,214,46,.38)'], [1, 'rgba(116,214,46,.82)']]); poly([[914, 385], [1030, 385], [1073, 519], [866, 519]]); ctx.fill(); }
        // lane lines, thin far away and wide close by
        var line = function (x0, x1, k) { poly([[x0 - 1, 282], [x0 + 1, 282], [x1 + 4 * k, 598], [x1 - 3 * k, 598]]); ctx.fill(); };
        ctx.fillStyle = s.lkaActive ? fade(0, 282, 0, 600, [[0, 'rgba(116,214,46,.15)'], [0.25, g], [0.85, g], [1, 'rgba(116,214,46,.2)']]) : fade(0, 282, 0, 600, [[0, 'rgba(190,194,204,.1)'], [0.4, '#a5a9b3'], [0.85, '#a5a9b3'], [1, 'rgba(190,194,204,.1)']]);
        ctx.save(); if (s.lkaActive) { ctx.shadowColor = 'rgba(116,214,46,.55)'; ctx.shadowBlur = 8; } line(951, 838, 1); line(995, 1096, 1); ctx.restore();
        ctx.fillStyle = fade(702, 0, 1216, 0, [[0, bg], [0.2, clear], [0.8, clear], [1, bg]]); ctx.fillRect(702, 256, 514, 401);
        ctx.fillStyle = fade(780, 0, 1160, 0, [[0, 'rgba(90,125,165,0)'], [0.5, 'rgba(120,160,205,.55)'], [1, 'rgba(90,125,165,0)']]); ctx.fillRect(780, 268, 380, 2);
        // a saloon from behind
        var car = function (x, y, k, body, dark, roof) {
            ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
            var sh = ctx.createRadialGradient(0, 0, 10, 0, 0, 80); sh.addColorStop(0, 'rgba(0,0,0,.75)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.save(); ctx.translate(0, 4); ctx.scale(1, 0.22); ctx.fillStyle = sh; ctx.fillRect(-80, -80, 160, 160); ctx.restore();
            ctx.fillStyle = '#08090b'; ctx.beginPath(); ctx.roundRect(-55, -16, 19, 21, 4); ctx.roundRect(36, -16, 19, 21, 4); ctx.fill();
            ctx.fillStyle = dark; ctx.beginPath(); ctx.roundRect(-63, -77, 14, 9, 4); ctx.roundRect(49, -77, 14, 9, 4); ctx.fill();
            ctx.fillStyle = fade(0, -98, 0, -58, [[0, roof], [1, body]]); ctx.beginPath(); ctx.moveTo(-50, -58); ctx.bezierCurveTo(-44, -78, -38, -94, -29, -96); ctx.quadraticCurveTo(0, -101, 29, -96); ctx.bezierCurveTo(38, -94, 44, -78, 50, -58); ctx.closePath(); ctx.fill();
            ctx.fillStyle = fade(0, -92, 0, -56, [[0, '#0c0e12'], [1, '#2b3038']]); ctx.beginPath(); ctx.moveTo(-41, -57); ctx.quadraticCurveTo(-34, -84, -27, -90); ctx.quadraticCurveTo(0, -94, 27, -90); ctx.quadraticCurveTo(34, -84, 41, -57); ctx.closePath(); ctx.fill();
            ctx.fillStyle = fade(0, -60, 0, 0, [[0, roof], [0.18, body], [0.6, dark], [1, '#0e1013']]); ctx.beginPath(); ctx.moveTo(-50, -58); ctx.quadraticCurveTo(0, -63, 50, -58); ctx.quadraticCurveTo(60, -50, 60, -36); ctx.lineTo(58, -10); ctx.quadraticCurveTo(56, -3, 46, -3); ctx.lineTo(-46, -3); ctx.quadraticCurveTo(-56, -3, -58, -10); ctx.lineTo(-60, -36); ctx.quadraticCurveTo(-60, -50, -50, -58); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#4a1216'; poly([[-58, -45], [-29, -42], [-31, -34], [-59, -34]]); ctx.fill(); poly([[58, -45], [29, -42], [31, -34], [59, -34]]); ctx.fill();
            ctx.fillStyle = '#c9303a'; ctx.fillRect(-57, -38, 25, 2.5); ctx.fillRect(32, -38, 25, 2.5);
            ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.roundRect(-20, -31, 40, 10, 2); ctx.fill(); ctx.fillStyle = '#0a0b0e'; ctx.fillRect(-46, -12, 92, 6);
            ctx.fillStyle = '#7d828c'; ctx.beginPath(); ctx.roundRect(-43, -11, 16, 5, 2); ctx.roundRect(27, -11, 16, 5, 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(-46, -59.5, 92, 1.5); ctx.restore();
        };
        if (s.accActive) {
            car(971, 409, 0.40, '#7b808a', '#474b53', '#a4a9b3');
            ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.beginPath();
            ctx.moveTo(942, 401); ctx.lineTo(940, 415); ctx.lineTo(955, 415); ctx.moveTo(987, 415); ctx.lineTo(1002, 415); ctx.lineTo(1000, 401); ctx.stroke();
        }
        car(968, 560, 1, '#5d626c', '#2c2f36', '#8a8f9a');
        ctx.restore();
        if (on) { // the message box: which help is on (cruise alone, or cruise with steering)
            ctx.strokeStyle = fade(702, 0, 1216, 0, [[0, 'rgba(215,218,226,0)'], [0.12, '#d7dae2'], [0.88, '#d7dae2'], [1, 'rgba(215,218,226,0)']]); ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(710, 624); ctx.quadraticCurveTo(724, 612, 748, 612); ctx.lineTo(1184, 612); ctx.quadraticCurveTo(1208, 612, 1222, 624); ctx.stroke();
            t('Assisted Driving', 958, 642, 32, '#f1f3f7', 'center', 0.82);
            var ic = function (x, c, wheel) {
                ctx.strokeStyle = ctx.fillStyle = c; ctx.lineWidth = 3; ctx.lineJoin = 'round';
                ctx.beginPath(); ctx.moveTo(x + 3, 678); ctx.lineTo(x + 7, 669); ctx.lineTo(x + 23, 669); ctx.lineTo(x + 27, 678); ctx.stroke(); ctx.beginPath(); ctx.roundRect(x, 677, 30, 9, 3); ctx.fill(); ctx.fillRect(x + 2, 686, 6, 5);
                ctx.beginPath(); ctx.arc(x + 34, 697, 13, Math.PI * 1.05, Math.PI * 1.95); ctx.moveTo(x + 35, 696); ctx.lineTo(x + 30, 688); ctx.stroke();
                if (wheel) { ctx.beginPath(); ctx.arc(x + 52, 682, 11, 0, Math.PI * 2); ctx.moveTo(x + 42, 680); ctx.lineTo(x + 62, 680); ctx.moveTo(x + 52, 681); ctx.lineTo(x + 52, 692); ctx.stroke(); }
            };
            ic(890, s.lkaActive ? '#e6e8ed' : g, false); ic(988, s.lkaActive ? g : '#6c7079', true);
            ctx.fillStyle = '#4a4d55'; ctx.fillRect(964, 668, 2, 30);
            ctx.fillStyle = '#f1f3f7'; if (s.lkaActive) ctx.fillRect(980, 706, 78, 5); else ctx.fillRect(884, 706, 58, 5);
        }
        ctx.restore();
    }

    /** What the genuine cluster shows inside the app's windows (places from the car photos): strip, AUTO H, parking brake, speed limit. */
    function drawGenuineUnderReplica(ctx, s, modeCfg, bmwView) {
        var now = new Date(), two = function (n) { return String(n).padStart(2, '0'); };
        var t = function (str, x, y, size, col, align, narrow) {
            ctx.save(); ctx.translate(x, y); ctx.scale(narrow || 0.86, 1);
            ctx.font = '700 ' + size + 'px Arial, "Liberation Sans", sans-serif'; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
            ctx.fillStyle = col; ctx.fillText(str, 0, 0); ctx.restore();
        };
        var sport = /^SPORT/.test(s.driveMode || '');
        ctx.save();
        ctx.fillStyle = '#05070b';
        [[0, 657, 1920, 63], [410, 580, 806, 77], sport ? [365, 452, 300, 62] : [366, 262, 204, 78], [1768, 0, 152, 213], [1826, 213, 94, 60], [1856, 273, 64, 150], [0, 0, 198, 165], [0, 165, 138, 58]]
            .forEach(function (r) { ctx.fillRect(r[0], r[1], r[2], r[3]); });
        ctx.fillStyle = '#ffffff';
        if (!sport) ctx.fillRect(410, 646, 280, 8);
        t('km/h', 414, 617, 24, '#c8cbd2', 'left', 0.78);
        drawAssistIcons(ctx, s, t, sport);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.lineJoin = 'round'; // the ends of BMW's line in the message window
        ctx.beginPath();
        if (sport) { ctx.moveTo(404, 650); ctx.lineTo(435, 637); ctx.lineTo(745, 637); ctx.moveTo(1216, 637); ctx.lineTo(1173, 637); }
        else { ctx.moveTo(690, 650); ctx.lineTo(712, 647); ctx.lineTo(724, 638); ctx.lineTo(742, 617); ctx.moveTo(1216, 650); ctx.lineTo(1184, 647); ctx.lineTo(1172, 638); ctx.lineTo(1150, 617); }
        ctx.stroke();
        t(String(Math.round(s.range || 0)), 180, 702, 38, '#f1f3f7'); t('km', 262, 702, 26, '#c8cbd2');
        t(two(now.getHours()) + ':' + two(now.getMinutes()), 398, 702, 38, '#f1f3f7', 'center');
        var cyan = '#8fdcf2';
        var name = { ELECTRIC: ['ELECTRIC', 'INDIVIDUAL'], SPORT: ['SPORT', 'INDIVIDUAL'], BATTERY: ['BATTERY', 'CONTROL'] }[s.driveMode] || [s.driveMode || modeCfg.label], nameCol = s.driveMode === 'ELECTRIC' ? cyan : (sport ? '#ffffff' : '#9a9da4');
        name.forEach(function (w, i) { t(w, 1220, name.length > 1 ? 677 + i * 25 : 691, 24, nameCol, 'left', 0.86); });
        t(String(s.gear || 'P'), 1402, 698, 38, '#f1f3f7', 'center');
        var out = Number(s.outsideC || 0);
        t((out >= 0 ? '+' : '') + out.toFixed(1) + ' \u00b0C', 1662, 698, 34, '#f1f3f7', 'right');
        t(String(Math.round(s.rangeEl || 0)), 1732, 698, 36, cyan); t('km', 1784, 698, 26, cyan);
        if (Number(s.speed || 0) < 0.5) t('AUTO H', 1826, 200, 29, '#5fd43a', 'center', 0.8);
        if (s.gear === 'P') {
            ctx.strokeStyle = '#ff2a2a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(1873, 236, 18, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(1873, 236, 27, -0.8, 0.8); ctx.stroke(); ctx.beginPath(); ctx.arc(1873, 236, 27, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke();
            t('P', 1873, 245, 25, '#ff2a2a', 'center');
        }
        if (bmwView) drawAssistedView(ctx, s, t);
        ctx.restore();
        drawSpeedLimitSign(ctx, 540, 618, 34, s.speedLimit || 50);
    }

    function renderKombi(ctx, s, tokens, bcMode, bgImages, mapPreview, arPhoto, clusterOpts) {
        if (mapPreview && mapPreview.hosted) return renderHosted(ctx, s, tokens, bcMode, bgImages, mapPreview);
        var W = 1920, H = 720;
        var K = (tokens && tokens.OEM_KOMBI) || {};
        var modes = K.modes || {};
        var modeCfg = modes[s.driveMode] || modes.ELECTRIC || {
            id: 'ELECTRIC', label: 'ELECTRIC', accent: '#00D2FF',
            glow: 'rgba(0, 210, 255, 0.45)', rightMode: 'edrive',
            outerRight: 'soc', showEDriveBadge: true
        };

        ctx.fillStyle = K.bg || '#03060C';
        ctx.fillRect(0, 0, W, H);

        var bgImg = bgImages && (modeCfg.rightMode === 'edrive' ? bgImages.electric : bgImages.sport);
        var hasPhotoBg = !!(bgImg && bgImg.complete && bgImg.naturalWidth > 0);
        if (mapPreview && mapPreview.replacePanel) {
            ctx.drawImage(mapPreview.image, 0, 0);
            return;
        }
        var cluActive = !!(clusterOpts && clusterOpts.active);
        var cluCustomM = cluActive && clusterOpts.dialStyle === 'custom_m';
        var cluOemPoly = cluActive && !cluCustomM;

        if (cluCustomM) {
            if (clusterOpts.mapHost !== false) {
                drawFullscreenLiveMap(ctx, s, false, { full: true }, false, bgImages, clusterOpts.mapMedia); // the app's plate gives the shape
            }
            drawGenuineUnderReplica(ctx, s, modeCfg, clusterOpts.centerView === 'bmw');
            return;
        }

        if (hasPhotoBg) {
            ctx.drawImage(bgImg, 0, 0, W, H);
            if (cluOemPoly && clusterOpts.mapHost !== false) {
                drawFullscreenLiveMap(ctx, s, modeCfg.rightMode === 'edrive', clusterOpts.calibrator, clusterOpts.showMask, bgImages, clusterOpts.mapMedia);
            } else if (mapPreview) {
                drawFullscreenLiveMap(ctx, s, modeCfg.rightMode === 'edrive', clusterOpts && clusterOpts.calibrator, true, bgImages, clusterOpts && clusterOpts.mapMedia);
            }
        } else {
            // Top-center OEM driver-attention camera bezel
            ctx.save();
            ctx.fillStyle = '#090D16';
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(830, 18);
            ctx.lineTo(1090, 18);
            ctx.lineTo(1070, 62);
            ctx.lineTo(850, 62);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#03060C';
            ctx.fillRect(885, 29, 150, 22);
            ctx.restore();

            if (modeCfg.showEDriveBadge) {
                ctx.save();
                ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
                ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
                ctx.lineWidth = 1.5;
                ctx.fillRect(902, 74, 116, 30);
                ctx.strokeRect(902, 74, 116, 30);
                ctx.fillStyle = '#F8FAFC';
                ctx.font = 'italic 800 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('eDrive', 960, 89);
                ctx.restore();
            }

            if (mapPreview) {
                ctx.drawImage(mapPreview.image, 0, 0, W, H);

            } else {
                drawCenterMap(ctx, s, modeCfg);
            }
            drawAngularBrackets(ctx, modeCfg, s);
        }

        // Live OEM orange/red position chevron + scale numbers/needles on photo bg
        if ((hasPhotoBg || mapPreview) && !(cluOemPoly && clusterOpts.mapHost !== false)) {
            ctx.save();
            ctx.translate(960, 468);
            ctx.fillStyle = '#EF4444';
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -20);
            ctx.lineTo(15, 14);
            ctx.lineTo(0, 6);
            ctx.lineTo(-15, 14);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();

        }
        if (hasPhotoBg) {
            // Left speedometer numbers + white needle aligned to photo rails
            ctx.save();
            var pSpeedTicks = [
                [318, 494, '0'], [260, 424, '20'], [240, 354, '40'], [254, 282, '60'],
                [306, 212, '100'], [392, 166, '140'], [492, 148, '200'], [602, 134, '260']
            ];
            ctx.fillStyle = '#E2E8F0';
            ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (var pi = 0; pi < pSpeedTicks.length; pi++) {
                ctx.fillText(pSpeedTicks[pi][2], pSpeedTicks[pi][0], pSpeedTicks[pi][1]);
            }
            var spdVal = Math.max(0, Math.min(260, s.speed || 0));
            var snFrac = Math.min(1, spdVal / 260);
            var snx = 305 - snFrac * 70;
            var sny = 492 - snFrac * 315;
            ctx.strokeStyle = '#FFFFFF';
            ctx.shadowColor = 'rgba(255,255,255,0.75)';
            ctx.shadowBlur = 10;
            ctx.lineWidth = 4.5;
            ctx.beginPath();
            ctx.moveTo(snx - 24, sny + 14);
            ctx.lineTo(snx + 12, sny - 8);
            ctx.stroke();
            ctx.restore();

            // Right gauge numbers + needle aligned to photo rails
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (modeCfg.rightMode === 'edrive') {
                var peTicks = [
                    [1318, 134, 'eBOOST'], [1428, 148, '100'], [1528, 166, '80'],
                    [1614, 212, '60'], [1666, 282, '40'], [1680, 354, '20'],
                    [1660, 424, '0'], [1632, 466, 'READY'], [1586, 512, 'CHARGE']
                ];
                for (var pj = 0; pj < peTicks.length; pj++) {
                    var plbl = peTicks[pj][2];
                    ctx.fillStyle = (plbl === 'eBOOST' || plbl === 'CHARGE') ? modeCfg.accent : '#E2E8F0';
                    ctx.font = (plbl === 'eBOOST' || plbl === 'READY' || plbl === 'CHARGE')
                        ? '700 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
                        : '600 21px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                    ctx.fillText(plbl, peTicks[pj][0], peTicks[pj][1]);
                }
                ctx.fillStyle = '#94A3B8';
                ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText('Power %', 1545, 534);
                var pFrac = Math.max(-0.2, Math.min(1, (s.powerPct || 18) / 100));
                var pnx = 1666 + (1 - Math.abs(pFrac)) * 14;
                var pny = 424 - pFrac * 240;
                ctx.strokeStyle = '#FFFFFF';
                ctx.shadowColor = 'rgba(0,210,255,0.7)';
                ctx.shadowBlur = 10;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(pnx - 14, pny - 4);
                ctx.lineTo(pnx + 22, pny + 8);
                ctx.stroke();
            } else {
                var prTicks = [
                    [1602, 494, '0'], [1660, 424, '1'], [1680, 354, '2'], [1666, 282, '3'],
                    [1614, 212, '4'], [1528, 166, '5'], [1428, 148, '6'], [1318, 134, '7']
                ];
                for (var pk = 0; pk < prTicks.length; pk++) {
                    ctx.fillStyle = pk >= 6 ? '#EF4444' : '#E2E8F0';
                    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                    ctx.fillText(prTicks[pk][2], prTicks[pk][0], prTicks[pk][1]);
                }
                ctx.fillStyle = '#94A3B8';
                ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText('x1000 1/min', 1545, 534);
                var rFrac = Math.max(0, Math.min(1, (s.rpm || 0) / 7000));
                var rnx = 1602 + Math.sin(rFrac * Math.PI) * 78;
                var rny = 494 - rFrac * 340;
                ctx.strokeStyle = '#FFFFFF';
                ctx.shadowColor = 'rgba(239,68,68,0.75)';
                ctx.shadowBlur = 10;
                ctx.lineWidth = 4.5;
                ctx.beginPath();
                ctx.moveTo(rnx - 16, rny - 4);
                ctx.lineTo(rnx + 20, rny + 8);
                ctx.stroke();
            }
            ctx.restore();
        }

        if (arPhoto) ctx.drawImage(arPhoto, 600, 104);
        // Left digital speed box (clipped — skip when KombiCluster draws its own digital speed)
        if (!(cluOemPoly && clusterOpts.showSpeed)) {
        ctx.save();
        ctx.beginPath();
        if (mapPreview) {
            ctx.translate(80, 0);
            ctx.shadowColor = '#020918';
            ctx.shadowBlur = 8;
        }
        ctx.rect(285, 255, 275, 165);
        ctx.clip();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(320, 282);
        ctx.lineTo(525, 282);
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = '800 94px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(String(Math.round(s.speed || 0)), 470, 384);
        ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('km/h', 478, 350);
        ctx.restore();

        }
        // Speed Limit sign bottom-left of center
        drawSpeedLimitSign(ctx, 560, 560, 28, s.speedLimit || 50);

        // Right inner widget (skip when KombiCluster draws its own BC / Vitals / Media overlay)
        if (!(cluOemPoly && clusterOpts.showConsumption)) {
            drawRightWidget(ctx, s, bcMode || 'factory', !!mapPreview || cluOemPoly);
        }

        // Outer Left & Right Mini-Arcs (skip duplicate circle when photo bg already has OEM bezels)
        var fuelPct = Math.max(0, Math.min(1, (s.fuel || 22) / 69));
        if (!hasPhotoBg) {
            drawMiniArc(ctx, 116, 515, 72, 245, 115, fuelPct, modeCfg.accent, '1', '1/2', '0', null);
            if (modeCfg.outerRight === 'soc') {
                var socPct = Math.max(0, Math.min(1, (s.soc || 0) / 100));
                drawMiniArc(ctx, 1804, 515, 72, 295, 65, socPct, '#00D2FF', '100', '50', '0', '%');
            } else {
                var coolPct = Math.max(0, Math.min(1, ((s.coolantC || 88) - 50) / 100));
                drawMiniArc(ctx, 1804, 515, 72, 295, 65, coolPct, modeCfg.accent, '150', '100', '50', '°C');
            }
        } else {
            // Crisp OEM needle ticks + scale labels inside the photorealistic mini-arc bezels
            ctx.save();
            ctx.fillStyle = '#CBD5E1';
            ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('1', 184, 384);
            ctx.fillText('1/2', 112, 460);
            ctx.fillText('0', 184, 540);
            if (modeCfg.outerRight === 'soc') {
                ctx.fillText('100', 1736, 384);
                ctx.fillText('50', 1808, 460);
                ctx.fillText('0 %', 1736, 540);
            } else {
                ctx.fillText('150', 1736, 384);
                ctx.fillText('100', 1808, 460);
                ctx.fillText('50 °C', 1736, 540);
            }
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 3.5;
            var fAng = ((215 - fuelPct * 75) * Math.PI) / 180;
            ctx.beginPath();
            ctx.moveTo(185 + Math.cos(fAng) * 76, 488 + Math.sin(fAng) * 76);
            ctx.lineTo(185 + Math.cos(fAng) * 98, 488 + Math.sin(fAng) * 98);
            ctx.stroke();

            var rPct = modeCfg.outerRight === 'soc'
                ? Math.max(0, Math.min(1, (s.soc || 0) / 100))
                : Math.max(0, Math.min(1, ((s.coolantC || 88) - 50) / 100));
            var rAng = ((-35 + rPct * 75) * Math.PI) / 180;
            ctx.beginPath();
            ctx.moveTo(1735 + Math.cos(rAng) * 76, 488 - Math.sin(rAng) * 76);
            ctx.lineTo(1735 + Math.cos(rAng) * 98, 488 - Math.sin(rAng) * 98);
            ctx.stroke();
            ctx.restore();
        }

        // Single-line OEM Bottom Bar (y = 668)
        var nowD = new Date();
        var hhmm = String(nowD.getHours()).padStart(2, '0') + ':' + String(nowD.getMinutes()).padStart(2, '0');
        ctx.save();
        ctx.fillStyle = '#CBD5E1';
        ctx.strokeStyle = '#CBD5E1';
        ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textBaseline = 'middle';

        // Left: Fuel pump + arrow icon + Range + Live Clock
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(192, 668);
        ctx.lineTo(206, 668);
        ctx.lineTo(201, 663);
        ctx.moveTo(206, 668);
        ctx.lineTo(201, 673);
        ctx.stroke();
        ctx.strokeRect(212, 659, 12, 17);
        ctx.fillRect(214, 661, 8, 6);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#E2E8F0';
        ctx.fillText(String(Math.round(s.range || 224)) + ' km   ' + hhmm, 234, 668);

        // Center: Total Odometer (permanent, exact OEM BMW format)
        ctx.beginPath();
        ctx.rect(640, 646, 640, 44);
        ctx.clip();
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.fillText('Total ' + String(Math.round(s.odo || 76504)) + ' km', 960, 668);
        ctx.restore();

        // Right: Mode + Gear + Outside Temp + EV Battery Icon + SoC % · EV Range
        ctx.save();
        ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'right';
        ctx.fillStyle = modeCfg.accent;
        ctx.fillText(modeCfg.label, 1345, 668);

        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(String(s.gear || 'D'), 1392, 668);

        ctx.fillStyle = '#CBD5E1';
        var tempStr = (s.outsideC >= 0 ? '+' : '') + Number(s.outsideC || 4).toFixed(1) + ' °C';
        ctx.fillText(tempStr, 1525, 668);

        // EV Battery / Plug icon
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.strokeRect(1548, 660, 22, 15);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(1570, 664, 3, 7);
        var socW = Math.max(2, Math.round((Math.min(100, Math.max(0, s.soc || 0)) / 100) * 18));
        ctx.fillRect(1550, 662, socW, 11);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#E2E8F0';
        ctx.fillText(String(Math.round(s.soc || 0)) + '% · ' + String(Math.round(s.rangeEl || 0)) + ' km', 1582, 668);
        ctx.restore();
    }

    return {
        bcPages: bcPages,
        panelWindows: panelWindows,
        createMapPreview: createMapPreview,
        renderKombi: renderKombi,
        setActiveRoute: setActiveRoute,
        resetRoute: resetRoute,
        getNavStatus: getNavStatus
    };
}));
