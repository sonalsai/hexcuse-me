// Quick play's matchmaker: sends everyone who asks to the same room, until that room is full or its match is well under way.
import { newCode } from '../shared/net.ts';

export class Queue {
  private given = 0;
  private free: (code: string) => Promise<boolean>; private code: string; private save: (code: string) => void;
  /** `code`, `save`: the room being filled has to outlive this object, because Cloudflare unloads it after a few quiet seconds. */
  constructor(free: (code: string) => Promise<boolean>, code = '', save: (code: string) => void = () => {}) { this.free = free; this.code = code; this.save = save; }

  async next(): Promise<string> {
    for (;;) {
      const { code } = this;
      if (code && this.given < 8 && await this.free(code).catch(() => false)) { this.given++; return code; }   // 8: people who asked may not have arrived yet, and some change their mind
      if (this.code === code) { this.given = 1; this.save(this.code = newCode()); return this.code; }   // otherwise someone else opened a new room while I was asking, so try theirs
    }
  }
}
