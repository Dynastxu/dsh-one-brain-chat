/** Settings-page styles expressed with DSH theme tokens. */

export const STYLE_MARKER = 'dsh-one-brain-chat'

export const CSS = `
.obc-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 8px 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 22px;
}
.obc-intro {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 2px 0;
}
.obc-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
  color: var(--dsw-alias-label-primary);
}
.obc-subtitle {
  margin: 0;
  max-width: 720px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 13px;
  line-height: 20px;
}
.obc-card {
  padding: 4px 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-settings-card-fill);
}
.obc-card-title {
  margin: 0;
  padding: 12px 0 0;
  font-size: 14px;
  font-weight: 500;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
}
.obc-rows {
  display: flex;
  flex-direction: column;
}
.obc-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 14px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.obc-rows > .obc-row:last-child {
  border-bottom: none;
}
.obc-row-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 24px;
}
.obc-row-title {
  font-size: 14px;
  font-weight: 400;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
}
.obc-row-desc {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.obc-row-control {
  flex: 0 0 280px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
}
.obc-input {
  box-sizing: border-box;
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
}
.obc-input::placeholder { color: var(--dsw-alias-label-dimmed); }
.obc-input:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.obc-input:disabled { opacity: 0.5; cursor: not-allowed; }
.obc-input[aria-invalid='true'] {
  border-color: var(--dsw-alias-state-error-primary);
}
.obc-textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 76px;
  padding: 8px 12px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  resize: vertical;
}
.obc-textarea::placeholder { color: var(--dsw-alias-label-dimmed); }
.obc-textarea:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.obc-textarea:disabled { opacity: 0.5; cursor: not-allowed; }
.obc-textarea[aria-invalid='true'] {
  border-color: var(--dsw-alias-state-error-primary);
}
.obc-select {
  cursor: pointer;
  padding-right: 28px;
}
.obc-select:disabled { cursor: not-allowed; }
.obc-binding-note {
  margin: 0;
  padding: 10px 0 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
.obc-error {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
.obc-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 2px;
}
.obc-actions-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}
.obc-message {
  min-height: 20px;
  font-size: 12px;
  line-height: 20px;
}
.obc-message-ok { color: var(--dsw-alias-state-success-primary); }
.obc-message-error { color: var(--dsw-alias-state-error-primary); }
.obc-button {
  flex: none;
  height: 36px;
  padding: 0 14px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}
@media (hover: hover) {
  .obc-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.obc-button:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.obc-button:disabled { cursor: not-allowed; opacity: 0.4; }
.obc-button-primary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
  font-weight: 500;
}
@media (hover: hover) {
  .obc-button-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
}
.obc-loading {
  margin: 0;
  padding: 8px 2px;
  color: var(--dsw-alias-label-tertiary);
}
.obc-status {
  margin: 0;
  padding: 8px 2px;
  font-size: 13px;
  line-height: 22px;
}
.obc-status-error { color: var(--dsw-alias-state-error-primary); }
.obc-note {
  margin: 0;
  padding: 0 2px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
@media (max-width: 767px) {
  .obc-row {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .obc-row-text { padding-right: 0; }
  .obc-row-control { flex: none; }
}
@media (pointer: coarse) {
  .obc-input,
  .obc-textarea { font-size: 16px; }
}
`
