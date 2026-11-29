---
title: "Workbench documentation"
description: "Installation, desktop usage, Engine integration, expected outputs and limitations"
---

# Workbench documentation

FAIRmorph Workbench is a **local Svelte/Tauri desktop frontend** for the separate FAIRmorph Engine. The current implementation follows the demonstrator path: a new project from the bundled example or a prepared rule file with one original per input, the questions about fields the rule file leaves open, approval of the prepared decisions, RUN execution with a plain-language result and an audit view, verification, separately confirmed dataset metadata, a Darwin Core Archive export with EML and a changed answer as a new RUN.

**Start with the [Workbench user guide](USER-GUIDE.md)** for step-by-step local installation and the bundled CS-PHOC example, or read the [architecture guide](ARCHITECTURE.md) for the precise division between UI state, project draft JSON, Engine records and immutable RUN evidence.

The Workbench is a technical proof of concept, not a scientific publication system. The [independent real-data validation](https://github.com/FAIRmorph/fairmorph-validations/blob/main/docs/CS-PHOC-REPRODUCTION-AND-RESULTS.md) runs the Engine on the same CS-PHOC files **without Workbench UI automation**.
