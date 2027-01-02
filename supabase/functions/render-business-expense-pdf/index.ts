import { createClient } from 'jsr:@supabase/supabase-js@2';
import { PDFDocument, StandardFonts, rgb, PDFName, PDFArray, PDFHexString } from 'npm:pdf-lib@1.17.1';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import { getServiceRoleKey, getSupabaseUrl, readBoundedText } from '../_shared/env.ts';

const MAX_BODY_BYTES = 512 * 1024;
const MAX_ROWS = 500;
const MAX_DOCS_PER_ROW = 20;

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

interface DocRef { fileName: string; url: string }
interface Row { date: string; title: string; amount: string; paidBy: string; documents: DocRef[] }
interface Body { tripTitle: string; currency: string; rows: Row[]; total: string; count?: number }

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 48;
const CONTENT_W = PAGE_W - MARGIN * 2;

const SMART_SINGLE = /[‘’‚‛]/g;
const SMART_DOUBLE = /[“”„‟]/g;
const DASHES = /[–—―]/g;
const NBSP_ISH = /[ \u00A0\u2007\u202F\u2009]/g;
const NON_WINANSI = /[^\t\n\r\x20-\x7E¡-ÿ€]/g;

function str(v: unknown, max = 300): string {
  const s = typeof v === 'string' ? v : '';
  return s
    .replace(SMART_SINGLE, "'")
    .replace(SMART_DOUBLE, '"')
    .replace(DASHES, '-')
    .replace(/…/g, '...')
    .replace(NBSP_ISH, ' ')
    .replace(NON_WINANSI, '')
    .slice(0, max);
}

function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 2000);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const cors = corsHeaders(req);
  if (!isOriginAllowed(req.headers.get('Origin'))) {
    return new Response('Forbidden', { status: 403, headers: cors });
  }
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: cors });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response('Unauthorized', { status: 401, headers: cors });
  }
  const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader.slice(7));
  if (authError || !user) {
    return new Response('Unauthorized', { status: 401, headers: cors });
  }

  const bodyResult = await readBoundedText(req, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return new Response(bodyResult.reason === 'too_large' ? 'Payload Too Large' : 'Bad Request', {
      status: bodyResult.reason === 'too_large' ? 413 : 400,
      headers: cors,
    });
  }

  let body: Body;
  try {
    body = JSON.parse(bodyResult.text) as Body;
  } catch {
    return new Response('Bad Request', { status: 400, headers: cors });
  }
  if (!Array.isArray(body.rows) || body.rows.length > MAX_ROWS) {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  try {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

    let page = pdf.addPage([PAGE_W, PAGE_H]);
    let y = PAGE_H - MARGIN;

    const linkColor = rgb(0.35, 0.33, 1);
    const muted = rgb(0.4, 0.4, 0.4);

    const newPageIfNeeded = (needed: number) => {
      if (y - needed < MARGIN) {
        page = pdf.addPage([PAGE_W, PAGE_H]);
        y = PAGE_H - MARGIN;
      }
    };

    const wrap = (text: string, f: typeof font, size: number, width: number): string[] => {
      const words = text.split(/\s+/);
      const lines: string[] = [];
      let line = '';
      for (const w of words) {
        const trial = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(trial, size) > width && line) {
          lines.push(line);
          line = w;
        } else {
          line = trial;
        }
      }
      if (line) lines.push(line);
      return lines.length ? lines : [''];
    };

    // Use PDFHexString.fromText to prevent PDF literal-string syntax injection in URI actions.
    const drawLink = (text: string, x: number, ly: number, url: string, size: number) => {
      page.drawText(text, { x, y: ly, size, font, color: linkColor });
      const w = font.widthOfTextAtSize(text, size);
      const annot = pdf.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [x, ly - 2, x + w, ly + size],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFHexString.fromText(url) },
      });
      const ref = pdf.context.register(annot);
      let annots = page.node.lookup(PDFName.of('Annots')) as PDFArray | undefined;
      if (!annots) {
        annots = pdf.context.obj([]) as PDFArray;
        page.node.set(PDFName.of('Annots'), annots);
      }
      annots.push(ref);
    };

    page.drawText(`Business Expenses - ${str(body.tripTitle, 120)}`, {
      x: MARGIN, y: y - 18, size: 18, font: bold, color: rgb(0.07, 0.07, 0.07),
    });
    y -= 40;

    if (body.rows.length === 0) {
      page.drawText('No business expenses recorded.', { x: MARGIN, y, size: 11, font, color: muted });
    } else {
      for (const row of body.rows) {
        if (!row || typeof row !== 'object') continue;
        const titleLines = wrap(str(row.title, 200), bold, 12, CONTENT_W);
        const rawDocs = Array.isArray(row.documents) ? row.documents.slice(0, MAX_DOCS_PER_ROW) : [];
        const blockHeight = titleLines.length * 15 + 16 + rawDocs.length * 13 + 14;
        newPageIfNeeded(blockHeight);

        for (const tl of titleLines) {
          page.drawText(tl, { x: MARGIN, y, size: 12, font: bold, color: rgb(0.1, 0.1, 0.1) });
          y -= 15;
        }
        page.drawText(
          `${str(row.date, 40)}   ${str(row.amount, 40)}   ${str(row.paidBy, 80)}`,
          { x: MARGIN, y, size: 10, font, color: muted },
        );
        y -= 16;

        for (const d of rawDocs) {
          if (!d || typeof d !== 'object') continue;
          const label = str(d.fileName, 120);
          const url = safeHttpsUrl(d.url);
          if (url) {
            drawLink(label, MARGIN + 12, y, url, 9);
          } else {
            page.drawText(label, { x: MARGIN + 12, y, size: 9, font, color: muted });
          }
          y -= 13;
        }
        y -= 14;
      }

      newPageIfNeeded(30);
      page.drawLine({
        start: { x: MARGIN, y: y + 4 }, end: { x: PAGE_W - MARGIN, y: y + 4 },
        thickness: 0.5, color: rgb(0.8, 0.8, 0.8),
      });
      y -= 8;
      const count = body.rows.length;
      page.drawText(
        `Total (${count} ${count === 1 ? 'expense' : 'expenses'}): ${str(body.total, 40)}`,
        { x: MARGIN, y, size: 12, font: bold, color: rgb(0.07, 0.07, 0.07) },
      );
    }

    const pdfBase64 = await pdf.saveAsBase64({ dataUri: false });
    return new Response(JSON.stringify({ pdfBase64 }), {
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[render-business-expense-pdf] render failed:', err);
    return new Response('Internal Error', { status: 500, headers: cors });
  }
});
