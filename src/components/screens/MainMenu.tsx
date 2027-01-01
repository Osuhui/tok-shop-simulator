import React, { useState, useEffect, useCallback } from 'react';
import { useGameStore } from '../../stores/gameStore';
import { SaveSystem } from '../../game/systems/SaveSystem';
import { Button } from '../ui/Button';
import { IDENTITIES } from '../../game/data/identities';
import { getIdentityRule } from '../../game/data/identityRules';
import { getGoalForConfig } from '../../game/data/goals';
import { getRegionChapter } from '../../game/data/regionChapters';
import { PwaInstallButton } from '../PwaInstallButton';
import { getBestRecord } from '../../game/systems/RunHistory';
import type { IdentityId, DifficultyId, RegionId } from '../../game/types';

const IDENTITY_CARDS: Record<string, { icon: string; color: string; tags: string[] }> = {
  entrepreneur: { icon: '🚀', color: 'from-purple-500/20 to-orange-500/10', tags: ['自有$7k', '+$3k启动贷', 'Lv.2起步', '营业执照'] },
  veteran: { icon: '🏭', color: 'from-cyan-500/20 to-blue-500/10', tags: ['$5k启动金', '采购9折', '海关已备案'] },
  student: { icon: '🎓', color: 'from-emerald-500/20 to-teal-500/10', tags: ['$3.5k启动金', 'Lv.1起步', '达人合作+20%'] },
};

const DIFFICULTY_OPTS: { id: DifficultyId; label: string; desc: string; icon: string }[] = [
  { id: 'easy', label: '轻松', desc: '先开业后补证 · 资金×1.3', icon: '🌱' },
  { id: 'normal', label: '标准', desc: '核心证件必须 · 资金×1.0', icon: '⚖️' },
  { id: 'hard', label: '硬核', desc: '全证才能开业 · 资金×0.9', icon: '🔥' },
];

const REGION_OPTS: { id: RegionId; name: string; desc: string; icon: string }[] = [
  { id: 'SEA', name: '东南亚', desc: '第一章 · 低价市场：学会选品与定价（GST 免税）', icon: '🌏' },
  { id: 'UK', name: '英国', desc: '第二章 · 合规市场：把税费与退货算进利润（VAT 20%）', icon: '🇬🇧' },
  { id: 'US', name: '美国', desc: '第三章 · 大市场：盯紧现金流与规模（佣金 12% · 回款 10 天）', icon: '🇺🇸' },
];

// 背景动画粒子
const Particles: React.FC = () => {
  const [dots] = useState(() =>
    Array.from({ length: 30 }, (_, i) => ({
      id: i,
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: 1 + Math.random() * 2,
      delay: Math.random() * 5,
      duration: 4 + Math.random() * 6,
    }))
  );
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {dots.map(d => (
        <div
          key={d.id}
          className="absolute rounded-full bg-purple-400/20 animate-float"
          style={{
            left: `${d.x}%`, top: `${d.y}%`,
            width: d.size, height: d.size,
            animationDelay: `${d.delay}s`,
            animationDuration: `${d.duration}s`,
          }}
        />
      ))}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-glow-purple rounded-full opacity-30 blur-3xl" />
    </div>
  );
};

