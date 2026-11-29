mod engine;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            engine::engine_handshake,
            engine::choose_project_parent,
            engine::choose_existing_project,
            engine::open_project,
            engine::choose_source_file,
            engine::create_project,
            engine::import_project_source,
            engine::choose_rules_template,
            engine::list_example_projects,
            engine::prepare_example_dataset_metadata,
            engine::dataset_metadata_draft,
            engine::save_project_rules_draft,
            engine::register_project_rules,
            engine::show_project_rules,
            engine::confirm_project_rules,
            engine::inspect_project_field,
            engine::answer_project_field,
            engine::select_registered_rules,
            engine::run_project,
            engine::show_run,
            engine::list_runs,
            engine::export_dwca,
            engine::save_export_archive,
            engine::dataset_metadata_status,
            engine::save_dataset_metadata_draft,
            engine::stage_dataset_metadata,
            engine::confirm_dataset_metadata
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
