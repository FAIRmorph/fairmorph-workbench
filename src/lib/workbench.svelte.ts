import { invoke } from '@tauri-apps/api/core';
import {
  ApprovedDatasetMetadata, CreatedProject, DatasetMetadataDraft, DatasetMetadataStatus, DwcaExport, ExampleProject, FieldFacts, HandshakeResult,
  ImportedResource, OpenedProject, RegisteredRules, RevisedField, RulesApproval, RulesStatus, RunList,
  RulesTemplate, RunResult, RunView, SavedRulesDraft, SelectedRules, StagedDatasetMetadata, engineErrorCode,
  type DatasetMetadata, type DatasetMetadataContentInfo, type DwcaExportInfo, type ExampleProjectInfo, type FieldFactsInfo, type OpenedProjectInfo, type PersonInfo,
  type Progress, type RuleFileInfo, type RulesApprovalInfo, type RulesTemplateInfo, type RunListInfo,
  type RunViewInfo
} from './engine-protocol';
import { t } from './i18n';
import { bindingsByRole, projectTarget, sourceFileName, type ResourceBinding } from './project-setup';
import { questionKeys } from './rule-file';
import { intactRuns, nextStep, stepStates, type StepId } from './workflow';

/** Engine commands the demonstrator path needs. */
const REQUIRED_COMMANDS = [
  'init-project', 'import-resource', 'register-rules', 'show-rules', 'confirm-rules', 'inspect-field',
  'revise-field', 'select-rules', 'run', 'show-run', 'list-runs', 'export-dwca',
  'show-dataset-metadata', 'stage-dataset-metadata', 'approve-dataset-metadata'
];

export interface FieldAnswer {
  field: string;
  field_type: string;
  description: string;
  counting_unit: string | null;
  minimum: number | null;
  maximum: number | null;
  zero_meaning: string;
  empty_meaning: string | null;
  empty_as_zero: boolean;
  basis: string | null;
}

export interface DatasetDraft {
  title: string;
  abstract_text: string;
  language: string | null;
  license: string | null;
  creators: PersonInfo[];
  contacts: PersonInfo[];
}

export interface NewProject {
  name: string;
  parent: string;
  template: RulesTemplateInfo;
  files: Record<string, string>;
  /** The bundled example the form was filled from, if any. */
  example: ExampleProjectInfo | null;
}

function message(error: unknown): string {
  return String(error).replace(/^Error: /, '');
}

/**
 * The Workbench state for one open project. Every value comes from the Engine or from
 * project files the Engine wrote; the Workbench passes on what the person decides.
 */
export class Workbench {
  engineVersion = $state('');
  engineError = $state('');
  person = $state('');
  busy = $state<string | null>(null);
  progress = $state<Progress | null>(null);
  error = $state('');
  notice = $state('');
  runBlocked = $state(false);

  view = $state<StepId | 'start'>('start');
  project = $state<OpenedProjectInfo | null>(null);
  rules = $state<RuleFileInfo | null>(null);
  approval = $state<RulesApprovalInfo | null>(null);
  questions = $state<string[]>([]);
  openQuestion = $state('');
  dataset = $state<DatasetMetadata | null>(null);
  datasetDraft = $state<DatasetMetadataContentInfo | null>(null);
  examples = $state<ExampleProjectInfo[]>([]);
  runList = $state<RunListInfo | null>(null);
  runView = $state<RunViewInfo | null>(null);
  dwcaExport = $state<DwcaExportInfo | null>(null);
  savedArchive = $state<string | null>(null);

  states = $derived(stepStates({
    project: !!this.project,
    approval: this.approval,
    questionKeys: this.questions,
    runList: this.runList,
    exported: !!this.runView?.exports.length || !!this.dwcaExport
  }));
  runs = $derived(intactRuns(this.runList));

  get path(): string {
    return this.project?.project_path ?? '';
  }

  /** Run one action at a time; the visible label says what the Engine is doing. */
  private async act<T>(label: string, work: () => Promise<T>): Promise<T | undefined> {
    if (this.busy) return undefined;
    this.busy = label;
    this.error = '';
    this.notice = '';
    try {
      return await work();
    } catch (error) {
      this.error = message(error);
      return undefined;
    } finally {
      this.busy = null;
      this.progress = null;
    }
  }

  async checkEngine() {
    try {
      const response = HandshakeResult.parse(await invoke('engine_handshake'));
      const missing = REQUIRED_COMMANDS.find(command => !response.commands.includes(command));
      if (missing) throw new Error(t.app.engineUnsupported(missing));
      this.engineVersion = response.engine_version;
      this.engineError = '';
    } catch (error) {
      this.engineVersion = '';
      this.engineError = message(error);
    }
  }

  /** The examples bundled with the Workbench; none is fine. */
  async loadExamples() {
    try {
      this.examples = ExampleProject.array().parse(await invoke('list_example_projects'));
    } catch (error) {
      this.examples = [];
      this.error = message(error);
    }
  }

