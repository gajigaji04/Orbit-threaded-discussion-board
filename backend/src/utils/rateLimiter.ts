// 고정 창(fixed window) 속도 제한. 외부 패키지 없이 메모리에 기록한다.
// 한계: 프로세스 하나의 메모리에만 있으므로 여러 프로세스나 재시작 사이에 공유되지 않는다 (Phase 5에서 공유 저장소 검토).
export class FixedWindowLimiter {
  private readonly entries = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  // 만료된 항목은 지우고 현재 창의 기록만 돌려준다
  private current(key: string): { count: number; resetAt: number } | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.resetAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  // 창 안의 실패 횟수가 한도에 도달했는지 (횟수는 올리지 않는다)
  isLimited(key: string): boolean {
    const entry = this.current(key);
    return entry !== undefined && entry.count >= this.max;
  }

  // 제한이 풀릴 때까지 남은 초 (제한 중이 아니면 0)
  retryAfterSec(key: string): number {
    const entry = this.current(key);
    if (!entry || entry.count < this.max) return 0;
    return Math.max(1, Math.ceil((entry.resetAt - this.now()) / 1000));
  }

  // 한 번 시도했음을 기록한다. 창이 시작되는 시점부터 windowMs 동안 유지된다
  hit(key: string): void {
    this.sweepIfLarge();
    const entry = this.current(key);
    if (entry) {
      entry.count += 1;
    } else {
      this.entries.set(key, { count: 1, resetAt: this.now() + this.windowMs });
    }
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  // 기록이 너무 많아지면 만료된 항목을 정리한다 (메모리 상한 보호)
  private sweepIfLarge(): void {
    if (this.entries.size < 10000) return;
    const t = this.now();
    for (const [key, entry] of this.entries) {
      if (entry.resetAt <= t) this.entries.delete(key);
    }
  }
}
