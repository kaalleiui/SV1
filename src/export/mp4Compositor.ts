import { Any2DContext } from '../three/canvasFactory';
import { SubtitlePreferences } from '../story/directorStore';
import { ActiveSubtitleCue, SubtitleToken } from '../story/subtitleUtils';

export function drawCompositeOverlays(
  ctx: Any2DContext,
  width: number,
  height: number,
  t: number,
  flashOpacity: number,
  activeCue: ActiveSubtitleCue | null,
  showSubtitles: boolean,
  subStyle: SubtitlePreferences,
): void {
  const scrimH = height * 0.22;
  const grad = ctx.createLinearGradient(0, height - scrimH, 0, height);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height - scrimH, width, scrimH);

  if (flashOpacity > 0.01) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, flashOpacity);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (showSubtitles && activeCue && activeCue.tokens.length > 0) {
    const elapsed = Math.max(0, t - activeCue.start);
    let popScale = 1;
    let offsetY = 0;
    let alpha = 1;
    if (subStyle.popAnimation) {
      if (elapsed < 0.066) {
        const p = elapsed / 0.066;
        popScale = 0.86 + (1.06 - 0.86) * p;
        offsetY = (4 - 5 * p) * (height / 680);
        alpha = 0.75 + 0.25 * p;
      } else if (elapsed < 0.11) {
        const p = (elapsed - 0.066) / 0.044;
        popScale = 1.06 + (1.0 - 1.06) * p;
        offsetY = (-1 + 1 * p) * (height / 680);
      }
    }

    const modeFactor =
      subStyle.displayMode === 'sentence'
        ? 0.036
        : subStyle.displayMode === 'phrase_4'
          ? 0.041
          : subStyle.displayMode === 'phrase_2'
            ? 0.045
            : activeCue.hasEmphasis
              ? 0.056
              : 0.049;
    const fontPx = Math.round(height * modeFactor * subStyle.fontScale);
    const lineHeight = fontPx * 1.15;
    const strokePx = Math.round((subStyle.outlineWidth / 7) * fontPx * 0.24);

    ctx.save();
    ctx.font = `800 ${fontPx}px "Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif`;

    // Wrap tokens cleanly within 86% of canvas width
    const maxLineW = width * 0.86;
    const spaceW = ctx.measureText(' ').width * 1.1;
    const lines: { tokens: SubtitleToken[]; width: number }[] = [];
    let curTokens: SubtitleToken[] = [];
    let curW = 0;

    for (const tk of activeCue.tokens) {
      const tw = ctx.measureText(tk.text).width;
      const added = curTokens.length === 0 ? tw : spaceW + tw;
      if (curTokens.length > 0 && curW + added > maxLineW) {
        lines.push({ tokens: curTokens, width: curW });
        curTokens = [tk];
        curW = tw;
      } else {
        curTokens.push(tk);
        curW += added;
      }
    }
    if (curTokens.length > 0) {
      lines.push({ tokens: curTokens, width: curW });
    }

    const blockW = Math.max(...lines.map((l) => l.width), 0);
    const blockH = lines.length * lineHeight;
    const centerX = width * 0.5;
    const bottomAnchorY = height * (1 - subStyle.bottomPct / 100);
    const centerY = bottomAnchorY - blockH * 0.45 + offsetY;

    ctx.globalAlpha = alpha;
    ctx.translate(centerX, centerY);
    ctx.scale(popScale, popScale);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    if (subStyle.backdropOpacity > 0.01) {
      const padX = fontPx * 0.42;
      const padY = fontPx * 0.24;
      const rx = -blockW * 0.5 - padX;
      const ry = -blockH * 0.5 - padY;
      const rw = blockW + padX * 2;
      const rh = blockH + padY * 2;
      const rad = Math.min(height * 0.016, rh * 0.35);
      ctx.fillStyle = `rgba(9, 9, 11, ${subStyle.backdropOpacity})`;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, rad);
      ctx.fill();
    }

    lines.forEach((line, lIdx) => {
      const y = -blockH * 0.5 + (lIdx + 0.5) * lineHeight;
      let cursorX = -line.width * 0.5;
      line.tokens.forEach((tk, tIdx) => {
        if (tIdx > 0) cursorX += spaceW;
        const tw = ctx.measureText(tk.text).width;

        if (strokePx > 0) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
          ctx.shadowBlur = Math.round(height * 0.014);
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = Math.round(height * 0.006);
          ctx.strokeStyle = subStyle.outlineColor;
          ctx.lineWidth = strokePx;
          ctx.strokeText(tk.text, cursorX, y);
        }

        ctx.shadowBlur = strokePx > 0 ? 0 : Math.round(height * 0.01);
        ctx.shadowOffsetY = Math.round(height * 0.004);
        ctx.shadowColor = strokePx > 0 ? subStyle.outlineColor : 'rgba(0,0,0,0.75)';
        ctx.fillStyle = tk.emphasis ? subStyle.emphasisColor : subStyle.textColor;
        ctx.fillText(tk.text, cursorX, y);

        cursorX += tw;
      });
    });

    ctx.restore();
  }
}
