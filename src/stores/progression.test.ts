// ============================================================
// 通关与终止条件：目标期限必须真正生效（P0-4）
// ============================================================
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameStore } from './gameStore';
import { SaveSystem } from '../game/systems/SaveSystem';
import { act3_choice, end_newgame_plus } from '../game/data/storyNodes';
import { toGameEvent } from '../game/data/storyNodes';

function startGame() {
  useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'normal', region: 'UK' });
  return useGameStore.getState();
}

function completedRequiredBeats() {
  return ['act1_first_crisis', 'act2_fork', 'act3_choice', 'act3_last_order', 'act3_season'].map((nodeId) => ({
    day: 1,
    nodeId,
    choiceId: 'test',
    act: 3 as const,
    snapshot: { netWorth: 0, reputation: 50, gold: 2000 },
  }));
}

function completedEndBeats(day = 1) {
  return ['end_echo', 'end_newgame_plus'].map((nodeId) => ({
    day,
    nodeId,
    choiceId: 'test',
    act: 4 as const,
    snapshot: { netWorth: 0, reputation: 50, gold: 2000 },
  }));
}

describe('通关 / 破产判定', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('开始新游戏会清理上一局的事件与结束原因', () => {
    useGameStore.setState({
      activeEvent: {
        id: 'old_event',
        title: '上一局事件',
        description: '不应延续到新游戏',
        type: 'neutral',
        triggerCondition: { probability: 1 },
        cooldownDays: 1,
        choices: [],
      },
      endReason: 'deadline',
    });

    startGame();

    expect(useGameStore.getState().activeEvent).toBeNull();
    expect(useGameStore.getState().endReason).toBeUndefined();
  });

  it('超过目标期限未达标：结束原因是 deadline，而不是继续无限玩', () => {
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day, gold: 300 },
      orders: [],
      inventory: [],
      storyLog: [
        ...completedRequiredBeats(),
        ...['end_echo', 'end_newgame_plus'].map((nodeId) => ({
          day: goal.day,
          nodeId,
          choiceId: 'test',
          act: 4 as const,
          snapshot: { netWorth: 0, reputation: 50, gold: 300 },
        })),
      ],
      storyFlags: { endgame_complete: true },
    });

    useGameStore.getState().skipToNextDay();

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('gameOver');
    expect(after.endReason).toBe('deadline');
  });

  it('提前达标且必出剧情已完成：立即通关，不再强制等到目标日', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day - 2, shopLevel: goal.shopLevel, gold: goal.netWorth * 2 },
      orders: [],
      inventory: [],
      loans: [],
      storyLog: [...completedRequiredBeats(), ...completedEndBeats()],
      storyFlags: { endgame_complete: true },
    });

    useGameStore.getState().skipToNextDay();
    vi.advanceTimersByTime(300);

    expect(useGameStore.getState().gamePhase).toBe('victory');
  });

  it('目标日达标但主线剧情还没走完：不按超期失败，先补完剧情再通关', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day, shopLevel: goal.shopLevel, gold: goal.netWorth * 2 },
      orders: [],
      inventory: [],
      loans: [],
      storyLog: [],
      storyFlags: {},
    });

    useGameStore.getState().skipToNextDay();

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('event');
    expect(after.activeEvent?.id).toBe('act1_first_crisis');
  });

  it('达标但必出剧情未完成：先播放剧情，不直接通关', () => {
    const autoSaveSpy = vi.spyOn(SaveSystem, 'autoSave').mockResolvedValue();
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day - 2, shopLevel: goal.shopLevel, gold: goal.netWorth * 2 },
      orders: [],
      inventory: [],
      loans: [],
      storyLog: [],
      storyFlags: {},
    });

    useGameStore.getState().skipToNextDay();

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('event');
    expect(after.activeEvent?.id).toBe('act1_first_crisis');
    // 事件日也必须触发自动存档（旧实现只在无事件的日子落盘）
    expect(autoSaveSpy).toHaveBeenCalled();
  });

  it('目标日达标：先播放经营回顾与新游戏+，再判定通关', () => {
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day - 1, shopLevel: goal.shopLevel, gold: goal.netWorth * 2 },
      orders: [],
      inventory: [],
      loans: [],
      storyLog: completedRequiredBeats(),
      storyFlags: {},
    });

    useGameStore.getState().skipToNextDay();
    expect(useGameStore.getState().activeEvent?.id).toBe('end_echo');

    useGameStore.getState().resolveEvent('view');
    useGameStore.getState().skipToNextDay();
    expect(useGameStore.getState().activeEvent?.id).toBe('end_newgame_plus');

    useGameStore.getState().resolveEvent('continue');
    useGameStore.getState().skipToNextDay();
    vi.advanceTimersByTime(300);
    expect(useGameStore.getState().gamePhase).toBe('victory');
  });

  it('目标日未达标：终局回顾完成后仍按超期失败', () => {
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day - 1, gold: 300 },
      orders: [],
      inventory: [],
      loans: [],
      storyLog: completedRequiredBeats(),
      storyFlags: {},
    });

    useGameStore.getState().skipToNextDay();
    expect(useGameStore.getState().activeEvent?.id).toBe('end_echo');

    useGameStore.getState().resolveEvent('view');
    useGameStore.getState().skipToNextDay();
    expect(useGameStore.getState().activeEvent?.id).toBe('end_newgame_plus');

    useGameStore.getState().resolveEvent('continue');
    useGameStore.getState().skipToNextDay();
    expect(useGameStore.getState().gamePhase).toBe('gameOver');
    expect(useGameStore.getState().endReason).toBe('deadline');
  });

  it('终局抉择选择出售店铺：20% 溢价入账并立即进入结算', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const s = startGame();
    useGameStore.setState({
      activeEvent: toGameEvent(act3_choice),
      gamePhase: 'event',
      player: { ...s.player, day: 100, gold: 10000 },
      orders: [],
      inventory: [],
      loans: [],
      storyFlags: {},
      storyLog: [],
    });

    useGameStore.getState().resolveEvent('sell');

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('victory');
    expect(after.storyFlags.sold_business).toBe(true);
    expect(after.player.gold).toBeCloseTo(12000, 2);
  });

  it('必出剧情不能通过忽略按钮关闭', () => {
    startGame();
    useGameStore.setState({
      activeEvent: {
        id: 'act1_first_crisis',
        title: '第一次危机',
        description: '必须做出选择',
        type: 'neutral',
        triggerCondition: { probability: 1 },
        cooldownDays: 999,
        choices: [],
      },
      gamePhase: 'event',
    });

    useGameStore.getState().dismissEvent();

    expect(useGameStore.getState().activeEvent?.id).toBe('act1_first_crisis');
    expect(useGameStore.getState().gamePhase).toBe('event');
  });

  it('破产优先于通关：同一天资金见底即结束', () => {
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day - 1, shopLevel: goal.shopLevel, gold: -600 },
      orders: [],
      inventory: [],
      loans: [],
    });

    useGameStore.getState().skipToNextDay();

    expect(useGameStore.getState().gamePhase).toBe('gameOver');
    expect(useGameStore.getState().endReason).toBe('bankrupt');
  });

  it('健康分归零：日结直接关店，结束原因为 healthZero', () => {
    const s = startGame();
    useGameStore.setState({
      player: { ...s.player, day: 20, gold: 5000, healthScore: 0.05 },
      orders: [],
      inventory: [],
      loans: [
        {
          id: 'loan-overdue',
          type: 'payday',
          principal: 1000,
          repayAmount: 1300,
          dueDay: 5,
          takenDay: 1,
        },
      ],
      storyLog: [],
      storyFlags: {},
    });

    useGameStore.getState().skipToNextDay();

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('gameOver');
    expect(after.endReason).toBe('healthZero');
  });

  it('健康分归零优先于通关：同一天达标也被平台关店', () => {
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day - 2, gold: goal.netWorth * 2, shopLevel: goal.shopLevel, healthScore: 0.05 },
      orders: [],
      inventory: [],
      loans: [
        {
          id: 'loan-overdue',
          type: 'payday',
          principal: 1000,
          repayAmount: 1300,
          dueDay: 8,
          takenDay: 1,
        },
      ],
      storyLog: [...completedRequiredBeats(), ...completedEndBeats()],
      storyFlags: { endgame_complete: true },
    });

    useGameStore.getState().skipToNextDay();

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('gameOver');
    expect(after.endReason).toBe('healthZero');
  });

  it('事件选项把健康分扣到 0：立即关店而不是回到经营中', () => {
    const s = startGame();
    useGameStore.setState({
      player: { ...s.player, day: 12, gold: 5000, healthScore: 0.5 },
      activeEvent: {
        id: 'evt_reckless_test',
        title: '铤而走险',
        description: '测试健康分归零',
        type: 'risk',
        triggerCondition: { probability: 1 },
        cooldownDays: 1,
        choices: [
          {
            id: 'reckless',
            text: '硬闯',
            successRate: 0,
            cost: 0,
            successEffects: [],
            failEffects: [{ type: 'healthScore', value: -1, description: '健康分 -1' }],
          },
        ],
      },
      gamePhase: 'event',
    });

    useGameStore.getState().resolveEvent('reckless');

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('gameOver');
    expect(after.endReason).toBe('healthZero');
    expect(after.activeEvent).toBeNull();
  });

  it('终局结算选「重新开始」：立即以相同身份/难度/地区开新一局', () => {
    useGameStore.getState().initNewGame({ identityId: 'student', difficultyId: 'normal', region: 'SEA' });
    useGameStore.setState({
      activeEvent: toGameEvent(end_newgame_plus),
      gamePhase: 'event',
      player: { ...useGameStore.getState().player, day: 80, gold: 5000 },
    });

    useGameStore.getState().resolveEvent('restart');

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('playing');
    expect(after.player.day).toBe(1);
    expect(after.identityId).toBe('student');
    expect(after.difficultyId).toBe('normal');
    expect(after.player.currentRegion).toBe('SEA');
    expect(after.endReason).toBeUndefined();
  });
});
