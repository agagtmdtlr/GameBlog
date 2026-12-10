/** `dispose()`로 끊는 것 (조작 모듈, 화면 모듈, 패널 등) */
export interface Disposable {
  dispose(): void;
}

/** 정리 목록에 넣을 수 있는 것: `dispose()`가 있는 것, 또는 끊는 함수 (튜닝 `onChange`가 돌려주는 것 등) */
export type Owned = Disposable | (() => void);

/**
 * 콘텐츠 하나가 맡긴 정리할 것의 목록 (`RuntimeContext.own`).
 * 실행 틀이 콘텐츠를 떠날 때 `disposeAll()`로 넣은 반대 차례로 끊는다. 하나가 던져도 나머지는 끊는다.
 */
export class OwnedList {
  private items: Owned[] = [];

  /** 넣은 것을 그대로 돌려줘 `this.controls = ctx.own(new WalkFlyControls(ctx))`처럼 쓴다 */
  own<T extends Owned>(item: T): T {
    this.items.push(item);
    return item;
  }

  /** 넣은 반대 차례로 모두 끊고 목록을 비운다. 던진 것은 모두 끊은 뒤 첫 오류를 다시 던진다 */
  disposeAll(): void {
    const items = this.items;
    this.items = [];
    let failure: { error: unknown } | null = null;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      try {
        if (typeof item === 'function') item();
        else item.dispose();
      } catch (error) {
        failure ??= { error };
      }
    }
    if (failure) throw failure.error;
  }
}