  setProgress(progress: Progress) {
    if (this.busy) this.progress = progress;
  }

  go(view: StepId | 'start') {
    this.view = view;
    this.error = '';
    this.notice = '';
    this.runBlocked = false;
  }

  // ---- Project ---------------------------------------------------------------

  async chooseProjectFolder() {
    try {
      const selected = await invoke<string | null>('choose_existing_project');
      if (selected) await this.act(t.start.opening, () => this.load(selected));
    } catch (error) {
      this.error = message(error);
    }
  }

  async chooseLocation(): Promise<string | null> {
    try {
      return await invoke<string | null>('choose_project_parent');
    } catch (error) {
      this.error = message(error);
      return null;
    }
  }

  async chooseRules(): Promise<RulesTemplateInfo | null> {
    try {
      const result = await invoke<unknown | null>('choose_rules_template');
      return result ? RulesTemplate.parse(result) : null;
    } catch (error) {
      this.error = message(error);
      return null;
    }
  }

  async chooseSource(format: string): Promise<string | null> {
    try {
      return await invoke<string | null>('choose_source_file', { format });
    } catch (error) {
      this.error = message(error);
      return null;
    }
  }

  /** Create the project, import one original per rule file input and store the rule file. */
  async createProject(form: NewProject) {
    let created = '';
    await this.act(t.start.creating, async () => {
      let failure: unknown = null;
      try {
        const project = CreatedProject.parse(await invoke('create_project', {
          project: projectTarget(form.parent, form.name), name: form.name.trim()
        }));
        created = project.project_path;
        const bindings: ResourceBinding[] = [];
        for (const input of form.template.inputs) {
          this.busy = t.start.importing(sourceFileName(form.files[input.name]));
          const imported = ImportedResource.parse(await invoke('import_project_source', {
            project: created, source: form.files[input.name], role: input.name
          }));
          bindings.push({ slot: input.name, resource_id: imported.resource_id, format: input.format });
        }
        this.busy = t.start.registering;
        await this.storeRules(created, form.template.path, bindings);
        if (form.example?.dataset_metadata) {
          await invoke('prepare_example_dataset_metadata', { project: created, example: form.example.id });
        }
      } catch (error) {
        failure = error;
      }
      // A partly created project is opened as it is, so nothing stays hidden.
      if (created) {
        this.busy = t.start.opening;
        try {
          await this.load(created);
        } catch (error) {
          failure ??= error;
        }
      }
      if (failure) {
        if (created) this.view = 'project';
        throw failure;
      }
    });
  }

  /** Give an open project without a rule file the prepared one, bound by input role. */
  async attachRules(template: RulesTemplateInfo) {
    const project = this.project;
    if (!project) return;
    const { bindings, missing } = bindingsByRole(template.inputs, project.resources);
    if (missing.length) {
      this.error = t.project.missingInput(missing.join(', '));
      return;
    }
    await this.act(t.start.registering, async () => {
      await this.storeRules(project.project_path, template.path, bindings);
      await this.load(project.project_path);
    });
  }

  private async storeRules(project: string, template: string, bindings: ResourceBinding[]) {
    SavedRulesDraft.parse(await invoke('save_project_rules_draft', { project, template, bindings }));
    const registered = RegisteredRules.parse(await invoke('register_project_rules', { project }));
    SelectedRules.parse(await invoke('select_registered_rules', { project, rulesSha256: registered.rules_sha256 }));
  }

  /** Load everything the steps show; the project folder is the only input. */
  private async load(path: string) {
    const project = OpenedProject.parse(await invoke('open_project', { project: path }));
    this.project = project;
    this.rules = null;
    this.approval = null;
    this.questions = [];
    this.openQuestion = '';
    this.dataset = null;
    this.datasetDraft = null;
    this.runList = null;
    this.runView = null;
    this.dwcaExport = null;
    this.savedArchive = null;
    if (project.active_rules_sha256) await this.loadRules(project.active_rules_sha256, true);
    this.dataset = DatasetMetadataStatus.parse(await invoke('dataset_metadata_status', { project: project.project_path }));
    this.datasetDraft = DatasetMetadataDraft.parse(await invoke('dataset_metadata_draft', { project: project.project_path }));
    await this.loadRuns();
    const latest = this.runs.at(-1);
    if (latest) await this.loadRun(latest.run_id);
    this.view = nextStep(this.states);
  }

  private async showRules(sha: string) {
    return RulesStatus.parse(await invoke('show_project_rules', { project: this.path, rulesSha256: sha }));
  }

  /** Read a rule file revision; on opening, follow its predecessors to find the questions. */
  private async loadRules(sha: string, findQuestions: boolean) {
    const status = await this.showRules(sha);
    if (findQuestions) {
      let first = status;
      const seen = new Set([sha]);
      while (first.rules.parent_sha256 && !seen.has(first.rules.parent_sha256)) {
        seen.add(first.rules.parent_sha256);
        first = await this.showRules(first.rules.parent_sha256);
      }
      this.questions = questionKeys(first.approval, status.approval);
    }
    this.rules = status.rules;
    this.approval = status.approval;
    if (this.project) this.project.active_rules_sha256 = sha;
  }

