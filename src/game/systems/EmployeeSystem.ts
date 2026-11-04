// ============================================================
// 员工系统：招聘客服/运营/打包员，月度发薪，打包员自动发货
// 记账：招聘与发薪都经 addCash 记入经营支出（salary）；
//       打包员发货复用 Fulfillment.shipAllPending，运费照扣（P1-3）。
// ============================================================
import type { GameState, Employee, EmployeeRole } from '../types';
import { shipAllPending } from './Fulfillment';
import { addCash, round2 } from '../engine/cash';
import type { DayProcessor } from '../engine/DayProcessor';

export const EMPLOYEE_DEFS: Record<EmployeeRole, { name: string; salary: number; desc: string }> = {
  cs: { name: '客服专员', salary: 200, desc: '退货率降低 2~5%' },
  ops: { name: '运营专员', salary: 300, desc: '自然流量 +20~50%' },
  packer: { name: '打包员', salary: 150, desc: '自动发货（免手动）' },
};

export function createInitialEmployees(): Employee[] {
  return [];
}

export function hireEmployee(state: GameState, role: EmployeeRole, day: number): { state: GameState; error?: string } {
  const def = EMPLOYEE_DEFS[role];
  if (state.player.gold < def.salary) return { state, error: '资金不足以支付首月薪资' };
  const employee: Employee = {
    id: `emp-${day}-${state.employees.length}`,
    role,
    name: def.name,
    salary: def.salary,
    hiredDay: day,
  };
  const next = addCash(
    { ...state, employees: [...state.employees, employee] },
    -def.salary,
    'salary',
    { day, label: `入职：${def.name}` },
  );
  return { state: next };
}

/** 客服降低退货率、运营提升流量（供 FinanceSystem 读取） */
export function employeeReturnRateMultiplier(state: GameState): number {
  const cs = state.employees.filter((e) => e.role === 'cs').length;
  return Math.max(0.8, 1 - 0.03 * cs);
}

export function employeeTrafficMultiplier(state: GameState): number {
  const ops = state.employees.filter((e) => e.role === 'ops').length;
  return 1 + 0.25 * ops;
}

export const employeeProcessor: DayProcessor = (ctx) => {
  let state = ctx.state;

  // 打包员自动发货：与手动发货走同一条履约入口（扣库存 + 扣运费）
  if (state.employees.some((e) => e.role === 'packer')) {
    const res = shipAllPending(state, ctx.day);
    state = res.state;
  }

  // 月度发薪
  if (ctx.day % 30 === 0 && state.employees.length > 0) {
    const remaining: Employee[] = [];
    const notifications = [...state.notifications];
    for (const emp of state.employees) {
      if (state.player.gold >= emp.salary) {
        state = addCash(state, -emp.salary, 'salary', { day: ctx.day, label: `月薪：${emp.name}` });
        remaining.push(emp);
      } else {
        notifications.push({
          id: `notif-leave-${emp.id}-${ctx.day}`,
          title: '员工离职',
          message: `${emp.name} 因发不出薪资离职了…`,
          type: 'warning',
          timestamp: ctx.day,
          read: false,
        });
      }
    }
    state = { ...state, employees: remaining, notifications };
  }

  return { ...ctx, state: { ...state, player: { ...state.player, gold: round2(state.player.gold) } } };
};
