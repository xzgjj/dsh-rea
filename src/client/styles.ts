/**
 * Workbench stylesheet.
 *
 * Layout rule: the workbench is one page with a fixed header, a scrolling
 * transcript, and a right-hand rail of analysis controls. Only the transcript
 * scrolls, so the composer never drifts and the scroll position always belongs
 * to the messages.
 *
 * Only `--dsw-alias-*` theme tokens are used for colors, borders, and text so
 * light and dark themes both come from the host. Class names are prefixed with
 * `drea-` to stay out of the host's namespace.
 */
export const WORKBENCH_CSS = `
.drea-root {
  display: flex;
  flex-direction: column;
  gap: 4px;
  height: calc(100vh - 40px);
  min-height: 560px;
  box-sizing: border-box;
  padding: 8px 24px 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.5;
  overflow: hidden;
}
.drea-header {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  flex: none;
}
.drea-header-tools { position: absolute; right: 0; top: 50%; transform: translateY(-50%); }
.drea-title { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; text-align: center; }
.drea-sub { margin: 5px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.drea-tabs { display: flex; justify-content: center; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); flex: none; }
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
.drea-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.drea-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); flex: none; }
.drea-dot.ok { background: var(--dsw-alias-state-success-primary); }
.drea-dot.warn { background: var(--dsw-alias-state-warn-primary); }
.drea-dot.err { background: var(--dsw-alias-state-error-primary); }
.drea-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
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
  white-space: nowrap;
}
.drea-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.drea-btn:disabled { opacity: 0.5; cursor: default; }
.drea-btn.is-active { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.drea-btn-primary { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); font-weight: 600; }
.drea-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); opacity: 0.92; }
.drea-input, .drea-select {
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
.drea-input:focus, .drea-select:focus { border-color: var(--dsw-alias-brand-primary); }
.drea-search { min-height: 30px; height: 30px; }
.drea-hint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.drea-error { margin: 0; color: var(--dsw-alias-state-error-primary); font-size: 12.5px; word-break: break-word; }
.drea-empty { padding: 12px 2px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }

/* Chat page: transcript + control rail. */
.drea-chat-page { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.drea-chat-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 296px;
  gap: 12px;
  padding-bottom: 12px;
}
@media (max-width: 1080px) {
  .drea-chat-body { grid-template-columns: auto minmax(0, 1fr) 260px; }
}

/* Collapsible workspace/conversation rail, collapsed by default. */
.drea-workspaces {
  width: 38px;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-sizing: border-box;
  overflow: hidden;
}
.drea-workspaces.is-open {
  width: 236px;
  padding: 12px 10px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
}
.drea-ws-head { display: flex; align-items: center; gap: 6px; min-height: 34px; flex: none; }
.drea-ws-toggle {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  font: inherit;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}
.drea-ws-toggle:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-ws-title { font-size: 13px; font-weight: 600; white-space: nowrap; }
.drea-ws-new {
  margin-left: auto;
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  font: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.drea-ws-new:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-ws-model { height: 26px; max-width: 128px; overflow: hidden; text-overflow: ellipsis; padding: 0 8px; font-size: 11.5px; }
.drea-ws-body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.drea-ws-workspace { display: flex; flex-direction: column; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); padding-bottom: 8px; }
.drea-ws-workspace-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.drea-ws-workspace-label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.drea-ws-workspace-value { font-size: 12px; word-break: break-all; line-height: 1.45; }
.drea-ws-groups { display: flex; flex-direction: column; gap: 10px; }
.drea-ws-group { display: flex; flex-direction: column; gap: 2px; }
.drea-ws-group-title { font-size: 11.5px; color: var(--dsw-alias-label-secondary); padding: 2px 4px; word-break: break-all; line-height: 1.45; }
.drea-ws-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  border: 0;
  border-radius: 7px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  padding: 6px 8px;
  cursor: pointer;
}
.drea-ws-item:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-ws-item.is-active { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.drea-ws-item-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drea-thread {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  overflow: hidden;
}
.drea-thread-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 26px 32px 18px;
}
.drea-turns { display: flex; flex-direction: column; gap: 20px; max-width: 860px; margin: 0 auto; }
.drea-turn { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.drea-turn.is-user { align-items: flex-end; }
.drea-turn-role {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.drea-turn-text {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 14px;
  line-height: 1.72;
  max-width: 100%;
}
.drea-turn.is-user .drea-turn-text {
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 9px 13px;
  max-width: 78%;
}
.drea-op-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.drea-op-chip {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  padding: 3px 9px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drea-caret { color: var(--dsw-alias-brand-primary); animation: drea-blink 1.1s steps(2, start) infinite; }
@keyframes drea-blink { to { opacity: 0; } }
.drea-welcome { max-width: 680px; margin: 7vh auto 0; text-align: center; display: flex; flex-direction: column; gap: 12px; align-items: center; }
.drea-welcome-title { margin: 0; font-size: 20px; font-weight: 600; }
.drea-welcome-text { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13.5px; line-height: 1.7; }
.drea-examples { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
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
.drea-jobcard {
  max-width: 860px;
  width: 100%;
  margin: 0 auto;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 12px 14px;
  background: var(--dsw-alias-bg-base);
}
.drea-task-head { display: flex; align-items: center; gap: 10px; font-size: 12.5px; flex-wrap: wrap; }
.drea-task-title { font-weight: 600; }
.drea-jobcard-target { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 46%; }
.drea-pre {
  margin: 10px 0 0;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 12px 14px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 340px;
  overflow: auto;
}

/* Composer docked under the transcript. */
.drea-composer { flex: none; border-top: 1px solid var(--dsw-alias-border-l1); padding: 10px 16px 14px; }
.drea-composer-box {
  position: relative;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-base);
  padding: 9px 12px 8px;
}
.drea-composer-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 46px;
  max-height: 180px;
  border: 0;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 1.6;
}
.drea-composer-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 6px; }
.drea-thread-error { padding: 0 18px 10px; max-width: 860px; margin: 0 auto; }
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
.drea-mention {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  margin-bottom: 8px;
  z-index: 10;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 320px;
}
.drea-mention-head { font-size: 12px; font-weight: 600; padding: 2px 8px 4px; color: var(--dsw-alias-label-secondary); }
.drea-mention-list { overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
.drea-mention-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  align-items: flex-start;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  padding: 6px 9px;
  cursor: pointer;
  text-align: left;
  min-width: 0;
  max-width: 100%;
}
.drea-mention-item:hover { background: var(--dsw-alias-bg-layer-2); }

/* Control rail. */
.drea-rail {
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
}
.drea-rail-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.drea-rail-title { font-size: 13px; font-weight: 600; }
.drea-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.drea-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.drea-row { display: flex; gap: 8px; align-items: center; }
.drea-row .drea-input { flex: 1; min-width: 0; }
.drea-run { width: 100%; height: 38px; }
.drea-rail-job {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 10px;
  background: var(--dsw-alias-bg-base);
}
.drea-clear { margin-top: auto; }
.drea-rail-foot { line-height: 1.6; }

/* Other tabs: a scrolling page of panels. */
.drea-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 0 28px;
  max-width: 1180px;
  width: 100%;
  margin: 0 auto;
  box-sizing: border-box;
}
.drea-panel {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 18px 20px;
  min-width: 0;
}
.drea-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.drea-panel-title { margin: 0; font-size: 14px; font-weight: 600; }
.drea-engine { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.drea-engine:first-child { border-top: 0; padding-top: 0; }
.drea-engine-name { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; }
.drea-engine-path { margin-top: 3px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--dsw-alias-label-secondary); word-break: break-all; }
.drea-list { display: flex; flex-direction: column; max-height: 420px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; }
.drea-tool { display: flex; flex-direction: column; gap: 2px; padding: 9px 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.drea-tool:first-child { border-top: 0; }
.drea-tool-name { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; font-weight: 600; }
.drea-tool-desc { font-size: 12px; color: var(--dsw-alias-label-secondary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.drea-page-error { padding: 6px 4px 0; }

/* File picker. */
.drea-modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.34);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 60;
}
.drea-modal {
  width: min(600px, 92vw);
  max-height: 78vh;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.26);
}
.drea-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.drea-modal-title { margin: 0; font-size: 14px; font-weight: 600; }
.drea-modal-path { display: flex; gap: 8px; align-items: center; }
.drea-picker-list { flex: 1; min-height: 0; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; }
.drea-picker-row {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border: 0;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.drea-picker-row:first-child { border-top: 0; }
.drea-picker-row:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-picker-row.is-dir { font-weight: 600; }
.drea-picker-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drea-model-modal { width: min(430px, 92vw); }
.drea-model-actions { justify-content: flex-end; }
`
