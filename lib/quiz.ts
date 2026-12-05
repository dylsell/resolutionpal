import type { PlanClarification } from './types';

export const questionDimensions = [
  'outcome', 'personal_value', 'enjoyment', 'experience', 'resources', 'method',
  'setting', 'cue', 'friction', 'recovery', 'support', 'progress', 'adaptation',
] as const;

export type QuestionDimension = (typeof questionDimensions)[number];

export const QUIZ_CONVERSATION_LENGTH = 10;
export const QUIZ_QUESTION_COUNT = QUIZ_CONVERSATION_LENGTH + 2;
export const LEGACY_QUIZ_CONVERSATION_LENGTH = 6;

export const WRITTEN_ANSWER_LIMIT = 240;
export const WRITTEN_ANSWER_MIN_LENGTH = 3;

export function allowsWrittenAnswer(index: number) {
  return index === 0 || index === 1 || index === 5 || index === 8;
}

export function isSingleLineAnswer(answer: string) {
  return !/[\r\n\u2028\u2029]/u.test(answer);
}

export function isPlanClarification(value: unknown): value is PlanClarification {
  if (!value || typeof value !== 'object') return false;
  const { question, options } = value as PlanClarification;
  return typeof question === 'string' && question.endsWith('?') && question.length <= 150
    && Array.isArray(options) && options.length >= 3 && options.length <= 4
    && options.every(option => typeof option === 'string' && option.trim() && option.length <= 72);
}
