export const CSS = `
.kb-app {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: 13px;
  line-height: 20px;
}
.kb-app *, .kb-app *::before, .kb-app *::after { box-sizing: border-box; }
.kb-app button { font: inherit; color: inherit; }
.kb-app button:not(:disabled), .kb-app a[href] { cursor: pointer; }
.kb-app button:disabled { cursor: not-allowed; opacity: .55; }
.kb-app :focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.kb-app ::selection { background: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-label-primary-inverted); }

.kb-topbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 4px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.kb-topbar-left { display: flex; align-items: center; gap: 8px; min-width: 0; }
.kb-vault-name { display: flex; align-items: center; gap: 6px; min-width: 0; font-weight: 600; font-size: 13px; }
.kb-vault-name svg { color: var(--dsw-alias-label-secondary); flex: none; }
.kb-vault-name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-topbar-actions { display: flex; align-items: center; gap: 4px; margin-left: auto; }
.kb-topbar-divider { width: 1px; height: 18px; background: var(--dsw-alias-border-l1); margin: 0 2px; }
.kb-menu-toggle { display: none; }

.kb-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  transition: background .12s ease, color .12s ease, border-color .12s ease;
}
.kb-icon-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.kb-icon-button:active { background: var(--dsw-alias-interactive-bg-active); }
.kb-icon-button[aria-expanded="true"] { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }

.kb-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 28px;
  padding: 4px 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  transition: background .12s ease, border-color .12s ease, color .12s ease;
}
.kb-button:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-button:active { background: var(--dsw-alias-interactive-bg-active); }
.kb-button-primary {
  border-color: var(--dsw-alias-state-success-primary);
  background: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-label-primary-inverted);
}
.kb-button-primary:hover { box-shadow: inset 0 0 0 1px var(--dsw-alias-label-primary-inverted); }
.kb-button-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-1); }
.kb-button-danger:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-button-sm { min-height: 28px; padding: 2px 8px; font-size: 12px; }

.kb-mode-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base);
}
.kb-mode-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 500;
}
.kb-mode-button:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.kb-mode-button[aria-pressed="true"] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }

.kb-shell { flex: 1; min-height: 0; display: flex; }
.kb-sidebar {
  flex: none;
  display: flex;
  flex-direction: column;
  width: 248px;
  min-height: 0;
  border-right: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.kb-sidebar-backdrop { display: none; }
.kb-sidebar-head { flex: none; padding: 10px 10px 8px; display: flex; flex-direction: column; gap: 8px; }
.kb-search { position: relative; display: flex; align-items: center; }
.kb-search-icon { position: absolute; left: 8px; display: inline-flex; color: var(--dsw-alias-label-tertiary); pointer-events: none; }
.kb-search-input {
  width: 100%;
  height: 32px;
  padding: 4px 32px 4px 28px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
}
.kb-search-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.kb-search-input:focus { border-color: var(--dsw-alias-state-business-primary); outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -1px; }
.kb-search-clear { position: absolute; right: 2px; width: 28px; height: 28px; }

.kb-quick { display: flex; flex-direction: column; gap: 2px; }
.kb-quick-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 28px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  text-align: left;
  font-size: 12px;
}
.kb-quick-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-quick-row svg { color: var(--dsw-alias-state-success-primary); flex: none; }
.kb-quick-hint { margin-left: auto; color: var(--dsw-alias-label-tertiary); font-size: 11px; }

.kb-sidebar-section { flex: none; display: flex; align-items: center; gap: 4px; padding: 4px 10px; }
.kb-sidebar-section-title { flex: 1; margin: 0; font-size: 11px; line-height: 16px; font-weight: 600; color: var(--dsw-alias-label-tertiary); }
.kb-sidebar-actions { display: flex; align-items: center; gap: 2px; }
.kb-tree-wrap { flex: 1; min-height: 0; overflow-y: auto; padding: 0 6px 8px; scrollbar-gutter: stable; }
.kb-tree { display: flex; flex-direction: column; gap: 2px; }
.kb-tree-branch { display: flex; flex-direction: column; }
.kb-tree-row { position: relative; display: flex; align-items: center; min-width: 0; border-radius: var(--dsw-radius-sm); }
.kb-tree-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-tree-row-active { background: var(--dsw-alias-bg-layer-3); box-shadow: inset 2px 0 0 var(--dsw-alias-state-success-primary); }
.kb-tree-row-active:hover { background: var(--dsw-alias-bg-layer-3); }
.kb-tree-row[draggable="true"] { cursor: grab; }
.kb-tree-row-drop { position: absolute; inset: 0; border: 1px dashed var(--dsw-alias-state-success-primary); border-radius: var(--dsw-radius-sm); pointer-events: none; }
.kb-tree-item {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 4px 2px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  text-align: left;
  font-size: 12px;
}
.kb-tree-row-active .kb-tree-item { color: var(--dsw-alias-label-primary); font-weight: 500; }
.kb-tree-item svg { flex: none; color: var(--dsw-alias-label-tertiary); }
.kb-tree-row-active .kb-tree-item svg { color: var(--dsw-alias-state-success-primary); }
.kb-tree-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-tree-chevron-space { width: 14px; flex: none; }
.kb-tree-more { flex: none; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-tertiary); opacity: 0; }
.kb-tree-row:hover .kb-tree-more, .kb-tree-more:focus-visible, .kb-tree-row-active .kb-tree-more, .kb-tree-row-dir .kb-tree-more { opacity: 1; }
.kb-tree-more:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.kb-tree-children { display: flex; flex-direction: column; gap: 2px; }
.kb-tree-empty { padding: 16px 10px; color: var(--dsw-alias-label-secondary); }
.kb-tree-empty p { margin: 0 0 4px; font-size: 12px; }
.kb-tree-empty-hint { color: var(--dsw-alias-label-tertiary); }

.kb-sidebar-foot { flex: none; display: flex; align-items: center; gap: 2px; padding: 6px 8px; border-top: 1px solid var(--dsw-alias-border-l1); }
.kb-vault-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary); font-size: 11px; direction: rtl; text-align: left; }

.kb-results { display: flex; flex-direction: column; gap: 2px; }
.kb-search-count { padding: 2px 4px 6px; color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.kb-result {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  text-align: left;
}
.kb-result:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-result-title { font-size: 12px; font-weight: 600; }
.kb-result-excerpt { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.kb-result-path { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-search-empty { padding: 12px 8px; color: var(--dsw-alias-label-secondary); font-size: 12px; }

.kb-main { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
.kb-tabstrip { flex: none; display: flex; align-items: stretch; gap: 2px; min-height: 36px; padding: 4px 8px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); overflow-x: auto; scrollbar-width: none; }
.kb-tabstrip::-webkit-scrollbar { display: none; }
.kb-tab { display: inline-flex; align-items: center; min-width: 0; max-width: 210px; border-radius: var(--dsw-radius-sm) var(--dsw-radius-sm) 0 0; color: var(--dsw-alias-label-secondary); position: relative; }
.kb-tab:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.kb-tab-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.kb-tab-active::after { content: ""; position: absolute; left: 8px; right: 8px; bottom: -1px; height: 2px; background: var(--dsw-alias-state-success-primary); border-radius: 9999px; }
.kb-tab-label { display: flex; align-items: center; gap: 6px; min-width: 0; height: 28px; padding: 0 4px 0 8px; border: 0; border-radius: inherit; background: transparent; color: inherit; font-size: 12px; }
.kb-tab-label span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-tab-dirty { width: 6px; height: 6px; flex: none; border-radius: 9999px; background: var(--dsw-alias-state-warn-primary); }
.kb-tab-close { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin-right: 4px; padding: 0; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-tertiary); opacity: .55; }
.kb-tab:hover .kb-tab-close, .kb-tab-active .kb-tab-close, .kb-tab-close:focus-visible { opacity: 1; }
.kb-tab-close:hover { background: var(--dsw-alias-interactive-bg-active); color: var(--dsw-alias-label-primary); }

.kb-workspace { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.kb-welcome { flex: 1; display: flex; align-items: center; justify-content: center; padding: 24px; overflow-y: auto; }
.kb-welcome-inner { width: min(480px, 100%); display: flex; flex-direction: column; align-items: flex-start; gap: 12px; }
.kb-welcome-mark { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-state-success-primary); }
.kb-welcome-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; letter-spacing: -.01em; }
.kb-welcome-copy { margin: 0; max-width: 42ch; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.kb-welcome-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.kb-welcome-hint { margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.kb-welcome-error { width: 100%; padding: 8px 10px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: var(--dsw-radius-sm); color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-1); font-size: 12px; }

.kb-editor { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.kb-editor-crash { align-items: center; justify-content: center; padding: 24px; overflow-y: auto; }
.kb-toolbar { flex: none; display: flex; align-items: center; gap: 2px; min-height: 36px; padding: 4px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); overflow-x: auto; scrollbar-width: none; }
.kb-toolbar::-webkit-scrollbar { display: none; }
.kb-tool { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 1px solid transparent; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-secondary); flex: none; }
.kb-tool:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.kb-tool:active { background: var(--dsw-alias-interactive-bg-active); }
.kb-tool[aria-pressed="true"] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.kb-tool-divider { width: 1px; height: 16px; flex: none; margin: 0 2px; background: var(--dsw-alias-border-l1); }
.kb-editor-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
.kb-mode-split .kb-editor-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.kb-outline-open .kb-editor-body { grid-template-columns: minmax(0, 1fr) 200px; }
.kb-mode-split.kb-outline-open .kb-editor-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 200px; }
.kb-write, .kb-read { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.kb-mode-split .kb-read { border-left: 1px solid var(--dsw-alias-border-l1); }
.kb-markdown-input {
  flex: 1;
  width: 100%;
  min-height: 0;
  resize: none;
  padding: 24px clamp(20px, 5vw, 48px) 48px;
  border: 0;
  border-radius: 0;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.8;
  tab-size: 2;
  caret-color: var(--dsw-alias-state-success-primary);
}
.kb-markdown-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.kb-markdown-input:focus { outline: none; }
.kb-read { display: block; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.kb-outline { min-height: 0; overflow-y: auto; padding: 8px 6px; border-left: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
.kb-outline-title { padding: 2px 8px 8px; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; font-weight: 600; }
.kb-outline-list { display: flex; flex-direction: column; gap: 1px; }
.kb-outline-item { width: 100%; min-height: 28px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); text-align: left; font-size: 12px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-outline-item:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.kb-outline-empty { margin: 0; padding: 2px 8px; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.kb-preview { width: 100%; max-width: 760px; min-height: 100%; margin: 0 auto; padding: 24px clamp(20px, 5vw, 48px) 48px; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.75; overflow-wrap: anywhere; }
.kb-preview > :first-child { margin-top: 0; }
.kb-preview > :last-child { margin-bottom: 0; }
.kb-preview h1, .kb-preview h2, .kb-preview h3, .kb-preview h4, .kb-preview h5, .kb-preview h6 { margin: 1.4em 0 .5em; line-height: 1.3; font-weight: 600; letter-spacing: -.01em; color: var(--dsw-alias-label-primary); }
.kb-preview h1 { font-size: 20px; line-height: 28px; }
.kb-preview h2 { font-size: 16px; line-height: 24px; }
.kb-preview h3 { font-size: 14px; line-height: 22px; }
.kb-preview h4, .kb-preview h5, .kb-preview h6 { font-size: 13px; line-height: 20px; }
.kb-preview p { margin: 0 0 .8em; }
.kb-preview ul, .kb-preview ol { margin: 0 0 .8em; padding-left: 1.4em; }
.kb-preview li { margin: .18em 0; }
.kb-preview li > ul, .kb-preview li > ol { margin-bottom: .2em; }
.kb-preview a { color: var(--dsw-alias-link); text-decoration: underline; text-underline-offset: 2px; }
.kb-preview a:hover { text-decoration-thickness: 2px; }
.kb-preview strong { font-weight: 600; }
.kb-preview del { color: var(--dsw-alias-label-secondary); }
.kb-preview code { padding: 2px 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-2); font-family: var(--ds-font-family-code); font-size: 12px; }
.kb-preview pre { margin: 0 0 1em; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); overflow-x: auto; }
.kb-preview pre code { padding: 0; border: 0; background: transparent; font-size: 12px; line-height: 1.65; }
.kb-preview blockquote { margin: 0 0 1em; padding: 2px 0 2px 14px; border-left: 2px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-secondary); }
.kb-preview blockquote p:last-child { margin-bottom: 0; }
.kb-preview hr { margin: 1.4em 0; border: 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.kb-preview img { display: block; max-width: 100%; height: auto; margin: 1em 0; border-radius: var(--dsw-radius-sm); }
.kb-preview .kb-table-wrap { margin: 0 0 1em; overflow-x: auto; }
.kb-preview table { width: 100%; border-collapse: collapse; font-size: 12px; }
.kb-preview th, .kb-preview td { padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l1); text-align: left; vertical-align: top; }
.kb-preview th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.kb-task { display: inline-flex; align-items: flex-start; gap: 6px; }
.kb-task input { margin: 4px 0 0; accent-color: var(--dsw-alias-state-success-primary); }
.kb-callout { margin: 0 0 1em; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); }
.kb-callout > *:last-child { margin-bottom: 0; }
.kb-callout-label { margin-bottom: 4px; font-size: 11px; line-height: 16px; font-weight: 600; text-transform: capitalize; color: var(--dsw-alias-label-secondary); }
.kb-callout-tip { border-color: var(--dsw-alias-state-success-primary); }
.kb-callout-warning, .kb-callout-caution { border-color: var(--dsw-alias-state-warn-primary); }
.kb-callout-important { border-color: var(--dsw-alias-state-business-primary); }
.kb-diagram { display: flex; justify-content: center; min-height: 40px; margin: 1em 0; padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); overflow-x: auto; }
.kb-diagram svg { max-width: 100%; height: auto; }
.kb-diagram-loading { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.kb-diagram-error { width: 100%; color: var(--dsw-alias-state-error-primary); }
.kb-diagram-error-title { margin: 0 0 4px; font-weight: 600; }
.kb-diagram-error pre { margin: 0; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); white-space: pre-wrap; }
.kb-preview-empty { padding: 32px clamp(20px, 5vw, 48px); color: var(--dsw-alias-label-tertiary); }
.kb-preview-fallback { margin: 0; padding: 24px clamp(20px, 5vw, 48px); color: #f8f8f2; font-family: var(--ds-font-family-code); font-size: 12px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }

.kb-findbar { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 4px 10px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
.kb-findbar-label { color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.kb-findbar-input { width: 220px; height: 28px; }
.kb-findbar-count { color: var(--dsw-alias-label-tertiary); font-size: 11px; font-variant-numeric: tabular-nums; }
.kb-find-prev svg { transform: rotate(180deg); }
.kb-conflict { flex: none; display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-top: 1px solid var(--dsw-alias-state-warn-primary); background: var(--dsw-alias-bg-layer-2); }
.kb-conflict-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 12px; }
.kb-conflict-copy span { color: var(--dsw-alias-label-secondary); }
.kb-conflict-actions { display: flex; gap: 6px; margin-left: auto; }

.kb-statusbar { flex: none; display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 2px 12px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.kb-status-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-status-spacer { flex: 1; }
.kb-status-error { color: var(--dsw-alias-state-error-primary); }
.kb-status-links { display: inline-flex; align-items: center; gap: 4px; padding: 0 2px; border: 0; background: transparent; color: var(--dsw-alias-link); font-size: 11px; }
.kb-status-links:hover { text-decoration: underline; text-underline-offset: 2px; }
.kb-status-retry { padding: 0 2px; border: 0; background: transparent; color: var(--dsw-alias-link); font-size: 11px; text-decoration: underline; text-underline-offset: 2px; }
.kb-status-saving { color: var(--dsw-alias-label-secondary); }
.kb-status-dot { opacity: .7; }

.kb-modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--dsw-alias-bg-mask-1); }
.kb-modal { display: flex; flex-direction: column; width: min(460px, 100%); max-height: min(82vh, 760px); border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-3); box-shadow: var(--dsw-elevation-prominent); overflow: hidden; }
.kb-modal-wide { width: min(620px, 100%); }
.kb-modal-head { flex: none; display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.kb-modal-heading { flex: 1; min-width: 0; }
.kb-modal-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; overflow-wrap: anywhere; }
.kb-modal-description { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.kb-modal-body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px; }
.kb-modal-foot { flex: none; display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 10px 16px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-3); }
.kb-confirm-message { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }

.kb-field { display: flex; flex-direction: column; gap: 4px; }
.kb-field label, .kb-field-label { font-size: 12px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.kb-input, .kb-textarea { width: 100%; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; padding: 4px 8px; }
.kb-input { height: 32px; }
.kb-textarea { min-height: 72px; resize: vertical; line-height: 1.6; }
.kb-template-input { font-family: var(--ds-font-family-code); font-size: 12px; }
.kb-input:focus, .kb-textarea:focus { border-color: var(--dsw-alias-state-business-primary); outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -1px; }
.kb-field-hint { margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.kb-field-error { margin: 2px 0 0; color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.kb-settings { display: flex; flex-direction: column; gap: 16px; }
.kb-recent-list { display: flex; flex-wrap: wrap; gap: 4px; }
.kb-recent { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; min-height: 28px; padding: 3px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.kb-recent:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.kb-recent span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-settings-row { display: flex; align-items: flex-start; gap: 12px; padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.kb-settings-folder { flex: 1; min-width: 0; }
.kb-path-display { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-family: var(--ds-font-family-code); font-size: 11px; line-height: 18px; overflow-wrap: anywhere; }

.kb-menu { position: fixed; z-index: 1100; width: 156px; padding: 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-specific-menu); box-shadow: var(--dsw-elevation-panel); }
.kb-menu-item { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 28px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-primary); text-align: left; font-size: 12px; }
.kb-menu-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-menu-item svg { color: var(--dsw-alias-label-secondary); }
.kb-menu-danger, .kb-menu-danger svg { color: var(--dsw-alias-state-error-primary); }

.kb-icon-picker { display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); gap: 4px; }
.kb-icon-choice { display: flex; align-items: center; justify-content: center; min-height: 36px; padding: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); }
.kb-icon-choice:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.kb-icon-choice-wide { grid-column: 1 / -1; justify-content: flex-start; gap: 6px; padding: 0 10px; font-size: 12px; }

.kb-toast { position: fixed; left: 50%; bottom: 20px; z-index: 1200; display: flex; align-items: center; gap: 8px; max-width: min(520px, calc(100vw - 32px)); transform: translateX(-50%); padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); box-shadow: var(--dsw-elevation-panel); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 18px; }
.kb-toast-error { border-color: var(--dsw-alias-state-error-primary); }
.kb-toast svg { flex: none; color: var(--dsw-alias-state-error-primary); }
.kb-toast span { overflow-wrap: anywhere; }
.kb-kai { display: flex; flex-direction: column; gap: 12px; }
.kb-chat-resizer { flex: 0 0 8px; align-self: stretch; position: relative; padding: 0; border: 0; background: transparent; cursor: col-resize; touch-action: none; }
.kb-chat-resizer::before { content: ""; position: absolute; top: 0; bottom: 0; left: 3px; width: 2px; border-radius: 9999px; background: transparent; transition: background .12s ease; }
.kb-chat-resizer:hover::before, .kb-chat-resizer:active::before, .kb-chat-resizer[data-resizing="true"]::before { background: var(--dsw-alias-border-l3); }
.kb-chat-resizing { cursor: col-resize; user-select: none; }
.kb-chatbar { flex: none; display: flex; flex-direction: column; width: var(--kb-chatbar-width, 380px); max-width: calc(100% - 420px); min-width: 280px; min-height: 0; overflow: hidden; border-left: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; }
.kb-chatbar .kb-kai { flex: 1; min-height: 0; padding: 8px; }
.kb-chatbar .kb-kai-chat-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: none; }
.kb-kai-chat-note { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-kai-chat .kb-kai-panel { flex: 1; min-height: 0; }
.kb-kai-chat .kb-kai-turns { flex: 1; min-height: 0; overflow-y: auto; }
.kb-kai-chat .kb-kai-compose { flex: none; flex-wrap: wrap; }
.kb-chatbar .kb-kai-turn p, .kb-chatbar .kb-kai-prompt p { overflow-wrap: anywhere; }
.kb-kai-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); overflow-x: auto; scrollbar-width: none; }
.kb-kai-tabs::-webkit-scrollbar { display: none; }
.kb-kai-tab { position: relative; flex: none; min-height: 28px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm) var(--dsw-radius-sm) 0 0; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 13px; font-weight: 500; }
.kb-kai-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.kb-kai-tab-active { color: var(--dsw-alias-label-primary); }
.kb-kai-tab-active::after { content: ""; position: absolute; left: 8px; right: 8px; bottom: -1px; height: 2px; border-radius: 9999px; background: var(--dsw-alias-state-success-primary); }
.kb-kai-banner { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.kb-kai-banner > span { flex: 1; min-width: 0; }
.kb-kai-banner svg { flex: none; margin-top: 2px; color: var(--dsw-alias-state-success-primary); }
.kb-kai-banner-error { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.kb-kai-banner-error svg { color: var(--dsw-alias-state-error-primary); }
.kb-kai-voice { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); }
.kb-kai-wave { display: inline-flex; align-items: center; justify-content: center; gap: 2px; width: 28px; height: 20px; flex: none; }
.kb-kai-wave span { width: 3px; height: 14px; border-radius: 9999px; background: var(--dsw-alias-state-success-primary); opacity: .35; transform: scaleY(.3); transform-origin: center; }
.kb-kai-wave[data-active="true"] span { opacity: 1; animation: kb-kai-wave .9s ease-in-out infinite; }
.kb-kai-wave[data-active="true"] span:nth-child(2) { animation-delay: .1s; }
.kb-kai-wave[data-active="true"] span:nth-child(3) { animation-delay: .2s; }
.kb-kai-wave[data-active="true"] span:nth-child(4) { animation-delay: .3s; }
.kb-kai-wave[data-active="true"] span:nth-child(5) { animation-delay: .4s; }
@keyframes kb-kai-wave { 0%, 100% { transform: scaleY(.35); } 50% { transform: scaleY(1); } }
.kb-kai-voice-copy { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.kb-kai-phase { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.kb-kai-toggle { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; margin-left: auto; padding: 4px 0; color: var(--dsw-alias-label-secondary); font-size: 12px; cursor: pointer; }
.kb-kai-language { display: inline-flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.kb-kai-language .kb-input { width: auto; height: 28px; padding: 2px 6px; font-size: 12px; }
.kb-kai-toggle input { accent-color: var(--dsw-alias-state-success-primary); }
.kb-kai-panel { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.kb-kai-empty { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.kb-kai-auto { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.kb-kai-auto .kb-field-hint, .kb-kai-auto .kb-field-error { margin: 0; }
.kb-kai-empty p { margin: 0; }
.kb-kai-turns { display: flex; flex-direction: column; gap: 10px; }
.kb-kai-turn { display: flex; flex-direction: column; gap: 4px; align-self: flex-start; max-width: min(88%, 520px); padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); border-bottom-left-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-1); }
.kb-kai-turn-user { align-self: flex-end; border-bottom-left-radius: var(--dsw-radius-md); border-bottom-right-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-2); }
.kb-kai-turn p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 20px; }
.kb-kai-turn-role { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; font-weight: 600; }
.kb-kai-turn-user .kb-kai-turn-role { align-self: flex-end; }
.kb-kai-actions { display: flex; flex-direction: column; gap: 4px; margin: 4px 0 0; padding: 0; list-style: none; }
.kb-kai-actions li { display: flex; align-items: flex-start; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.kb-kai-actions li[data-ok="false"] { color: var(--dsw-alias-state-error-primary); }
.kb-kai-action-detail { color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
.kb-kai-credit { color: var(--dsw-alias-state-success-primary); font-size: 11px; line-height: 16px; }
.kb-kai-compose { display: flex; align-items: center; gap: 8px; }
.kb-kai-compose .kb-input { flex: 1; min-width: 0; }
.kb-kai-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; min-width: 0; }
.kb-kai-section { display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.kb-kai-section:first-child { padding-top: 0; border-top: 0; }
.kb-kai-section-title { margin: 0; font-size: 13px; line-height: 20px; font-weight: 600; }
.kb-kai-list { display: flex; flex-direction: column; gap: 2px; }
.kb-kai-list-row { display: flex; flex-direction: column; gap: 2px; padding: 8px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.kb-kai-list-row:last-child { border-bottom: 0; }
.kb-kai-link { display: inline-flex; align-items: flex-start; gap: 6px; min-height: 28px; padding: 4px 0; border: 0; background: transparent; color: var(--dsw-alias-link); font-size: 13px; text-align: left; overflow-wrap: anywhere; }
.kb-kai-link:hover { text-decoration: underline; text-underline-offset: 2px; }
.kb-kai-link svg { flex: none; margin-top: 3px; }
.kb-kai-path { color: var(--dsw-alias-label-tertiary); font-family: var(--ds-font-family-code); font-size: 11px; line-height: 16px; overflow-wrap: anywhere; }
.kb-kai-chip { display: inline-flex; align-items: center; padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9999px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; font-weight: 500; white-space: nowrap; }
.kb-kai-chip[data-status="processing"], .kb-kai-chip[data-stage="primed"] { border-color: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-state-business-primary); }
.kb-kai-chip[data-status="ready"], .kb-kai-chip[data-stage="deployed"] { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
.kb-kai-chip[data-status="failed"] { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.kb-kai-chip[data-stage="captured"] { border-color: var(--dsw-alias-state-idle-primary); color: var(--dsw-alias-state-idle-primary); }
.kb-kai-chip[data-stage="rehearsed"] { border-color: var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-state-warn-primary); }
.kb-kai-chip[data-stage="consolidated"] { border-color: var(--dsw-alias-state-done-primary); color: var(--dsw-alias-state-done-primary); }
.kb-kai-model { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.kb-kai-model .kb-kai-row { align-items: flex-start; }
.kb-kai-model-name { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0; font-size: 13px; line-height: 20px; font-weight: 600; }
.kb-kai-model .kb-field-hint { margin: 0; }
.kb-kai-model-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin-left: auto; }
.kb-kai-progress { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.kb-kai-prompt { display: flex; flex-direction: column; gap: 4px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); }
.kb-kai-prompt p { margin: 0; font-size: 14px; line-height: 22px; overflow-wrap: anywhere; }
.kb-kai-actions-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.kb-kai-feedback { display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l1); border-left: 2px solid var(--dsw-alias-state-success-primary); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.kb-kai-feedback p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 20px; }
.kb-kai-drop { display: flex; align-items: center; justify-content: center; padding: 12px; border: 1px dashed var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.kb-kai-file-label { display: inline-flex; align-items: center; gap: 8px; padding: 4px 8px; border-radius: var(--dsw-radius-sm); color: var(--dsw-alias-label-primary); font-size: 12px; cursor: pointer; }
.kb-kai-file-label:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-kai-file-label:focus-within { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.kb-kai-inline { display: flex; align-items: center; gap: 8px; }
.kb-kai-inline .kb-input { flex: 1; min-width: 0; }
.kb-kai-job { display: flex; flex-direction: column; gap: 4px; padding: 8px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); min-width: 0; }
.kb-kai-job:last-child { border-bottom: 0; }
.kb-kai-job-title { min-width: 0; overflow-wrap: anywhere; font-size: 13px; line-height: 20px; font-weight: 500; }
.kb-kai-deploy { display: flex; flex-direction: column; gap: 4px; padding: 8px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); min-width: 0; }
.kb-kai-deploy:last-child { border-bottom: 0; }
.kb-kai-deploy-item { min-width: 0; overflow-wrap: anywhere; font-size: 13px; line-height: 20px; font-weight: 500; }
.kb-kai-form-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.kb-kai-span { grid-column: 1 / -1; }
.kb-banner { flex: none; display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-bottom: 1px solid var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-state-error-primary); font-size: 12px; }
.kb-loading { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); font-size: 12px; }

.kb-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

@media (max-width: 1100px) {
  .kb-outline { display: none; }
  .kb-outline-open .kb-editor-body { grid-template-columns: minmax(0, 1fr); }
  .kb-mode-split.kb-outline-open .kb-editor-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .kb-outline-toggle, .kb-tool-divider { display: none; }
}
@media (max-width: 980px) {
  .kb-mode-button span { display: none; }
  .kb-mode-button { padding: 0 4px; }
}
@media (max-width: 860px) {
  .kb-sidebar {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 40;
    width: min(84vw, 300px);
    transform: translateX(-102%);
    transition: transform .18s ease;
    box-shadow: var(--dsw-elevation-prominent);
  }
  .kb-sidebar-open .kb-sidebar { transform: translateX(0); }
  .kb-sidebar-backdrop { display: none; position: absolute; inset: 0; z-index: 30; background: var(--dsw-alias-bg-mask-1); }
  .kb-sidebar-open .kb-sidebar-backdrop { display: block; }
  .kb-menu-toggle { display: inline-flex; }
  .kb-shell { position: relative; }
  .kb-tree-item { height: 44px; font-size: 13px; }
  .kb-tree-more { width: 44px; height: 44px; opacity: 1; }
  .kb-search-input { height: 44px; padding-right: 48px; }
  .kb-search-clear { width: 44px; height: 44px; }
  .kb-quick-row { min-height: 44px; }
  .kb-icon-button { width: 44px; height: 44px; }
  .kb-icon-choice { min-height: 44px; }
  .kb-button { min-height: 44px; }
  .kb-tool { width: 44px; height: 44px; }
  .kb-tab-label { height: 44px; }
  .kb-tab-close { width: 44px; height: 44px; }
  .kb-mode-button { height: 44px; }
  .kb-menu-item { min-height: 44px; }
  .kb-topbar { min-height: 52px; }
}
@media (max-width: 720px) {
  .kb-mode-split-button { display: none; }
  .kb-topbar .kb-button span { display: none; }
  .kb-mode-split .kb-editor-body { grid-template-columns: minmax(0, 1fr); }
  .kb-mode-split .kb-read { display: none; border-left: 0; }
  .kb-topbar-actions { gap: 0; }
  .kb-vault-name { display: none; }
  .kb-topbar-divider { display: none; }
  .kb-markdown-input { padding: 20px 16px 40px; }
  .kb-source-highlight, .kb-source-input { padding: 20px 16px 40px; }
  .kb-preview { padding: 20px 16px 48px; }
  .kb-statusbar { gap: 4px; }
  .kb-status-path, .kb-status-dot { display: none; }
  .kb-findbar { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 4px 10px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
.kb-findbar-label { color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.kb-findbar-input { width: 220px; height: 28px; }
.kb-findbar-count { color: var(--dsw-alias-label-tertiary); font-size: 11px; font-variant-numeric: tabular-nums; }
.kb-find-prev svg { transform: rotate(180deg); }
.kb-conflict { align-items: flex-start; flex-direction: column; }
  .kb-conflict-actions { margin-left: 0; }
  .kb-tab { max-width: 160px; }
  .kb-kai-form-grid { grid-template-columns: minmax(0, 1fr); }
  .kb-kai-inline { flex-direction: column; align-items: stretch; }
  .kb-kai-compose { flex-direction: column; align-items: stretch; }
  .kb-kai-toggle { margin-left: 0; }
  .kb-kai-language { width: 100%; justify-content: space-between; }
  .kb-kai-language .kb-input { min-height: 44px; }
  .kb-kai-tab { min-height: 44px; }
  .kb-kai-file-label { min-height: 44px; }
  .kb-kai-link { min-height: 44px; }
  .kb-kai-toggle { min-height: 44px; }
  .kb-kai-tab-active::after { bottom: 0; }
  .kb-chat-resizer { display: none; }
  .kb-chatbar { position: absolute; top: 0; right: 0; bottom: 0; left: 0; z-index: 45; width: auto; max-width: none; min-width: 0; border-left: 0; box-shadow: var(--dsw-elevation-prominent); }
}
@media (prefers-reduced-motion: reduce) {
  .kb-app *, .kb-app *::before, .kb-app *::after { transition-duration: .01ms !important; animation-duration: .01ms !important; }
  .kb-kai *, .kb-kai *::before, .kb-kai *::after { transition-duration: .01ms !important; animation-duration: .01ms !important; }
  .kb-kai-wave[data-active="true"] span { animation: none; transform: scaleY(.6); }
}

.kb-palette { display: flex; flex-direction: column; gap: 8px; }
.kb-palette-search .kb-search-input { height: 36px; }
.kb-command-list { max-height: min(52vh, 420px); overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
.kb-command-group { padding: 8px 8px 2px; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; font-weight: 600; }
.kb-command { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); text-align: left; }
.kb-command svg { flex: none; color: var(--dsw-alias-label-secondary); }
.kb-command-active { background: var(--dsw-alias-interactive-bg-hover); }
.kb-command-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-command-hint { flex: none; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary); font-size: 11px; }

.kb-link-list { display: flex; flex-direction: column; gap: 4px; }
.kb-link-row { display: flex; flex-direction: column; gap: 2px; width: 100%; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); text-align: left; }
.kb-link-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-link-row-title { font-size: 13px; line-height: 20px; font-weight: 600; }
.kb-link-row-path { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-link-row-excerpt { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }

.kb-trash-list { display: flex; flex-direction: column; gap: 2px; }
.kb-trash-row { display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.kb-trash-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.kb-trash-title { font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.kb-trash-meta { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.kb-trash-actions { display: flex; gap: 4px; flex: none; }

.kb-tags { display: grid; grid-template-columns: minmax(0, 220px) minmax(0, 1fr); gap: 12px; min-height: 0; }
.kb-tag-list { display: flex; flex-direction: column; gap: 2px; max-height: 56vh; overflow-y: auto; }
.kb-tag { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 30px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); text-align: left; font-size: 12px; }
.kb-tag:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-tag-active { background: var(--dsw-alias-bg-layer-2); }
.kb-tag span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-tag-count { color: var(--dsw-alias-label-tertiary); font-size: 11px; font-variant-numeric: tabular-nums; }
.kb-tag-notes { min-width: 0; max-height: 56vh; overflow-y: auto; border-left: 1px solid var(--dsw-alias-border-l1); padding-left: 12px; }
.kb-tag-note { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 30px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); text-align: left; font-size: 12px; }
.kb-tag-note:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.kb-tag-note span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.kb-link-picker { display: flex; flex-direction: column; gap: 2px; max-height: 52vh; overflow-y: auto; }
.kb-link-pick { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); text-align: left; }
.kb-link-pick:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-link-pick-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.kb-link-pick-path { max-width: 50%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary); font-size: 11px; }

.kb-milkdown { position: relative; flex: 1; min-height: 0; overflow-y: auto; background: var(--dsw-alias-bg-base); }
.kb-milkdown-preview { height: 100%; overflow-y: auto; }
.kb-milkdown [data-milkdown-root] { min-height: 100%; }
.kb-milkdown .milkdown { min-height: 100%; }
.kb-milkdown-loading { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); color: var(--dsw-alias-label-tertiary); font-size: 11px; pointer-events: none; }
.kb-milkdown .ProseMirror { width: 100%; max-width: 760px; min-height: 100%; margin: 0 auto; padding: 28px clamp(20px, 5vw, 48px) 56px; caret-color: var(--dsw-alias-state-success-primary); box-sizing: border-box; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.75; outline: none; overflow-wrap: anywhere; }
.kb-milkdown .ProseMirror:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.kb-milkdown-preview .ProseMirror { cursor: default; }
.kb-milkdown-preview .ProseMirror:focus-visible { outline: none; }
.kb-milkdown-code { margin: 0 0 1em; }
.kb-milkdown-code > pre { margin: 0; }
.kb-milkdown-code .kb-diagram { margin: 0; }
.kb-milkdown .ProseMirror > :first-child { margin-top: 0; }
.kb-milkdown .ProseMirror > :last-child { margin-bottom: 0; }
.kb-milkdown .ProseMirror h1, .kb-milkdown .ProseMirror h2, .kb-milkdown .ProseMirror h3, .kb-milkdown .ProseMirror h4, .kb-milkdown .ProseMirror h5, .kb-milkdown .ProseMirror h6 { margin: 1.4em 0 .5em; line-height: 1.3; font-weight: 600; letter-spacing: -.01em; color: var(--dsw-alias-label-primary); }
.kb-milkdown .ProseMirror h1, .kb-milkdown .ProseMirror h2, .kb-milkdown .ProseMirror h3 { letter-spacing: -.018em; }
.kb-milkdown .ProseMirror h1 { font-size: 20px; line-height: 28px; }
.kb-milkdown .ProseMirror h2 { font-size: 16px; line-height: 24px; }
.kb-milkdown .ProseMirror h3 { font-size: 14px; line-height: 22px; }
.kb-milkdown .ProseMirror h4, .kb-milkdown .ProseMirror h5, .kb-milkdown .ProseMirror h6 { font-size: 13px; line-height: 20px; }
.kb-milkdown .ProseMirror p { margin: 0 0 .8em; }
.kb-milkdown .ProseMirror ul, .kb-milkdown .ProseMirror ol { margin: 0 0 .8em; padding-left: 1.4em; }
.kb-milkdown .ProseMirror li { margin: .18em 0; }
.kb-milkdown .ProseMirror a { color: var(--dsw-alias-link); text-decoration: underline; text-underline-offset: 2px; }
.kb-milkdown .ProseMirror blockquote { margin: 0 0 1em; padding: 12px 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.kb-milkdown .ProseMirror code { padding: 2px 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-2); font-family: var(--ds-font-family-code); font-size: 12px; }
.kb-milkdown .ProseMirror pre { margin: 0 0 1em; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); overflow-x: auto; }
.kb-milkdown .ProseMirror pre code { padding: 0; border: 0; background: transparent; font-size: 12px; line-height: 1.65; }
.kb-milkdown .ProseMirror hr { margin: 1.4em 0; border: 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.kb-milkdown .ProseMirror img { display: block; max-width: 100%; height: auto; margin: 1em 0; border-radius: var(--dsw-radius-md); box-shadow: var(--dsw-elevation-soft); }
.kb-milkdown .ProseMirror img.ProseMirror-selectednode { outline: 2px solid var(--dsw-alias-state-business-primary); }
.kb-milkdown .ProseMirror table { width: 100%; border-collapse: collapse; margin: 0 0 1em; font-size: 12px; }
.kb-milkdown .ProseMirror th, .kb-milkdown .ProseMirror td { padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l1); text-align: left; vertical-align: top; }
.kb-milkdown .ProseMirror th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.kb-milkdown .ProseMirror .selectedCell { background: var(--dsw-alias-bg-layer-3); }
.kb-milkdown .ProseMirror ul[data-type="taskList"] { list-style: none; padding-left: 0; }
.kb-milkdown .ProseMirror ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 6px; }
.kb-milkdown .ProseMirror ul[data-type="taskList"] li > label { margin-top: 3px; }
.kb-milkdown .ProseMirror ul[data-type="taskList"] li > div { flex: 1; min-width: 0; }

.kb-right { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--dsw-alias-bg-base); }
.kb-right-head { flex: none; display: flex; align-items: center; gap: 4px; padding: 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.kb-right-head .kb-search { flex: 1; min-width: 0; }
.kb-right-list { flex: none; max-height: 32%; overflow-y: auto; padding: 4px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.kb-right-note { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 30px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); text-align: left; font-size: 12px; }
.kb-right-note:hover { background: var(--dsw-alias-interactive-bg-hover); }
.kb-right-note-active { background: var(--dsw-alias-bg-layer-3); box-shadow: inset 2px 0 0 var(--dsw-alias-state-success-primary); }
.kb-right-note svg { flex: none; color: var(--dsw-alias-label-tertiary); }
.kb-right-note > span { flex: none; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-right-note > small { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary); font-size: 11px; text-align: right; }
.kb-right-doc { flex: 1; min-height: 0; overflow-y: auto; }
.kb-right-doc-head { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; }
.kb-right-doc-head > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-right .kb-preview { max-width: none; padding: 16px; }
.kb-right-empty { padding: 16px 12px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.kb-sidebar:focus-within,
.kb-right:focus-within,
.kb-chatbar:focus-within { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }

.kb-source-wrap { position: relative; flex: 1; min-height: 0; overflow: hidden; background: #282a36; }
.kb-source-highlight { position: absolute; inset: 0; z-index: 1; margin: 0; padding: 24px clamp(20px, 5vw, 48px) 48px; overflow: hidden; pointer-events: none; color: #f8f8f2; font-family: var(--ds-font-family-code); font-size: 12px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 2; }
.kb-source-highlight code { font: inherit; }
.kb-source-input { position: absolute; inset: 0; z-index: 2; flex: none; width: 100%; height: 100%; scrollbar-width: none; padding: 24px clamp(20px, 5vw, 48px) 48px; border: 0; border-radius: 0; background: transparent; color: transparent; -webkit-text-fill-color: transparent; caret-color: #50fa7b; font-family: var(--ds-font-family-code); font-size: 12px; line-height: 1.7; tab-size: 2; overflow-wrap: anywhere; resize: none; overflow: auto; }
.kb-source-input::-webkit-scrollbar { display: none; }
.kb-source-input::placeholder { color: #6272a4; -webkit-text-fill-color: #6272a4; }
.kb-source-input::selection { background: #44475a; color: transparent; -webkit-text-fill-color: transparent; }
.md-heading { color: #f1fa8c; font-weight: 600; }
.md-heading-marker { color: #ff79c6; font-weight: 600; }
.md-strong { color: #f8f8f2; font-weight: 600; }
.md-em { color: #f8f8f2; font-style: italic; }
.md-strike { color: #6272a4; text-decoration: line-through; }
.md-code { color: #50fa7b; background: #44475a; border-radius: 2px; }
.md-link { color: #8be9fd; }
.md-wikilink { color: #bd93f9; }
.md-tag { color: #ffb86c; }
.md-quote { color: #6272a4; }
.md-quote-marker { color: #ff79c6; }
.md-list-marker { color: #ff79c6; }
.md-task { color: #f1fa8c; }
.md-fence, .md-fence-line { color: #f1fa8c; background: #21222c; }
.md-rule { color: #6272a4; }

/* Reading surface: quiet paper, generous rhythm, host tokens only. */
.kb-milkdown-preview .ProseMirror {
  max-width: 760px;
  margin: 0 auto;
  padding: 32px 40px 56px;
  border: 0;
  border-radius: 0;
  background: transparent;
  font-size: 13px;
  line-height: 1.8;
}
.kb-milkdown-preview .ProseMirror h1,
.kb-milkdown-preview .ProseMirror h2,
.kb-milkdown-preview .ProseMirror h3 { letter-spacing: -.018em; }
.kb-milkdown-preview .ProseMirror h1 { margin: 0 0 .7em; font-weight: 650; }
.kb-milkdown-preview .ProseMirror p { margin: 0 0 1em; }
.kb-milkdown-preview .ProseMirror blockquote {
  padding: 12px 16px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
}
.kb-milkdown-preview .ProseMirror pre {
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
}
.kb-milkdown-preview .ProseMirror img {
  border-radius: var(--dsw-radius-md);
  box-shadow: var(--dsw-elevation-soft);
}
.kb-milkdown-preview .ProseMirror table { border-radius: var(--dsw-radius-sm); overflow: hidden; }
.kb-right .kb-milkdown-preview { height: auto; overflow: visible; }
.kb-right .kb-milkdown-preview .ProseMirror {
  margin: 0;
  padding: 16px;
  border: 0;
  border-radius: 0;
  background: transparent;
}
.kb-right .kb-milkdown-preview .ProseMirror h1 { font-size: 18px; line-height: 26px; }
.kb-right .kb-milkdown-preview .ProseMirror h2 { font-size: 15px; line-height: 22px; }
@media (max-width: 720px) {
  .kb-milkdown-preview .ProseMirror { margin: 0; padding: 20px 16px 40px; }
}

.kb-vim-toggle span { font-size: 11px; font-weight: 700; letter-spacing: .02em; }
.kb-vim-toggle[aria-pressed="true"] { color: #282a36; background: #50fa7b; }
.kb-vim-badge { position: absolute; right: 10px; bottom: 10px; z-index: 4; padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); font-family: var(--ds-font-family-code); font-size: 11px; line-height: 16px; letter-spacing: .04em; pointer-events: none; }
.kb-vim-normal { color: var(--dsw-alias-state-success-primary); }
.kb-vim-insert { color: var(--dsw-alias-link); }
.kb-vim-visual, .kb-vim-visual-line { color: var(--dsw-alias-state-warn-primary); }
.kb-vim-replace { color: var(--dsw-alias-state-error-primary); }
.kb-milkdown .ProseMirror.vim-mode-normal, .kb-milkdown .ProseMirror.vim-mode-visual, .kb-milkdown .ProseMirror.vim-mode-visual-line { caret-color: transparent; }
.kb-milkdown .ProseMirror.vim-mode-insert, .kb-milkdown .ProseMirror.vim-mode-replace { caret-color: var(--dsw-alias-state-success-primary); }
.vim-block-cursor { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-label-primary-inverted); border-radius: 2px; }
.vim-block-cursor-eol { background: var(--dsw-alias-label-primary); border-radius: 2px; }
.vim-visual-selection, .vim-visual-selection-line { background: var(--dsw-alias-interactive-bg-active); }
.kb-milkdown .vim-search-bar { display: flex; align-items: center; gap: 2px; padding: 4px 8px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); font-family: var(--ds-font-family-code); font-size: 12px; min-height: 28px; }
.kb-milkdown .vim-search-prefix { color: var(--dsw-alias-label-tertiary); }
.kb-milkdown .vim-search-input, .kb-milkdown .vim-search-cursor { color: var(--dsw-alias-label-primary); }
.kb-milkdown .vim-search-match { background: var(--dsw-alias-state-warn-primary); }
.kb-milkdown .vim-search-match-current { background: var(--dsw-alias-state-business-primary); }
`
