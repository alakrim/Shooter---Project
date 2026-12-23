import { field, clamp, distance, objectives, move, pathTo, route } from './navigation.js'
import { validWatch, watchAt } from './watch.js'

export const soldierActions = ['move', 'flank', 'attack', 'defend', 'suppress', 'heal', 'retreat']
export const maxSoldierWaypoints = 4

export const actionMeta = {
  move: { label: 'Move', short: 'ADVANCE', tone: '#4bb8ff', icon: 'move' },
  flank: { label: 'Flank', short: 'FLANK', tone: '#4bb8ff', icon: 'routes' },
  attack: { label: 'Attack', short: 'ATTACK', tone: '#ffaf46', icon: 'attack' },
  defend: { label: 'Defend', short: 'TAKE COVER', tone: '#7ec8e3', icon: 'shield' },
  suppress: { label: 'Suppress', short: 'SUPPRESSING FIRE', tone: '#ff9b3d', icon: 'ammo' },
  heal: { label: 'Heal', short: 'HEAL', tone: '#49d687', icon: 'plus' },
  retreat: { label: 'Retreat', short: 'FALL BACK', tone: '#ff7866', icon: 'retreat' },
  follow: { label: 'Follow', short: 'FOLLOW', tone: '#45d9e8', icon: 'follow' },
  overwatch: { label: 'Overwatch', short: 'OVERWATCH', tone: '#49d687', icon: 'scope' },
}

export function validPoint(p, maxX = field.deployX, minZ = -field.rear, maxZ = field.rear) {
  return (
    !!p &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.z) &&
    Math.abs(p.x) <= maxX + 0.01 &&
    p.z >= minZ - 0.01 &&
    p.z <= maxZ + 0.01
  )
}

export function validFollow(f, campaign = false) {
  if (!f || typeof f !== 'object') return false
  if (campaign) return Number.isInteger(f.ref) && f.ref >= 0
  return (
    Number.isInteger(f.squad) &&
    f.squad >= 0 &&
    f.squad < 5 &&
    Number.isInteger(f.member) &&
    f.member >= 0 &&
    f.member < 10
  )
}

export function validDirective(d, campaign = false) {
  if (d === undefined || d === null) return true
  if (typeof d !== 'object' || Array.isArray(d)) return false
  if (d.action !== undefined && !soldierActions.includes(d.action)) return false
  if (d.flag !== undefined && !['A', 'B', 'C', 'D'].includes(d.flag)) return false
  if (d.via !== undefined) {
    if (
      !Array.isArray(d.via) ||
      d.via.length > maxSoldierWaypoints ||
      !d.via.every((v) => validPoint(v))
    )
      return false
  }
  if (d.target !== undefined && !validPoint(d.target)) return false
  if (d.follow !== undefined && !validFollow(d.follow, campaign)) return false
  if (d.low !== undefined && typeof d.low !== 'boolean') return false
  if (d.label !== undefined && (typeof d.label !== 'string' || d.label.length > 18)) return false
  return true
}

export function clampMapPoint(p) {
  const out = {
    x: Math.round(clamp(p.x, -field.deployX, field.deployX) * 100) / 100,
    z: Math.round(clamp(p.z, -field.rear, field.rear) * 100) / 100,
  }
  move(out, 0, 0)
  out.x = Math.round(clamp(out.x, -field.deployX, field.deployX) * 100) / 100
  out.z = Math.round(clamp(out.z, -field.rear, field.rear) * 100) / 100
  return out
}

export function cleanDirective(d) {
  if (!d || typeof d !== 'object') return undefined
  const out = {}
  if (d.action && soldierActions.includes(d.action)) out.action = d.action
  if (d.flag && ['A', 'B', 'C', 'D'].includes(d.flag)) out.flag = d.flag
  if (Array.isArray(d.via) && d.via.length)
    out.via = d.via.slice(0, maxSoldierWaypoints).map((v) => clampMapPoint(v))
  if (d.target && Number.isFinite(d.target.x) && Number.isFinite(d.target.z))
    out.target = clampMapPoint(d.target)
  if (d.follow) {
    if (Number.isInteger(d.follow.ref)) out.follow = { ref: d.follow.ref }
    else if (Number.isInteger(d.follow.squad) && Number.isInteger(d.follow.member))
      out.follow = { squad: d.follow.squad, member: d.follow.member }
  }
  if (d.low !== undefined) out.low = !!d.low
  if (typeof d.label === 'string' && d.label.trim()) out.label = d.label.trim().slice(0, 18)
  return Object.keys(out).length ? out : undefined
}

