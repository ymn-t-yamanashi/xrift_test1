// 支柱の上端を保ち、傾斜側でも下端を地中に入れる。
export const getSignPostBottom = (centerGround: number, postGround: number) =>
  Math.min(-0.35, postGround - centerGround - 0.35)
