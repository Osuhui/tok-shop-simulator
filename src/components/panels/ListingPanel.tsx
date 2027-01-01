import React, { useState } from 'react';
import { Panel } from '../ui/Panel';
import { Button } from '../ui/Button';
import { ClickableCard } from '../ui/ClickableCard';
import { useGameStore } from '../../stores/gameStore';
import { isShopOpen, getMissingCerts } from '../../game/systems/OpeningSystem';
import { CERT_DEFINITION_MAP } from '../../game/data/certificates';
import { getProduct } from '../../game/data/products';
import { getSellingPriceRange, isValidSellingPrice } from '../../game/engine/formulas';
import { getPromotionBoost } from '../../game/systems/FinanceSystem';
import { getRegionConfig } from '../../game/data/regions';
import { TutorialInlineTip } from '../story/TutorialInlineTip';
import {
  computeUnitEconomics,
  suggestProfitableSellingPrice,
} from '../../game/systems/UnitEconomics';
import type { InventoryItem } from '../../game/types';

interface Props { onClose: () => void }

export const ListingPanel: React.FC<Props> = ({ onClose }) => {
  const inventory = useGameStore(s => s.inventory);
  const certificates = useGameStore(s => s.certificates);
  const currentRegion = useGameStore(s => s.player.currentRegion);
  const healthScore = useGameStore(s => s.player.healthScore);
  const checkAndListProduct = useGameStore(s => s.checkAndListProduct);
  const updateSellingPrice = useGameStore(s => s.updateSellingPrice);
  const [selectedItem, setSelectedItem] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [editingPriceItem, setEditingPriceItem] = useState<string | null>(null);
  const [newPrice, setNewPrice] = useState<number>(0);
  const [complianceResult, setComplianceResult] = useState<{
    passed: boolean;
    violations: string[];
    penaltyLevel: string;
  } | null>(null);

  const inStockItems = inventory.filter(i => (i.isListed ?? false) || i.quantity > 0 || i.inboundQuantity > 0);
  const unlistedInStock = inStockItems.filter(i => !(i.isListed ?? false) && i.quantity > 0);
  const latest = { ...useGameStore.getState(), certificates };
  const shopOpen = isShopOpen(latest);
  const missingCerts = getMissingCerts(latest);

  const handleListAll = () => {
    let ok = 0;
    unlistedInStock.forEach(item => {
      const name = getProduct(item.productId)?.name ?? item.productId;
      const r = checkAndListProduct(item.productId, name);
      if (r.passed) ok++;
    });
    if (ok > 0) setComplianceResult({ passed: true, violations: [], penaltyLevel: 'none' });
  };

  const handleCheck = () => {
    if (!selectedItem || !title.trim()) return;
    const result = checkAndListProduct(selectedItem, title.trim());
    setComplianceResult(result);
    if (result.passed) {
      setTitle('');
      setSelectedItem(null);
    }
  };

  return (
    <Panel title="📝 商品上架" onClose={onClose}>
      <TutorialInlineTip panel="listing" />
      {/* 未开业横幅：办齐开业证件前不可上架 */}
      {!shopOpen && missingCerts.length > 0 && (
        <div className="rounded-lg border border-rose-700 bg-rose-500/10 p-4 mb-4">
          <p className="text-sm font-bold text-rose-400">🔒 店铺尚未开业</p>
          <p className="text-xs text-slate-400 mt-1">
            请先到「办证」办齐：{missingCerts.map(id => CERT_DEFINITION_MAP[id].name).join('、')}
            ，开业后方可上架商品。
          </p>
        </div>
      )}

      {shopOpen && unlistedInStock.length > 0 && (
        <div className="rounded-lg border border-purple-700 bg-purple-500/10 p-4 mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-purple-300">⏳ 有 {unlistedInStock.length} 件未上架商品</p>
            <p className="text-xs text-slate-400 mt-1">未上架的商品不会产生自然流量订单。</p>
          </div>
          <Button variant="primary" size="sm" onClick={handleListAll}>
            🚀 一键开张全部
          </Button>
        </div>
      )}

      {/* 已上架商品调价区 */}
      {inStockItems.filter(i => i.isListed).length > 0 && (
        <div className="rounded-lg border border-emerald-700 bg-emerald-500/10 p-4 mb-4">
          <h4 className="text-sm font-medium text-emerald-300 mb-3">💰 已上架商品（点击调价）</h4>
          <div className="grid grid-cols-2 gap-2">
            {inStockItems.filter(i => i.isListed).map(item => {
              const product = getProduct(item.productId);
              const basePrice = product?.basePrice ?? 0;
              const currentPrice = item.sellingPrice ?? basePrice;
              const priceRange = product ? getSellingPriceRange(product, currentRegion) : null;
              const priceValid = product
                ? isValidSellingPrice(product, currentRegion, newPrice)
                : false;
              const priceDiff = ((currentPrice - basePrice) / basePrice * 100).toFixed(0);
              const isEditing = editingPriceItem === `${item.productId}-${item.warehouseType}`;
              const suggestion = product
                ? suggestProfitableSellingPrice(product, currentRegion, healthScore, { unitCost: item.unitCost })
                : null;
              const trialEcon = product && isEditing
                ? computeUnitEconomics({
                    product,
                    region: getRegionConfig(currentRegion),
                    sellingPrice: newPrice,
                    unitCost: item.unitCost,
                  })
                : null;

              return (
                <div
                  key={`${item.productId}-${item.warehouseType}`}
                  className="p-3 rounded-lg border border-emerald-800 bg-emerald-900/20"
                >
                  <p className="text-sm text-slate-200 font-medium">{product?.name ?? item.productId}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    基准价: ${basePrice.toFixed(2)} · 库存: {item.quantity}
                  </p>
                  {suggestion && (
                    <p className={`text-[11px] ${suggestion.viable ? 'text-emerald-400/80' : 'text-rose-400'}`}>
                      {suggestion.viable
                        ? `建议价 $${suggestion.price.toFixed(2)} · 保本 $${suggestion.breakEvenPrice.toFixed(2)}`
                        : `⚠️ 保本 $${suggestion.breakEvenPrice.toFixed(2)}，本区卖这款会亏`}
                    </p>
                  )}
                  {!isEditing ? (
                    <button
                      onClick={() => {
                        setEditingPriceItem(`${item.productId}-${item.warehouseType}`);
                        setNewPrice(currentPrice);
                      }}
                      className="mt-2 w-full text-left px-2 py-1.5 rounded bg-slate-800/50 hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <p className="text-sm text-emerald-400 font-bold">
                        售价: ${currentPrice.toFixed(2)}
                        {currentPrice > basePrice && (
                          <span className="text-xs text-amber-400 ml-1">(+{priceDiff}%)</span>
                        )}
                        {currentPrice < basePrice && (
                          <span className="text-xs text-sky-400 ml-1">({priceDiff}%)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">点击调整价格</p>
                    </button>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <input
                        type="number"
                        step="0.01"
                        min={priceRange?.min}
                        max={priceRange?.max}
                        value={newPrice}
                        onChange={e => setNewPrice(parseFloat(e.target.value) || 0)}
                        aria-label="调整售价"
                        aria-invalid={!priceValid}
                        className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                      {trialEcon && suggestion && (
                        <p className={`text-[11px] ${trialEcon.settledGrossProfit >= 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                          按此价单件约{trialEcon.settledGrossProfit >= 0 ? '赚' : '亏'} $
                          {Math.abs(trialEcon.settledGrossProfit).toFixed(2)} · 保本 ${suggestion.breakEvenPrice.toFixed(2)}
                        </p>
                      )}
                      {suggestion && Math.abs(newPrice - suggestion.price) > 0.009 && (
                        <button
                          type="button"
                          onClick={() => setNewPrice(suggestion.price)}
                          className="text-[11px] text-purple-300 underline underline-offset-2 hover:text-purple-200 cursor-pointer"
                        >
                          改用建议价 ${suggestion.price.toFixed(2)}
                        </button>
                      )}
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          disabled={!priceValid}
                          onClick={() => {
                            const result = updateSellingPrice(item.productId, item.warehouseType, newPrice);
                            if (result.success) setEditingPriceItem(null);
                          }}
                          className="flex-1"
                        >
                          确认
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setEditingPriceItem(null)}
                          className="flex-1"
                        >
                          取消
                        </Button>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {priceRange
                          ? `允许售价 $${priceRange.min.toFixed(2)}–$${priceRange.max.toFixed(2)}，调整前请核对单位经济卡。`
                          : '商品数据缺失，无法调价。'}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 促销管理区 */}
      {inStockItems.filter(i => i.isListed).length > 0 && (
        <PromotionSection listedItems={inStockItems.filter(i => i.isListed)} />
      )}

      {inStockItems.length === 0 ? (
        <p className="text-slate-500 text-sm text-center py-8">
          暂无库存商品。请先在"选品"中采购商品。
        </p>
      ) : (
        <div className="space-y-4">
          {/* 选择商品 */}
          <div>
            <h4 className="text-sm text-slate-400 mb-2">选择要上架的商品（库存充足）</h4>
            <div className="grid grid-cols-2 gap-2">
              {inStockItems.map(item => (
                <ClickableCard
                  key={`${item.productId}-${item.warehouseType}`}
                  disabled={item.isListed}
                  ariaLabel={`选择上架商品 ${item.productId}`}
                  onClick={() => { setSelectedItem(item.productId); setComplianceResult(null); }}
                  className={`p-3 rounded-lg border transition-all ${
                    item.isListed
                      ? 'border-emerald-800 bg-emerald-900/20 cursor-default'
                      : selectedItem === item.productId
                        ? 'border-purple-500 bg-purple-500/10 cursor-pointer'
                        : 'border-slate-700 bg-slate-800/50 hover:border-slate-600 cursor-pointer'
                  }`}
                >
                  <p className="text-sm text-slate-200">{item.productId}</p>
                  <p className="text-xs text-slate-500">
                    库存：{item.quantity} 件
                    {item.isListed
                      ? ' · ✅ 已上架'
                      : ' · ⏳ 未上架'}
                  </p>
                  {item.isListed && item.listedTitle && (
                    <p className="text-[11px] text-emerald-400/80 mt-0.5 truncate">“{item.listedTitle}”</p>
                  )}
                </ClickableCard>
              ))}
            </div>
          </div>

          {/* 编辑标题 */}
          {selectedItem && (
            <div>
              <h4 className="text-sm text-slate-400 mb-2">编辑商品标题</h4>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="输入商品标题（注意避免品牌词和违规词）..."
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
              />
              <p className="text-xs text-slate-600 mt-1">
                ⚠️ 避免使用品牌名（Nike, Apple等）、绝对化用语（最好、100%）、医疗功效词
              </p>

              <div className="flex justify-end mt-3">
                <Button onClick={handleCheck} disabled={!title.trim()}>
                  🔍 检测并上架
                </Button>
              </div>
            </div>
          )}

          {/* 合规检测结果 */}
          {complianceResult && (
            <div className={`p-4 rounded-lg border ${
              complianceResult.passed
                ? 'border-emerald-600 bg-emerald-500/10'
                : complianceResult.penaltyLevel === 'heavy'
                  ? 'border-red-600 bg-red-500/10'
                  : 'border-amber-600 bg-amber-500/10'
            }`}>
              {complianceResult.passed ? (
                <p className="text-emerald-400 text-sm">✅ 合规检测通过！商品已成功上架。</p>
              ) : (
                <>
                  <p className="text-sm font-bold mb-2">
                    {complianceResult.penaltyLevel === 'heavy' ? '🔴 严重违规' :
                     complianceResult.penaltyLevel === 'medium' ? '🟡 中度违规' : '🟠 轻微违规'}
                  </p>
                  <ul className="text-xs space-y-1">
                    {complianceResult.violations.map((v) => (
                      <li key={v} className="text-red-400">• {v}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-slate-400 mt-2">
                    请修改标题后重试。违规上架将导致罚款和店铺扣分！
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
};

// 促销管理子组件
const PromotionSection: React.FC<{ listedItems: InventoryItem[] }> = ({ listedItems }) => {
  const promotions = useGameStore(s => s.promotions);
  const startPromotion = useGameStore(s => s.startPromotion);
  const stopPromotion = useGameStore(s => s.stopPromotion);
  const currentDay = useGameStore(s => s.player.day);
  const shopLevel = useGameStore(s => s.player.shopLevel);
  const [selectedPromoItem, setSelectedPromoItem] = useState<string | null>(null);
  const [discount, setDiscount] = useState<number>(20);
  const [duration, setDuration] = useState<number>(7);

  const activePromos = promotions.filter(
    p => currentDay >= p.startedDay && currentDay <= p.startedDay + p.durationDays
  );

  const handleStartPromo = (productId: string, warehouseType: 'self' | 'overseas') => {
    const result = startPromotion(productId, warehouseType, discount, duration);
    if (result.success) {
      setSelectedPromoItem(null);
    }
  };

  if (shopLevel < 2) {
    return (
      <div className="rounded-lg border border-slate-700 bg-slate-800/30 p-4 mb-4">
        <p className="text-sm text-slate-500">🔒 促销功能需要店铺等级 Lv.2 解锁</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-orange-700 bg-orange-500/10 p-4 mb-4">
      <h4 className="text-sm font-medium text-orange-300 mb-3">🔥 促销活动管理</h4>

      {/* 活跃促销列表 */}
      {activePromos.length > 0 && (
        <div className="mb-4 space-y-2">
          <p className="text-xs text-slate-400 font-medium">进行中的促销：</p>
          {activePromos.map(promo => {
            const product = getProduct(promo.productId);
            const daysLeft = promo.startedDay + promo.durationDays - currentDay;
            const elapsed = Math.max(0, currentDay - promo.startedDay);
            return (
              <div key={promo.id} className="flex items-center justify-between p-2 rounded bg-orange-900/20 border border-orange-800">
                <div>
                  <p className="text-sm text-orange-200 font-medium">{product?.name ?? promo.productId}</p>
                  <p className="text-xs text-slate-400">
                    {promo.discountPercent}% 折扣 · Day {promo.startedDay + 1}–{promo.startedDay + promo.durationDays} · {elapsed === 0 ? '明日起生效' : `已生效 ${elapsed} 天`} · 剩 {daysLeft} 天
                  </p>
                  <p className="text-[11px] text-slate-500">每日费用 ${promo.costPerDay} · 实际额外 {promo.generatedOrders ?? 0} 单</p>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => stopPromotion(promo.id)}
                >
                  终止
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {/* 启动新促销 */}
      <div>
        <p className="text-xs text-slate-400 font-medium mb-2">为商品启动促销：</p>
        {!selectedPromoItem ? (
          <div className="grid grid-cols-2 gap-2">
            {listedItems.filter(item => !activePromos.some(p => p.productId === item.productId && p.warehouseType === item.warehouseType)).map(item => {
              const product = getProduct(item.productId);
              return (
                <button
                  key={`${item.productId}-${item.warehouseType}`}
                  onClick={() => setSelectedPromoItem(`${item.productId}-${item.warehouseType}`)}
                  className="p-2 rounded border border-slate-700 bg-slate-800/50 hover:border-orange-500 hover:bg-slate-800 transition-colors cursor-pointer text-left"
                >
                  <p className="text-xs text-slate-200">{product?.name ?? item.productId}</p>
                  <p className="text-[11px] text-slate-500">库存: {item.quantity}</p>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3 p-3 rounded bg-slate-800/50 border border-slate-700">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-200">
                {getProduct(selectedPromoItem.split('-')[0])?.name ?? selectedPromoItem.split('-')[0]}
              </p>
              <button
                onClick={() => setSelectedPromoItem(null)}
                className="text-xs text-slate-500 hover:text-slate-300 cursor-pointer"
              >
                取消
              </button>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">折扣力度: {discount}%</label>
              <input
                type="range"
                min="5"
                max="50"
                step="5"
                value={discount}
                onChange={e => setDiscount(parseInt(e.target.value))}
                className="w-full"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                <span>5%</span>
                <span>50%</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">持续时间: {duration} 天</label>
              <input
                type="range"
                min="1"
                max="14"
                step="1"
                value={duration}
                onChange={e => setDuration(parseInt(e.target.value))}
                className="w-full"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                <span>1天</span>
                <span>14天</span>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const [productId, warehouseType] = selectedPromoItem.split('-');
                handleStartPromo(productId, warehouseType as 'self' | 'overseas');
              }}
              className="w-full"
            >
              启动促销
            </Button>
            <p className="text-[11px] text-slate-500">
              💡 明日起生效。每笔自然成交预计额外增加 {getPromotionBoost(discount).toFixed(2)} 单（按概率触发），平台收取每日推广费。
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