export function hasCustomOrder(slot) {
  if (!slot) return false
  return !!(slot.watch || cleanDirective(slot.order))
}

// Detect whether linking `fromKey -> toKey` would form a self-follow or cycle.
export function wouldCycleFollow(fromKey, toKey, getFollowKey) {
  if (!toKey || fromKey === toKey) return true
  const seen = new Set([fromKey])
  let cur = toKey
  for (let i = 0; i < 64 && cur; i++) {
    if (seen.has(cur)) return true
    seen.add(cur)
    cur = getFollowKey(cur)
  }
  return false
}

// Compute the fallback rally point behind the soldier's starting position.
export function defaultRetreatPoint(spawn) {
  const out = {
    x: clamp(spawn.x, -field.deployX, field.deployX),
    z: clamp(Math.max(spawn.z + 8, field.rear - 3), field.front, field.rear),
  }
  move(out, 0, 0)
  out.z = clamp(out.z, field.front, field.rear)
  return out
}

// Compute a crisp visual key (action type, tone, icon, callout subtitle) for any soldier.
export function describeOrder(slot, squadOrder, squadRole, getName, hasWatch = !!slot?.watch) {
  const d = slot?.order ?? {}
  if (d.follow) {
    const targetName = getName?.(d.follow) ?? 'SQUAD'
    const isMedic = d.action === 'heal'
    return {
      kind: isMedic ? 'heal' : 'follow',
      tone: isMedic ? actionMeta.heal.tone : actionMeta.follow.tone,
      icon: isMedic ? 'plus' : 'follow',
      text: (isMedic ? 'HEAL ' : 'FOLLOW ') + targetName,
      short: isMedic ? 'HEAL' : 'FOLLOW',
    }
  }
  if (hasWatch && (!d.action || d.action === 'defend')) {
    return {
      kind: 'overwatch',
      tone: actionMeta.overwatch.tone,
      icon: 'scope',
      text: 'OVERWATCH',
      short: 'OVERWATCH',
    }
  }
  if (d.action) {
    const meta = actionMeta[d.action] ?? actionMeta.move
    const dest = d.flag
      ? objectives.find((o) => o.name === d.flag)?.site?.toUpperCase() ?? d.flag
      : ''
    let text = meta.short
    if (d.action === 'move') text = dest ? 'ADVANCE ' + dest : d.via?.length ? 'MOVE TO POINT' : 'ADVANCE'
    else if (d.action === 'flank') text = dest ? 'FLANK ' + dest : 'FLANK'
    else if (d.action === 'attack') text = dest ? 'ATTACK ' + dest : 'ASSAULT'
    else if (d.action === 'defend')
      text = d.low ? 'TAKE COVER' : dest ? 'DEFEND ' + dest : d.via?.length ? 'HOLD POINT' : 'HOLD LINE'
    else if (d.action === 'suppress') text = dest ? 'SUPPRESS ' + dest : 'SUPPRESSING FIRE'
    else if (d.action === 'heal') text = dest ? 'HEAL ' + dest : 'HEAL SQUAD'
    else if (d.action === 'retreat') text = 'FALL BACK'
    return { kind: d.action, tone: meta.tone, icon: meta.icon, text, short: meta.short }
  }
  // Inherit squad order display
  const tactic = squadOrder?.tactic || 'Advance'
  const flag = route(squadOrder)
  const site = flag?.site?.toUpperCase() ?? ''
  if (tactic === 'Hold') {
    return {
      kind: 'defend',
      tone: actionMeta.defend.tone,
      icon: 'shield',
      text: squadOrder?.via?.length ? 'MOVE & DEFEND' : 'HOLD LINE',
      short: 'DEFEND',
    }
  }
  if (tactic === 'Flank') {
    return {
      kind: 'flank',
      tone: actionMeta.flank.tone,
      icon: 'routes',
      text: 'FLANK ' + site,
      short: 'FLANK',
    }
  }
  if (squadRole === 2) {
    return {
      kind: 'suppress',
      tone: actionMeta.suppress.tone,
      icon: 'ammo',
      text: 'SUPPRESS ' + site,
      short: 'SUPPRESS',
    }
  }
  if (squadRole === 3) {
    return {
      kind: 'overwatch',
      tone: actionMeta.overwatch.tone,
      icon: 'scope',
      text: 'OVERWATCH ' + site,
      short: 'OVERWATCH',
    }
  }
  if (squadRole === 4) {
    return {
      kind: 'heal',
      tone: actionMeta.heal.tone,
      icon: 'plus',
      text: 'HEAL · ' + site,
      short: 'HEAL',
    }
  }
  return {
    kind: 'move',
    tone: squadRole === 1 ? actionMeta.attack.tone : actionMeta.move.tone,
    icon: squadRole === 1 ? 'attack' : 'move',
    text: (squadRole === 1 ? 'PUSH ' : 'ADVANCE ') + site,
    short: squadRole === 1 ? 'ATTACK' : 'ADVANCE',
  }
}

