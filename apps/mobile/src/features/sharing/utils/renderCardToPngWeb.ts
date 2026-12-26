import type { HighlightFormat } from '@vacationist/types';
import { dayjs } from '@vacationist/utils';
import type { CardSection, HighlightRenderData } from './highlightSelection';
import type { VoteCardRenderData } from './voteCardData';

export interface WebCardPalette {
  background: string;
  surface: string;
  primary: string;
  primaryMuted: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  success: string;
  warning: string;
  danger: string;
}

export interface WebCardLabels {
  flexibleDates: string;
  accommodation: string;
  days: string;
  members: string;
  shoppingItems: string;
  poweredBy: string;
  sections: Record<CardSection, string>;
  votesHeader: string;
  openVotesCount: (count: number) => string;
  votedProgress: (count: number, total: number) => string;
  blindVote: string;
  moreVotes: (count: number) => string;
  stayLabel: string;
  activityLabel: string;
  noOpenVotes: string;
  voteLabels: Record<'must_do' | 'like' | 'open' | 'skip' | 'group_blocker', string>;
}

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}...`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

function drawBase(
  width: number,
  height: number,
  palette: WebCardPalette,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.scale(scale, scale);

  // Card background
  roundRect(ctx, 0, 0, width, height, 18);
  ctx.fillStyle = palette.background;
  ctx.fill();

  // Top accent bar
  ctx.save();
  roundRect(ctx, 0, 0, width, height, 18);
  ctx.clip();
  ctx.fillStyle = palette.primary;
  ctx.fillRect(0, 0, width, 6);
  ctx.restore();

  return { canvas, ctx };
}

function drawFooterBranding(
  ctx: CanvasRenderingContext2D,
  width: number,
  y: number,
  palette: WebCardPalette,
  poweredBy: string,
  joinBadgeText?: string | null,
) {
  const pad = 28;
  if (joinBadgeText) {
    ctx.font = `600 12px ${FONT}`;
    const textW = ctx.measureText(joinBadgeText).width;
    const pillW = Math.min(textW + 22, width - pad * 2 - 120);
    roundRect(ctx, pad, y - 14, pillW, 24, 12);
    ctx.fillStyle = palette.primaryMuted;
    ctx.fill();
    ctx.fillStyle = palette.primary;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, joinBadgeText, pillW - 18), pad + 11, y + 2);
  }

  ctx.font = `500 12px ${FONT}`;
  const brandW = ctx.measureText(poweredBy).width;
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'right';
  ctx.fillText(poweredBy, width - pad, y + 2);

  ctx.beginPath();
  ctx.arc(width - pad - brandW - 8, y - 2, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = palette.primary;
  ctx.fill();
  ctx.textAlign = 'left';
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode card PNG'));
    }, 'image/png');
  });
}

export function renderHighlightCardToBlob(
  data: HighlightRenderData,
  format: HighlightFormat,
  palette: WebCardPalette,
  labels: WebCardLabels,
  joinBadgeText?: string | null,
): Promise<Blob> {
  const width = 420;
  const height = format === 'square' ? 420 : Math.round(420 * (16 / 9));
  const pad = 28;
  const innerW = width - pad * 2;
  const { canvas, ctx } = drawBase(width, height, palette);

  // Header
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `800 ${format === 'square' ? 28 : 34}px ${FONT}`;
  ctx.fillText(truncateText(ctx, data.tripTitle, innerW), pad, 56);

  const dateLabel =
    data.startDate && data.endDate
      ? `${dayjs.utc(data.startDate).format('D MMM')} - ${dayjs.utc(data.endDate).format('D MMM YYYY')}`
      : labels.flexibleDates;
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `500 14px ${FONT}`;
  ctx.fillText(dateLabel, pad, 80);

  // Middle content
  let y = format === 'square' ? 120 : 145;
  if (data.accommodationName) {
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 11px ${FONT}`;
    ctx.fillText(labels.accommodation.toUpperCase(), pad, y);
    y += 20;
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText(truncateText(ctx, data.accommodationName, innerW), pad, y);
    y += format === 'square' ? 26 : 34;
  }

  for (const section of data.sections) {
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 11px ${FONT}`;
    ctx.fillText(labels.sections[section.key].toUpperCase(), pad, y);
    y += 18;
    ctx.font = `500 14px ${FONT}`;
    for (const item of section.items) {
      if (y > height - 110) break;
      ctx.beginPath();
      ctx.arc(pad + 4, y - 4, 3, 0, Math.PI * 2);
      ctx.fillStyle = palette.primary;
      ctx.fill();
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(truncateText(ctx, item, innerW - 18), pad + 14, y);
      y += format === 'square' ? 21 : 26;
    }
    y += format === 'square' ? 8 : 16;
  }

  // Footer stats + member badges
  let fy = height - 42;
  if (data.memberFirstNames && data.memberFirstNames.length > 0) {
    let bx = pad;
    fy -= 28;
    ctx.font = `600 12px ${FONT}`;
    for (const name of data.memberFirstNames) {
      const tw = ctx.measureText(name).width;
      const pw = tw + 18;
      if (bx + pw > width - pad) break;
      roundRect(ctx, bx, fy - 14, pw, 22, 11);
      ctx.fillStyle = palette.primaryMuted;
      ctx.fill();
      ctx.fillStyle = palette.primary;
      ctx.fillText(name, bx + 9, fy + 1);
      bx += pw + 6;
    }
  }

  if (data.stats) {
    let sx = pad;
    fy -= 28;
    const statsList: { num: string; lbl: string }[] = [];
    if (data.stats.durationDays !== null) {
      statsList.push({ num: String(data.stats.durationDays), lbl: labels.days });
    }
    statsList.push({ num: String(data.stats.memberCount), lbl: labels.members });
    if (data.stats.shoppingItemCount !== null) {
      statsList.push({ num: String(data.stats.shoppingItemCount), lbl: labels.shoppingItems });
    }
    for (const st of statsList) {
      ctx.font = `800 20px ${FONT}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(st.num, sx, fy);
      sx += ctx.measureText(st.num).width + 5;
      ctx.font = `500 13px ${FONT}`;
      ctx.fillStyle = palette.textSecondary;
      ctx.fillText(st.lbl, sx, fy);
      sx += ctx.measureText(st.lbl).width + 18;
    }
  }

  drawFooterBranding(ctx, width, height - 22, palette, labels.poweredBy, joinBadgeText);
  return canvasToBlob(canvas);
}

