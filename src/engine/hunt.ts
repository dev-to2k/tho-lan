import * as THREE from 'three'
import { needsLure, PLAYER, SPECIES } from '../game/balance'
import { emit, getState } from '../game/store'
import { showToast } from '../ui/uiState'
import { breathingKit } from '../game/actions'
import type { GameState, SpeciesId } from '../game/types'
import { input } from '../input/input'
import type { Creature } from '../world/creatures'
import { distanceTo } from '../world/prey'
import type { World } from '../world/world'
import type { Hands } from './hands'
import type { Player } from './player'
import { isWading } from './wade'
import { t } from '../i18n/i18n.ts'

const TOUCH = window.matchMedia('(pointer: coarse)').matches
const LABELS = {
  sneak: TOUCH ? t('Đẩy cần nhẹ tay để áp sát') : t('Giữ chuột phải để áp sát'),
  poke: TOUCH ? t('Chạm Chọc que để dụ tôm ra') : t('Q: chọc que dụ tôm ra'),
  pokeAgain: TOUCH ? t('Chọc thêm một lần') : t('Q: chọc thêm một lần'),
  above: t('Ngoi cao hơn, bắt từ trên lưng'),
  grabLobster: TOUCH ? t('Giữ Bắt: chộp từ trên lưng') : t('Giữ E: chộp từ trên lưng'),
  grabBare: TOUCH ? t('Giữ Bắt: chưa có que, dễ gãy râu tôm') : t('Giữ E: chưa có que, dễ gãy râu tôm'),
  shellNear: t('Ổ ốc hương ngay đây, lại gần'),
  pickup: TOUCH ? t('Giữ Bắt để nhặt') : t('Giữ E để nhặt'),
  behind: t('Vòng ra sau lưng cua'),
  followCrab: TOUCH ? t('Đúng hướng rồi, đẩy cần nhẹ tay lại gần') : t('Đúng hướng rồi, giữ chuột phải lại gần'),
  behindSmall: t('Vòng ra sau lưng ghẹ kẻo bị kẹp'),
  grabSmall: TOUCH ? t('Giữ Bắt: nắm mai ghẹ từ phía sau') : t('Giữ E: nắm mai ghẹ từ phía sau'),
  grabCrab: TOUCH ? t('Giữ Bắt: ôm mai cua') : t('Giữ E: ôm mai cua'),
  closer: TOUCH ? t('Chạm nút góc nhìn để nhìn gần và bắt') : t('V: nhìn gần để bắt'),
  homeward: t('Đủ việc rồi, theo mũi tên đỏ về bờ'),
  homewardBoat: t('Đủ việc rồi, theo mũi tên đỏ về thuyền'),
  dive: TOUCH ? t('Giữ nút mũi tên xuống để lặn') : t('Giữ C: lặn xuống'),
  board: TOUCH ? t('Giữ Bắt để lên thuyền') : t('Giữ E để lên thuyền'),
  ashore: TOUCH ? t('Giữ Bắt để lội về bờ') : t('Giữ E để lội về bờ'),
  needLure: t('Tôm lanh lắm, chưa có que thì chưa bắt được'),
}

/** Con nằm trong tầm này mới được nhắm và mới được nhắc tới, mét và radian */
const NOTICE = { withinM: 6, angle: 1.2 }

/** Giữ trên tay cho người chơi ngắm trước khi vào túi, giây */
const TROPHY_SEC: Partial<Record<SpeciesId, number>> = { top_shell: 0.7, king_crab: 4 }

export interface HuntResult {
  prompt: string | null
  progress: number | null
  alert: number | null
  airLost: number
  action: GameState['action']
}

type TryCatch = (species: SpeciesId, weightKg: number, damaged: boolean) => boolean

/** Nối người chơi với con mồi: nhắm, chọc que, bắt */
export class Hunt {
  world: World
  private camera: THREE.Camera
  private hands: Hands
  /** con vừa bắt, còn giãy trên tay */
  private trophy: { creature: Creature; left: number } | null = null
  private held = 0
  private target: Creature | null = null
  private pokeCooldown = 0
  private grabLocked = false
  private eye = new THREE.Vector3()
  private aim = new THREE.Vector3()
  private toPrey = new THREE.Vector3()

  constructor(world: World, camera: THREE.Camera, hands: Hands) {
    this.world = world
    this.camera = camera
    this.hands = hands
  }

  label(key: keyof typeof LABELS) {
    return LABELS[key]
  }