// Compute the preview path points for an individual soldier (using real cover pathfinding).
export function previewSoldierPath(spawn, slot, squadOrder, squadRole, squadPreview, resolveFollowPos) {
  const d = slot?.order
  const start = { x: spawn.x, z: spawn.z }
  move(start, 0, 0)
  if (d?.follow && resolveFollowPos) {
    const leader = resolveFollowPos(d.follow)
    if (leader) {
      return {
        points: [start, ...pathTo(start, leader)],
        kind: d.action === 'heal' ? 'heal' : 'follow',
        style: 'follow',
      }
    }
  }
  if (slot?.watch && (!d?.action || d.action === 'defend' || d.action === 'suppress')) {
    const w = slot.watch
    const end = { x: w.x, z: w.z }
    const pts = distance(start, end) > 0.35 ? [start, ...pathTo(start, end)] : [start]
    return {
      points: pts,
      kind: d?.action === 'suppress' ? 'suppress' : 'overwatch',
      style: 'watch',
      watch: w,
    }
  }
  if (!d?.action && !d?.via?.length && !d?.target && !d?.flag) {
    return {
      points: squadPreview ?? [start],
      kind:
        squadOrder?.tactic === 'Hold'
          ? 'defend'
          : squadOrder?.tactic === 'Flank'
            ? 'flank'
            : squadRole === 2
              ? 'suppress'
              : squadRole === 4
                ? 'heal'
                : squadRole === 1
                  ? 'attack'
                  : 'move',
      style: 'squad',
    }
  }
  const points = [start]
  const action = d?.action ?? 'move'
  const goals = []
  if (d?.via?.length) goals.push(...d.via)
  if (action === 'retreat') {
    const end = d?.target ?? d?.via?.at(-1) ?? defaultRetreatPoint(spawn)
    if (!d?.via?.length || d?.target) goals.push(end)
  } else if (action === 'defend' && !d?.target && !d?.flag && !d?.via?.length) {
    return { points: [start], kind: 'defend', style: 'hold' }
  } else if (d?.target) {
    goals.push(d.target)
  } else if (d?.flag || (action !== 'defend' && !d?.via?.length)) {
    const f = route({ ...squadOrder, x: start.x, z: start.z, flag: d?.flag ?? squadOrder?.flag })
    if (action === 'flank') {
      const side = start.x >= f.x ? 1 : -1
      if (!d?.via?.length) {
        goals.push({ x: clamp(f.x + side * 12, -field.deployX, field.deployX), z: f.z + 10 })
        goals.push({ x: clamp(f.x + side * 9, -field.deployX, field.deployX), z: f.z - 6 })
      }
      goals.push(f)
    } else if (action === 'suppress') {
      if (d?.via?.length) {
        // Move to vantage waypoint, then suppress target
      }
      // Show dashed firing lane toward target/flag handled by caller; keep move path to vantage only
      if (!d?.via?.length) return { points: [start], kind: 'suppress', style: 'custom', target: d?.target ?? route({ ...squadOrder, x: start.x, z: start.z, flag: d?.flag ?? squadOrder?.flag }), suppressLine: true }
    } else if (action !== 'defend') {
      goals.push(f)
    }
  }
  for (const g of goals) {
    const wp = clampMapPoint(g)
    if (distance(points.at(-1), wp) > 0.35) points.push(...pathTo(points.at(-1), wp))
  }
  return { points, kind: action, style: 'custom', target: d?.target, via: d?.via }
}

