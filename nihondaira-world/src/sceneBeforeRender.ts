import type { Scene } from 'three'

type BeforeRender = Scene['onBeforeRender']
type Handlers = { original: BeforeRender; dispatch: BeforeRender; callbacks: Set<BeforeRender> }
const handlers = new WeakMap<Scene, Handlers>()

// 外部が描画フックを置き換えた場合は、手動の非表示判定を安全側へ戻す。
export const isSceneBeforeRenderActive = (scene: Scene) => {
  const state = handlers.get(scene)
  return !!state && scene.onBeforeRender === state.dispatch
}

// 描画前処理を個別に解除できるよう、シーンごとに一つの呼び出し口を使う。
export const addSceneBeforeRender = (scene: Scene, callback: BeforeRender) => {
  let state = handlers.get(scene)
  if (!state) {
    const original = scene.onBeforeRender, callbacks = new Set<BeforeRender>()
    const dispatch: BeforeRender = function (...args) {
      original.apply(scene, args)
      for (const handler of callbacks) handler.apply(scene, args)
    }
    state = { original, dispatch, callbacks }
    handlers.set(scene, state)
    scene.onBeforeRender = dispatch
  }
  const current = state
  current.callbacks.add(callback)
  return () => {
    current.callbacks.delete(callback)
    if (!current.callbacks.size && handlers.get(scene) === current) {
      if (scene.onBeforeRender === current.dispatch) scene.onBeforeRender = current.original
      handlers.delete(scene)
    }
  }
}
