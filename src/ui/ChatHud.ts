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
}

const MAX_MESSAGES = 8;
const MESSAGE_LINGER_MS = 6000;
const MESSAGE_FADE_MS = 600;

export class ChatHud {
  private readonly logEl: HTMLElement;
  private readonly inputRow: HTMLElement;
  private readonly input: HTMLInputElement;
  private openState = false;

  public constructor(private readonly deps: ChatHudDeps) {
    this.logEl = document.getElementById('chat-log')!;
    this.inputRow = document.getElementById('chat-input-row')!;
    this.input = document.getElementById('chat-input') as HTMLInputElement;
    this.input.addEventListener('keydown', (event) => {
      if (event.code === 'Enter') {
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
    this.input.focus();
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.inputRow.classList.add('hidden');
    this.input.blur();
    this.deps.onClosed();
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