export function renderVoteCardToBlob(
  data: VoteCardRenderData,
  format: HighlightFormat,
  palette: WebCardPalette,
  labels: WebCardLabels,
): Promise<Blob> {
  const width = 420;
  const height = format === 'square' ? 420 : Math.round(420 * (16 / 9));
  const pad = 28;
  const innerW = width - pad * 2;
  const { canvas, ctx } = drawBase(width, height, palette);

  // Header
  ctx.fillStyle = palette.primary;
  ctx.font = `700 11px ${FONT}`;
  ctx.fillText(labels.votesHeader.toUpperCase(), pad, 34);

  ctx.fillStyle = palette.textPrimary;
  ctx.font = `800 ${format === 'square' ? 26 : 32}px ${FONT}`;
  ctx.fillText(truncateText(ctx, data.tripTitle, innerW), pad, 64);

  const dateLabel =
    data.startDate && data.endDate
      ? `${dayjs.utc(data.startDate).format('D MMM')} - ${dayjs.utc(data.endDate).format('D MMM YYYY')}`
      : labels.flexibleDates;
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `500 13px ${FONT}`;
  ctx.fillText(`${dateLabel}  ·  ${labels.openVotesCount(data.totalOpenVotes)}`, pad, 86);

  let y = format === 'square' ? 110 : 124;

  if (data.items.length === 0) {
    ctx.fillStyle = palette.textMuted;
    ctx.font = `500 15px ${FONT}`;
    ctx.fillText(labels.noOpenVotes, pad, y + 40);
  } else {
    const rowH = format === 'square' ? 54 : 66;
    const gap = format === 'square' ? 8 : 10;

    for (const item of data.items) {
      if (y + rowH > height - 60) break;
      roundRect(ctx, pad, y, innerW, rowH, 12);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Kind + Title
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `600 14px ${FONT}`;
      ctx.fillText(truncateText(ctx, item.title, innerW - 110), pad + 12, y + 22);

      // Right badge
      const badgeText = item.isBlindHidden
        ? labels.blindVote
        : item.topVoteLabel
          ? labels.voteLabels[item.topVoteLabel]
          : item.kind === 'accommodation'
            ? labels.stayLabel
            : labels.activityLabel;
      const badgeColor =
        item.isBlindHidden
          ? palette.textSecondary
          : item.topVoteLabel === 'group_blocker'
            ? palette.danger
            : item.topVoteLabel === 'must_do' || item.topVoteLabel === 'like'
              ? palette.success
              : palette.primary;
      ctx.font = `600 11px ${FONT}`;
      const bw = ctx.measureText(badgeText).width + 14;
      roundRect(ctx, pad + innerW - bw - 10, y + 10, bw, 20, 10);
      ctx.fillStyle = palette.primaryMuted;
      ctx.fill();
      ctx.fillStyle = badgeColor;
      ctx.textAlign = 'center';
      ctx.fillText(badgeText, pad + innerW - bw / 2 - 10, y + 24);
      ctx.textAlign = 'left';

      // Progress text + bar
      const pct = item.memberCount > 0 ? Math.min(1, item.votedCount / item.memberCount) : 0;
      const barY = y + rowH - 14;
      const barW = innerW - 110;
      roundRect(ctx, pad + 12, barY, barW, 5, 3);
      ctx.fillStyle = palette.border;
      ctx.fill();
      if (pct > 0) {
        roundRect(ctx, pad + 12, barY, Math.max(8, barW * pct), 5, 3);
        ctx.fillStyle = palette.primary;
        ctx.fill();
      }
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `500 11px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(labels.votedProgress(item.votedCount, item.memberCount), pad + innerW - 12, barY + 6);
      ctx.textAlign = 'left';

      y += rowH + gap;
    }

    if (data.overflowCount > 0 && y < height - 50) {
      ctx.fillStyle = palette.textMuted;
      ctx.font = `600 12px ${FONT}`;
      ctx.fillText(labels.moreVotes(data.overflowCount), pad, y + 12);
    }
  }

  drawFooterBranding(ctx, width, height - 22, palette, labels.poweredBy, data.joinBadgeText);
  return canvasToBlob(canvas);
}
