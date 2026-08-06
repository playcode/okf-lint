# okf-d for Zed

Syntax highlighting for the [okf-d diagram DSL](../../README.md#okf-diagrams):
inside ` ```okf-d ` fences in any markdown file (Zed injects the language by
fence name), and in standalone `.okf-d` files.

## Install

```bash
./install.sh          # publishes the grammar + pins extension.toml
```

then in Zed: command palette -> `zed: install dev extension` -> pick this
directory. Re-run `install.sh` after editing `grammar/grammar.js`.

## What this extension can and cannot do

Zed extensions provide **languages, themes, icon themes, snippets, debuggers
and MCP servers** - there is no webview or custom-renderer API. So:

| Want | Status |
|---|---|
| Highlight okf-d in markdown + `.okf-d` files | **this extension** |
| Preview the generated `.diagram.html` in-editor | Not possible via any extension - Zed has no HTML preview. Use the workarounds below. |
| Draw okf-d diagrams inline in the markdown preview | Not possible via any extension - the markdown renderer is not extensible. |

### Workarounds for previewing

1. **Preview the source, not the HTML.** `okf diagram --images` writes
   `<base>.dark.png` / `<base>.light.png` next to each source. Reference one
   from the top of the `*.diagram.md` and Zed's built-in markdown preview
   (the eye icon) shows the real rendered diagram above its source. The DSL
   parser ignores `![...]` lines, so this round-trips safely.
2. **One keystroke to the browser.** With a `*.diagram.md` open, run the
   `Open diagram in browser` task (command palette -> `task: spawn`). It opens
   the sibling `.diagram.html` in your default browser, which works even when
   the generated files are hidden from Zed's file tree.

   Bind it once in your **global** keymap (`zed: open keymap`). Extensions
   cannot ship keybindings - Zed extensions provide only languages, themes,
   icon themes, snippets, debuggers and MCP servers - and keymaps are
   user-level rather than per-workspace, so this one entry is manual. The
   *task* itself does ship with the repo, in `.zed/tasks.json`.

   ```json
   {
     "context": "Workspace",
     "bindings": {
       "cmd-shift-d": ["task::Spawn", { "task_name": "Open diagram in browser" }]
     }
   }
   ```

   Note this overrides Zed's default `cmd-shift-d` (`debug_panel::ToggleFocus`);
   pick `cmd-alt-d` instead if you use the debug panel.

## Grammar notes

`grammar/grammar.js` is line-oriented and deliberately permissive - unknown
lines fall through to `text_line`, so a half-typed diagram still highlights.
Values are merged into `: value` tokens because prose in a box may contain
arrows, colons, brackets and quotes. Verified to parse every okf-d block in
`docs/` with zero ERROR nodes.
