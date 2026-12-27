// ============================================================
// 统一效果总线:GameCommand 判别联合的纯函数分发器
// 所有系统/事件/剧情链施加效果都经此一处,保证"加一个剧情能真影响状态"
// ============================================================
import type { GameState, GameCommand, CertId, RelationId, RuleEffect, Loan } from '../types';
import { addCash } from './cash';
import { appendNotification } from '../systems/NotificationSystem';

/**
 * 规则持续天数。
 * - 带 `days` 的规则按时限到期（cleanupExpiredRules 清理）；
 * - `audit_risk` 是"稽查风险"的永久抬升，没有时限，用 Infinity 表示"永不过期"。
 */
export function ruleDurationDays(rule: RuleEffect): number {
  return 'days' in rule ? rule.days : Number.POSITIVE_INFINITY;
}

/** 应用单条指令,返回新状态(纯函数,不修改入参) */
export function applyCommand(state: GameState, cmd: GameCommand): GameState {
  switch (cmd.type) {
    case 'gold':
      // 剧情奖励/惩罚同样落账：正数记其他收入，负数记事件支出
      return cmd.value >= 0
        ? addCash(state, cmd.value, 'otherRevenue', { label: cmd.description })
        : addCash(state, cmd.value, 'eventExpense', { label: cmd.description });

    case 'healthScore':
      return {
        ...state,
        player: { ...state.player, healthScore: clamp(state.player.healthScore + cmd.value, 0, 5) },
      };

    case 'reputation':
      return {
        ...state,
        player: { ...state.player, reputation: clamp(state.player.reputation + cmd.value, 0, 100) },
      };

    case 'inventory': {
      if (cmd.target === 'all') {
        return {
          ...state,
          inventory: state.inventory.map((item) => ({
            ...item,
            quantity: Math.max(0, item.quantity + cmd.value),
          })),
        };
      }
      const inventory = state.inventory.map(i =>
        i.productId === cmd.target ? { ...i, quantity: Math.max(0, i.quantity + cmd.value) } : i,
      );
      return { ...state, inventory };
    }

    case 'grantCertificate': {
      const certs = state.certificates.map(c =>
        c.id === cmd.certId ? { ...c, status: 'active' as const, grantedDay: state.player.day } : c,
      );
      if (!certs.some(c => c.id === cmd.certId)) {
        certs.push({
          id: cmd.certId as CertId,
          name: cmd.certId,
          layer: 'L1',
          cost: 0,
          leadTimeDays: 0,
          status: 'active',
          unlocks: [],
        });
      }
      return { ...state, certificates: certs };
    }

    case 'sendMessage': {
      const notification = {
        id: `msg-${state.player.day}-${Math.random().toString(36).slice(2, 7)}`,
        title: cmd.title,
        message: cmd.body,
        type: 'info' as const,
        timestamp: Date.now(),
        day: state.player.day,
        read: false,
      };
      return { ...state, notifications: appendNotification(state.notifications, notification) };
    }

    case 'applyCertificate':
      // 由 store 层施加（需要扣办理费 + 进入办理中 + 防重复），纯函数分发器不处理
      return state;

    // 故事线指令（附录 C.2.2）
    case 'flag':
      return {
        ...state,
        storyFlags: { ...state.storyFlags, [cmd.id]: cmd.value ?? true },
      };

    case 'rule': {
      // untilDay 是首个不再生效的目标日：days=1 的规则只覆盖设置当天。
      const untilDay = state.player.day + ruleDurationDays(cmd.rule);
      const activeRule = { ...cmd.rule, untilDay };
      return {
        ...state,
        activeRules: [...(state.activeRules ?? []), activeRule],
      };
    }

    case 'pact':
      return {
        ...state,
        pact: { ...cmd.pact, sinceDay: state.player.day },
      };

    case 'relation': {
      const current = state.relations[cmd.target as RelationId] ?? { trust: 0, tags: [] };
      const newTrust = clamp(current.trust + cmd.delta, -100, 100);
      const newTags = cmd.tag && !current.tags.includes(cmd.tag)
        ? [...current.tags, cmd.tag]
        : current.tags;
      return {
        ...state,
        relations: {
          ...state.relations,
          [cmd.target as RelationId]: { trust: newTrust, tags: newTags },
        },
      };
    }

    // 事件里的借款（剧情/随机事件选项）：必须落成真实贷款记录并走 loanIn 入账，
    // 否则「借 $5000，30 天后还 $7000」只会免费加钱，教学上就是错的。
    case 'loan': {
      const day = state.player.day;
      const loan: Loan = {
        id: `loan-${day}-${state.loans.length}-${cmd.principal}`,
        type: cmd.loanType ?? 'payday',
        principal: cmd.principal,
        repayAmount: cmd.repayAmount,
        dueDay: day + cmd.dueInDays,
        takenDay: day,
      };
      return addCash(
        { ...state, loans: [...state.loans, loan] },
        cmd.principal,
        'loanIn',
        { day, label: cmd.description ?? '事件借款' },
      );
    }

    // 未知指令：编译期穷尽检查（新增 GameCommand 分支必须在此实现）
    default:
      return assertNever(cmd);
  }
}

function assertNever(value: never): never {
  throw new Error(`未实现的 GameCommand：${JSON.stringify(value)}`);
}

/** 顺序应用多条指令 */
export function applyCommands(state: GameState, cmds: GameCommand[]): GameState {
  return cmds.reduce((s, cmd) => applyCommand(s, cmd), state);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
