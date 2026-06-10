Codex agent configuration

This directory contains standalone configuration for the local Codex agent.
It is intentionally separate from `.claude` and from workspace-level VS Code settings.

Files:
- `config.json` — default model, API endpoint, and runtime options for `scripts/codex_agent.js`

Usage:
- Keep `OPENAI_API_KEY` in your shell environment.
- Do not add this repository's OpenAI key to `.vscode/settings.json`.
- The local codex agent will read `.codex/config.json` automatically.

If you want to change the default model later, update `model` in `.codex/config.json`.
