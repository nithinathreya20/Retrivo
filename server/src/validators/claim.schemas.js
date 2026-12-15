import { z } from 'zod';

const emptyToUndefined = (value) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const text = (label, min, max, required = `${label} is required`) =>
  z
    .string({ error: required })
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const optionalText = (label, max) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string({ error: `${label} must be text` })
      .trim()
      .max(max, `${label} must be at most ${max} characters`)
      .optional(),
  );

/**
 * Submit a claim (FR-30). Only these keys survive: `status`, `claimant`,
 * `listing` and anything else in the body are stripped (R-16, US-09 AC8).
 */
export const submitClaimSchema = z.object({
  identifyingDetails: text('Identifying details', 20, 1000),
  additionalInfo: optionalText('Additional info', 500),
});

/** Approve (FR-36): handover instructions are required. */
export const approveClaimSchema = z.object({
  handoverInstructions: text('Handover instructions', 10, 500),
});

/** Reject (FR-35): the note is optional. */
export const rejectClaimSchema = z.object({
  note: optionalText('Note', 500),
});
