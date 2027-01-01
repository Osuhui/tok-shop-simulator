import React, { useState } from 'react';
import { Panel } from '../ui/Panel';
import { Button } from '../ui/Button';
import { ClickableCard } from '../ui/ClickableCard';
import { useGameStore } from '../../stores/gameStore';
import { getProductsByRegion, getProduct } from '../../game/data/products';
import { getRegionConfig } from '../../game/data/regions';
import { calculatePurchaseCost } from '../../game/engine/formulas';
import {
  computeUnitEconomics,
  suggestProfitableSellingPrice,
} from '../../game/systems/UnitEconomics';
import { purchaseDiscount } from '../../game/systems/SourcingSystem';
import { formatGold } from '../../utils/format';
import { TutorialInlineTip } from '../story/TutorialInlineTip';
import type { Product, WarehouseType } from '../../game/types';

interface Props { onClose: () => void }

export const SourcingPanel: React.FC<Props> = ({ onClose }) => {
  const player = useGameStore(s => s.player);
  const inventory = useGameStore(s => s.inventory);
  const purchaseProduct = useGameStore(s => s.purchaseProduct);
  const discount = useGameStore(s => purchaseDiscount(s));
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState(50);
  const [warehouseType, setWarehouseType] = useState<WarehouseType>('self');

  const products = getProductsByRegion(player.currentRegion);

  const handlePurchase = () => {
    if (!selectedProduct) return;
    const result = purchaseProduct(selectedProduct.id, quantity, warehouseType);
    if (result.success) {
      setSelectedProduct(null);
      setQuantity(50);
    } else {
      alert(result.error);
    }
  };

  const getDiscount = (qty: number): string => {
    if (qty >= 500) return '8折';
    if (qty >= 100) return '9折';
    return '原价';
  };

  const regionConfig = getRegionConfig(player.currentRegion);

  const calculateTotal = (): number => {
    if (!selectedProduct) return 0;
    // 与真实扣款同口径：身份折扣 + 批量折扣 + 剧情采购规则
    return calculatePurchaseCost(selectedProduct, quantity, discount);
  };

  return (
    <Panel title="🛒 供应链市场" onClose={onClose}>
      <TutorialInlineTip panel="sourcing" />
      {/* 我的库存概览：现货 + 在途，避免盲目重复采购 */}
      <div className="mb-4 bg-slate-800/50 rounded-lg p-3">
        <h4 className="text-xs font-bold text-slate-400 mb-2">📦 我的库存</h4>
        {inventory.length === 0 ? (
          <p className="text-xs text-slate-500">暂无库存</p>
        ) : (
          <ul className="space-y-1">
            {inventory.map(item => {
              const product = getProduct(item.productId);
              return (
                <li key={item.productId + item.warehouseType} className="flex justify-between text-xs">
                  <span className="text-slate-300 truncate">
                    {product?.name ?? item.productId}
                    {item.warehouseType === 'overseas' ? '（海外仓）' : ''}
                  </span>
                  <span className="text-slate-400 shrink-0">
                    现货 {item.quantity}
                    {item.inboundQuantity > 0 && (
                      <span className="text-cyan-400"> · 在途 {item.inboundQuantity}（D{item.arrivalDay} 到）</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {/* 商品列表 */}
      <p className="mb-2 text-[11px] leading-relaxed text-slate-500">
        先看「单件赚不赚」：建议售价 = 市场参考价与真实保本价 ×1.2 取高者（已计入佣金、运费、退款与 COD 拒收）。
      </p>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mb-4 max-h-64 overflow-y-auto">
        {products.map(product => {
          const unitCost = product.cost * discount;
          const suggestion = suggestProfitableSellingPrice(product, player.currentRegion, player.healthScore, { unitCost });
          const unitEcon = computeUnitEconomics({
            product,
            region: regionConfig,
            sellingPrice: suggestion.price,
            unitCost,
          });
          const unitProfit = unitEcon.settledGrossProfit;
          return (
            <ClickableCard
              key={product.id}
              onClick={() => setSelectedProduct(product)}
              ariaLabel={`选择商品 ${product.name}`}
              className={`p-3 rounded-lg border cursor-pointer transition-all ${
                selectedProduct?.id === product.id
                  ? 'border-purple-500 bg-purple-500/10'
                  : 'border-slate-700 bg-slate-800/50 hover:border-slate-600'
              }`}
            >
              <p className="text-sm text-slate-200 font-medium truncate">{product.name}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {product.category} · {product.riskLevel === 'counterfeit' ? '⚠️山寨' : product.riskLevel === 'whiteLabel' ? '白牌' : '正品'}
              </p>
              <p className="text-xs text-amber-400 mt-1">采购价 {formatGold(product.cost)}</p>
              {suggestion.viable ? (
                <>
                  <p className="text-xs text-emerald-300">
                    建议售价 {formatGold(suggestion.price)}
                  </p>
                  <p className="text-[11px] text-emerald-400/80">
                    单件约赚 {formatGold(unitProfit)} · 保本 {formatGold(suggestion.breakEvenPrice)}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs text-slate-500">
                    市场参考价 {formatGold(suggestion.price)}
                  </p>
                  <p className="text-[11px] text-rose-400">
                    ⚠️ 按当地可接受价卖仍低于保本 {formatGold(suggestion.breakEvenPrice)}，卖一件亏一件
                  </p>
                </>
              )}
            </ClickableCard>
          );
        })}
      </div>

      {/* 采购配置 */}
      {selectedProduct && (
        <div className="bg-slate-800/50 rounded-lg p-4 space-y-3">
          <h4 className="text-sm font-bold text-slate-300">
            采购：{selectedProduct.name}
          </h4>
          <p className="text-xs text-slate-500">{selectedProduct.description}</p>

          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-400">数量：</span>
            <div className="flex items-center gap-1">
              {[10, 50, 100, 200, 500].map(n => (
                <button
                  key={n}
                  onClick={() => setQuantity(n)}
                  className={`px-2 py-1 text-xs rounded cursor-pointer transition-colors ${
                    quantity === n ? 'bg-purple-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}
                >
                  {n}
                </button>
              ))}
              <input
                type="number"
                value={quantity}
                onChange={e => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-20 bg-slate-700 border border-slate-600 rounded px-2 py-1 text-sm text-white text-center"
                min={1}
              />
            </div>
            <span className="text-xs text-slate-500">({getDiscount(quantity)})</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-400">仓库：</span>
            <select
              value={warehouseType}
              onChange={e => setWarehouseType(e.target.value as WarehouseType)}
              className="bg-slate-700 border border-slate-600 rounded px-3 py-1.5 text-sm text-white"
            >
              <option value="self">自发货仓库</option>
              <option value="overseas">海外仓（需提前囤货）</option>
            </select>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-700">
            <div>
              <p className="text-xs text-slate-500">预计到货：Day {player.day + selectedProduct.sourcingLeadTime[player.currentRegion]}</p>
              <p className="text-lg font-bold text-amber-400">总价：{formatGold(calculateTotal())}</p>
            </div>
            <Button onClick={handlePurchase} disabled={calculateTotal() > player.gold}>
              确认采购
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
};