  private nearest(player: Player) {
    let best: Creature | null = null
    let bestScore = NOTICE.withinM
    for (const creature of this.world.creatures) {
      if (!creature.visible || creature.prey.state === 'flee' || creature.prey.state === 'grabbed') continue
      const distance = distanceTo(creature.prey, player.position)
      const angle = this.angleTo(creature, player)
      const score = distance + angle * 1.5
      if (angle < NOTICE.angle && score < bestScore) {
        best = creature
        bestScore = score
      }
    }
    return best
  }

  /** Góc lệch giữa tia nhìn và con vật, radian */
  private angleTo(creature: Creature, player: Player) {
    const { position } = creature.prey
    this.toPrey.set(position.x, position.y + 0.08, position.z).sub(player.position)
    const cosPitch = Math.cos(player.pitch)
    this.aim.set(-Math.sin(player.yaw) * cosPitch, Math.sin(player.pitch), -Math.cos(player.yaw) * cosPitch)
    return this.aim.angleTo(this.toPrey)
  }

  private updateCreatures(dt: number, player: Player) {
    const { lightOn } = getState()
    for (const creature of this.world.creatures) {
      const lampOnPrey = lightOn && this.angleTo(creature, player) < 0.3
      const before = creature.prey.alert
      const fled = this.world.preyRules.update(creature.prey, { position: player.position, speed: player.speed, lampOnPrey }, dt)
      if (before < 0.5 && creature.prey.alert >= 0.5) emit({ type: 'alarmed' })
      if (!fled) continue
      const isDazzled = lampOnPrey && player.speed <= PLAYER.sneakSpeed * 1.3
      // con chạy ngoài tầm mắt thì im, kẻo tưởng là con đang nhắm
      if (distanceTo(creature.prey, player.position) > NOTICE.withinM || this.angleTo(creature, player) > NOTICE.angle) continue
      const who = { name: t(SPECIES[creature.species].name).toLowerCase() }
      const reason = isDazzled ? t('Đèn rọi vào mặt, {name} giật mình chạy mất', who) : t('Bơi nhanh quá, {name} giật mình chạy mất', who)
      emit({ type: 'escaped', species: creature.species, reason })
    }
  }

  private poke(creature: Creature, player: Player) {
    const { params } = creature.prey
    const inRange =
      distanceTo(creature.prey, player.position) < (params.lureRangeM ?? 0) &&
      this.angleTo(creature, player) < THREE.MathUtils.degToRad(params.lureAngleDeg ?? 0)
    this.pokeCooldown = 0.8
    emit({ type: 'poke' })
    if (inRange) this.world.preyRules.poke(creature.prey)
  }

  private promptFor(creature: Creature, distance: number, player: Player): string | null {
    const { prey, species } = creature
    const inReach = distance < PLAYER.reachM
    if (species === 'top_shell') return inReach ? LABELS.pickup : LABELS.shellNear
    if (species === 'king_crab') {
      if (distance >= 5) return null
      if (this.world.preyRules.grab(prey, player.position) === 'pinched') return LABELS.behind
      return inReach ? LABELS.grabCrab : LABELS.followCrab
    }
    if (species === 'blue_crab') {
      // ghẹ còn xa thì đừng nhắc, kẻo lấn lời chỉ chỗ tôm với ốc
      if (distance >= 2.5) return null
      if (this.world.preyRules.grab(prey, player.position) === 'pinched') return LABELS.behindSmall
      return inReach ? LABELS.grabSmall : LABELS.sneak
    }
    if (prey.state === 'lured') {
      if (player.position.y - prey.position.y < (prey.params.grabMinHeightM ?? 0)) return LABELS.above
      return inReach ? LABELS.grabLobster : null
    }
    if (isWading() && !breathingKit().hasLure) return LABELS.needLure
    if (!breathingKit().hasLure) return inReach ? LABELS.grabBare : LABELS.sneak
    if (distance < (prey.params.lureRangeM ?? 0)) return prey.pokes > 0 ? LABELS.pokeAgain : LABELS.poke
    return LABELS.sneak
  }

