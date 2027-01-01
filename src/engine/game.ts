import * as THREE from 'three'
import { addCatch, breathingKit, finishDive, handleBlackout, swimSpeed } from '../game/actions'
import { DIVE, PLAYER } from '../game/balance'
import { emit, getState, setState, subscribe } from '../game/store'
import type { Phase, Quality, ZoneId } from '../game/types'
import { bodySpec } from '../game/physics'
import { getCareer } from '../game/career/career'
import { isCareer, isTrialBay, session, type DiverPose } from '../game/save'
import { input } from '../input/input'
import { screenSize } from '../input/landscape'
import { loadBody } from '../rust/body'
import { setUi, showToast } from '../ui/uiState'
import { BOARD_DISTANCE, BOAT_POSITION } from '../world/boat'
import { waveHeight } from '../world/surface'
import { rememberView, setDetailScale } from '../world/scatter'
import { World } from '../world/world'
import { compressTexturesWith, loadCaustics, loadTexture } from './assets'
import { Hands } from './hands'
import { Hunt } from './hunt'
import { Shake, verticalFov } from './lens'
import { Player } from './player'
import { describeFrames } from './frameReport'
import { AdaptiveResolution } from './resolution'
import { PostPipeline } from './post'
import { endVoyage, getDay, goalOf } from '../game/day'
import { getView } from '../story/view'
import { SafetyStop } from './ascent'
import { Shore } from './shore'
import { Voyage } from './voyage'
import { isWading, WADE_DISTANCE, WADE_ENTRY, WADE_PITCH } from './wade'
import { View } from './view'
import { SUN_DIR_WATER, updateWaterForDepth, waterUniforms } from './water'
import { t } from '../i18n/i18n.ts'

const SHADOW_SIZE: Record<Quality, number> = { low: 1024, medium: 1024, high: 2048 }
/** Điện thoại vẽ lại bóng mỗi ba khung. Nắng đứng yên nên bóng đá không đổi, chỉ cá và tay trễ một chút */
const SHADOW_EVERY: Record<Quality, number> = { low: 3, medium: 1, high: 1 }
const SHADOW_RANGE = 11
const HUD_INTERVAL = 0.1
/** Đang dạy nhìn và bơi thì chưa nhắc lặn, mỗi lúc một lời nhắc */
const LOOK_FIRST = new Set(['look', 'swim'])
/** Khung hình đứng lâu hơn (ẩn tab, đang tải) không phải do máy yếu, chỉ tính chừng này giây */
const LONGEST_FRAME = 0.1
/** Màn bến, tạm dừng, cảnh thoại: cảnh phía sau chỉ cần 30 hình mỗi giây, đỡ nóng máy */
const BACKDROP_FRAME = 1 / 32
const FRAMES_KEPT = 300
/** Cảnh thử Vịnh Sương: bắt được cua hoặc nổi lên thì chừng này giây sau về màn hình chính */
/** Ngắm cua xong mới hiện dòng kết, dòng kết ở lại đủ để đọc */
const BAY_TROPHY_SEC = 4
/** Cách bao lâu mới nhắc lại chuyện dòng chảy ở mép vùng lặn */
const EDGE_LINE_SEC = 10
const BAY_LINE_SEC = 4

