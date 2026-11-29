---
title: "Workbench documentation"
description: "Installation, desktop usage, Engine integration, expected outputs and limitations"
---

# Workbench documentation

FAIRmorph Workbench is a **local Svelte/Tauri desktop frontend** for the separate FAIRmorph Engine. The current implementation supports project creation/opening, explicit source import, rule file template selection and binding, confirmation of field definitions and steps, RUN execution with a plain-language result and an audit view, verification, separately confirmed dataset metadata and a Darwin Core Archive export with EML.

**Start with the [Workbench user guide](USER-GUIDE.md)** for step-by-step local installation and a reproducible two-record example, or read the [architecture guide](ARCHITECTURE.md) for the precise division between UI state, project draft JSON, Engine records and immutable RUN evidence.

The Workbench is a technical proof of concept, not a scientific publication system. The [independent real-data validation](https://github.com/FAIRmorph/fairmorph-validations/blob/main/docs/CS-PHOC-REPRODUCTION-AND-RESULTS.md) tests the Engine and dataset-specific scripts **without Workbench UI automation**.