  /** Đủ thời gian giữ: xét kết quả bắt */
  private finishGrab(creature: Creature, player: Player, tryCatch: TryCatch): number {
    this.held = 0
    this.grabLocked = true
    const { prey, species } = creature
    const result = this.world.preyRules.grab(prey, player.position)
    if (result === 'unavailable') return 0
    // hai lượt lội chỉ cho thấy tôm, bắt được ngay thì hỏng bước học dùng que
    if (isWading() && species === 'green_lobster' && !breathingKit().hasLure) {
      this.world.preyRules.scare(prey)
      emit({ type: 'escaped', species, reason: t('Nó lùi mất rồi. Phải có que mới dụ ra được') })
      return 0
    }
    if (result === 'too_low' || result === 'pinched') {
      this.world.preyRules.scare(prey)
      const pinched = result === 'pinched'
      emit({ type: 'escaped', species, reason: pinched ? t('Bắt từ phía trước nên bị kẹp') : t('Bắt thấp quá, phải chộp từ trên lưng') })
      if (pinched) emit({ type: 'hurt' })
      return pinched ? breathingKit().pinchAirLossSec : 0
    }
    if (!tryCatch(species, creature.weightKg, result === 'damaged')) {
      showToast(isWading() ? t('Tay đầy rồi, lội về bờ bán đã') : t('Túi đầy rồi, lên thuyền bán đã'))
      return 0
    }
    // Con trước còn trên tay thì cho vào túi luôn, không để nó treo lơ lửng dưới nước
    if (this.trophy) this.trophy.creature.prey.state = 'caught'
    prey.state = 'grabbed'
    this.world.stirSand(prey.position, species === 'king_crab')
    this.trophy = { creature, left: TROPHY_SEC[species] ?? 2 }
    return 0
  }

  /** Con vật nằm trên tay trước mắt một lúc rồi mới vào túi */
  private updateTrophy(dt: number) {
    if (!this.trophy) return
    const { creature } = this.trophy
    this.trophy.left -= dt
    if (this.trophy.left <= 0) {
      creature.prey.state = 'caught'
      this.trophy = null
      return
    }
    const big = creature.species === 'king_crab'
    const place = this.toPrey.set(0, big ? -0.1 : -0.2, big ? -0.68 : -0.5)
    creature.object.position.copy(this.camera.localToWorld(place))
    this.camera.getWorldQuaternion(creature.object.quaternion)
    creature.object.rotateX(0.55)
    // hai tay nghiêng nhẹ con cua cho thấy cả mai lẫn càng
    if (big) creature.object.rotateX(Math.sin(this.trophy.left * 1.6) * 0.2)
  }

  private poseHands(target: Creature | null, player: Player, distance: number) {
    this.hands.carried = this.trophy?.creature.species === 'king_crab' ? this.trophy.creature.object : null
    if (this.trophy) return this.hands.setPose('hold')
    if (this.hands.rodVisible) return this.hands.setPose('hold_rod')
    if (this.held > 0) return this.hands.setPose('grab')
    if (target && distance < 1.5) return this.hands.setPose('reach')
    this.hands.setPose(player.speed > 0.5 ? 'swim' : 'idle')
  }

  update(dt: number, player: Player, air: number, canGrab: boolean, tryCatch: TryCatch): HuntResult {
    this.updateCreatures(dt, player)
    this.eye.copy(player.position)
    this.pokeCooldown = Math.max(0, this.pokeCooldown - dt)
    if (!input.grab) {
      this.held = 0
      this.grabLocked = false
    }
    const target = this.nearest(player)
    if (target !== this.target) this.held = 0
    this.target = target
    this.animateRod(target, player)
    this.updateTrophy(dt)
    this.poseHands(target, player, target ? distanceTo(target.prey, player.position) : Infinity)
    if (input.poke) {
      input.poke = false
      if (target && this.pokeCooldown === 0 && breathingKit().hasLure) this.poke(target, player)
    }
    if (!target) return { prompt: null, progress: null, alert: null, airLost: 0, action: null }

    const distance = distanceTo(target.prey, player.position)
    const alert = target.prey.params.senseRadius && distance < 6 ? target.prey.alert : null
    let airLost = 0
    let progress: number | null = null
    if (input.grab && !this.grabLocked && canGrab && air > 0 && distance < PLAYER.reachM) {
      this.held += dt
      progress = Math.min(1, this.held / target.prey.params.holdTime)
      if (progress >= 1) airLost = this.finishGrab(target, player, tryCatch)
    }
    return { prompt: this.promptFor(target, distance, player), progress, alert, airLost, action: this.actionFor(target, distance) }
  }

  private actionFor({ prey, species }: Creature, distance: number): GameState['action'] {
    const canPoke = breathingKit().hasLure && needsLure(species) && prey.state === 'idle' && distance < (prey.params.lureRangeM ?? 0)
    if (canPoke) return 'poke'
    return distance < PLAYER.reachM ? 'grab' : null
  }

  /** Que chỉ giơ ra khi gần tôm, thọc tới theo nhịp chọc */
  private animateRod(target: Creature | null, player: Player) {
    const ready = breathingKit().hasLure && !!target && needsLure(target.species) && target.prey.state === 'idle' && distanceTo(target.prey, player.position) < 3.2 && !this.trophy
    const thrust = Math.sin(Math.min(1, this.pokeCooldown / 0.8) * Math.PI) * 0.38
    this.hands.showRod(ready, thrust)
  }
}
