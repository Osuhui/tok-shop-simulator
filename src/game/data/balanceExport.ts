// ============================================================
// 平衡数值的唯一事实源导出
// ------------------------------------------------------------
// 供 scripts/gen-balance-doc.mjs 打包后生成文档表格，
// 避免文档里手抄数值（历史上已经漂移过两代）。
// 游戏运行时不引用本文件。
// ============================================================
export { GOALS } from './goals';
export { DIFFICULTIES, ALL_L0 } from './difficulties';
export { REGIONS } from './regions';
export { IDENTITIES } from './identities';
export { LOAN_PRODUCTS } from '../systems/LoanSystem';
export { EMPLOYEE_DEFS } from '../systems/EmployeeSystem';
export { MAX_SHOP_LEVEL, getUpgradeRequirement } from '../systems/ShopSystem';
