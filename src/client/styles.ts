/**
 * Workbench stylesheet.
 *
 * Only `--dsw-alias-*` theme tokens are used for colors, borders, and text so
 * light and dark themes both come from the host. Class names are prefixed with
 * `drea-` to stay out of the host's namespace.
 */
export const WORKBENCH_CSS = `
.drea-root {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px 28px 40px;
  max-width: 1180px;
  margin: 0 auto;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.5;
}
.drea-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.drea-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); margin-top: -4px; }
.drea-tab {
  border: 0;
  background: none;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13.5px;
  padding: 9px 14px;
  border-bottom: 2px solid transparent;
  cursor: pointer;
}
.drea-tab:hover { color: var(--dsw-alias-label-primary); }
.drea-tab.is-active {
  color: var(--dsw-alias-label-primary);
  border-bottom-color: var(--dsw-alias-brand-primary);
  font-weight: 600;
}
.drea-title { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; }
.drea-sub { margin: 6px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.drea-grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); gap: 16px; align-items: start; }
@media (max-width: 900px) { .drea-grid { grid-template-columns: 1fr; } }
.drea-stack { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.drea-card {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 18px 20px;
  min-width: 0;
}
.drea-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.drea-card-title { margin: 0; font-size: 14px; font-weight: 600; }
.drea-hint { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.drea-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 900px) { .drea-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.drea-stat { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 12px 14px; background: var(--dsw-alias-bg-layer-1); min-width: 0; }
.drea-stat-k { font-size: 11.5px; color: var(--dsw-alias-label-secondary); text-transform: uppercase; letter-spacing: 0.04em; }
.drea-stat-v { margin-top: 6px; font-size: 15px; font-weight: 600; word-break: break-word; }
.drea-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.drea-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.drea-dot.ok { background: var(--dsw-alias-state-success-primary); }
.drea-dot.warn { background: var(--dsw-alias-state-warn-primary); }
.drea-dot.err { background: var(--dsw-alias-state-error-primary); }
.drea-form { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 12px; }
@media (max-width: 720px) { .drea-form { grid-template-columns: 1fr; } }
.drea-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.drea-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.drea-input, .drea-select, .drea-textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  outline: none;
}
.drea-input:focus, .drea-select:focus, .drea-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
.drea-textarea { min-height: 132px; resize: vertical; line-height: 1.6; font-size: 12.5px; }
.drea-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.drea-btn {
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.drea-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.drea-btn:disabled { opacity: 0.5; cursor: default; }
.drea-btn-primary { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); font-weight: 600; }
.drea-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); opacity: 0.92; }
.drea-engine { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.drea-engine:first-child { border-top: 0; padding-top: 0; }
.drea-engine-name { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; }
.drea-engine-path { margin-top: 3px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--dsw-alias-label-secondary); word-break: break-all; }
.drea-pre {
  margin: 12px 0 0;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 14px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 420px;
  overflow: auto;
}
.drea-meta { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 10px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.drea-list { display: flex; flex-direction: column; max-height: 340px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; }
.drea-tool { display: flex; flex-direction: column; gap: 2px; padding: 9px 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.drea-tool:first-child { border-top: 0; }
.drea-tool-name { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; font-weight: 600; }
.drea-tool-desc { font-size: 12px; color: var(--dsw-alias-label-secondary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.drea-empty { padding: 14px 4px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.drea-error { margin-top: 10px; color: var(--dsw-alias-state-error-primary); font-size: 12.5px; word-break: break-word; }
.drea-toolbar { display: flex; align-items: center; gap: 8px; }
.drea-search { min-height: 30px; height: 30px; }
.drea-intent { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
.drea-intent-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 96px;
  padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13.5px;
  line-height: 1.6;
  resize: vertical;
  outline: none;
}
.drea-intent-input:focus { border-color: var(--dsw-alias-brand-primary); }
.drea-intent-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.drea-intent-actions .drea-hint { margin: 0; }
.drea-chat-layout { display: grid; grid-template-columns: minmax(0, 2fr) minmax(240px, 1fr); gap: 16px; align-items: start; }
@media (max-width: 980px) { .drea-chat-layout { grid-template-columns: 1fr; } }
.drea-chat-main { min-width: 0; }
.drea-chat-top { display: flex; justify-content: flex-end; margin-bottom: 10px; }
.drea-controls { display: flex; flex-direction: column; gap: 8px; width: 280px; }
.drea-slash {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  margin-bottom: 8px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 10;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
}
.drea-slash-item {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  padding: 7px 10px;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
}
.drea-slash-item:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-slash-label { font-weight: 600; }
.drea-slash-desc { color: var(--dsw-alias-label-secondary); }
.drea-composer { position: relative; }
.drea-btn.is-active { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.drea-chat-tools { display: grid; grid-template-columns: minmax(0, 2fr) 130px auto 110px auto; gap: 8px; align-items: center; }
.drea-chat-log {
  margin-top: 14px;
  min-height: 220px;
  max-height: 56vh;
  overflow: auto;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 12px;
  background: var(--dsw-alias-bg-base);
}
.drea-messages { display: flex; flex-direction: column; gap: 12px; }
.drea-msg { display: flex; flex-direction: column; gap: 4px; }
.drea-msg-role { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.drea-msg-text { white-space: pre-wrap; word-break: break-word; font-size: 13.5px; line-height: 1.6; }
.drea-msg.is-user .drea-msg-text {
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 8px 12px;
  align-self: flex-start;
  max-width: 88%;
}
.drea-chat-empty { display: flex; flex-direction: column; gap: 10px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.drea-examples { display: flex; flex-wrap: wrap; gap: 8px; }
.drea-chip {
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  border-radius: 999px;
  padding: 6px 12px;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.drea-chip:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-task { margin-top: 14px; border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 12px; }
.drea-task-head { display: flex; align-items: center; gap: 10px; font-size: 13px; }
.drea-task-title { font-weight: 600; }
.drea-composer { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; }
.drea-composer-input { min-height: 64px; resize: vertical; }
.drea-composer-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.drea-notes { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 8px; font-size: 13px; line-height: 1.55; }
`
