import type { DiscoveryPreview, PlanClarification } from './types';
import { normalizeResourceQuery } from './resources';

export const questionDimensions = [
  'outcome', 'role', 'skill', 'application', 'vision', 'horizon', 'personal_value', 'enjoyment', 'experience', 'resources', 'method',
  'commitment', 'budget', 'setting', 'cue', 'friction', 'recovery', 'support', 'progress', 'adaptation', 'variety', 'checkpoint',
] as const;

export type QuestionDimension = (typeof questionDimensions)[number];

export const QUIZ_CONVERSATION_LENGTH = 10;
export const QUIZ_QUESTION_COUNT = QUIZ_CONVERSATION_LENGTH + 2;
export const QUIZ_PREVIEW_STEP = QUIZ_QUESTION_COUNT + 1;
export const LEGACY_QUIZ_CONVERSATION_LENGTH = 6;
export const ADAPTIVE_MIN_ANSWERS = 4;

export const WRITTEN_ANSWER_LIMIT = 240;
export const WRITTEN_ANSWER_MIN_LENGTH = 3;

export function allowsWrittenAnswer(index: number) {
  return index === 0 || index === 1 || index === 5 || index === 8;
}

export function isSingleLineAnswer(answer: string) {
  return !/[\r\n\u2028\u2029]/u.test(answer);
}

function isClarificationQuestion(value: unknown): value is string {
  return typeof value === 'string' && value.endsWith('?') && value.length <= 150;
}

function isClarificationAnswer(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= 72;
}

export function isPlanClarification(value: unknown): value is PlanClarification {
  if (!value || typeof value !== 'object') return false;
  const { question, options } = value as PlanClarification;
  return isClarificationQuestion(question) &&
    Array.isArray(options) && options.length >= 3 && options.length <= 4 && options.every(isClarificationAnswer);
}

export function isDiscoveryPreview(value: unknown): value is DiscoveryPreview {
  if (!value || typeof value !== 'object') return false;
  const { direction, firstMove, reason, startWith, lookupTitle } = value as DiscoveryPreview;
  return isPreviewText(direction, 120) && isPreviewText(firstMove, 170) && isPreviewText(reason, 150)
    && (startWith === undefined || startWith === 'practice' || startWith === 'lookup')
    && (lookupTitle === undefined || (startWith !== 'practice' && isDiscoveryLookupTitle(lookupTitle, firstMove)));
}

export function isDiscoveryLookupTitle(value: unknown, firstMove: string): value is string {
  if (typeof value !== 'string' || !normalizeResourceQuery(value)) return false;
  const words = (text: string) => text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ');
  const title = words(value);
  return !!title && ` ${words(firstMove) ?? ''} `.includes(` ${title} `);
}

function isPreviewText(value: unknown, maxLength: number) {
  return typeof value === 'string' && !!value.trim() && value.length <= maxLength;
}

export function isResolvedPlanClarification(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const { question, answer } = value as { question?: unknown; answer?: unknown };
  return isClarificationQuestion(question) && isClarificationAnswer(answer);
}
