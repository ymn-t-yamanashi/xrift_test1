import type { Object3D } from 'three'

// 描画と行列更新の探索量を、一度だけツリー全体から集計する。
export const getSceneTreeStats = (root: Object3D) => {
  const branches: Array<{ path: string; nodes: number; visible: number; autoMatrices: number; meshes: number }> = []
  const wide: Array<{ path: string; type: string; name: string; userDataKeys: string[]; children: number;
    childTypes: Record<string, number>; samples: Array<{ type: string; name: string; position: number[]; visible: boolean;
      matrixAutoUpdate: boolean; userDataKeys: string[] }> }> = []
  const visit = (object: Object3D, path: string, depth: number, parentVisible: boolean) => {
    const visible = parentVisible && object.visible
    const count = { nodes: 1, visible: Number(visible), autoMatrices: Number(object.matrixAutoUpdate),
      meshes: Number((object as Object3D & { isMesh?: boolean }).isMesh === true) }
    if (object.children.length > 500) {
      const childTypes: Record<string, number> = {}
      for (const child of object.children) childTypes[child.type] = (childTypes[child.type] ?? 0) + 1
      wide.push({ path, type: object.type, name: object.name, userDataKeys: Object.keys(object.userData),
        children: object.children.length, childTypes,
        samples: object.children.slice(0, 3).map(child => ({ type: child.type, name: child.name,
          position: child.position.toArray(), visible: child.visible, matrixAutoUpdate: child.matrixAutoUpdate,
          userDataKeys: Object.keys(child.userData) })) })
    }
    for (let i = 0; i < object.children.length; i++) {
      const child = object.children[i]
      const sub = visit(child, path + '/' + (child.name || child.type) + '[' + i + ']', depth + 1, visible)
      count.nodes += sub.nodes; count.visible += sub.visible
      count.autoMatrices += sub.autoMatrices; count.meshes += sub.meshes
    }
    if (depth <= 6 && count.nodes > 10) branches.push({ path, ...count })
    return count
  }
  const total = visit(root, root.name || root.type, 0, true)
  return { total, branches: branches.sort((a, b) => b.nodes - a.nodes).slice(0, 30), wide }
}