export const MainMenu: React.FC = () => {
  const [saves, setSaves] = useState<{ slot: number; slotName: string; timestamp: number; day: number }[]>([]);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'home' | 'setup'>('home');
  const [showAdvanced, setShowAdvanced] = useState(false);
  // 首局默认：东南亚 · 辞职创业者 · 轻松（低客单价、免税、无强制办证，先把第一笔赚钱订单跑通）
  const [selIdentity, setSelIdentity] = useState<IdentityId>('entrepreneur');
  const [selDifficulty, setSelDifficulty] = useState<DifficultyId>('easy');
  const [selRegion, setSelRegion] = useState<RegionId>('SEA');
  const initNewGame = useGameStore(s => s.initNewGame);
  const loadGame = useGameStore(s => s.loadGame);

  useEffect(() => { SaveSystem.listSaves().then(setSaves); }, []);

  const handleStart = useCallback(() => {
    initNewGame({ identityId: selIdentity, difficultyId: selDifficulty, region: selRegion });
  }, [selIdentity, selDifficulty, selRegion, initNewGame]);

  const handleLoadGame = useCallback(async (slot: number) => {
    setLoading(true);
    const ok = await loadGame(slot);
    setLoading(false);
    if (!ok) alert('存档加载失败');
  }, [loadGame]);

  const goal = getGoalForConfig(selDifficulty, selRegion);
  const chapter = getRegionChapter(selRegion);
  const recommendedIdentity = IDENTITIES.entrepreneur;
  const recommendedOwnCash = Math.round(recommendedIdentity.startGold * 1.3);
  const recommendedLoan = recommendedIdentity.loan;
  const recommendedTotalCash = recommendedOwnCash + (recommendedLoan?.amount ?? 0);
  const bestRecord = getBestRecord(selIdentity, selDifficulty, selRegion);

  // ===== 设置页 =====
  if (step === 'setup') {
    return (
      <div className="app-backdrop min-h-screen h-screen overflow-y-auto flex items-center justify-center p-4">
        <Particles />
        <div className="relative z-10 max-w-2xl w-full">
          <div className="flex items-center justify-between mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-100">开局设置</h1>
            <button onClick={() => setStep('home')} className="text-slate-500 hover:text-white text-sm cursor-pointer transition-colors">← 返回</button>
          </div>

          {!showAdvanced ? (
            <>
              {/* 推荐新手局：首局只保留一个默认组合，减少开局选择负担 */}
              <div className="glass-panel mb-5 bg-gradient-to-br from-emerald-500/10 via-slate-900/60 to-purple-500/10">
                <p className="text-xs font-bold tracking-wide text-emerald-300">🌱 推荐新手局</p>
                <h2 className="mt-1 text-xl font-bold text-slate-100">东南亚 · 辞职创业者 · 轻松</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  第一局跟着阿哲走：算账 → 接单 → 发货 → 回款 → 补货 → 上架，把第一笔生意完整跑通。
                  这里免税、无强制办证、客单价低，照建议价卖就能先赚到第一笔钱。
                </p>
                <ul className="mt-3 space-y-1 text-[11px] text-slate-400">
                  <li>
                    • 开局现金 ${recommendedTotalCash.toLocaleString()}（自有 ${recommendedOwnCash.toLocaleString()} + 启动贷款 ${(recommendedLoan?.amount ?? 0).toLocaleString()}；Day {recommendedLoan?.dueInDays} 应还 ${(recommendedLoan?.repay ?? 0).toLocaleString()}）· Lv.{recommendedIdentity.startShopLevel} 起步
                  </li>
                  <li>• 商品默认按「可盈利建议价」上架，首单不先亏</li>
                  <li>• 只展示当前需要的功能，其余随主线逐步解锁</li>
                </ul>
                <div className="mt-3 rounded-lg bg-black/20 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
                  {chapter.title}
                  <p className="mt-0.5 text-slate-300">{chapter.lesson}</p>
                </div>
                <div className="mt-3 rounded-lg bg-black/20 px-3 py-2 text-xs text-emerald-300">
                  🏁 {goal.label}
                </div>
                <div className="mt-2 rounded-lg bg-black/20 px-3 py-2 text-[11px] text-slate-400">
                  {bestRecord
                    ? `🏅 本机最佳：第 ${bestRecord.day} 天通关 · 净资产 $${Math.round(bestRecord.netWorth).toLocaleString()} · 评级 ${bestRecord.grade}`
                    : '🏅 这套配置还没有通关纪录，跑出第一份成绩单吧。'}
                </div>
              </div>
              <Button variant="primary" size="lg" className="w-full" onClick={handleStart}>
                🚀 按推荐配置开局
              </Button>
              <button
                onClick={() => setShowAdvanced(true)}
                className="mt-3 w-full text-xs text-slate-500 hover:text-slate-300 cursor-pointer transition-colors"
              >
                自定义身份 / 难度 / 地区 →
              </button>
            </>
          ) : (
            <>
          {/* 身份选择 */}
          <div className="glass-panel mb-5">
            <h3 className="text-sm font-bold text-slate-400 mb-3">① 选择身份</h3>
            <div className="grid grid-cols-1 gap-3">
              {(Object.keys(IDENTITIES) as IdentityId[]).map(id => {
                const card = IDENTITY_CARDS[id];
                const rule = getIdentityRule(id);
                const active = selIdentity === id;
                return (
                  <button
                    key={id}
                    onClick={() => setSelIdentity(id)}
                    className={`text-left p-4 rounded-xl border transition-all cursor-pointer group ${
                      active
                        ? 'border-purple-500 bg-gradient-to-r ' + card.color + ' shadow-glow-purple'
                        : 'border-slate-700/50 bg-slate-900/40 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-3xl">{card.icon}</span>
                      <div className="flex-1 min-w-0">
                        <span className="font-bold text-slate-100">{IDENTITIES[id].name}</span>
                        <div className="flex flex-wrap gap-2 mt-1">
                          {card.tags.map(t => (
                            <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/60 text-slate-400">{t}</span>
                          ))}
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                          {rule.title} · {rule.tagline}
                        </p>
                        {active && (
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{rule.rule}。</p>
                        )}
                      </div>
                      {active && <span className="text-purple-400 text-lg">✓</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 难度 + 地区 */}
          <div className="grid grid-cols-2 gap-4 mb-5">
            <div className="glass-panel">
              <h3 className="text-sm font-bold text-slate-400 mb-3">② 难度</h3>
              <div className="space-y-2">
                {DIFFICULTY_OPTS.map(o => (
                  <button
                    key={o.id}
                    onClick={() => setSelDifficulty(o.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-all cursor-pointer ${
                      selDifficulty === o.id ? 'border-purple-500 bg-purple-500/10' : 'border-slate-700/50 bg-slate-900/40 hover:border-slate-500'
                    }`}
                  >
                    <span className="text-sm font-medium text-slate-200">{o.icon} {o.label}</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">{o.desc}</p>
                  </button>
                ))}
              </div>
            </div>
            <div className="glass-panel">
              <h3 className="text-sm font-bold text-slate-400 mb-3">③ 地区</h3>
              <div className="space-y-2">
                {REGION_OPTS.map(o => (
                  <button
                    key={o.id}
                    onClick={() => setSelRegion(o.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-all cursor-pointer ${
                      selRegion === o.id ? 'border-purple-500 bg-purple-500/10' : 'border-slate-700/50 bg-slate-900/40 hover:border-slate-500'
                    }`}
                  >
                    <span className="text-sm font-medium text-slate-200">{o.icon} {o.name}</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">{o.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 目标预览 */}
          <div className="glass-panel mb-3 bg-gradient-to-r from-emerald-500/5 to-purple-500/5">
            <p className="text-xs text-slate-500 mb-1">🏁 本局目标</p>
            <p className="text-sm text-emerald-300 font-medium">{goal.label}</p>
            <p className="mt-1.5 text-[11px] text-slate-400">
              {bestRecord
                ? `🏅 这套配置的本机最佳：第 ${bestRecord.day} 天通关 · 净资产 $${Math.round(bestRecord.netWorth).toLocaleString()} · 评级 ${bestRecord.grade}`
                : '🏅 这套配置还没有通关纪录，跑出第一份成绩单吧。'}
            </p>
          </div>

          {/* 区域章节：三个站点 = 三个经营课题 */}
          <div className="glass-panel mb-4">
            <p className="text-xs font-bold tracking-wide text-cyan-300">{chapter.title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{chapter.lesson}</p>
            <ul className="mt-2 space-y-1 text-[11px] text-slate-500">
              {chapter.tips.map((tip) => (
                <li key={tip}>• {tip}</li>
              ))}
            </ul>
          </div>
          <Button variant="primary" size="lg" className="w-full" onClick={handleStart}>
            🚀 进入游戏
          </Button>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
            <button
              onClick={() => {
                setSelIdentity('entrepreneur');
                setSelDifficulty('easy');
                setSelRegion('SEA');
              }}
              className="hover:text-slate-300 cursor-pointer transition-colors"
            >
              恢复推荐配置
            </button>
            <button onClick={() => setShowAdvanced(false)} className="hover:text-slate-300 cursor-pointer transition-colors">
              ← 收起自定义
            </button>
          </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // ===== 主页 =====
  const hasAutosave = saves.some(s => s.slot === 0);
  const hasManualSaves = saves.some(s => s.slot !== 0);
  return (
    <div className="app-backdrop min-h-screen h-screen overflow-y-auto flex items-center justify-center p-4">
      <Particles />
      <div className="relative z-10 text-center max-w-md w-full">
        {/* Hero */}
        <div className="mb-10">
          <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[1.6rem] border border-purple-300/30 bg-purple-300/10 text-2xl font-black tracking-tight text-purple-200 shadow-[0_20px_60px_rgba(190,242,100,0.12)]">
            TS
          </div>
          <h1 className="mb-3 text-5xl font-black tracking-tight leading-tight text-slate-100">
            Tok<span className="text-purple-300">Shop</span>
          </h1>
          <p className="text-lg font-medium text-slate-300">跨境小店模拟器</p>
          <p className="mt-2 text-xs tracking-wide text-slate-500">从第一件货，到你的电商帝国</p>
        </div>

        {/* 操作按钮 */}
        <div className="space-y-3">
          <Button variant="primary" size="lg" className="w-full text-base" onClick={() => setStep('setup')} disabled={loading}>
            🚀 新游戏
          </Button>
          {hasAutosave && (
            <Button variant="secondary" size="lg" className="w-full" onClick={() => handleLoadGame(0)} disabled={loading}>
              ▶️ 继续游戏
            </Button>
          )}
        </div>

        {/* 存档管理 */}
        {hasManualSaves && (
          <div className="mt-8 text-left">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">存档管理</h3>
            <div className="space-y-1.5">
              {saves.filter(s => s.slot !== 0).map(save => (
                <div key={save.slot} className="flex items-center justify-between glass px-4 py-2.5">
                  <div className="text-left">
                    <p className="text-sm text-slate-300">{save.slotName}</p>
                    <p className="text-[11px] text-slate-500">Day {save.day} · {new Date(save.timestamp).toLocaleString('zh-CN')}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => handleLoadGame(save.slot)} disabled={loading}>读取</Button>
                    <Button size="sm" variant="ghost" onClick={async () => {
                      if (!confirm('确定删除此存档？')) return;
                      await SaveSystem.delete(save.slot);
                      setSaves(await SaveSystem.listSaves());
                    }}>🗑</Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-10 flex flex-col items-center gap-2">
          <PwaInstallButton />
          <p className="text-[10px] text-slate-600">
            TokShop Simulator v2.1.0 · 教学沙盘，数据仅保存在本机浏览器
          </p>
          <div className="flex items-center justify-center gap-3">
            <a
              href="./privacy.html"
              className="text-[10px] text-slate-600 hover:text-slate-400 underline underline-offset-2 transition-colors"
            >
              隐私说明
            </a>
            <span className="text-[10px] text-slate-800">·</span>
            <a
              href="./teacher.html"
              className="text-[10px] text-slate-600 hover:text-slate-400 underline underline-offset-2 transition-colors"
            >
              教师汇总（本地）
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
