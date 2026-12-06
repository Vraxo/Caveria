import { applyChatSuggestion, type ChatSuggestionResult } from '../chat/ChatSuggestions';

/**
 * In-game chat: a bottom-left message log plus a [T]-opened command line.
 * Pure command handling lives in `src/chat/ChatCommands.ts`; this module only
 * owns DOM wiring (open/close, Enter/Escape, message linger + fade).
 */
export interface ChatHudDeps {
  /** Runs one line of input (command or echo) and returns the log line. */
  submit(text: string): string;
  /** Called when the chat closes so the game can restore pointer lock. */
  onClosed(): void;
  /** Current, world-aware suggestions for the input and caret position. */
  suggest(text: string, caret: number): ChatSuggestionResult;
}

const MAX_MESSAGES = 8;
const MESSAGE_LINGER_MS = 6000;
const MESSAGE_FADE_MS = 600;

export class ChatHud {
  private readonly logEl: HTMLElement;
  private readonly inputRow: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly suggestionsEl: HTMLElement;
  private suggestions: ChatSuggestionResult = { start: 0, end: 0, options: [] };
  private selectedSuggestion = 0;
  private openState = false;

  public constructor(private readonly deps: ChatHudDeps) {
    this.logEl = document.getElementById('chat-log')!;
    this.inputRow = document.getElementById('chat-input-row')!;
    this.input = document.getElementById('chat-input') as HTMLInputElement;
    this.suggestionsEl = document.getElementById('chat-suggestions')!;
    this.input.addEventListener('input', () => this.refreshSuggestions());
    this.input.addEventListener('click', () => this.refreshSuggestions());
    this.input.addEventListener('keyup', (event) => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.code)) this.refreshSuggestions();
    });
    this.input.addEventListener('keydown', (event) => {
      if ((event.code === 'ArrowDown' || event.code === 'ArrowUp') && this.suggestions.options.length) {
        event.preventDefault();
        event.stopPropagation();
        const direction = event.code === 'ArrowDown' ? 1 : -1;
        this.selectedSuggestion = (this.selectedSuggestion + direction + this.suggestions.options.length) % this.suggestions.options.length;
        this.renderSuggestions();
      } else if (event.code === 'Tab' && this.suggestions.options.length) {
        event.preventDefault();
        event.stopPropagation();
        this.acceptSuggestion(this.selectedSuggestion);
      } else if (event.code === 'Enter') {
        event.preventDefault();
        this.submitLine();
      } else if (event.code === 'Escape') {
        event.preventDefault();
        this.close();
      }
    });
    document.getElementById('chat-hud')!.addEventListener('pointerdown', () => {
      if (this.openState) this.input.focus();
    });
  }

  public get isOpen(): boolean {
    return this.openState;
  }

  public open(): void {
    if (this.openState) return;
    this.openState = true;
    this.inputRow.classList.remove('hidden');
    this.input.value = '';
    this.refreshSuggestions();
    this.input.focus();
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.inputRow.classList.add('hidden');
    this.suggestions = { start: 0, end: 0, options: [] };
    this.renderSuggestions();
    this.input.blur();
    this.deps.onClosed();
  }

  private refreshSuggestions(): void {
    this.suggestions = this.deps.suggest(this.input.value, this.input.selectionStart ?? this.input.value.length);
    this.selectedSuggestion = 0;
    this.renderSuggestions();
  }

  private renderSuggestions(): void {
    this.suggestionsEl.replaceChildren();
    const visible = this.openState && this.suggestions.options.length > 0;
    this.suggestionsEl.classList.toggle('hidden', !visible);
    this.input.setAttribute('aria-expanded', String(visible));
    if (!visible) {
      this.input.removeAttribute('aria-activedescendant');
      return;
    }
    this.suggestions.options.forEach((suggestion, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.id = `chat-suggestion-${index}`;
      option.className = 'chat-suggestion';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === this.selectedSuggestion));
      const label = document.createElement('span');
      label.textContent = suggestion.value;
      const description = document.createElement('span');
      description.className = 'chat-suggestion-description';
      description.textContent = suggestion.description;
      option.append(label, description);
      option.addEventListener('pointerdown', (event) => event.preventDefault());
      option.addEventListener('click', () => this.acceptSuggestion(index));
      this.suggestionsEl.appendChild(option);
    });
    const active = this.suggestionsEl.children[this.selectedSuggestion] as HTMLElement;
    this.input.setAttribute('aria-activedescendant', active.id);
    active.scrollIntoView?.({ block: 'nearest' });
  }

  private acceptSuggestion(index: number): void {
    const suggestion = this.suggestions.options[index];
    if (!suggestion) return;
    const result = applyChatSuggestion(this.input.value, this.suggestions, suggestion);
    this.input.value = result.value;
    this.input.focus();
    this.input.setSelectionRange(result.caret, result.caret);
    this.refreshSuggestions();
  }

  private submitLine(): void {
    const line = this.deps.submit(this.input.value);
    this.input.value = '';
    if (line) this.appendMessage(line);
    this.close();
  }

  /** Appends a log line that lingers, then fades out of the HUD. */
  public appendMessage(line: string): void {
    const message = document.createElement('div');
    message.className = 'chat-message';
    message.textContent = line;
    this.logEl.appendChild(message);
    while (this.logEl.childElementCount > MAX_MESSAGES) {
      this.logEl.firstElementChild?.remove();
    }
    window.setTimeout(() => {
      message.classList.add('chat-faded');
      window.setTimeout(() => message.remove(), MESSAGE_FADE_MS);
    }, MESSAGE_LINGER_MS);
  }
}
