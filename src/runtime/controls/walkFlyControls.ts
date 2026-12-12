import { isEditorOpen, onEditorOpenChanged } from '../../lib/editable';
import type { RuntimeContext } from '../content';
import type { PlayPhase } from '../session';
import { type Controls, WalkFlyReader } from './walkFly';

/**
 * 걷기·나는 조작 모듈 (docs/engine/input.md). 콘텐츠가 `create`에서 만들고 `beforeStep`에서 `read()`로 읽는다.
 * 읽기(`WalkFlyReader`)에 더해 포인터 잠금(플레이를 시작하면 잠그고, 잠금이 풀리면 멈춤)을 맡는다.
 * 편집기가 열린 동안은 잠그지 않는다 (패널·화면을 눌러 고칠 수 있게). 닫으면 플레이 중일 때 다시 잠근다.
 */
export class WalkFlyControls {
  readonly reader: WalkFlyReader;
  private hadPointerLock = false;
  private readonly stops: (() => void)[] = [];

  constructor(private readonly ctx: RuntimeContext) {
    this.reader = new WalkFlyReader(ctx.input);
    const onLockChange = () => {
      if (ctx.input.isPointerLocked) {
        this.hadPointerLock = true;
      } else if (this.hadPointerLock) {
        this.hadPointerLock = false;
        ctx.session.pause();
      }
    };
    document.addEventListener('pointerlockchange', onLockChange);
    this.stops.push(
      () => document.removeEventListener('pointerlockchange', onLockChange),
      () => this.reader.dispose(),
      ctx.session.subscribe((phase) => this.onPhase(phase)),
      onEditorOpenChanged((open) => {
        if (open) this.releasePointer();
        else if (ctx.session.playing) this.lockPointer();
      }),
    );
  }

  /** 이번 프레임의 조작. 플레이 중 프레임마다 한 번 부른다 */
  read(): Controls {
    return this.reader.read();
  }

  dispose(): void {
    for (const stop of this.stops.splice(0)) stop();
  }

  private onPhase(phase: PlayPhase): void {
    if (phase === 'playing') {
      this.lockPointer();
      return;
    }
    if (this.ctx.input.isPointerLocked) document.exitPointerLock();
  }

  /** 포인터를 잠가 마우스를 숨기고 시점을 돌린다. 편집기가 열려 있으면 잠그지 않는다 (마우스 왼쪽 끌기로 시점을 돌린다) */
  private lockPointer(): void {
    if (isEditorOpen() || this.ctx.input.isPointerLocked) return;
    // 잠금이 거부되어도(예: Esc 직후) 드래그로 시점을 돌리며 계속 플레이할 수 있다.
    this.ctx.canvas.requestPointerLock()?.catch?.(() => {});
  }

  /** 멈추지 않고 포인터 잠금만 푼다 (편집기를 열 때) */
  private releasePointer(): void {
    if (!this.ctx.input.isPointerLocked) return;
    this.hadPointerLock = false;
    document.exitPointerLock();
  }
}
