import type { QuestionDimension } from './quiz';
import type { ResourceBrief, ResourceResult } from './resources';

export type Intake = {
  goal: string;
  motivation: string;
  success: string;
  baseline: string;
  obstacle: string;
  minutesPerWeek: number;
  startDate: string;
};

export type FollowupQuestion = { id: string; question: string; options: string[] };
export type FollowupAnswer = { id: string; question: string; answer: string };
export type PlanInput = { intake: Intake; followups: FollowupAnswer[] };

export type PlanClarification = { question: string; options: string[] };
export type PlanResultResponse = { plan: ResolutionPlan } | { clarification: PlanClarification };

export type FirstWeekProgress = {
  completed: number[];
  smallerTried?: boolean;
  firstStepOn?: string;
  firstPracticeOn?: string;
  smallerTriedOn?: string;
};

export type FirstSession = {
  steps: string[];
  doneWhen: string;
  adjustIf: { signal: string; change: string };
};

export type YearStage = {
  throughMonth: number;
  title: string;
  detail: string;
  check: string;
  nextAttempt?: string;
  adjustment?: string;
};

export type YearPath = { stages: YearStage[] };
export type YearCheckInOutcome = 'met' | 'retry' | 'change';
export type YearProgress = { checkIns: { throughMonth: number; outcome: YearCheckInOutcome }[] };

export const contextFields = ['commitment', 'setting', 'motivation', 'friction', 'recovery', 'support', 'budget'] as const;
export type PlanContext = Partial<Record<(typeof contextFields)[number], string>>;

export type ResolutionPlan = {
  context?: PlanContext;
  lastSessionDay?: string;
  title: string;
  resolution: string;
  why: string;
  successMeasure: string;
  goal?: import('./goal').Goal;
  firstWeek: { title: string; detail: string; minutes: number; kind?: 'acquire' | 'prepare' | 'practice' }[];
  companion?: import("./workshop").Companion;
  firstWeekProgress?: FirstWeekProgress;
  weeklyRoutine: { action: string; frequency: string; minutesPerWeek: number }[];
  minimumVersion: string;
  obstaclePlan: string;
  milestones: { day: 30 | 60 | 90; title: string; detail: string }[];
  firstSession?: FirstSession;
  yearPath?: YearPath | null;
  yearProgress?: YearProgress;
  practiceGuide?: { title: string; detail: string }[];
  resourceBrief?: ResourceBrief | null;
  chosenResource?: ResourceResult;
  maintenance?: { checkIn: string; adjust: string };
  reflection: string;
  encouragement: string;
};

export type AdaptiveTurn = {
  question: string;
  dimension?: QuestionDimension;
  decision?: string;
  options: string[];
  answer?: string;
  source?: 'written';
};

export type DiscoveryPreview = {
  direction: string;
  firstMove: string;
  reason: string;
  startWith?: 'practice' | 'lookup';
  lookupTitle?: string;
};

export type AdaptiveJourney = {
  step: number;
  turns: AdaptiveTurn[];
  readyAfter?: number;
  preview?: DiscoveryPreview;
  planClarification?: PlanClarification;
  resolvedPlanClarification?: { question: string; answer: string };
  minutesPerWeek: number | null;
  startDate: string | null;
};

export type SavedJourney = {
  version: 1;
  updatedAt: string;
  step: number;
  intake: Intake;
  questions: FollowupQuestion[];
  answers: Record<string, string>;
  plan: ResolutionPlan | null;
  adaptive?: AdaptiveJourney;
  workshop?: import("./workshop").Workshop;
  quick?: import('./quick-plan').QuickInput;
  quickDraft?: { input: import('./quick-plan').QuickInput; step: 2 | 3 };
};

export type ApiError = { error: string; code: string; retryAfter?: number };

export const funnelEvents = [
  'visit', 'start', 'agent_download', 'agent_copy', 'interview_complete', 'plan_complete', 'copy', 'print', 'share', 'clear',
  'first_step_done', 'first_practice_attempted', 'first_practice_week_one', 'smaller_attempted', 'pitch_accepted', 'pitch_changed', 'quick_start', 'quick_saved', 'session_opened', 'session_logged', 'target_reached', 'week_checked', 'week_attempt', 'week_little', 'week_return', 'stage_met', 'week_adjusted',
] as const;

export type FunnelEvent = (typeof funnelEvents)[number];