// A ready-to-use default tactical setup matching Ashline's combined-arms layout
// on Black Ridge: flanks A Quarry, suppresses B Relay, overwatch on C Mill,
// medics supporting the line, and linked fireteam buddy pairs.
export function defaultSkirmishPlan(perSide = 25) {
  const n = Math.max(1, Math.floor(perSide / 5))
  const mkSlots = (count, fn) => Array.from({ length: count }, (_, i) => fn(i, count))

  // Squad 0: Riflemen — west/center push & quarry cover (slot 2 centered on squad anchor)
  const rifleOrder = { x: -46, z: 42, flag: 'A', tactic: 'Advance' }
  const rifleSlots = mkSlots(n, (i) => {
    if (i === 2) return { dx: 0, dz: 0 }
    const dx = ((i % 5) - 2) * 3.1
    const dz = Math.floor(i / 5) * 2.8 + (i % 2) * 2.1
    if (i === 0) {
      return {
        dx: -4,
        dz: -4,
        order: { action: 'move', flag: 'A', via: [{ x: -39, z: 24 }, { x: -37, z: 14 }] },
      }
    }
    if (i === 1 && n >= 2) {
      return {
        dx: 28,
        dz: 4,
        order: { action: 'defend', low: true, target: { x: -12, z: 18 }, via: [{ x: -18, z: 26 }] },
      }
    }
    if (i === 3 && n >= 4) {
      return {
        dx: 4,
        dz: 3,
        order: { follow: { squad: 0, member: 0 } },
      }
    }
    return { dx, dz }
  })

  // Squad 1: Assault — Quarry flank & Relay push (slot 2 centered on squad anchor)
  const assaultOrder = { x: -16, z: 39, flag: 'B', tactic: 'Advance' }
  const assaultSlots = mkSlots(n, (i) => {
    if (i === 2) return { dx: 0, dz: 0 }
    if (i === 0) {
      return {
        dx: -42,
        dz: 0,
        order: { action: 'flank', flag: 'A', via: [{ x: -58, z: 20 }] },
      }
    }
    if (i === 1 && n >= 2) {
      return {
        dx: 4,
        dz: -6,
        order: { action: 'attack', flag: 'B', via: [{ x: -10, z: 22 }] },
      }
    }
    if (i === 3 && n >= 4) {
      return {
        dx: 38,
        dz: -3,
        order: { action: 'attack', flag: 'C', via: [{ x: 30, z: 16 }] },
      }
    }
    if (i === 4 && n >= 5) {
      return {
        dx: -36,
        dz: 3,
        order: { follow: { squad: 1, member: 0 } },
      }
    }
    return { dx: ((i % 5) - 2) * 2.4, dz: 2 + Math.floor(i / 5) * 2.6 }
  })

  // Squad 2: Support — Suppressing fire on Relay & Mill lane (slot 2 centered on squad anchor)
  const supportOrder = { x: 4, z: 45, flag: 'B', tactic: 'Hold' }
  const supportSlots = mkSlots(n, (i) => {
    if (i === 2) return { dx: 0, dz: 0 }
    if (i === 0) {
      return {
        dx: -16,
        dz: -12,
        watch: watchAt({ x: -12, z: 24 }, 0.34, true),
        order: { action: 'suppress', flag: 'B' },
      }
    }
    if (i === 1 && n >= 2) {
      return {
        dx: 16,
        dz: -10,
        watch: watchAt({ x: 20, z: 27 }, 0.12, true),
        order: { action: 'suppress', flag: 'C' },
      }
    }
    return {
      dx: ((i % 5) - 2) * 2.5,
      dz: Math.floor(i / 5) * 2.4,
    }
  })

  // Squad 3: Marksmen — Overwatch cone over C Mill & Relay (slot 2 centered on squad anchor)
  const marksOrder = { x: 46, z: 42, flag: 'C', tactic: 'Hold' }
  const marksSlots = mkSlots(n, (i) => {
    if (i === 2) return { dx: 0, dz: 0 }
    if (i === 0) {
      return {
        dx: 8,
        dz: -4,
        watch: watchAt({ x: 54, z: 38 }, -0.14, true),
        order: { action: 'defend', low: true },
      }
    }
    if (i === 1 && n >= 2) {
      return {
        dx: -4,
        dz: -6,
        watch: watchAt({ x: 42, z: 36 }, 0.16, true),
        order: { action: 'defend', low: true },
      }
    }
    return {
      dx: ((i % 5) - 2) * 2.8,
      dz: 2 + Math.floor(i / 5) * 2.6,
    }
  })

  // Squad 4: Medics — Dedicated heal support behind Relay & Assault (slot 2 centered on squad anchor)
  const medOrder = { x: 2, z: 41, flag: 'B', tactic: 'Advance' }
  const medSlots = mkSlots(n, (i) => {
    if (i === 2) return { dx: 0, dz: 0 }
    if (i === 0) {
      return {
        dx: 6,
        dz: -1,
        order: { action: 'heal', flag: 'B' },
      }
    }
    if (i === 1 && n >= 2) {
      return {
        dx: -16,
        dz: 2,
        order: { action: 'heal', follow: { squad: 1, member: 1 } },
      }
    }
    return {
      dx: ((i % 5) - 2) * 2.6,
      dz: 4 + Math.floor(i / 5) * 2.4,
    }
  })

  // Clamp every generated spawn strictly inside the deployment zone & clear of cover.
  const all = [
    { ...rifleOrder, slots: rifleSlots },
    { ...assaultOrder, slots: assaultSlots },
    { ...supportOrder, slots: supportSlots },
    { ...marksOrder, slots: marksSlots },
    { ...medOrder, slots: medSlots },
  ]
  for (const sq of all) {
    sq.slots = sq.slots.map((s) => {
      const p = {
        x: clamp(sq.x + s.dx, -field.deployX, field.deployX),
        z: clamp(sq.z + s.dz, field.front, field.rear),
      }
      move(p, 0, 0)
      p.x = clamp(p.x, -field.deployX, field.deployX)
      p.z = clamp(p.z, field.front, field.rear)
      const out = {
        dx: Math.round((p.x - sq.x) * 100) / 100,
        dz: Math.round((p.z - sq.z) * 100) / 100,
      }
      if (s.watch && validWatch(s.watch)) out.watch = s.watch
      if (s.order) out.order = cleanDirective(s.order)
      return out
    })
  }
  return all
}

export function resizeSlots(orders, perSide) {
  const n = Math.max(1, Math.floor(perSide / 5))
  for (const sq of orders) {
    if (!sq.slots) continue
    if (sq.slots.length > n) sq.slots.length = n
    while (sq.slots.length < n) {
      const i = sq.slots.length
      const p = {
        x: clamp(sq.x + ((i % 5) - 2) * 2.3, -field.deployX, field.deployX),
        z: clamp(sq.z + Math.floor(i / 5) * 2.6 + (i % 2) * 1.4, field.front, field.rear),
      }
      move(p, 0, 0)
      p.x = clamp(p.x, -field.deployX, field.deployX)
      p.z = clamp(p.z, field.front, field.rear)
      sq.slots.push({
        dx: Math.round((p.x - sq.x) * 100) / 100,
        dz: Math.round((p.z - sq.z) * 100) / 100,
      })
    }
    // Strip any follow pointers that now point past the resized squad length.
    for (const sl of sq.slots) {
      if (sl.order?.follow && sl.order.follow.member >= n) delete sl.order.follow
      if (sl.order && !cleanDirective(sl.order)) delete sl.order
    }
  }
}
