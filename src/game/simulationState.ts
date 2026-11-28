/** 模拟器固定种子：同一配置与执行顺序必须得到同一结果。 */
export const SIM_RANDOM_SEED = 20261104;

/** mulberry32：确定性 PRNG（仅模拟测试用）。 */
export function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
