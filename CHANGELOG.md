# Changelog

All notable changes of the FAIRmorph Workbench. Versions follow the package version in `package.json`; the earlier pre-releases 0.1.0–0.1.6 were technical previews.

## 0.2.0 – 2026-11-29

Demonstrator of the [FAIRmorph Specification v0.1](https://www.fairmorph.org/spec/), with the bundled FAIRmorph Engine 0.1.0 (commit `91006a6`, named in `ENGINE_REVISION`) and the CS-PHOC example. Pre-release; not for productive use.

- The demonstrator path in seven steps: project and data, the question for one field, approval of the prepared decisions, run, result and audit, export, changed answer.
- Bundled example with the SHA-256 of every file, copied unchanged from FAIRmorph Validations.
- Windows installer and portable ZIP, Linux `.deb` package and AppImage; each release bundles one pinned Engine commit and runs it through the example before publishing.
- Offline: no network access, no telemetry, no updater; a Content Security Policy without remote sources.
