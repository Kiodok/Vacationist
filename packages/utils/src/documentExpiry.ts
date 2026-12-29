import type { DocumentType, TravelDocumentExpirySummary } from '@vacationist/types';
import { dayjs } from './dayjs';

export const PASSPORT_VALIDITY_MONTHS = 6;
export const ID_CARD_VALIDITY_MONTHS = 3;

export type DocumentExpirySeverity = 'expired' | 'during_trip' | 'below_window' | 'ok';

export interface DocumentExpiryWarning {
  documentId: string;
  documentType: DocumentType;
  expiryDate: string;
  severity: Exclude<DocumentExpirySeverity, 'ok'>;
  requiredMonths: number;
}

export function getRequiredValidityMonths(documentType: DocumentType): number {
  return documentType === 'passport' ? PASSPORT_VALIDITY_MONTHS : ID_CARD_VALIDITY_MONTHS;
}

function toUtcDateStr(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Evaluates a saved travel document's expiry date against a trip's date range
 * using plain YYYY-MM-DD UTC math (no named timezone dependency — safe on Hermes).
 *
 * - expired: expiry_date < trip.start_date
 * - during_trip: trip.start_date <= expiry_date <= effectiveEnd
 * - below_window: effectiveEnd < expiry_date < effectiveEnd + requiredMonths
 *   (6 months for passport, 3 months for ID card)
 */
export function evaluateDocumentExpiryForTrip(
  doc: Pick<TravelDocumentExpirySummary, 'id' | 'document_type' | 'expiry_date'>,
  trip: { start_date: string | null; end_date: string | null },
  _today: Date = new Date(),
): DocumentExpiryWarning | null {
  if (!doc.expiry_date || !trip.start_date) return null;

  const expiry = dayjs.utc(doc.expiry_date.slice(0, 10));
  const start = dayjs.utc(trip.start_date.slice(0, 10));
  const effectiveEnd = dayjs.utc((trip.end_date ?? trip.start_date).slice(0, 10));

  if (!expiry.isValid() || !start.isValid() || !effectiveEnd.isValid()) return null;

  const requiredMonths = getRequiredValidityMonths(doc.document_type);

  if (expiry.isBefore(start, 'day')) {
    return {
      documentId: doc.id,
      documentType: doc.document_type,
      expiryDate: doc.expiry_date.slice(0, 10),
      severity: 'expired',
      requiredMonths,
    };
  }

  if (!expiry.isAfter(effectiveEnd, 'day')) {
    return {
      documentId: doc.id,
      documentType: doc.document_type,
      expiryDate: doc.expiry_date.slice(0, 10),
      severity: 'during_trip',
      requiredMonths,
    };
  }

  if (expiry.isBefore(effectiveEnd.add(requiredMonths, 'month'), 'day')) {
    return {
      documentId: doc.id,
      documentType: doc.document_type,
      expiryDate: doc.expiry_date.slice(0, 10),
      severity: 'below_window',
      requiredMonths,
    };
  }

  return null;
}

/**
 * Evaluates a saved travel document's expiry date independently of any trip,
 * flagging documents that are already expired or within the typical validity window
 * (6 months for passport, 3 months for ID card).
 */
export function evaluateStandaloneDocumentExpiry(
  doc: Pick<TravelDocumentExpirySummary, 'id' | 'document_type' | 'expiry_date'>,
  today: Date = new Date(),
): DocumentExpiryWarning | null {
  if (!doc.expiry_date) return null;

  const expiry = dayjs.utc(doc.expiry_date.slice(0, 10));
  const todayUtc = dayjs.utc(toUtcDateStr(today));

  if (!expiry.isValid() || !todayUtc.isValid()) return null;

  const requiredMonths = getRequiredValidityMonths(doc.document_type);

  if (expiry.isBefore(todayUtc, 'day')) {
    return {
      documentId: doc.id,
      documentType: doc.document_type,
      expiryDate: doc.expiry_date.slice(0, 10),
      severity: 'expired',
      requiredMonths,
    };
  }

  if (expiry.isBefore(todayUtc.add(requiredMonths, 'month'), 'day')) {
    return {
      documentId: doc.id,
      documentType: doc.document_type,
      expiryDate: doc.expiry_date.slice(0, 10),
      severity: 'below_window',
      requiredMonths,
    };
  }

  return null;
}