export class Game {
  player = new Player()
  world!: World
  renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(72, 1, 0.04, 2500)
  private post: PostPipeline
  private sun = new THREE.DirectionalLight('#fff3dc', 6.5)
  private lamp = new THREE.SpotLight('#fff3df', 0, 26, 0.8, 1, 1.6)
  private hunt!: Hunt
  private hands = new Hands()
  private view = new View()
  private shake = new Shake()
  private safetyStop = new SafetyStop(false)
  /** bến, chỉ có khi đang ở bờ */
  private shore: Shore | null = null
  private voyage = new Voyage()
  private quality: Quality
  /** đồ nghề và vùng lặn quyết định, game.ts chỉ đọc từ store */
  private air = DIVE.airMaxSec
  private shiftLeft = DIVE.shiftTimeSec
  private graceLeft = DIVE.blackoutGraceSec
  private wetLens = 0
  /** đã mở mắt dưới nước bao lâu trong lượt này, giây */
  private underwaterSec = 0
  private holdsBreath = false
  private wasUnder = false
  private edgeQuiet = 0
  private hudTimer = 0
  private breathTimer = 0
  private last = 0
  private boardHold = 0
  private bayEnding = 0
  private frameTimes: number[] = []
  private resolution: AdaptiveResolution
  private ahead = new THREE.Vector3()
  private frameCount = 0
  /** Kiểm thử đặt camera cố định */
  freeze = false

