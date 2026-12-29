import { describe, it, expect, beforeAll } from 'vitest';
import { initDayjs } from './dayjs';
import {
  evaluateDocumentExpiryForTrip,
  evaluateStandaloneDocumentExpiry,
  PASSPORT_VALIDITY_MONTHS,
  ID_CARD_VALIDITY_MONTHS,
} from './documentExpiry';

beforeAll(() => initDayjs());

describe('evaluateDocumentExpiryForTrip', () => {
  const trip = { start_date: '2027-06-10', end_date: '2027-06-20' };

  it('returns null when expiry_date or trip start_date is missing', () => {
    expect(evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'passport', expiry_date: null }, trip)).toBeNull();
    expect(evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'passport', expiry_date: '2027-01-01' }, { start_date: null, end_date: null })).toBeNull();
  });

  it('flags document expired before trip start', () => {
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'passport', expiry_date: '2027-06-09' }, trip),
    ).toEqual({
      documentId: 'd1',
      documentType: 'passport',
      expiryDate: '2027-06-09',
      severity: 'expired',
      requiredMonths: PASSPORT_VALIDITY_MONTHS,
    });
  });

  it('flags document expiring on or during trip dates', () => {
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'id_card', expiry_date: '2027-06-10' }, trip)?.severity,
    ).toBe('during_trip');
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'id_card', expiry_date: '2027-06-20' }, trip)?.severity,
    ).toBe('during_trip');
  });

  it('enforces 6-month window past trip end for passport', () => {
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'passport', expiry_date: '2027-12-19' }, trip),
    ).toEqual({
      documentId: 'd1',
      documentType: 'passport',
      expiryDate: '2027-12-19',
      severity: 'below_window',
      requiredMonths: 6,
    });
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'passport', expiry_date: '2027-12-20' }, trip),
    ).toBeNull();
  });

  it('enforces 3-month window past trip end for ID card', () => {
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd2', document_type: 'id_card', expiry_date: '2027-09-19' }, trip),
    ).toEqual({
      documentId: 'd2',
      documentType: 'id_card',
      expiryDate: '2027-09-19',
      severity: 'below_window',
      requiredMonths: ID_CARD_VALIDITY_MONTHS,
    });
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd2', document_type: 'id_card', expiry_date: '2027-09-20' }, trip),
    ).toBeNull();
  });

  it('falls back to start_date when end_date is null', () => {
    const oneDayTrip = { start_date: '2027-06-10', end_date: null };
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'id_card', expiry_date: '2027-06-10' }, oneDayTrip)?.severity,
    ).toBe('during_trip');
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'id_card', expiry_date: '2027-09-09' }, oneDayTrip)?.severity,
    ).toBe('below_window');
    expect(
      evaluateDocumentExpiryForTrip({ id: 'd1', document_type: 'id_card', expiry_date: '2027-09-10' }, oneDayTrip),
    ).toBeNull();
  });
});

describe('evaluateStandaloneDocumentExpiry', () => {
  const today = new Date('2026-12-29T12:00:00Z');

  it('flags already-expired document', () => {
    expect(
      evaluateStandaloneDocumentExpiry({ id: 'd1', document_type: 'passport', expiry_date: '2026-12-28' }, today),
    ).toEqual({
      documentId: 'd1',
      documentType: 'passport',
      expiryDate: '2026-12-28',
      severity: 'expired',
      requiredMonths: 6,
    });
  });

  it('flags passport expiring within 6 months and passes at 6 months+', () => {
    expect(
      evaluateStandaloneDocumentExpiry({ id: 'd1', document_type: 'passport', expiry_date: '2027-06-28' }, today)?.severity,
    ).toBe('below_window');
    expect(
      evaluateStandaloneDocumentExpiry({ id: 'd1', document_type: 'passport', expiry_date: '2027-06-29' }, today),
    ).toBeNull();
  });

  it('flags ID card expiring within 3 months and passes at 3 months+', () => {
    expect(
      evaluateStandaloneDocumentExpiry({ id: 'd2', document_type: 'id_card', expiry_date: '2027-03-28' }, today)?.severity,
    ).toBe('below_window');
    expect(
      evaluateStandaloneDocumentExpiry({ id: 'd2', document_type: 'id_card', expiry_date: '2027-03-29' }, today),
    ).toBeNull();
  });
});
