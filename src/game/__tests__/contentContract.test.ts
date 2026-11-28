// ============================================================
// 内容层契约测试（P0-5）
// ------------------------------------------------------------
// 目的：把"能编译"升级成"能执行"。
// 1) 剧情数据现在声明为 GameCommand[]，写错 type 编译期就红；
//    这里再补一层运行时兜底——EffectBus 的 assertNever 一旦被撞到，测试立即失败。
// 2) 现金科目是封闭枚举：任何"动态字符串当 CashKind"的写法都会让钱扣了却查不到账，
//    这里用真实业务路径（回复评价送券）验证科目可被报表聚合。
// ============================================================
import { describe, it, expect } from 'vitest';
import { ALL_STORY_NODES, toGameEvent } from '../data/storyNodes';
import { applyCommands } from '../engine/EffectBus';
import { summarizeLedger } from '../engine/cash';
import { replyToReview } from '../systems/CustomerInteractionSystem';
import { createTestState } from '../testFixtures';

describe('内容层契约', () => {
  it('所有剧情节点的所有选项效果都能被 EffectBus 执行', () => {
    const base = createTestState({
      player: { ...createTestState().player, day: 5, gold: 100_000 },
    });

    // 覆盖全部 20 个节点，任何未实现的 GameCommand 分支都会在这里抛错
    for (const node of ALL_STORY_NODES) {
      const event = toGameEvent(node);
      for (const choice of event.choices) {
        expect(
          () => applyCommands(base, choice.successEffects),
          `节点 ${node.id} / 选项 ${choice.id} 的效果非法`,
        ).not.toThrow();
      }
    }
  });

  it('剧情节点的每个效果都声明了合法的 type（与 GameCommand 判别式对齐）', () => {
    const known = new Set([
      'gold',
      'healthScore',
      'reputation',
      'inventory',
      'grantCertificate',
      'applyCertificate',
      'sendMessage',
      'flag',
      'rule',
      'pact',
      'relation',
    ]);
    for (const node of ALL_STORY_NODES) {
      for (const choice of node.choices) {
        for (const effect of choice.effects) {
          expect(known.has(effect.type), `节点 ${node.id} 出现了未知效果类型：${effect.type}`).toBe(true);
        }
      }
    }
  });

  it('回复评价的券成本记入 customerService 科目，且能被报表聚合成支出', () => {
    const base = createTestState({
      reviews: [{ id: 'r1', orderId: 'o1', sentiment: 'negative', day: 3, comment: '货不对板' }],
      player: { ...createTestState().player, gold: 1000 },
    });

    const { success, state } = replyToReview(base, 'r1', 'offer_coupon');
    expect(success).toBe(true);

    const entry = state.cashLedger.find((e) => e.kind === 'customerService');
    expect(entry?.amount).toBe(-5);
    expect(state.player.gold).toBe(995);

    // 旧实现把 `reply_cost_<id>` 当 CashKind 传：钱扣了，但 summarizeLedger 不认识这个科目，
    // 于是 netProfit 里凭空多出一笔"看不见的支出"——恒等式当场失效。这里锁死该回归。
    const summary = summarizeLedger(state.cashLedger);
    expect(summary.expenses.customerService).toBe(5);
    expect(summary.totalExpenses).toBe(5);
    expect(summary.cashDelta).toBe(-5);
  });
});
