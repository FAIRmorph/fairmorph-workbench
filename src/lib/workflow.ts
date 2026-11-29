import type { RulesApprovalInfo, RunListInfo } from './engine-protocol';
import { changedAnswers, type ListedRun } from './run-report';

// The demonstrator path of spec 1.4 as steps with a state each. The Workbench uses the
// state only for guidance; the Engine checks every precondition itself.

export const STEPS = ['project', 'questions', 'decisions', 'run', 'result', 'export', 'compare'] as const;
export type StepId = typeof STEPS[number];
export type StepState = 'locked' | 'todo' | 'done';
export type StepLabel = 'demonstrated' | 'prepared' | 'partial';

/** Spec 1.4 labels: steps 2–3, 4, 5, 6, 7 (view), 7 (export), 8. */
export const STEP_LABELS: Record<StepId, StepLabel> = {
  project: 'demonstrated', questions: 'demonstrated', decisions: 'prepared', run: 'demonstrated',
  result: 'demonstrated', export: 'partial', compare: 'demonstrated'
};

export interface WorkflowSnapshot {
  project: boolean;
  approval: RulesApprovalInfo | null;
  questionKeys: string[];
  runList: RunListInfo | null;
  exported: boolean;
}

export function intactRuns(list: RunListInfo | null): ListedRun[] {
  return (list?.runs ?? []).filter((run): run is ListedRun => run.intact);
}

/** Question fields that are defined and confirmed in the current revision. */
export function questionsDone(approval: RulesApprovalInfo, keys: string[]): boolean {
  return keys.every(key => {
    const field = approval.fields.find(item => item.key === key);
    return field?.status === 'defined' && !!field.confirmation;
  });
}

/** The rule set and every other defined field a step uses are confirmed. */
export function decisionsDone(approval: RulesApprovalInfo, keys: string[]): boolean {
  return !!approval.rule_set.confirmation && approval.fields
    .filter(field => field.used_by.length && !keys.includes(field.key) && field.status === 'defined')
    .every(field => !!field.confirmation);
}

export function stepStates(snapshot: WorkflowSnapshot): Record<StepId, StepState> {
  const { approval, questionKeys: keys } = snapshot;
  const runs = intactRuns(snapshot.runList);
  const hasRules = snapshot.project && !!approval;
  const hasRuns = snapshot.project && runs.length > 0;
  const changed = snapshot.runList ? changedAnswers(snapshot.runList).length > 0 : false;
  return {
    project: hasRules ? 'done' : 'todo',
    questions: !hasRules ? 'locked' : questionsDone(approval!, keys) ? 'done' : 'todo',
    decisions: !hasRules ? 'locked' : decisionsDone(approval!, keys) ? 'done' : 'todo',
    run: !hasRules ? 'locked' : runs.some(run => run.rules_sha256 === approval!.rules_sha256) ? 'done' : 'todo',
    result: hasRuns ? 'done' : 'locked',
    export: !hasRuns ? 'locked' : snapshot.exported ? 'done' : 'todo',
    compare: !hasRuns ? 'locked' : changed ? 'done' : 'todo'
  };
}

/** The first step still to do, in path order; the result once everything is done. */
export function nextStep(states: Record<StepId, StepState>): StepId {
  return STEPS.find(step => states[step] === 'todo') ?? (states.result === 'done' ? 'result' : 'project');
}

/** The step after this one on the path; none after the last. */
export function followingStep(step: StepId): StepId | null {
  return STEPS[STEPS.indexOf(step) + 1] ?? null;
}
