<script lang="ts">
  import { onMount } from 'svelte';
  import { canInitializeProject, importsReady, resourceBindingsComplete, runButtonReady, sourceFileName, type SourceFile } from '$lib/project-setup';
  import { invoke } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import {
    ApprovedDatasetMetadata, DatasetMetadataStatus, HandshakeResult,
    ProgressEvent, RunResult, StagedDatasetMetadata, CreatedProject, ImportedResource, RulesTemplate, SavedRulesDraft, RegisteredRules, SelectedRules, RulesStatus, RulesApproval, FieldFacts, RevisedField, ProjectVerification, ExistingProjectResources, RunView, RunList, DwcaExport, engineErrorCode,
    type DatasetMetadata, type Progress, type RunSummary, type RulesTemplateInfo, type RulesApprovalInfo, type FieldFactsInfo, type ProjectVerificationResult, type ExistingProjectResource, type RunViewInfo, type RunListInfo, type DwcaExportInfo, type PersonInfo
  } from '$lib/engine-protocol';
  import { ENTRY_KINDS, changedAnswers, derivedTermStatements, fieldStatements, formatAuditValue, shortRevision, sourceLabel, unconfirmedFields } from '$lib/run-report';

  let project = $state('');
  let newName = $state('');
  let parentFolder = $state('');
  let folderName = $state('');
  let setupProject = $state('');
  let setupFiles = $state<SourceFile[]>([]);
  let setupMessage = $state('');
  let rulesTemplate = $state<RulesTemplateInfo | null>(null);
  let resourceBindings = $state<Record<string, string>>({});
  let resourceFormats = $state<Record<string, 'csv' | 'parquet'>>({});
  let rulesSaved = $state(false);
  let rulesSha = $state('');
  let selectedRulesSha = $state('');
  let rulesApproval = $state<RulesApprovalInfo | null>(null);
  let rulesConfirmer = $state('');
  let parentRulesSha = $state('');
  let questionField = $state('');
  let facts = $state<FieldFactsInfo | null>(null);
  let answerType = $state('');
  let answerDescription = $state('');
  let answerUnit = $state('');
  let answerMinimum = $state('');
  let answerMaximum = $state('');
  let answerZero = $state('');
  let answerEmptyMeaning = $state('');
  let answerEmptyAsZero = $state(false);
  let answerBasis = $state('');
  let answerReady = $derived(!!facts && !!answerType && !!answerDescription.trim() && !!answerZero
    && (facts.empty === 0 || !!answerEmptyMeaning.trim())
    && (facts.empty === 0 || !answerEmptyAsZero || answerType === 'integer' || answerType === 'number')
    && (!answerMinimum.trim() || Number.isFinite(Number(answerMinimum)))
    && (!answerMaximum.trim() || Number.isFinite(Number(answerMaximum))));
  let resourceProject = $state('');
  let projectResources = $state<ExistingProjectResource[]>([]);
  let resourcesBusy = $state(false);
  let resourcesMessage = $state('');
  let resourcesError = $state('');
  let canConfigureRules = $derived(!!project.trim() && project.trim() === resourceProject && projectResources.length > 0);
  let canRunSelectedRules = $derived(runButtonReady(project, resourceProject, selectedRulesSha));
  let rulesBusy = $state(false);
  let rulesError = $state('');
  let rulesMessage = $state('');
  let bindingsComplete = $derived(resourceBindingsComplete(rulesTemplate?.inputs,
    projectResources.map(resource => ({ imported: true, resourceId: resource.resource_id })),
    resourceBindings, resourceFormats));
  let setupBusy = $state(false);
  let setupError = $state('');
  let setupReady = $derived(!!setupProject && setupFiles.some(file => file.imported));
  let canInitialize = $derived(canInitializeProject(newName, parentFolder, folderName));
  let busy = $state(false);
  let engineVersion = $state('');
  let error = $state('');
  let information = $state('');
  let progress = $state<Progress | null>(null);
  let run = $state<RunSummary | null>(null);
  let verification = $state<ProjectVerificationResult | null>(null);
  let verificationError = $state('');
  let verificationBusy = $state(false);
  let dataset = $state<DatasetMetadata | null>(null);
  let title = $state('');
  let abstractText = $state('');
  let license = $state('');
  let creator = $state({ given_name: '', surname: '', organization: '', orcid: '' });
  let contactIsCreator = $state(true);
  let contact = $state({ given_name: '', surname: '', email: '' });
  let runView = $state<RunViewInfo | null>(null);
  let runList = $state<RunListInfo | null>(null);
  let runListProject = $state('');
  let runListError = $state('');
  let answerKeys = $derived(runList ? changedAnswers(runList) : []);
  let runViewProject = $state('');
  let runViewError = $state('');
  let dwcaExport = $state<DwcaExportInfo | null>(null);
  let exportError = $state('');
  let savedArchive = $state('');
  let statements = $derived(runView ? fieldStatements(runView) : []);
  let notApplied = $derived(runView ? unconfirmedFields(runView) : []);
  let confirmingUser = $state('');
  let stagedSha = $state<string | null>(null);
  let savedDraft = $state(false);
  let currentProject = $state('');

  function invalidateRules() {
    rulesTemplate = null;
    resourceBindings = {};
    resourceFormats = {};
    rulesSaved = false;
    rulesSha = '';
    selectedRulesSha = '';
    rulesApproval = null;
    parentRulesSha = '';
    closeQuestions();
    rulesError = '';
    rulesMessage = '';
    resourceProject = '';
    projectResources = [];
    resourcesMessage = '';
    resourcesError = '';
  }

  function invalidateEditor() {
    verification = null;
    verificationError = '';
    dataset = null;
    stagedSha = null;
    savedDraft = false;
    information = '';
    title = '';
    abstractText = '';
    license = '';
    creator = { given_name: '', surname: '', organization: '', orcid: '' };
    contactIsCreator = true;
    contact = { given_name: '', surname: '', email: '' };
  }

  function metadataEdited() {
    stagedSha = null;
    savedDraft = false;
    information = '';
  }

  function personDraft(person: { given_name: string; surname: string; organization?: string; email?: string; orcid?: string }) {
    return person.surname.trim() ? [person] : [];
  }

  onMount(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    listen<unknown>('engine-progress', ({ payload }) => {
      if (!busy || disposed) return;
      const parsed = ProgressEvent.safeParse(payload);
      if (parsed.success) progress = parsed.data;
      else error = 'Ungültiges Fortschrittsereignis der Engine.';
    }).then(stop => {
      if (disposed) stop();
      else unsubscribe = stop;
    }).catch(e => error = String(e));
    return () => { disposed = true; unsubscribe?.(); };
  });

  async function loadExistingResources() {
    const target = project.trim();
    if (!target) {
      resourcesError = 'Bitte zuerst einen Projektordner auswählen oder einen Projektpfad eintragen.';
      return;
    }
    if (busy || setupBusy || rulesBusy || verificationBusy || resourcesBusy) {
      resourcesError = 'Der Ladevorgang ist derzeit durch eine andere laufende Aktion gesperrt.';
      return;
    }
    resourcesBusy = true;
    invalidateRules();
    error = '';
    resourcesMessage = 'Importierte Projektressourcen werden eingelesen …';
    try {
      const result = ExistingProjectResources.parse(await invoke('list_project_resources', { project: target }));
      if (project.trim() === target) {
        projectResources = result.resources;
        resourceProject = target;
        await loadRunList(target);
        const count = result.resources.length;
        resourcesMessage = count > 0
          ? count + ' importierte Ressource(n) geladen. Die Regeldatei kann konfiguriert werden.'
          : 'Das Projekt wurde gelesen, enthält aber noch keine importierten Ressourcen.';
      }
    } catch (e) {
      if (project.trim() === target) {
        resourcesMessage = '';
        resourcesError = 'Projektressourcen konnten nicht geladen werden: ' + String(e);
      }
    } finally {
      resourcesBusy = false;
    }
  }

  async function chooseExistingProject() {
    if (busy || setupBusy || rulesBusy || verificationBusy || resourcesBusy) return;
    error = '';
    try {
      const selected = await invoke<string | null>('choose_existing_project');
      // Cancellation must preserve the current selection and editor state.
      if (selected) {
        if (selected !== project.trim()) {
          project = selected;
          invalidateEditor();
          invalidateRules();
          run = null;
          progress = null;
        }
        // Re-selecting the same directory must refresh resource discovery too.
        await loadExistingResources();
      }
    } catch (e) {
      error = String(e);
    }
  }

  async function chooseParent() {
    if (busy || setupBusy) return;
    setupError = '';
    try {
      const selected = await invoke<string | null>('choose_project_parent');
      if (selected) parentFolder = selected;
    } catch (e) {
      setupError = String(e);
    }
  }

  async function addSources() {
    if (!setupProject || setupBusy || busy) return;
    setupError = '';
    try {
      const paths = await invoke<string[]>('choose_source_files');
      for (const path of paths) {
        if (!setupFiles.some(file => file.path === path)) {
          setupFiles = [...setupFiles, { path, role: '', imported: false, checksum: '', resourceId: '' }];
        }
      }
    } catch (e) {
      setupError = String(e);
    }
  }

  async function initializeNewProject() {
    if (!canInitialize || busy || setupBusy || setupProject) return;
    setupBusy = true;
    setupError = '';
    setupMessage = '';
    const folder = parentFolder.replace(/[\\/]$/, '');
    const target = folder + (folder.endsWith(':') ? '/' : '/') + folderName.trim();
    try {
      const created = CreatedProject.parse(await invoke('create_project', {
        project: target,
        name: newName.trim()
      }));
      setupProject = created.project_path;
      project = created.project_path;
      invalidateEditor();
      invalidateRules();
      setupMessage = 'Projekt angelegt. Bitte Originaldateien auswählen und deren Rollen festlegen.';
    } catch (e) {
      setupError = String(e);
    } finally {
      setupBusy = false;
    }
  }

  async function importSources() {
    if (!setupProject || busy || setupBusy) return;
    const pending = setupFiles.filter(file => !file.imported);
    if (!importsReady(setupFiles)) {
      setupError = 'Jeder noch nicht importierten Datei muss explizit events oder counts zugeordnet werden.';
      return;
    }
    setupBusy = true;
    setupError = '';
    setupMessage = '';
    try {
      for (const file of pending) {
        const imported = ImportedResource.parse(await invoke('import_project_source', {
          project: setupProject,
          source: file.path,
          role: file.role
        }));
        setupFiles = setupFiles.map(item => item.path === file.path
          ? { ...item, imported: true, checksum: imported.sha256, resourceId: imported.resource_id }
          : item);
      }
      if (project.trim() === setupProject) {
        resourceProject = setupProject;
        projectResources = setupFiles.filter(item => item.imported).map(item => ({
          original_name: sourceFileName(item.path), role: item.role,
          resource_id: item.resourceId, sha256: item.checksum
        }));
      }
      setupMessage = 'Dateien unverändert importiert. Das Projekt kann jetzt konfiguriert werden.';
    } catch (e) {
      setupError = String(e) + ' Erfolgreiche Importe bleiben registriert; fehlgeschlagene Dateien können erneut importiert werden.';
    } finally {
      setupBusy = false;
    }
  }

  function removePendingSource(path: string) {
    setupFiles = setupFiles.filter(file => file.path !== path || file.imported);
  }

  async function chooseRulesTemplate() {
    if (!canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    rulesMessage = '';
    try {
      const result = await invoke<unknown | null>('choose_rules_template');
      if (result) {
        const template = RulesTemplate.parse(result);
        rulesTemplate = template;
        resourceBindings = {};
        resourceFormats = Object.fromEntries(
          template.inputs.map(input => [input.name, input.format])
        );
        rulesSaved = false;
        rulesSha = '';
        selectedRulesSha = '';
        rulesApproval = null;
      }
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  function resetRulesDraft() {
    rulesSaved = false;
    rulesSha = '';
    selectedRulesSha = '';
    rulesApproval = null;
    rulesMessage = '';
  }

  async function saveRulesDraft() {
    if (!rulesTemplate || !bindingsComplete || !canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      const bindings = rulesTemplate.inputs.map(input => ({
        slot: input.name,
        resource_id: resourceBindings[input.name],
        format: resourceFormats[input.name]
      }));
      SavedRulesDraft.parse(await invoke('save_project_rules_draft', {
        project: resourceProject,
        template: rulesTemplate.path,
        bindings
      }));
      rulesSaved = true;
      rulesMessage = 'Regeldatei als bearbeitbarer Projekt-Entwurf gespeichert.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function registerRules() {
    if (!rulesSaved || !canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      const registered = RegisteredRules.parse(await invoke('register_project_rules', {
        project: resourceProject
      }));
      rulesSha = registered.rules_sha256;
      rulesApproval = await readRulesStatus(resourceProject, rulesSha);
      rulesMessage = 'Unveränderliche Regeldatei registriert. Nichts ist bestätigt; vor dem RUN muss eine Person sie bestätigen.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function readRulesStatus(target: string, sha: string): Promise<RulesApprovalInfo> {
    const status = RulesStatus.parse(await invoke('show_project_rules', {
      project: target, rulesSha256: sha
    }));
    return status.approval;
  }

  async function confirmRules() {
    if (!rulesSha || !rulesConfirmer.trim() || !canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      rulesApproval = RulesApproval.parse(await invoke('confirm_project_rules', {
        project: resourceProject,
        rulesSha256: rulesSha,
        confirmedBy: rulesConfirmer.trim(),
        fields: null
      }));
      const open = rulesApproval.fields.filter(field => field.status === 'unresolved').map(field => field.key);
      rulesMessage = 'Regelsatz und alle definierten Felder ausdrücklich bestätigt.' + (open.length
        ? ' Noch offen und daher nicht bestätigt: ' + open.join(', ')
          + ' – bitte „Fragen beantworten“ und das Feld danach einzeln bestätigen.'
        : '');
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  function closeQuestions() {
    questionField = '';
    facts = null;
  }

  /** Open the questions for one field. Only the person's own earlier answer is shown again. */
  async function openQuestions(key: string) {
    if (!rulesSha || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      const result = FieldFacts.parse(await invoke('inspect_project_field', {
        project: resourceProject, rulesSha256: rulesSha, field: key
      }));
      const own = result.definition?.fairmorph.status === 'defined' ? result.definition : null;
      const constraints = (own?.constraints ?? {}) as { minimum?: number; maximum?: number };
      const extension = (own?.fairmorph ?? {}) as Record<string, unknown>;
      const meanings = (extension.missing_meanings ?? {}) as Record<string, string>;
      const converted = ((extension.conversions ?? {}) as Record<string, { meaning: string }>)[''];
      answerType = own ? String(own.type ?? '') : '';
      answerDescription = own ? String(own.description ?? '') : '';
      answerUnit = own ? String(extension.counting_unit ?? '') : '';
      answerMinimum = constraints.minimum !== undefined ? String(constraints.minimum) : '';
      answerMaximum = constraints.maximum !== undefined ? String(constraints.maximum) : '';
      answerZero = own ? String(extension.zero_meaning ?? '') : '';
      answerEmptyAsZero = !!converted;
      answerEmptyMeaning = converted ? converted.meaning : meanings[''] ?? '';
      answerBasis = own ? String(extension.basis ?? '') : '';
      facts = result;
      questionField = key;
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function saveAnswer() {
    if (!facts || !answerReady || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    const parent = rulesSha;
    try {
      const revised = RevisedField.parse(await invoke('answer_project_field', {
        project: resourceProject,
        rulesSha256: parent,
        answer: {
          field: questionField,
          field_type: answerType,
          description: answerDescription,
          counting_unit: answerUnit.trim() || null,
          minimum: answerMinimum.trim() ? Number(answerMinimum) : null,
          maximum: answerMaximum.trim() ? Number(answerMaximum) : null,
          zero_meaning: answerZero,
          empty_meaning: facts.empty > 0 ? answerEmptyMeaning : null,
          empty_as_zero: facts.empty > 0 && answerEmptyAsZero,
          basis: answerBasis.trim() || null
        }
      }));
      rulesSha = revised.rules_sha256;
      parentRulesSha = revised.parent_sha256;
      selectedRulesSha = '';
      rulesApproval = await readRulesStatus(resourceProject, rulesSha);
      closeQuestions();
      rulesMessage = 'Antwort zu ' + revised.field.key + ' als neue Revision der Regeldatei gespeichert. Sie zählt, sobald sie bestätigt ist; danach die neue Revision auswählen.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function confirmField(key: string) {
    if (!rulesSha || !rulesConfirmer.trim() || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      rulesApproval = RulesApproval.parse(await invoke('confirm_project_rules', {
        project: resourceProject, rulesSha256: rulesSha,
        confirmedBy: rulesConfirmer.trim(), fields: [key]
      }));
      rulesMessage = 'Feld ' + key + ' ausdrücklich bestätigt.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function selectRules() {
    if (!rulesSha || !canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      const selected = SelectedRules.parse(await invoke('select_registered_rules', {
        project: resourceProject,
        rulesSha256: rulesSha
      }));
      selectedRulesSha = selected.active_rules_sha256;
      rulesMessage = 'Regeldatei aktiv. Ein RUN wird nicht automatisch gestartet.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function checkEngine() {
    busy = true;
    error = '';
    try {
      const response = HandshakeResult.parse(await invoke('engine_handshake'));
      for (const command of [
        'init-project', 'import-resource', 'register-rules', 'show-rules', 'confirm-rules', 'inspect-field', 'revise-field', 'select-rules', 'run', 'show-dataset-metadata',
        'stage-dataset-metadata', 'approve-dataset-metadata'
      ]) {
        if (!response.commands.includes(command)) {
          throw new Error('Engine unterstützt ' + command + ' nicht.');
        }
      }
      engineVersion = response.engine_version;
    } catch (e) {
      engineVersion = '';
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function loadDataset() {
    if (busy || !project.trim()) return;
    busy = true;
    error = '';
    information = '';
    stagedSha = null;
    savedDraft = false;
    const target = project.trim();
    try {
      const response = DatasetMetadataStatus.parse(
        await invoke('dataset_metadata_status', { project: target })
      );
      dataset = response;
      currentProject = target;
      title = response.title ?? '';
      const metadata = response.metadata;
      abstractText = metadata?.abstract ?? '';
      license = metadata?.license ?? '';
      const first = (people?: PersonInfo[]) => people?.[0];
      const savedCreator = first(metadata?.creators);
      const savedContact = first(metadata?.contacts);
      creator = {
        given_name: savedCreator?.given_name ?? '', surname: savedCreator?.surname ?? '',
        organization: savedCreator?.organization ?? '', orcid: savedCreator?.orcid ?? ''
      };
      contactIsCreator = !savedContact || JSON.stringify(savedContact) === JSON.stringify(savedCreator);
      contact = {
        given_name: savedContact?.given_name ?? '', surname: savedContact?.surname ?? '',
        email: savedContact?.email ?? ''
      };
    } catch (e) {
      invalidateEditor();
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function saveDraft() {
    if (busy || !dataset || project.trim() !== currentProject) return;
    busy = true;
    error = '';
    information = '';
    stagedSha = null;
    savedDraft = false;
    try {
      const creators = personDraft(creator);
      await invoke('save_dataset_metadata_draft', {
        project: currentProject,
        draft: {
          title,
          abstract_text: abstractText,
          license: license || null,
          creators,
          contacts: contactIsCreator ? creators : personDraft(contact),
          parent_revision_sha256: dataset.revision_sha256
        }
      });
      savedDraft = true;
      information = 'Entwurf gespeichert, noch nicht registriert oder bestätigt.';
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function stageDraft() {
    if (!savedDraft || busy || project.trim() !== currentProject) return;
    busy = true;
    error = '';
    stagedSha = null;
    try {
      const staged = StagedDatasetMetadata.parse(
        await invoke('stage_dataset_metadata', { project: currentProject })
      );
      stagedSha = staged.revision_sha256;
      information = 'Unveränderliche Revision registriert, aber noch nicht freigegeben.';
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function confirmDraft() {
    if (!stagedSha || !confirmingUser.trim() || busy || project.trim() !== currentProject) return;
    busy = true;
    error = '';
    const revision = stagedSha;
    try {
      const approved = ApprovedDatasetMetadata.parse(
        await invoke('confirm_dataset_metadata', {
          project: currentProject,
          revisionSha256: revision,
          confirmedBy: confirmingUser.trim()
        })
      );
      dataset = approved;
      title = approved.title;
      stagedSha = null;
      savedDraft = false;
      information = 'Revision ausdrücklich bestätigt und jetzt für neue RUNs aktiv.';
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function verifyCurrentProject() {
    const target = project.trim();
    if (!target || busy || setupBusy || rulesBusy || verificationBusy) return;
    verificationBusy = true;
    verification = null;
    verificationError = '';
    try {
      const result = ProjectVerification.parse(await invoke('verify_project', { project: target }));
      // Never display a result belonging to a project that the user has since changed.
      if (project.trim() === target) verification = result;
    } catch (e) {
      if (project.trim() === target) verificationError = String(e);
    } finally {
      verificationBusy = false;
    }
  }

  async function startRun() {
    if (!canRunSelectedRules || busy || setupBusy || rulesBusy || verificationBusy || !!stagedSha) return;
    busy = true;
    error = '';
    run = null;
    verification = null;
    verificationError = '';
    progress = null;
    const target = project.trim();
    runView = null;
    runViewError = '';
    dwcaExport = null;
    exportError = '';
    savedArchive = '';
    try {
      run = RunResult.parse(await invoke('run_project', { project: target }));
      await loadRunView(target, run.run_id);
      await loadRunList(target);
    } catch (e) {
      const message = String(e);
      if (engineErrorCode(message) === 'approval_required') {
        error = 'Bestätigung erforderlich: Die Engine startet keinen RUN, solange der Regelsatz oder ein verwendetes Feld unbestätigt ist. '
          + message.replace(/^(?:Error: )?approval_required: /, '');
        try {
          if (target === resourceProject && selectedRulesSha) {
            rulesApproval = await readRulesStatus(target, selectedRulesSha);
          }
        } catch {
          // The status view is informative only; the RUN error stays visible.
        }
      } else {
        error = message;
      }
    } finally {
      busy = false;
    }
  }

  async function loadRunList(target: string) {
    runListError = '';
    try {
      const list = RunList.parse(await invoke('list_runs', { project: target }));
      if (project.trim() === target) {
        runList = list;
        runListProject = target;
      }
    } catch (e) {
      if (project.trim() === target) runListError = String(e);
    }
  }

  async function openRun(runId: string) {
    const target = project.trim();
    if (!target || busy) return;
    busy = true;
    runViewError = '';
    dwcaExport = null;
    exportError = '';
    savedArchive = '';
    try {
      await loadRunView(target, runId);
    } finally {
      busy = false;
    }
  }

  async function loadRunView(target: string, runId: string) {
    try {
      const view = RunView.parse(await invoke('show_run', { project: target, runId }));
      if (project.trim() === target) {
        runView = view;
        runViewProject = target;
      }
    } catch (e) {
      if (project.trim() === target) runViewError = String(e);
    }
  }

  async function exportArchive() {
    if (!runView || busy || project.trim() !== runViewProject) return;
    busy = true;
    exportError = '';
    dwcaExport = null;
    savedArchive = '';
    const target = runViewProject;
    try {
      const exported = DwcaExport.parse(await invoke('export_dwca', { project: target, runId: runView.run_id }));
      if (project.trim() === target) dwcaExport = exported;
    } catch (e) {
      exportError = String(e);
    } finally {
      busy = false;
    }
  }

  async function saveArchive() {
    if (!dwcaExport || busy || project.trim() !== runViewProject) return;
    busy = true;
    exportError = '';
    try {
      const saved = await invoke<string | null>('save_export_archive', {
        project: runViewProject, exportId: dwcaExport.export_id
      });
      if (saved) savedArchive = saved;
    } catch (e) {
      exportError = String(e);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>FAIRmorph Workbench</title></svelte:head>
<main>
  <h1>FAIRmorph Workbench</h1>
  <p class="intro">Proof of Concept · Regeldateien mit bestätigten Felddefinitionen und nachvollziehbaren RUNs.</p>

  <section aria-labelledby="engine-title">
    <h2 id="engine-title">Engine-Verbindung</h2>
    <button disabled={busy} onclick={checkEngine}>Verbindung prüfen</button>
    {#if engineVersion}<p>Engine-Version: <code>{engineVersion}</code></p>{/if}
  </section>

  <section aria-labelledby="setup-title">
    <h2 id="setup-title">Neues Projekt · Einrichtung</h2>
    <p class="note">Vorhandene FAIRmorph-Engine: Projekt initialisieren, Originaldateien importieren und technische Rollen ausdrücklich zuweisen. Keine automatische wissenschaftliche Freigabe.</p>
    <label for="setup-name">Projektname</label>
    <input id="setup-name" bind:value={newName} disabled={setupBusy || !!setupProject} placeholder="Mein Forschungsprojekt" />
    <label for="setup-parent">Übergeordnetes Verzeichnis</label>
    <div class="setup-inline">
      <input id="setup-parent" bind:value={parentFolder} disabled={setupBusy || !!setupProject} placeholder="Absoluter Pfad zum Speicherort" />
      <button onclick={chooseParent} disabled={setupBusy || !!setupProject || busy}>Ordner auswählen</button>
    </div>
    <label for="setup-folder">Name des neuen Projektordners</label>
    <input id="setup-folder" bind:value={folderName} disabled={setupBusy || !!setupProject} placeholder="MeinProjekt.fairmorph" />
    <button onclick={initializeNewProject} disabled={!canInitialize || setupBusy || !!setupProject || busy}>
      {setupBusy ? 'Engine arbeitet …' : 'Projekt anlegen'}
    </button>
    {#if setupProject}
      <p role="status"><strong>Projekt angelegt:</strong> <code>{setupProject}</code></p>
      <h3>Originaldateien und Ressourcenrollen</h3>
      <p class="note">Jede Originaldatei braucht eine ausdrücklich gewählte Rolle. Die Rollen <code>events</code> und <code>counts</code> sind zunächst technische Ressourcenbezeichnungen, keine bestätigte wissenschaftliche Entity-Zuordnung.</p>
      <button onclick={addSources} disabled={setupBusy || busy}>Dateien auswählen</button>
      {#each setupFiles as file (file.path)}
        <div class="source-row">
          <div class="source-info">
            <strong>{sourceFileName(file.path)}</strong>
            <span class="note">{file.path}</span>
            {#if file.imported}
              <span class="note">Importiert · SHA-256: <code>{file.checksum}</code></span>
            {/if}
          </div>
          <label>
            <span>Rolle</span>
            <select disabled={file.imported || setupBusy} value={file.role}
              onchange={(event) => {
                const role = event.currentTarget.value as '' | 'events' | 'counts';
                setupFiles = setupFiles.map(item => item.path === file.path ? { ...item, role } : item);
              }}>
              <option value="">Bitte wählen</option>
              <option value="events">events – Ereignisse</option>
              <option value="counts">counts – Zählungen</option>
            </select>
          </label>
          {#if !file.imported}
            <button onclick={() => removePendingSource(file.path)} disabled={setupBusy}>Entfernen</button>
          {/if}
        </div>
      {/each}
      <button onclick={importSources} disabled={setupBusy || busy || !importsReady(setupFiles)}>
        Originaldateien importieren
      </button>
      {#if setupReady}
        <p class="note">Das Projekt ist initialisiert und enthält importierte Ressourcen. Für einen RUN muss anschließend eine Regeldatei registriert, bestätigt und ausgewählt werden.</p>
      {/if}
    {/if}
    {#if setupMessage}<p role="status">{setupMessage}</p>{/if}
    {#if setupError}<p role="alert" class="error">{setupError}</p>{/if}
  </section>

  <section aria-labelledby="project-title">
    <h2 id="project-title">Projekt</h2>
    <label for="project">Projektverzeichnis</label>
    <div class="setup-inline">
      <input id="project" type="text" bind:value={project}
        disabled={busy || setupBusy || rulesBusy || verificationBusy || resourcesBusy}
        oninput={() => { invalidateEditor(); invalidateRules(); run = null; progress = null; }}
        placeholder="/pfad/zum/fairmorph-projekt" autocomplete="off" />
      <button onclick={chooseExistingProject}
        disabled={busy || setupBusy || rulesBusy || verificationBusy || resourcesBusy}>Projektordner auswählen</button>
    </div>
    <p class="note">Bestehenden Projektordner mit <code>project.json</code> auswählen oder den Pfad manuell eingeben. Nur der Projektpfad wird an den Engine-Prozess übergeben. Fachliche Werte
      werden ausschließlich in Projektdateien gespeichert und von der Engine selbst gelesen.</p>
    <button type="button" onclick={loadExistingResources} disabled={resourcesBusy}>
      {resourcesBusy ? 'Ressourcen werden geladen …' : 'Projektressourcen laden'}
    </button>
    {#if resourcesMessage}<p role="status">{resourcesMessage}</p>{/if}
    {#if resourcesError}<p role="alert" class="error">{resourcesError}</p>{/if}
    {#if busy || setupBusy || rulesBusy || verificationBusy}
      <p class="note" role="status">Während einer anderen Engine-Aktion ist das Laden von Projektressourcen nicht möglich.</p>
    {/if}

    {#if !resourcesMessage && !resourcesError}
      <p class="note">Nach der Projektauswahl werden importierte Ressourcen geladen. Bei manueller Pfadeingabe bitte „Projektressourcen laden“ wählen.</p>
    {/if}
    <button onclick={loadDataset} disabled={busy || !project.trim()}>Projektmetadaten laden</button>
  </section>

  {#if canConfigureRules}
    <section aria-labelledby="rules-title">
      <h2 id="rules-title">Regeldatei konfigurieren</h2>
      <p class="note">Eine Regeldatei (<code>fairmorph.rules/1</code>) enthält Felddefinitionen und deklarative Schritte. Hier wird eine vorbereitete Vorlage gewählt und jede Eingangsressource ausdrücklich mit einer importierten Datei verknüpft. Die Workbench ändert keine Felddefinition und interpretiert keine Daten.</p>
      <button onclick={chooseRulesTemplate} disabled={busy || setupBusy || rulesBusy}>Regeldatei-Vorlage auswählen (JSON)</button>
      {#if rulesTemplate}
        <p><strong>Vorlage:</strong> <code>{rulesTemplate.path}</code></p>
        <p class="note">{rulesTemplate.steps} Schritte · {rulesTemplate.fields} Felddefinitionen · Ausgaben: {rulesTemplate.outputs.join(', ')}</p>
        {#each rulesTemplate.inputs as input (input.name)}
          <div class="source-row">
            <div class="source-info"><strong>Eingang: {input.name}</strong><span class="note">Vorlagenformat: {input.format}</span></div>
            <label>
              <span>Importierte Datei</span>
              <select value={resourceBindings[input.name] ?? ''} disabled={rulesBusy || !!rulesSha}
                onchange={event => {
                  resourceBindings = { ...resourceBindings, [input.name]: event.currentTarget.value };
                  resetRulesDraft();
                }}>
                <option value="">Bitte ausdrücklich zuordnen</option>
                {#each projectResources as resource (resource.resource_id)}
                  <option value={resource.resource_id}>{resource.original_name} ({resource.role})</option>
                {/each}
              </select>
            </label>
            <label>
              <span>Quellformat</span>
              <select value={resourceFormats[input.name] ?? input.format} disabled={rulesBusy || !!rulesSha}
                onchange={event => {
                  resourceFormats = { ...resourceFormats, [input.name]: event.currentTarget.value as 'csv' | 'parquet' };
                  resetRulesDraft();
                }}>
                <option value="csv">CSV</option>
                <option value="parquet">Parquet</option>
              </select>
            </label>
          </div>
        {/each}
        <button onclick={saveRulesDraft} disabled={!bindingsComplete || rulesBusy || busy || setupBusy || !!rulesSha}>1. Entwurf speichern</button>
        <button onclick={registerRules} disabled={!rulesSaved || rulesBusy || busy || setupBusy || !!rulesSha}>2. Regeldatei registrieren</button>
        {#if rulesSha}
          <p class="note">Registrierte Regeldatei (SHA-256): <code>{rulesSha}</code></p>
          {#if parentRulesSha}<p class="note">Revision von <code>{parentRulesSha}</code></p>{/if}
        {/if}
        {#if rulesApproval && rulesApproval.rules_sha256 === rulesSha}
          <h3>Bestätigungsstatus</h3>
          <p>Regelsatz: {#if rulesApproval.rule_set.confirmation}<strong>bestätigt</strong> von {rulesApproval.rule_set.confirmation.confirmed_by} ({rulesApproval.rule_set.confirmation.confirmed_at}){:else}<strong>unbestätigt</strong>{/if}</p>
          {#if rulesApproval.fields.length}
            <table>
              <thead><tr><th>Feld</th><th>Stand</th><th>Verwendet von</th><th>Bestätigung</th><th></th></tr></thead>
              <tbody>
                {#each rulesApproval.fields as field (field.key)}
                  <tr>
                    <td><code>{field.key}</code></td>
                    <td>{field.status === 'defined' ? 'definiert' : 'offen'}</td>
                    <td>{field.used_by.length ? field.used_by.join(', ') : '–'}</td>
                    <td>{field.confirmation ? field.confirmation.confirmed_by + ' (' + field.confirmation.confirmed_at + ')' : 'unbestätigt'}</td>
                    <td>
                      {#if field.used_by.length}
                        <button onclick={() => openQuestions(field.key)} disabled={rulesBusy || busy}>
                          {field.status === 'unresolved' ? 'Fragen beantworten' : 'Antwort ändern'}
                        </button>
                      {/if}
                      {#if field.status === 'defined' && !field.confirmation}
                        <button onclick={() => confirmField(field.key)} disabled={!rulesConfirmer.trim() || rulesBusy || busy}>Feld bestätigen</button>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
            <p class="note">Offene Felder können nicht bestätigt werden. Nur bestätigte Felder werden auf die Daten angewendet; Felder, die kein Schritt verwendet, blockieren den RUN nicht.</p>
          {:else}
            <p class="note">Die Regeldatei enthält keine Felddefinitionen.</p>
          {/if}
          {#if facts && questionField}
            <div class="question" aria-labelledby="question-title">
              <h3 id="question-title">Fragen zu <code>{questionField}</code></h3>
              <p class="note">Die Werte stammen unverändert aus der importierten Datei. Die Workbench schlägt keine Antwort vor; Ihre Antwort zählt, sobald Sie sie bestätigen.</p>
              <p>{facts.cells} Zellen · <strong>{facts.zero}</strong> mit <code>0</code> · <strong>{facts.empty}</strong> leer · {facts.distinct_values} verschiedene Werte</p>
              {#if facts.samples.length}
                <table>
                  <thead><tr><th>Beispielwert</th><th>Anzahl</th></tr></thead>
                  <tbody>
                    {#each facts.samples as sample (sample.value)}
                      <tr><td><code>{sample.value}</code></td><td>{sample.count}</td></tr>
                    {/each}
                  </tbody>
                </table>
              {/if}
              <label for="answer-description">Was enthält das Feld, was wird gezählt?</label>
              <input id="answer-description" type="text" bind:value={answerDescription} disabled={rulesBusy} />
              <label for="answer-unit">Zähleinheit (optional, z. B. Individuen)</label>
              <input id="answer-unit" type="text" bind:value={answerUnit} disabled={rulesBusy} />
              <label for="answer-zero">Was bedeutet <code>0</code>?</label>
              <select id="answer-zero" bind:value={answerZero} disabled={rulesBusy}>
                <option value="">Bitte wählen</option>
                <option value="measured_value">Messwert wie jeder andere – keine Aussage über Vorkommen (z. B. 0 mm Regen)</option>
                <option value="absence">Gezählt, keine gefunden – im untersuchten Bereich nicht festgestellt</option>
                <option value="not_applicable">Trifft nicht zu</option>
                <option value="unknown">Unbekannt</option>
                <option value="other">Andere Bedeutung</option>
              </select>
              {#if facts.empty > 0}
                <fieldset>
                  <legend>Was bedeutet eine leere Zelle?</legend>
                  <label class="inline"><input type="radio" name="answer-empty-kind" value={false} bind:group={answerEmptyAsZero} disabled={rulesBusy} />
                    Kein Wert erfasst – bleibt fehlend, nicht 0</label>
                  <label class="inline"><input type="radio" name="answer-empty-kind" value={true} bind:group={answerEmptyAsZero} disabled={rulesBusy} />
                    Keine vorhanden – wird als <code>0</code> gelesen (bestätigte Umwandlung)</label>
                  <label for="answer-empty">Bedeutung in Ihren Worten</label>
                  <input id="answer-empty" type="text" bind:value={answerEmptyMeaning} disabled={rulesBusy} />
                  {#if answerEmptyAsZero}
                    <p class="note">Ein neuer RUN wandelt genau die {facts.empty} leeren Zellen in <code>0</code> um; das Audit listet jede mit
                      Datei, Zeile und Spalte, vorher leer, nachher <code>0</code>. Frühere RUNs bleiben unverändert.
                      {#if answerType && answerType !== 'integer' && answerType !== 'number'}<strong>Nur für einen Zahlen-Datentyp möglich.</strong>{/if}</p>
                  {/if}
                </fieldset>
              {/if}
              <label for="answer-type">Welche Werte sind gültig? Datentyp</label>
              <select id="answer-type" bind:value={answerType} disabled={rulesBusy}>
                <option value="">Bitte wählen</option>
                <option value="integer">Ganze Zahl</option>
                <option value="number">Zahl mit Dezimalstellen</option>
                <option value="string">Text</option>
                <option value="date">Datum (JJJJ-MM-TT)</option>
                <option value="boolean">Ja/Nein</option>
              </select>
              {#if answerType === 'integer' || answerType === 'number'}
                <div class="setup-inline">
                  <label>Minimum (optional)<input type="text" inputmode="decimal" bind:value={answerMinimum} disabled={rulesBusy} /></label>
                  <label>Maximum (optional)<input type="text" inputmode="decimal" bind:value={answerMaximum} disabled={rulesBusy} /></label>
                </div>
              {/if}
              <label for="answer-basis">Grundlage der Antwort (optional, z. B. Datensatzdokumentation)</label>
              <input id="answer-basis" type="text" bind:value={answerBasis} disabled={rulesBusy} />
              <button onclick={saveAnswer} disabled={!answerReady || rulesBusy || busy}>Antwort als neue Revision speichern</button>
              <button onclick={closeQuestions} disabled={rulesBusy}>Abbrechen</button>
              <p class="note">Werte außerhalb der Grenzen bleiben unverändert und werden im Audit als Befund gemeldet; Werte, die nicht zum Datentyp passen, werden abgelehnt und mit ihrem Originalwert aufgeführt.</p>
            </div>
          {/if}
          <label for="rules-confirmer">Bestätigende Person</label>
          <input id="rules-confirmer" type="text" bind:value={rulesConfirmer} disabled={rulesBusy || busy} autocomplete="name" />
          <button onclick={confirmRules} disabled={!rulesConfirmer.trim() || rulesBusy || busy || setupBusy}>3. Regeldatei als Ganzes bestätigen</button>
          <p class="note">Bestätigt den Regelsatz und jede definierte Felddefinition dieser Revision mit Namen und Zeitpunkt.</p>
        {/if}
        <button onclick={selectRules} disabled={!rulesSha || rulesBusy || busy || setupBusy || !!selectedRulesSha}>4. Regeldatei auswählen</button>
        {#if selectedRulesSha}<p role="status">Regeldatei ausgewählt. Der RUN kann unten separat gestartet werden.</p>{/if}
      {/if}
      {#if rulesMessage}<p role="status">{rulesMessage}</p>{/if}
      {#if rulesError}<p role="alert" class="error">{rulesError}</p>{/if}
    </section>
  {/if}

  <section aria-labelledby="metadata-title">
    <h2 id="metadata-title">Datensatz-Metadaten · neue Revision</h2>
    <p class="note">Titel, Personen, Kurzbeschreibung und Lizenz beschreiben den Datensatz im EML eines Exports.
      Für ein Darwin Core Archive braucht EML mindestens eine erstellende Person und eine Kontaktperson.</p>
    {#if dataset && project.trim() === currentProject}
      <p>Aktueller Status: {dataset.status === 'approved' ? 'bestätigt' : 'noch keine Datensatz-Metadaten bestätigt'}</p>
      {#if dataset.revision_sha256}
        <p class="note">Aktive Revision: <code>{dataset.revision_sha256}</code></p>
      {/if}
      <label for="title">Datensatztitel</label>
      <input id="title" type="text" bind:value={title} maxlength="255" disabled={busy} oninput={metadataEdited} />
      <label for="abstract">Kurzbeschreibung (optional)</label>
      <textarea id="abstract" rows="3" bind:value={abstractText} disabled={busy} oninput={metadataEdited}></textarea>
      <label for="license">Lizenz des Datensatzes (optional)</label>
      <select id="license" bind:value={license} disabled={busy} onchange={metadataEdited}>
        <option value="">Keine Angabe</option>
        <option value="https://creativecommons.org/publicdomain/zero/1.0/legalcode">CC0 1.0</option>
        <option value="https://creativecommons.org/licenses/by/4.0/legalcode">CC BY 4.0</option>
        <option value="https://creativecommons.org/licenses/by-nc/4.0/legalcode">CC BY-NC 4.0</option>
      </select>
      <fieldset>
        <legend>Erstellende Person</legend>
        <label for="creator-given">Vorname (optional)</label>
        <input id="creator-given" type="text" bind:value={creator.given_name} disabled={busy} oninput={metadataEdited} />
        <label for="creator-surname">Nachname</label>
        <input id="creator-surname" type="text" bind:value={creator.surname} disabled={busy} oninput={metadataEdited} />
        <label for="creator-organization">Organisation (optional)</label>
        <input id="creator-organization" type="text" bind:value={creator.organization} disabled={busy} oninput={metadataEdited} />
        <label for="creator-orcid">ORCID (optional, z. B. 0000-0002-1825-0097)</label>
        <input id="creator-orcid" type="text" bind:value={creator.orcid} disabled={busy} oninput={metadataEdited} />
      </fieldset>
      <label class="inline"><input type="checkbox" bind:checked={contactIsCreator} disabled={busy} onchange={metadataEdited} />
        Die erstellende Person ist auch die Kontaktperson</label>
      {#if !contactIsCreator}
        <fieldset>
          <legend>Kontaktperson</legend>
          <label for="contact-given">Vorname (optional)</label>
          <input id="contact-given" type="text" bind:value={contact.given_name} disabled={busy} oninput={metadataEdited} />
          <label for="contact-surname">Nachname</label>
          <input id="contact-surname" type="text" bind:value={contact.surname} disabled={busy} oninput={metadataEdited} />
          <label for="contact-email">E-Mail (optional)</label>
          <input id="contact-email" type="email" bind:value={contact.email} disabled={busy} oninput={metadataEdited} />
        </fieldset>
      {/if}
      <button disabled={busy || title.trim().length < 5 || title.trim().length > 255}
        onclick={saveDraft}>1. Entwurf speichern</button>
      <button disabled={busy || !savedDraft} onclick={stageDraft}>2. Revision registrieren</button>
      {#if stagedSha}
        <p class="note">Vorgeschlagene Revision: <code>{stagedSha}</code></p>
        <label for="confirming-user">Verantwortliche Person</label>
        <input id="confirming-user" type="text" bind:value={confirmingUser} disabled={busy} />
        <button disabled={busy || !confirmingUser.trim()} onclick={confirmDraft}>
          3. Diese Revision ausdrücklich bestätigen
        </button>
      {/if}
      {#if information}<p role="status">{information}</p>{/if}
    {:else}
      <p class="note">Zuerst vorhandene Projektmetadaten laden. Kein automatischer Freigabeakt.</p>
    {/if}
  </section>

  <section aria-labelledby="run-title">
    <h2 id="run-title">RUN/2 ausführen</h2>
    <button disabled={!canRunSelectedRules || busy || setupBusy || rulesBusy || verificationBusy || !!stagedSha}
      onclick={startRun}>{busy ? 'Engine arbeitet …' : canRunSelectedRules ? 'RUN starten' : 'Regeldatei auswählen, um RUN zu starten'}</button>
    {#if !canRunSelectedRules}
      <p class="note" role="status">Noch nicht RUN-bereit: Im aktuellen Projekt zuerst eine Regeldatei-Vorlage auswählen, die Ressourcen zuordnen, die Regeldatei registrieren und auswählen.</p>
    {/if}
    <p class="note">Die Engine prüft, ob Regelsatz und verwendete Felder der ausgewählten Regeldatei bestätigt sind, und fixiert
      Bestätigungen und die bestätigte Revision der Datensatz-Metadaten im neuen RUN-Snapshot. Unbestätigte Entwürfe bleiben unwirksam.</p>
    <div>
      <button disabled={!project.trim() || busy || setupBusy || rulesBusy || verificationBusy}
        onclick={verifyCurrentProject}>{verificationBusy ? 'Integrität wird geprüft …' : 'Projektintegrität prüfen'}</button>
      <span class="note">Unabhängig vom RUN; prüft das aktuelle Projekt, ohne einen RUN zu starten.</span>
    </div>
    {#if verification && verification.project_path === project.trim()}
      <div role="status" aria-label="Ergebnis der Projektintegritätsprüfung">
        <p><strong>Integrität bestätigt:</strong> {verification.status}</p>
        <p>Projekt: <code>{verification.project_path}</code></p>
        <p>Quellobjekte: <strong>{verification.source_objects}</strong> · Abgeschlossene RUNs: <strong>{verification.completed_runs}</strong> · Exporte: <strong>{verification.exports}</strong></p>
        <p class="note">Technische Integrität geprüft; keine Aussage über fachliche oder wissenschaftliche Validität.</p>
      </div>
    {/if}
    {#if verificationError}<p role="alert" class="error">Integritätsprüfung fehlgeschlagen: {verificationError}</p>{/if}
    {#if progress}<p role="status">{progress.stage}: {progress.percentage}% — {progress.message}</p>{/if}
    {#if run}
      <div aria-live="polite">
        <h3>RUN abgeschlossen</h3>
        <p>RUN-ID: <code>{run.run_id}</code></p>
        <table>
          <thead><tr><th>Ausgabetabelle</th><th>Zeilen</th><th>Spalten</th></tr></thead>
          <tbody>
            {#each run.outputs as output}
              <tr><td>{output.name}</td><td>{output.rows}</td><td>{output.columns.join(', ')}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    {#if runList && runListProject === project.trim() && runList.runs.length}
      <section aria-labelledby="runs-title" class="inner">
        <h3 id="runs-title">RUNs dieses Projekts</h3>
        <p class="note">Jeder RUN bleibt, wie er ist. Eine geänderte Antwort führt zu einem neuen RUN mit neuer Antwort-Revision.</p>
        <table>
          <thead><tr><th>Gestartet</th><th>Regeldatei</th><th>Antwort-Revisionen</th><th>geändert · abgelehnt · Befunde</th><th></th></tr></thead>
          <tbody>
            {#each [...runList.runs].reverse() as listed (listed.run_id)}
              {#if listed.intact}
                <tr>
                  <td>{listed.started_at}{#if runView?.run_id === listed.run_id} <strong>(angezeigt)</strong>{/if}</td>
                  <td><code>{shortRevision(listed.rules_sha256)}</code></td>
                  <td>
                    {#each listed.fields.filter(field => answerKeys.includes(field.key)) as field}
                      <div><code>{field.key}</code>: <code>{shortRevision(field.revision)}</code>{#if field.changed} · {field.changed} umgewandelt{/if}</div>
                    {:else}–{/each}
                  </td>
                  <td>{listed.counts.changed} · {listed.counts.rejected} · {listed.counts.finding}</td>
                  <td><button onclick={() => openRun(listed.run_id)} disabled={busy}>Anzeigen</button></td>
                </tr>
              {:else}
                <tr><td colspan="5"><code>{listed.run_id}</code>: <span class="error">nicht intakt – {listed.problem}</span></td></tr>
              {/if}
            {/each}
          </tbody>
        </table>
        {#if !answerKeys.length}<p class="note">Alle RUNs verwenden dieselben Antwort-Revisionen.</p>{/if}
      </section>
    {/if}
    {#if runListError}<p role="alert" class="error">RUN-Liste nicht verfügbar: {runListError}</p>{/if}
    {#if runViewError}<p role="alert" class="error">RUN-Ansicht nicht verfügbar: {runViewError}</p>{/if}
    {#if runView && runViewProject === project.trim()}
      <section aria-labelledby="result-title" class="inner">
        <h3 id="result-title">Ergebnis in Worten</h3>
        <p role="status"><strong>RUN verifiziert:</strong> Die Engine hat den RUN aus den unveränderten Originalen und der
          bestätigten Regeldatei nachgerechnet; Ausgaben, Audit und Bestätigungen stimmen überein.</p>
        <p class="note">Regeldatei <code>{shortRevision(runView.rules_sha256)}</code> · Regelsatz-Revision
          <code>{shortRevision(runView.approval.rule_set.revision)}</code>
          {#if runView.approval.rule_set.confirmation}, bestätigt von {runView.approval.rule_set.confirmation.confirmed_by}
            am {runView.approval.rule_set.confirmation.confirmed_at}{/if}</p>
        {#each statements as statement}
          <div class="statement">
            <p><strong><code>{statement.key}</code></strong> · Antwort-Revision <code>{shortRevision(statement.revision)}</code>
              {#if statement.confirmedBy}, bestätigt von {statement.confirmedBy} am {statement.confirmedAt}{/if}</p>
            <ul>{#each statement.sentences as sentence}<li>{sentence}</li>{/each}</ul>
          </div>
        {/each}
        {#if notApplied.length}
          <p class="note">Definiert, aber nicht bestätigt und daher nicht angewendet: {notApplied.join(', ')}</p>
        {/if}
        <ul>
          {#each runView.steps as step}
            <li><strong>{step.purpose ?? step.step_id}</strong> – {step.records_left_out} Datensätze ausgelassen,
              {step.values_changed} Werte geändert.</li>
          {/each}
        </ul>
        <p>Insgesamt: {runView.counts.changed} geänderte Werte · {runView.counts.rejected} abgelehnte Werte ·
          {runView.counts.finding} Werte außerhalb einer bestätigten Grenze. Nichts wurde stillschweigend geändert:
          Jede Änderung, jede Ablehnung und jeder Befund steht einzeln im Audit.</p>
      </section>

      <section aria-labelledby="audit-title" class="inner">
        <h3 id="audit-title">Audit</h3>
        <h4>Je Feld</h4>
        <table>
          <thead><tr><th>Feld</th><th>gelesen</th><th>geändert</th><th>unverändert</th><th>abgelehnt</th><th>außerhalb Grenzen</th></tr></thead>
          <tbody>
            {#each runView.fields.filter(field => field.read !== undefined) as field}
              <tr><td><code>{field.key}</code></td><td>{field.read}</td><td>{field.changed ?? 0}</td>
                <td>{(field.valid ?? 0) + (field.missing ?? 0)}</td><td>{field.rejected}</td><td>{field.findings}</td></tr>
            {/each}
          </tbody>
        </table>
        <p class="note">Beim Lesen ändert die Engine nur, was eine bestätigte Umwandlung vorsieht, und listet jede solche Zelle:
          Fehlwerte bleiben sonst fehlend, nicht lesbare Werte werden abgelehnt, Werte außerhalb einer Grenze bleiben unverändert
          und werden als Befund gelistet.</p>
        <h4>Je Schritt</h4>
        <table>
          <thead><tr><th>Schritt</th><th>Datensätze ein</th><th>aus</th><th>ausgelassen</th><th>Werte geändert</th></tr></thead>
          <tbody>
            {#each runView.steps as step}
              <tr><td><code>{step.step_id}</code> <span class="note">{step.operator}</span></td>
                <td>{step.input_rows.join(' + ')}</td><td>{step.output_rows}</td><td>{step.records_left_out}</td><td>{step.values_changed}</td></tr>
            {/each}
          </tbody>
        </table>
        <h4>Einzelne Einträge</h4>
        {#if runView.entries_total === 0}
          <p>Keine Einträge: Kein Wert wurde geändert oder abgelehnt, und kein Wert liegt außerhalb einer bestätigten Grenze.</p>
        {:else}
          {#if runView.entries.length < runView.entries_total}
            <p class="note">Die ersten {runView.entries.length} von {runView.entries_total} Einträgen. Filtern und Blättern sind geplant.</p>
          {/if}
          <table>
            <thead><tr><th>Art</th><th>Regel</th><th>Datei</th><th>Zeile</th><th>Spalte</th><th>vorher</th><th>nachher</th><th>Hinweis</th></tr></thead>
            <tbody>
              {#each runView.entries as entry}
                <tr><td>{ENTRY_KINDS[entry.kind]}</td><td><code>{entry.rule}</code></td>
                  <td>{sourceLabel(runView, entry.source_object)}</td><td>{entry.source_row ?? '–'}</td>
                  <td>{entry.source_column ?? '–'}</td><td>{formatAuditValue(entry.before)}</td>
                  <td>{formatAuditValue(entry.after)}</td><td>{entry.message ?? ''}</td></tr>
              {/each}
            </tbody>
          </table>
        {/if}
        <p class="note">Zeilen zählen in der Originaldatei; die Kopfzeile ist Zeile 1.</p>
      </section>

      <section aria-labelledby="export-title" class="inner">
        <h3 id="export-title">Darwin Core Archive mit EML <span class="badge">Teilweise</span></h3>
        {#if runView.has_dwca_mapping}
          <p class="note">Die Engine erzeugt das Archiv aus diesem RUN, der Darwin-Core-Zuordnung seiner Regeldatei und den
            bestätigten Datensatz-Metadaten. Der EML-Abschnitt <code>methods</code> nennt den RUN, die Antwort-Revisionen und
            die Verarbeitungsschritte. Das Audit bleibt im Projekt.</p>
          <button disabled={busy} onclick={exportArchive}>Archiv erzeugen</button>
        {:else}
          <p class="note">Die Regeldatei dieses RUNs enthält keine Darwin-Core-Zuordnung (<code>mappings.dwca</code>).</p>
        {/if}
        {#if dwcaExport}
          <div role="status">
            <p><strong>Archiv erzeugt:</strong> Export <code>{dwcaExport.export_id}</code></p>
            <ul>
              {#each dwcaExport.tables as table}<li>{table.row_type}: {table.rows} Datensätze ({table.file})</li>{/each}
              {#each derivedTermStatements(dwcaExport) as sentence}<li>{sentence}</li>{/each}
              <li>eml.xml gegen das EML-2.2.0-Schema und meta.xml gegen das TDWG-Text-Schema validiert.</li>
            </ul>
            <p class="note">Nicht gegen ein GBIF-Profil oder die Darwin-Core-Begriffsliste geprüft.</p>
            <button disabled={busy} onclick={saveArchive}>Archiv speichern …</button>
            {#if savedArchive}<p>Gespeichert unter <code>{savedArchive}</code></p>{/if}
          </div>
        {/if}
        {#if exportError}<p role="alert" class="error">Export nicht möglich: {exportError}</p>{/if}
      </section>
    {/if}
  </section>
  {#if error}<p role="alert" class="error">{error}</p>{/if}
  <p class="note">Der geführte Felddialog für beliebige Felder ist geplant.</p>
</main>
<style>
  main { max-width: 850px; margin: 2rem auto; padding: 0 1.5rem; font-family: system-ui, sans-serif; }
  .intro, .note { color: #475569; line-height: 1.5; }
  .note { font-size: .9rem; }
  section { border: 1px solid #cbd5e1; padding: 1.25rem; border-radius: 8px; margin: 1rem 0; }
  label { display: block; margin-bottom: .5rem; font-weight: 600; }
  input { display: block; box-sizing: border-box; width: 100%; padding: .6rem; margin-bottom: .75rem; }
  button { padding: .6rem .9rem; margin: 0 .5rem .5rem 0; cursor: pointer; }
  button:disabled { cursor: not-allowed; opacity: .5; }
  .error { color: #9f1239; white-space: pre-wrap; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; text-align: left; }
  th, td { border-bottom: 1px solid #cbd5e1; padding: .5rem; }
  code { overflow-wrap: anywhere; }
  .setup-inline { display: flex; align-items: start; gap: .5rem; flex-wrap: wrap; }
  .setup-inline input { flex: 1; min-width: 250px; }
  .source-row { border-top: 1px solid #cbd5e1; padding: .8rem 0; display: flex; align-items: end; gap: .7rem; flex-wrap: wrap; }
  .source-info { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: .3rem; overflow-wrap: anywhere; }
  .source-row label { min-width: 160px; }
  .question { border-top: 1px solid #cbd5e1; margin-top: 1rem; padding-top: .5rem; }
  fieldset { border: 1px solid #cbd5e1; border-radius: 6px; margin: 0 0 .75rem; padding: .75rem; }
  select { display: block; width: 100%; padding: .6rem; margin-top: .3rem; margin-bottom: .75rem; }
  textarea { display: block; box-sizing: border-box; width: 100%; padding: .6rem; margin-bottom: .75rem; font: inherit; }
  label.inline { display: flex; gap: .5rem; align-items: center; font-weight: normal; }
  label.inline input { width: auto; margin: 0; }
  section.inner { margin: 1rem 0 0; }
  .statement { border-top: 1px solid #e2e8f0; padding-top: .25rem; }
  .badge { font-size: .75rem; font-weight: 600; border: 1px solid #94a3b8; border-radius: 4px; padding: .1rem .35rem; vertical-align: middle; }
</style>