  // ---- Questions and approval ------------------------------------------------

  async inspectField(key: string): Promise<FieldFactsInfo | null> {
    const sha = this.approval?.rules_sha256;
    if (!sha) return null;
    return (await this.act(t.app.working, async () => FieldFacts.parse(await invoke('inspect_project_field', {
      project: this.path, rulesSha256: sha, field: key
    })))) ?? null;
  }

  /** Record the answer as a new revision, confirm it with the person's name and select it. */
  async answerField(answer: FieldAnswer): Promise<boolean> {
    const parent = this.approval?.rules_sha256;
    const person = this.person.trim();
    if (!parent || !person) return false;
    const done = await this.act(t.questions.saving, async () => {
      const revised = RevisedField.parse(await invoke('answer_project_field', {
        project: this.path, rulesSha256: parent, answer
      }));
      const sha = revised.rules_sha256;
      RulesApproval.parse(await invoke('confirm_project_rules', {
        project: this.path, rulesSha256: sha, confirmedBy: person, fields: [revised.field.key]
      }));
      SelectedRules.parse(await invoke('select_registered_rules', { project: this.path, rulesSha256: sha }));
      await this.loadRules(sha, false);
      this.openQuestion = '';
      const field = this.approval?.fields.find(item => item.key === revised.field.key);
      return t.questions.saved(revised.field.key, (field?.revision ?? sha).slice(0, 12));
    });
    if (done) this.notice = done;
    return !!done;
  }

  async approveAll() {
    const sha = this.approval?.rules_sha256;
    const person = this.person.trim();
    if (!sha || !person) return;
    const done = await this.act(t.decisions.approving, async () => {
      this.approval = RulesApproval.parse(await invoke('confirm_project_rules', {
        project: this.path, rulesSha256: sha, confirmedBy: person, fields: null
      }));
      const open = this.approval.fields.filter(field => field.status === 'unresolved').map(field => field.key);
      return t.decisions.approved + (open.length ? ' ' + t.decisions.stillOpen(open.join(', ')) : '');
    });
    if (done) this.notice = done;
  }

  // ---- Run and result ----------------------------------------------------------

  async startRun() {
    this.runBlocked = false;
    let blocked = false;
    const runId = await this.act(t.run.running, async () => {
      try {
        const run = RunResult.parse(await invoke('run_project', { project: this.path }));
        await this.loadRuns();
        await this.loadRun(run.run_id);
        return run.run_id;
      } catch (error) {
        if (engineErrorCode(message(error)) === 'approval_required') {
          blocked = true;
          const sha = this.approval?.rules_sha256;
          if (sha) await this.loadRules(sha, false).catch(() => undefined);
        }
        throw error;
      }
    });
    if (runId) this.view = 'result';
    if (blocked) {
      this.runBlocked = true;
      this.error = this.error.replace(/^approval_required: /, '');
    }
  }

  private async loadRuns() {
    this.runList = RunList.parse(await invoke('list_runs', { project: this.path }));
  }

  private async loadRun(runId: string) {
    this.runView = RunView.parse(await invoke('show_run', { project: this.path, runId }));
    this.dwcaExport = null;
    this.savedArchive = null;
  }

  async showRun(runId: string) {
    const shown = await this.act(t.app.working, async () => {
      await this.loadRun(runId);
      return true;
    });
    if (shown) this.view = 'result';
  }

  // ---- Dataset description and export ------------------------------------------

  async confirmDataset(draft: DatasetDraft) {
    const person = this.person.trim();
    if (!person) return;
    await this.act(t.export.confirmingDataset, async () => {
      await invoke('save_dataset_metadata_draft', {
        project: this.path,
        draft: { ...draft, parent_revision_sha256: this.dataset?.revision_sha256 ?? null }
      });
      const staged = StagedDatasetMetadata.parse(await invoke('stage_dataset_metadata', { project: this.path }));
      this.dataset = ApprovedDatasetMetadata.parse(await invoke('confirm_dataset_metadata', {
        project: this.path, revisionSha256: staged.revision_sha256, confirmedBy: person
      }));
    });
  }

  async exportArchive() {
    const run = this.runView;
    if (!run) return;
    await this.act(t.export.creating, async () => {
      this.savedArchive = null;
      this.dwcaExport = DwcaExport.parse(await invoke('export_dwca', { project: this.path, runId: run.run_id }));
      this.savedArchive = await invoke<string | null>('save_export_archive', {
        project: this.path, exportId: this.dwcaExport.export_id
      });
    });
  }

  async saveArchive() {
    const exported = this.dwcaExport;
    if (!exported) return;
    await this.act(t.app.working, async () => {
      this.savedArchive = await invoke<string | null>('save_export_archive', {
        project: this.path, exportId: exported.export_id
      });
    });
  }
}

export const workbench = new Workbench();