  private constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    compressTexturesWith(this.renderer)
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.info.autoReset = false
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.post = new PostPipeline(this.renderer, quality)
    this.resolution = new AdaptiveResolution(Math.min(window.devicePixelRatio, this.post.maxPixelRatio))
    this.setupLights()
    window.addEventListener('resize', this.resize)
    this.resize()
  }

  static async create(canvas: HTMLCanvasElement, quality: Quality, zone: ZoneId) {
    const game = new Game(canvas, quality)
    const [caustics, waves, sky] = await Promise.all([
      loadCaustics(),
      loadTexture('water/waves_n.webp', false),
      loadTexture('textures/sky.jpg', true),
    ])
    waterUniforms.uCaustics.value = caustics
    waterUniforms.uWavesN.value = waves
    waterUniforms.uSky.value = sky
    sky.mapping = THREE.EquirectangularReflectionMapping
    game.lightFromSky(sky)
    // điện thoại hay thu lại card đồ họa khi chuyển ứng dụng: ánh sáng trời là ảnh tự vẽ nên phải vẽ lại
    canvas.addEventListener('webglcontextrestored', () => game.lightFromSky(sky))
    await Promise.all([game.enterZone(zone), game.loadBody()])
    game.camera.add(game.hands.root)
    if (getState().view === 'third') void game.loadDiver()
    game.renderer.setAnimationLoop(game.frame)
    session.readPose = game.readPose
    subscribe(game.followStore)
    return game
  }

  private async loadBody() {
    this.player.body = await loadBody()
  }

  private lightFromSky(sky: THREE.Texture) {
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromEquirectangular(sky).texture
    this.scene.environmentIntensity = 0.75
    pmrem.dispose()
  }

  private hasAskedDiver = false

  /** Thân thợ lặn chỉ tải khi đổi sang góc thứ ba; trong lúc chờ vẫn chơi ở góc thứ nhất */
  private async loadDiver() {
    if (this.hasAskedDiver) return
    this.hasAskedDiver = true
    await this.view.load()
    this.scene.add(this.view.diver.root)
    await this.renderer.compileAsync(this.view.diver.root, this.camera, this.scene)
  }

  private hasDived = false
  /** đàn con vật của ngày này đang được đặt vào cảnh */
  private spawning = Promise.resolve()
  private seen = { day: getState().day, zone: getState().zone, phase: getState().phase, fov: getState().fov }

  /** Sang ngày, đổi vùng hay bắt đầu lượt mới thì dựng lại cảnh */
  private followStore = () => {
    const { day, zone, phase, quality, fov, view } = getState()
    const before = this.seen
    this.seen = { day, zone, phase, fov }
    if (fov !== before.fov) this.resize()
    if (view === 'third') void this.loadDiver()
    if (phase === 'paused' && before.phase !== 'paused') this.reportFrames()
    if (quality !== this.quality) void this.changeQuality(quality)
    const starts = (phase === 'surface' || phase === 'diving') && ['title', 'market', 'blackout', 'shore', 'voyage'].includes(before.phase)
    if (starts) this.refillAir()
    if (phase === 'shore' && (before.phase !== 'shore' || day !== before.day)) void this.goAshore(before.phase, day !== before.day)
    if (phase === 'voyage' && before.phase !== 'voyage') this.voyage.start(this.world.boatGroup)
    if (before.phase === 'voyage' && phase !== 'voyage') this.voyage.end(this.world.boatGroup)
    if (phase === 'title' || phase === 'surface' || phase === 'voyage') this.leaveShore()
    if (starts || zone !== before.zone) this.enterZone(zone).catch(window.showBootError)
  }

  /** Lên bến: nạp cảnh bến rồi giấu biển đi. Rời vựa hay hết tạm dừng thì đứng nguyên chỗ cũ. */
  private async goAshore(from: Phase, isNewDay: boolean) {
    if (this.shore && (from === 'market' || from === 'paused') && !isNewDay) return
    const shore = this.shore ?? (await Shore.create(this.quality))
    const { phase } = getState()
    if (phase === 'surface' || phase === 'title' || (this.shore && this.shore !== shore)) return
    this.shore = shore
    shore.enter()
    this.world.readyBoat()
    // cảnh thoại có thể mở ngay lúc này và dừng bến lại, nên đặt camera trước
    shore.placeCamera(0, this.camera)
    this.scene.add(shore.group)
    this.world.group.visible = false
  }

  private leaveShore() {
    this.world.group.visible = true
    if (!this.shore) return
    this.scene.remove(this.shore.group)
    this.shore.dispose()
    this.shore = null
  }

  /** Vùng gọi sau cùng; gọi dồn thì xếp hàng, vùng đã đổi ý thì bỏ qua */
  private targetZone: ZoneId | null = null
  private entering = Promise.resolve()
  private isBuilding = false
  /** Con vật đã thả sẵn lúc dựng vịnh, lượt vào này khỏi thả lại */
  private isStocked = false

  /** Đổi mức đồ họa giữa chừng: dựng lại cảnh, giữ nguyên người chơi, con vật và lượt lặn */
  private async changeQuality(quality: Quality) {
    this.quality = quality
    this.post.dispose()
    this.post = new PostPipeline(this.renderer, quality)
    this.resolution = new AdaptiveResolution(Math.min(window.devicePixelRatio, this.post.maxPixelRatio))
    this.setShadows()
    this.resize()
    this.entering = this.entering.then(() => this.rebuildWorld(quality))
    await this.entering
  }

  /** Xếp hàng chung với đổi vùng, nên lúc này không ai khác đang dựng cảnh */
  private async rebuildWorld(quality: Quality) {
    if (this.quality !== quality) return
    await this.spawning
    const old = this.world
    const next = await World.create(old.zone, quality, this.renderer)
    await this.spawning
    next.adopt(old)
    this.scene.remove(old.group)
    this.scene.add(next.group)
    this.world = next
    this.hunt.world = next
    old.dispose()
  }

  /** Số đo của đoạn vừa chơi, hiện ở màn tạm dừng */
  private reportFrames() {
    const { width, height } = this.renderer.domElement
    setUi({ frameReport: describeFrames(this.frameTimes, width, height, this.renderer.info.render.triangles) })
  }

  async enterZone(zone: ZoneId) {
    this.targetZone = zone
    this.entering = this.entering.then(() => this.openZone(zone))
    await this.entering
    if (this.targetZone !== zone) return
    if (this.isStocked) {
      this.isStocked = false
      return
    }
    this.spawning = this.world.respawn()
    await this.spawning
  }

  private async openZone(zone: ZoneId) {
    if (this.targetZone !== zone) return
    const handsReady = this.hands.load(zone, (model) => this.renderer.compileAsync(model, this.camera, this.scene))
    if (this.world?.zone !== zone) await this.buildWorld(zone)
    await handsReady
    this.hunt = new Hunt(this.world, this.camera, this.hands)
    this.resetDive()
  }

  /** Bỏ vùng cũ trước khi dựng vùng mới, điện thoại không đủ bộ nhớ cho cả hai */
  private async buildWorld(zone: ZoneId) {
    if (this.isPlaying()) showToast(t('Đang ra chỗ lặn, chờ chút nhé'))
    this.isBuilding = true
    if (this.world) {
      this.scene.remove(this.world.group)
      this.world.dispose()
    }
    this.world = await World.create(zone, this.quality, this.renderer)
    // vịnh chỉ có vài con cua và vào là thấy ngay, nên chờ cua xong mới cho bơi
    this.isStocked = zone === 'zone_fjord'
    if (this.isStocked) await this.world.respawn()
    this.scene.add(this.world.group)
    this.isBuilding = false
  }

  /** Dựng cảnh phải chờ, nên hơi được nạp ngay lúc bắt đầu lượt, không thì người vừa ngất lại ngất tiếp */
  private refillAir() {
    this.air = breathingKit().airMaxSec
    this.shiftLeft = breathingKit().shiftTimeSec
    this.graceLeft = DIVE.blackoutGraceSec
  }

  private resetDive() {
    const cold = this.world.zone === 'zone_fjord'
    this.player.velocity.set(0, 0, 0)
    this.player.position.set(0.8, cold ? -14.5 : 0.1, 2.2)
    this.player.yaw = Math.PI
    this.player.pitch = -0.25
    if (isWading()) {
      this.player.position.copy(WADE_ENTRY)
      this.player.pitch = WADE_PITCH
    }
    this.view.reset(this.player)
    this.safetyStop.reset(cold)
    this.refillAir()
    this.boardHold = 0
    this.bayEnding = 0
    this.underwaterSec = 0
    this.holdsBreath = false
    if (cold) setState({ lightOn: true })
    this.hasDived = false
    this.wasUnder = false
    this.wetLens = 0
    this.resumeDive()
  }

  /** Lượt lặn dở đã đưa người chơi về chỗ cũ */
  private resumed = session.resume

  /** Lặn tiếp từ bản lưu: đúng chỗ, đúng hơi, đúng giờ ca */
  private resumeDive() {
    this.resumed = session.resume
    if (!session.resume) return
    const { oxygen, shiftLeft, pose: [x, y, z, yaw, pitch] } = session.resume
    this.player.position.set(x, y, z)
    this.player.yaw = yaw
    this.player.pitch = pitch
    this.view.reset(this.player)
    this.air = oxygen
    this.shiftLeft = shiftLeft
    this.hasDived = true
  }

  /** null khi cảnh chưa dựng xong hoặc chưa về chỗ cũ: lúc đó bản lưu giữ nguyên chỗ đã ghi */
  private readPose = (): DiverPose | null => {
    if (this.world.zone !== getState().zone || this.resumed !== session.resume) return null
    const { position, yaw, pitch } = this.player
    return [position.x, position.y, position.z, yaw, pitch]
  }

  private setShadows() {
    const size = SHADOW_SIZE[this.quality]
    this.renderer.shadowMap.enabled = size > 0
    this.sun.castShadow = size > 0
    this.sun.shadow.mapSize.set(size, size)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
  }

  private setupLights() {
    this.setShadows()
    Object.assign(this.sun.shadow.camera, {
      left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 1, far: 70,
    })
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.06
    // rộng hơn thì năm mẫu của three không đủ, mép bóng lộ lưới chấm
    this.sun.shadow.radius = 1
    this.lamp.position.set(0.18, 0.12, 0)
    this.lamp.target.position.set(0, 0, -6)
    this.camera.add(this.lamp, this.lamp.target)
    this.scene.add(this.camera, this.sun, this.sun.target)
  }

  private resize = () => {
    const { width, height } = screenSize()
    this.renderer.setPixelRatio(this.resolution.value)
    setDetailScale(this.resolution.share)
    this.renderer.setSize(width, height, false)
    const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    this.post.setSize(buffer.x, buffer.y)
    this.camera.aspect = width / height
    this.camera.fov = verticalFov(getState().fov, width / height)
    this.camera.updateProjectionMatrix()
  }

  /** Vùng bóng đi theo người chơi, khóa theo texel để bóng không rung */
  private followShadow() {
    const texel = (SHADOW_RANGE * 2) / Math.max(this.sun.shadow.mapSize.x, 1)
    const snap = (value: number) => Math.round(value / (texel * 8)) * texel * 8
    const ahead = this.camera.getWorldDirection(this.ahead).multiplyScalar(9)
    this.sun.target.position.set(snap(this.camera.position.x + ahead.x), snap(this.camera.position.y - 2), snap(this.camera.position.z + ahead.z))
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR_WATER, 35)
  }

  /** Nín thở: vài bọt nhỏ lúc chúi xuống, rồi nhả một chùm lớn khi sắp lên tới mặt nước */
  private breathHoldBubbles() {
    const depth = -this.player.position.y
    if (depth > 2.5 && !this.holdsBreath) {
      this.holdsBreath = true
      this.world.bubbles.emit(this.view.mouth(this.camera), 4, 0.06)
    }
    if (!this.holdsBreath || depth > 2 || this.player.velocity.y <= 0) return
    this.holdsBreath = false
    this.world.bubbles.emit(this.view.mouth(this.camera), 46, 0.18)
  }

  private breathe(dt: number) {
    const { airMaxSec, hasTank: scuba, restsAtSurface } = breathingKit()
    if (this.player.atSurface && restsAtSurface) {
      // Bình hơi không nạp lại giữa lượt, ngoi lên chỉ là thôi hao.
      if (!scuba) this.air = Math.min(airMaxSec, this.air + (airMaxSec / DIVE.airRefillSec) * dt)
      this.graceLeft = DIVE.blackoutGraceSec
      return
    }
    const sprinting = input.sprint && this.player.speed > 0.5
    const pressure = scuba ? 1 + Math.max(0, -this.player.position.y) / 30 : 1
    this.air = Math.max(0, this.air - dt * pressure * (sprinting ? DIVE.sprintAirMult : 1))
    this.breathTimer += dt
    const interval = scuba ? 4.2 : 9
    if (this.breathTimer > interval) {
      this.breathTimer = 0
      emit({ type: 'breath', phase: 'out' })
      if (scuba) this.world.bubbles.emit(this.view.mouth(this.camera), 34, 0.16)
    }
    if (!scuba) this.breathHoldBubbles()
    if (this.air > 0) return
    this.graceLeft -= dt
    if (this.graceLeft > 0) return
    setState({ phase: 'diving' })
    handleBlackout()
  }

  private swimStats() {
    const faint = this.air <= 0
    return {
      swimSpeed: faint ? DIVE.blackoutSwimSpeed : swimSpeed(),
      sprintMult: faint ? 1 : PLAYER.sprintMult,
      sneakSpeed: PLAYER.sneakSpeed,
    }
  }

  /** Chỗ về: thuyền, hoặc chỗ xuống nước khi lội từ bãi */
  private exitPoint() {
    return isWading() ? WADE_ENTRY : BOAT_POSITION
  }

  /** Vịnh Sương chơi thử thì thuyền cho mượn đủ đồ lặn bình */
  private gear(): readonly string[] {
    if (isTrialBay()) return ['suit_dry', 'tank_twin']
    return isCareer() ? getCareer().gear : getState().upgrades
  }

  private nearBoat() {
    if (isWading()) return Math.hypot(this.player.position.x - WADE_ENTRY.x, this.player.position.z - WADE_ENTRY.z) < WADE_DISTANCE
    return Math.hypot(this.player.position.x - BOAT_POSITION.x, this.player.position.z - BOAT_POSITION.z) < BOARD_DISTANCE
  }

  /** Hướng về thuyền so với hướng nhìn, radian, dương là bên phải */
  private boatBearing() {
    if (this.world.zone === 'zone_fjord') return null
    const dx = this.exitPoint().x - this.player.position.x
    const dz = this.exitPoint().z - this.player.position.z
    const offset = Math.atan2(dx, -dz) + this.player.yaw
    return Math.atan2(Math.sin(offset), Math.cos(offset))
  }

  /** Nổi cạnh thuyền và giữ E thì lên bờ bán hàng */
  private updateBoarding(dt: number) {
    const ready = this.hasDived && this.player.atSurface && this.nearBoat() && this.world.zone !== 'zone_fjord'
    this.boardHold = ready && input.grab ? this.boardHold + dt : 0
    if (this.boardHold < 0.8) return ready
    this.boardHold = 0
    finishDive()
    return ready
  }

  private promptFor(boarding: boolean, huntPrompt: string | null) {
    if (!this.hasDived) return LOOK_FIRST.has(getView().hint?.id ?? '') ? null : this.hunt.label('dive')
    if (boarding) return this.hunt.label(isWading() ? 'ashore' : 'board')
    const stop = this.safetyStop.prompt(-this.player.position.y)
    if (stop) return stop
    const goal = goalOf()
    const isDone = goal !== null && goal.done >= goal.need
    if (isDone && (this.player.atSurface || !huntPrompt)) return this.hunt.label(isWading() ? 'homeward' : 'homewardBoat')
    if (!this.view.blocksCatch) return huntPrompt
    return this.hunt.label(getState().autoView ? 'sneak' : 'closer')
  }

  private updateBayEnding(dt: number) {
    if (this.world.zone !== 'zone_fjord') return
    const hasCrab = getState().bag.length > 0
    const lineAt = hasCrab ? BAY_TROPHY_SEC : 0
    const before = this.bayEnding
    this.bayEnding = hasCrab || this.player.atSurface ? before + dt : 0
    if (before <= lineAt && this.bayEnding > lineAt) {
      showToast(hasCrab ? t('King crab đầu tiên! Giờ về bến, đi lên từ con ốc đầu tiên.') : t('Hết chuyến thử Vịnh Sương. King crab vẫn đang chờ dưới đó.'))
    }
    if (this.bayEnding >= lineAt + BAY_LINE_SEC) finishDive()
  }

  /** Bị dòng chảy giữ lại thì nói ngay vì sao, để không ai tưởng đụng tường vô hình */
  private remindEdge(isAtEdge: boolean, dt: number) {
    this.edgeQuiet -= dt
    if (!isAtEdge || this.edgeQuiet > 0) return
    this.edgeQuiet = EDGE_LINE_SEC
    showToast(t('Ra xa nữa dòng chảy mạnh lắm. Quay vào trong nhé.'))
  }

  private simulate(dt: number, time: number) {
    const { player, world } = this
    player.look(input)
    player.body?.setSpec(bodySpec(this.gear(), getState().bag, input))
    player.move(input, this.swimStats(), dt)
    const { halfWidth, length } = world.bounds
    this.remindEdge(player.keepInside(halfWidth, length, dt), dt)
    const wave = waveHeight(player.position.x, player.position.z, time)
    player.float(wave, dt)
    player.collide(world.site.height, world.solids, wave)

    const under = player.position.y < wave - 0.02
    if (under !== this.wasUnder) {
      emit({ type: under ? 'enterWater' : 'exitWater' })
      if (under) world.bubbles.emit(player.position, 60, 0.7)
      else this.wetLens = 1
      this.wasUnder = under
    }
    if (player.position.y < wave - 0.8) this.hasDived = true
    this.breathe(dt)
    this.safetyStop.update(dt, -player.position.y)
    // Có bình thì hơi chính là đồng hồ, không tính giờ ca.
    if (!breathingKit().hasTank) this.shiftLeft -= dt
    const boarding = this.updateBoarding(dt)
    if (this.view.blocksCatch) input.poke = false
    const hunt = this.hunt.update(dt, player, this.air, this.shiftLeft > 0 && !this.view.blocksCatch, (species, weight, damaged) => addCatch(species, weight, damaged))
    this.air = Math.max(0, this.air - hunt.airLost)
    if (hunt.airLost > 0) this.shake.hit()
    if (this.shiftLeft < 0 && player.atSurface && world.zone !== 'zone_fjord') finishDive()
    this.updateBayEnding(dt)

    this.hudTimer += dt
    if (this.hudTimer < HUD_INTERVAL || !this.isPlaying()) return
    this.hudTimer = 0
    setState({
      phase: player.atSurface ? 'surface' : 'diving',
      oxygen: this.air,
      oxygenMax: breathingKit().airMaxSec,
      depth: Math.max(0, -player.position.y),
      prompt: this.promptFor(boarding, hunt.prompt),
      grabProgress: boarding && this.boardHold > 0 ? this.boardHold / 0.8 : hunt.progress,
      alert: hunt.alert,
      action: boarding ? 'grab' : hunt.action,
      shiftLeft: Math.max(0, this.shiftLeft),
      boatBearing: this.boatBearing(),
    })
  }

  /** Camera về mắt thợ lặn rồi lùi ra nếu đang ở góc thứ ba */
  private placeCamera(dt: number, time: number) {
    this.player.applyTo(this.camera)
    this.view.update(dt, time, this.camera, this.player, this.world)
    if (getState().cameraShake && !this.freeze) this.shake.apply(this.camera, dt, time, this.air)
    this.lamp.position.set(0.18, 0.12, 0).add(this.view.eye)
    this.lamp.target.position.set(0, 0, -6).add(this.view.eye)
  }

  /** Chạy luật chơi nhanh mà không vẽ, cho bài kiểm thử trên máy không có card đồ họa */
  advance(seconds: number) {
    for (let passed = 0; passed < seconds && this.isPlaying(); passed += 0.05) {
      const time = this.last + passed
      this.simulate(0.05, time)
      this.placeCamera(0.05, time)
      this.camera.updateMatrixWorld()
      this.world.update(time, 0.05, this.camera.position)
    }
  }

  /** Độ cao mắt so với mặt sóng ngay tại đó, tránh để mặt nước cắt ngang ống kính */
  private cameraHeight(time: number) {
    const { position } = this.camera
    const wave = waveHeight(position.x, position.z, time)
    const gap = position.y - wave
    if (Math.abs(gap) < 0.07) position.y = wave + (gap < 0 ? -0.07 : 0.07)
    this.camera.updateMatrixWorld()
    return position.y - wave
  }

  /** Vùng lặn đang dựng thì chưa chơi: chưa trừ hơi, chưa bắt được gì */
  private isPlaying() {
    const { phase } = getState()
    return !this.isBuilding && (phase === 'surface' || phase === 'diving')
  }

  /** Camera lướt chậm qua rạn khi ở menu */
  private cinematic(time: number) {
    const cold = this.world.zone === 'zone_fjord'
    const t = time * 0.045
    const x = Math.sin(t) * 3.2 + 1.5
    const z = 2.5 + Math.sin(t * 0.7) * 2
    const y = Math.max(cold ? -14 : -2.1, this.world.site.height(x, z) + 1.1)
    this.camera.position.set(x, y, z)
    this.camera.lookAt(x * 0.3 + 1.5, y - 0.35 + Math.sin(t * 1.3) * 0.2, 14)
  }

  private frame = (now: number) => {
    const elapsed = now / 1000
    const { phase, lightOn } = getState()
    const isBackdrop = phase === 'paused' || phase === 'market' || phase === 'blackout'
    if (isBackdrop && elapsed - this.last < BACKDROP_FRAME) return
    const dt = Math.min(elapsed - this.last, 0.05)
    if (!isBackdrop) this.frameTimes.push(Math.min(elapsed - this.last, LONGEST_FRAME))
    if (this.frameTimes.length > FRAMES_KEPT) this.frameTimes.shift()
    if (!isBackdrop && this.resolution.sample(elapsed - this.last)) {
      // máy chậm thì bớt cả chi tiết chứ không chỉ độ phân giải
      setDetailScale(this.resolution.value / Math.min(window.devicePixelRatio, this.post.maxPixelRatio))
      this.resize()
    }
    this.last = elapsed
    waterUniforms.uTime.value = elapsed
    if (this.isPlaying() && !this.freeze) {
      this.simulate(dt, elapsed)
      this.placeCamera(dt, elapsed)
    } else if (this.freeze) {
      this.placeCamera(dt, elapsed)
    } else if (phase === 'title' || phase === 'loading') {
      this.view.hide()
      this.cinematic(elapsed)
    }
    if (this.shore && phase === 'shore' && !this.freeze) this.shore.update(dt, this.camera)
    else this.shore?.animate(0, this.camera)
    const swimming = (this.isPlaying() || this.freeze) && !this.shore
    this.hands.root.visible = swimming && !this.player.atSurface && this.view.showsHands
    this.hands.update(dt, this.player.speed)
    this.camera.updateMatrixWorld()
    updateWaterForDepth(this.cameraHeight(elapsed))
    rememberView(this.camera)
    if (!this.shore) this.world.update(elapsed, dt, this.camera.position)
    if (!this.shore) this.world.hideUnseenSurface(this.camera)
    // sau world.update để ngồi đúng theo nhịp nhấp nhô của thuyền
    if (phase === 'voyage' && this.voyage.update(dt, this.camera, this.world.boatGroup, getDay().isBack)) endVoyage()
    // nước vịnh tối nên đèn soi xa hơn, tắt dần chậm để vật ở gần không cháy trắng
    const isBay = this.world.zone === 'zone_fjord'
    this.lamp.decay = isBay ? 1.1 : 1.6
    const lampPower = isBay ? 70 : 46
    this.lamp.intensity = lightOn ? lampPower : 0
    if (this.frameCount++ % SHADOW_EVERY[this.quality] === 0) {
      this.followShadow()
      this.renderer.shadowMap.needsUpdate = true
    }
    this.wetLens = Math.max(0, this.wetLens - dt * 0.7)
    const faint = this.air <= 0 && this.isPlaying() ? Math.max(0.15, this.graceLeft / DIVE.blackoutGraceSec) : 1
    this.post.setLens(this.wetLens, faint)
    this.post.setBareEyes(this.bareEyes(dt))
    this.renderer.info.reset()
    this.post.render(this.scene, this.camera, lightOn ? 1 : 0)
  }

  /** Chưa có kính: mới xuống nước thì rìa nhòe mạnh, quen mắt dần sau 10 giây */
  private bareEyes(dt: number) {
    const isUnder = waterUniforms.uCamY.value < 0
    if (!isUnder || !this.isPlaying() || !this.view.showsHands) return 0
    if (breathingKit().clearVision || !getState().bareEyeBlur) return 0
    this.underwaterSec += dt
    return THREE.MathUtils.lerp(1, 0.35, THREE.MathUtils.smoothstep(this.underwaterSec, 8, 12))
  }

  stats() {
    const recent = this.frameTimes.slice(-60)
    const mean = recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length)
    const { render, memory } = this.renderer.info
    return { fps: Math.round(1 / mean), drawCalls: render.calls, triangles: render.triangles, textures: memory.textures, resolution: `${this.renderer.domElement.width}x${this.renderer.domElement.height}` }
  }

  destroy() {
    this.renderer.setAnimationLoop(null)
    window.removeEventListener('resize', this.resize)
    this.post.dispose()
    this.renderer.dispose()
  }
}
