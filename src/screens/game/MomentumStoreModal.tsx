import React, { useEffect, useRef, useState } from 'react'
import {
  BOOSTER_CATALOG,
  SKIN_CATALOG,
  UPGRADE_CATALOG,
  type BoosterId,
  type MomentumStoreState,
  type SkinId,
  type UpgradeId,
} from './momentumStore'

type StoreTab = 'upgrades' | 'boosters' | 'skins'

interface MomentumStoreModalProps {
  open: boolean
  store: MomentumStoreState
  onClose: () => void
  onBuyUpgrade: (id: UpgradeId) => void
  onBuyBooster: (id: BoosterId) => void
  onToggleArmBooster: (id: BoosterId) => void
  onBuyOrEquipSkin: (id: SkinId) => void
}

export const MomentumStoreModal: React.FC<MomentumStoreModalProps> = ({
  open,
  store,
  onClose,
  onBuyUpgrade,
  onBuyBooster,
  onToggleArmBooster,
  onBuyOrEquipSkin,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<StoreTab>('upgrades')

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  if (!open) {
    return <dialog ref={dialogRef} className="momentumStoreDialog" aria-label="Momentum Upgrade Store" />
  }

  return (
    <dialog
      ref={dialogRef}
      className="momentumStoreDialog"
      aria-label="Momentum Upgrade Store"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        // Light-dismiss backdrop fallback
        if (e.target === dialogRef.current) {
          onClose()
        }
      }}
    >
      <div className="momentumStoreCard">
        <div className="momentumStoreHeader">
          <div>
            <div className="game-hud-label" style={{ color: '#22d3ee' }}>
              CHROME SPHERE LAB · ARMORY
            </div>
            <h2 className="momentumStoreTitle">MOMENTUM STORE</h2>
          </div>
          <div className="momentumStoreHeaderRight">
            <div className="momentumWalletPill" aria-label={`Available points: ${store.points}`}>
              <span aria-hidden="true">⚡</span>
              <span>{store.points.toLocaleString()}</span>
              <span className="momentumWalletUnit">PTS</span>
            </div>
            <button
              type="button"
              className="momentumStoreCloseBtn"
              onClick={onClose}
              aria-label="Close store"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Store Tabs */}
        <div className="momentumStoreTabs" role="tablist" aria-label="Store categories">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'upgrades'}
            className={`momentumStoreTab${tab === 'upgrades' ? ' is-active' : ''}`}
            onClick={() => setTab('upgrades')}
          >
            ⚡ Upgrades
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'boosters'}
            className={`momentumStoreTab${tab === 'boosters' ? ' is-active' : ''}`}
            onClick={() => setTab('boosters')}
          >
            🚀 Run Boosters
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'skins'}
            className={`momentumStoreTab${tab === 'skins' ? ' is-active' : ''}`}
            onClick={() => setTab('skins')}
          >
            🎨 Chrome Skins
          </button>
        </div>

        {/* Tab Body */}
        <div className="momentumStoreBody">
          {tab === 'upgrades' && (
            <div className="momentumStoreGrid">
              {UPGRADE_CATALOG.map((upg) => {
                const level = store.upgrades[upg.id]
                const isMax = level >= upg.maxLevel
                const nextCost = isMax ? 0 : upg.costs[level]
                const canAfford = !isMax && store.points >= nextCost

                return (
                  <div
                    key={upg.id}
                    className="momentumStoreItem"
                    style={{ '--item-accent': upg.color } as React.CSSProperties}
                  >
                    <div className="momentumStoreItemTop">
                      <div className="momentumStoreIcon" aria-hidden="true">
                        {upg.icon}
                      </div>
                      <div className="momentumStoreItemInfo">
                        <div className="momentumStoreItemName">{upg.name}</div>
                        <div className="momentumStoreItemDesc">{upg.shortDesc}</div>
                      </div>
                    </div>

                    <div className="momentumLevelTrack" aria-label={`Level ${level} of ${upg.maxLevel}`}>
                      {Array.from({ length: upg.maxLevel }).map((_, i) => (
                        <span
                          key={i}
                          className={`momentumLevelPip${i < level ? ' is-filled' : ''}`}
                        />
                      ))}
                      <span className="momentumLevelLabel">
                        LV {level}/{upg.maxLevel}
                      </span>
                    </div>

                    <div className="momentumStoreItemEffect">
                      <span>Now: {upg.levelEffect(level)}</span>
                      {!isMax && (
                        <span className="momentumNextEffect">Next: {upg.levelEffect(level + 1)}</span>
                      )}
                    </div>

                    <button
                      type="button"
                      className={`momentumBuyBtn${isMax ? ' is-max' : canAfford ? ' is-affordable' : ''}`}
                      disabled={isMax || !canAfford}
                      onClick={() => onBuyUpgrade(upg.id)}
                    >
                      {isMax ? '✓ MAXED' : `UPGRADE · ${nextCost.toLocaleString()} PTS`}
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {tab === 'boosters' && (
            <div className="momentumStoreGrid">
              {BOOSTER_CATALOG.map((booster) => {
                const owned = store.boosters[booster.id]
                const armed = store.armedBoosters[booster.id] && owned > 0
                const canAfford = store.points >= booster.cost

                return (
                  <div
                    key={booster.id}
                    className={`momentumStoreItem${armed ? ' is-armed' : ''}`}
                    style={{ '--item-accent': booster.color } as React.CSSProperties}
                  >
                    <div className="momentumStoreItemTop">
                      <div className="momentumStoreIcon" aria-hidden="true">
                        {booster.icon}
                      </div>
                      <div className="momentumStoreItemInfo">
                        <div className="momentumStoreItemName">
                          {booster.name}
                          {owned > 0 && <span className="momentumOwnedBadge">×{owned}</span>}
                        </div>
                        <div className="momentumStoreItemDesc">{booster.description}</div>
                      </div>
                    </div>

                    <div className="momentumBoosterActions">
                      <button
                        type="button"
                        className={`momentumBuyBtn${canAfford ? ' is-affordable' : ''}`}
                        disabled={!canAfford}
                        onClick={() => onBuyBooster(booster.id)}
                      >
                        BUY 1 · {booster.cost} PTS
                      </button>
                      <button
                        type="button"
                        className={`momentumArmBtn${armed ? ' is-active' : ''}`}
                        disabled={owned <= 0}
                        onClick={() => onToggleArmBooster(booster.id)}
                      >
                        {armed ? '✓ ARMED FOR NEXT RUN' : owned > 0 ? 'ARM FOR RUN' : 'NONE OWNED'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {tab === 'skins' && (
            <div className="momentumStoreGrid momentumStoreGrid--skins">
              {SKIN_CATALOG.map((skin) => {
                const unlocked = store.unlockedSkins.includes(skin.id)
                const equipped = store.equippedSkin === skin.id
                const canAfford = store.points >= skin.cost

                return (
                  <div
                    key={skin.id}
                    className={`momentumStoreItem${equipped ? ' is-armed' : ''}`}
                    style={{ '--item-accent': skin.ringPrimary } as React.CSSProperties}
                  >
                    <div className="momentumSkinPreviewRow">
                      <div
                        className="momentumSkinOrb"
                        style={{ background: skin.previewGradient }}
                        aria-hidden="true"
                      />
                      <div className="momentumStoreItemInfo">
                        <div className="momentumStoreItemName">{skin.name}</div>
                        <div className="momentumStoreItemDesc">
                          {skin.prismatic
                            ? 'Iridescent cycling chrome rings & prismatic energy trail'
                            : 'Custom chrome alloy finish, neon orbital rings & matching trail'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={`momentumBuyBtn${
                        equipped ? ' is-max' : unlocked || canAfford ? ' is-affordable' : ''
                      }`}
                      disabled={!unlocked && !canAfford}
                      onClick={() => onBuyOrEquipSkin(skin.id)}
                    >
                      {equipped
                        ? '✓ EQUIPPED'
                        : unlocked
                          ? 'EQUIP SKIN'
                          : `UNLOCK · ${skin.cost.toLocaleString()} PTS`}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="momentumStoreFooter">
          <span className="momentumStoreHint">
            Earn Points from every run score, floating golden Orbs, and Powerup pickups!
          </span>
          <button type="button" className="game-btn-primary" style={{ minHeight: 42, padding: '8px 24px' }} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  )
}
