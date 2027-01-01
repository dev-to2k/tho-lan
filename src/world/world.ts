import * as THREE from 'three'
import { takeLoadedTextures } from '../engine/assets'
import type { Obstacle, Player } from '../engine/player'
import { setWaterZone, waterUniforms } from '../engine/water'
import { isWading, showNests, wadeNests, weighNests } from '../engine/wade'
import { createReefBlocks, lightGrotto } from '../hero/block'
import type { Quality, ZoneId } from '../game/types'
import { REEF, FJORD, SPECIES } from '../game/balance'
import { createBoat } from './boat'
import { createCreatures, type Creature, type Placement } from './creatures'
import { createFish } from './fish'
import { openRust, startRust } from '../rust/start'
import { createFjordScenery, FJORD_CRAB_SPOTS } from './fjord'
import { createGround } from './ground'
import { Bubbles, createMarineSnow, SandPuff } from './particles'
import { preyRules, type Point } from './prey'
import { createProps } from './props'
import { forgetReefModels } from './reefModels'
import { createScenery, type DenSpot } from './scatter'
import { createBackdrop, createSurface } from './surface'
import { createCoast } from './shore/coast'
import { createSite, createTerrain, type Site } from './terrain'
import { createWallScenery, openYaw, WALL_BOUNDS, WALL_LOBSTER_SPOTS, WALL_ORNATE_SPOTS } from './wall'

// Hang đặt tay (thiết kế mục 12): hai hang đầu cách thuyền 8-12 m. yaw là hướng cửa hang.
const DENS: DenSpot[] = [
  { x: 4.6, z: 8.2, yaw: Math.PI + 0.35 },
  { x: -5.4, z: 10.4, yaw: Math.PI - 0.5 },
  { x: 11.5, z: 19, yaw: Math.PI + 0.7 },
  { x: -13, z: 22, yaw: Math.PI - 0.8 },
  { x: 1.5, z: 27, yaw: Math.PI },
  { x: 17, z: 34, yaw: Math.PI + 0.9 },
  { x: -7.5, z: 38, yaw: Math.PI - 0.2 },
]

const SHELLS: Placement[] = [
  [2.2, 4.2], [3.4, 5.6], [1.2, 6.4], [4.1, 6.9], [-3.1, 6.2], [-4.4, 8.1], [7.9, 12.45], [-8.3, 14.7],
  [5.5, 15.5], [-2.2, 17.4], [9.5, 24.2], [-10.5, 27], [14, 29], [3.4, 31.5],
].map(([x, z], i) => ({ x, z, yaw: i * 1.7 }))

// Ghẹ nằm trên lạch cát trống, đầu quay về phía thuyền
const CRAB_SPOTS: Placement[] = [
  [-6, 4], [1, 3], [16, 9], [-20, 16], [14, 32], [-10, 33], [-5, 36], [20, 39],
].map(([x, z]) => ({ x, z, yaw: Math.atan2(-x, -z) }))

// species.json: countPerDive của tôm hùm xanh ở zone_wall
const WALL_LOBSTER_COUNT = 6

function pickSome<T>(list: T[], count: number, always: number) {
  const rest = list.slice(always).sort(() => Math.random() - 0.5)
  return [...list.slice(0, always), ...rest].slice(0, count)
}

function createZoneScenery(zone: ZoneId, site: Site, quality: Quality) {
  if (zone === 'zone_wall') return createWallScenery(site, quality)
  if (zone === 'zone_fjord') return createFjordScenery(site, quality)
  return createScenery(site, quality, DENS, false)
}

/** Dư ra cho lúc đầu nghiêng lắc theo nước, radian */
const GAZE_MARGIN = 0.15

/** Một địa điểm lặn: dựng mọi thứ nhìn thấy, không giữ luật chơi */
export class World {
  group = new THREE.Group()
  private seabed = new THREE.Group()
  creatures: Creature[] = []
  obstacles: Obstacle[] = []
  bubbles = new Bubbles()
  sandPuff = new SandPuff()
  site: Site
  zone: ZoneId
  /** Đáy đúng như lưới đang vẽ, để con vật không chìm hay lơ lửng */
  private ground: Site
  private quality: Quality
  private spawnTurn = 0
  /** ảnh nạp lẻ, chỉ shader giữ nên không tìm được qua material */
  private textures: THREE.Texture[] = []
  private surface = createSurface()
  private gaze = new THREE.Vector3()
  private scenery: Awaited<ReturnType<typeof createScenery>> | null = null
  /** bờ nhìn từ bãi cạn, chỉ tải khi lội */
  private coast: THREE.Mesh | null = null
  private terrain: Awaited<ReturnType<typeof createTerrain>> | null = null
  private props: ReturnType<typeof createProps> | null = null
  private boat: Awaited<ReturnType<typeof createBoat>> | null = null
  private reef: Awaited<ReturnType<typeof createReefBlocks>> | null = null
  private fish: Awaited<ReturnType<typeof createFish>> | null = null
  /** Lõi Rust thay phần tính của rạn và đàn cá khi mở trang với #rust hoặc ?engine=rust */
  private rust: Awaited<ReturnType<typeof startRust>> = null

  private constructor(zone: ZoneId, quality: Quality, site: Site) {
    this.zone = zone
    this.quality = quality
    this.site = site
    this.ground = createGround(this.site, quality)
  }

  static async create(zone: ZoneId, quality: Quality) {
    const rust = await openRust(zone)
    const world = new World(zone, quality, rust?.site ?? createSite(zone))
    setWaterZone(zone)
    takeLoadedTextures()
    const [terrain, scenery, boat, fish, reef] = await Promise.all([
      createTerrain(world.site, quality),
      createZoneScenery(zone, world.site, quality),
      createBoat(),
      createFish(world.site, zone, quality),
      zone === 'zone_reef' ? createReefBlocks(world.site, quality, DENS) : null,
    ])
    world.textures = takeLoadedTextures()
    world.boat = boat
    world.fish = fish
    world.scenery = scenery
    world.obstacles = scenery.obstacles
    world.terrain = terrain
    world.seabed.add(terrain.group, scenery.group)
    world.group.add(createBackdrop(), world.seabed, boat.group, world.surface, createMarineSnow(quality), world.bubbles.mesh, world.sandPuff.mesh)
    if (fish) world.seabed.add(fish.group)
    if (reef) {
      world.reef = reef
      world.obstacles.push(...reef.obstacles)
      world.seabed.add(reef.group)
      lightGrotto(terrain.group)
    }
    if (zone === 'zone_reef') world.addProps()
    fish?.setRocks(world.obstacles)
    forgetReefModels()
    world.rust = await startRust(rust, scenery.cells, fish.schools, world.obstacles)
    world.bubbles.source = world.rust?.bubbles ?? null
    world.sandPuff.source = world.rust?.sand ?? null
    return world
  }

  /** Nhận nguyên đàn con vật đang sống từ cảnh cũ */
  adopt(old: World) {
    this.creatures = old.creatures
    this.creatures.forEach((creature) => this.group.add(creature.object))
  }

  /** Đồ vật dưới đáy: vật cản có ngay, hình tải sau */
  private addProps() {
    this.props = createProps(this.ground, this.terrain!.material)
    this.obstacles = [...this.obstacles, ...this.props.obstacles]
    this.seabed.add(this.props.group)
    void this.props.load()
  }

  /** Mỗi ngày mới con vật đầy lại, chọn ngẫu nhiên một phần chỗ đặt sẵn */
  async respawn() {
    const turn = ++this.spawnTurn
    if (isWading() && !this.coast) void this.addCoast(turn)
    const creatures = await this.createCatch()
    if (this.rust) creatures.forEach((creature) => creature.replaceMotion(this.rust!.motion))
    // trong lúc tải đã sang lượt khác thì lượt đó tự rải con mới
    if (turn !== this.spawnTurn) return
    // con cũ ở lại tới khi có con mới, biển không lúc nào trống
    this.creatures.forEach((creature) => {
      this.group.remove(creature.object)
      freeMemory(creature.object)
    })
    this.creatures = creatures
    this.creatures.forEach((creature) => this.group.add(creature.object))
  }

  private async addCoast(turn: number) {
    const coast = await createCoast()
    if (!coast || this.coast || turn !== this.spawnTurn) return
    this.coast = coast
    this.group.add(coast)
  }

  private async createCatch() {
    const { height } = this.ground
    if (this.zone === 'zone_fjord') {
      return createCreatures('king_crab', FJORD.king_crab, pickSome(FJORD_CRAB_SPOTS, FJORD.king_crab.count, 1), height, this.quality)
    }
    if (this.zone === 'zone_wall') {
      const facingOut = (spot: Placement) => ({ ...spot, yaw: openYaw(this.site, spot) })
      const greenSpots = pickSome(WALL_LOBSTER_SPOTS, WALL_LOBSTER_COUNT, 0).map(facingOut)
      const ornateSpots = pickSome(WALL_ORNATE_SPOTS, SPECIES.ornate_lobster.count, 0).map(facingOut)
      const [greens, ornates] = await Promise.all([
        createCreatures('green_lobster', SPECIES.green_lobster, greenSpots, height, this.quality),
        createCreatures('ornate_lobster', SPECIES.ornate_lobster, ornateSpots, height, this.quality),
      ])
      return [...greens, ...ornates]
    }
    // tôm nằm sát miệng hang, râu chìa ra chỗ có nắng
    const lobsterSpots = pickSome(DENS, SPECIES.green_lobster.count, 2).map(({ x, z, yaw }) => ({
      x: x + Math.sin(yaw) * 0.18,
      z: z + Math.cos(yaw) * 0.18,
      yaw,
    }))
    const wading = isWading()
    const shellSpots = wading ? wadeNests(SHELLS) : SHELLS
    // hai lượt tập chỉ nhặt ốc tay không, chưa gặp ghẹ kẹp
    const crabSpots = wading ? [] : pickSome(CRAB_SPOTS, SPECIES.blue_crab.count, 2)
    const [lobsters, shells, crabs] = await Promise.all([
      createCreatures('green_lobster', SPECIES.green_lobster, lobsterSpots, height, this.quality),
      createCreatures('top_shell', SPECIES.top_shell, pickSome(shellSpots, SPECIES.top_shell.count, 4), height, this.quality),
      createCreatures('blue_crab', SPECIES.blue_crab, crabSpots, height, this.quality),
    ])
    if (wading) {
      weighNests(shells)
      showNests(shells)
    }
    return [...lobsters, ...shells, ...crabs]
  }

  /** Cát tung lên khi chộp con vật. thin: bụi ít và nằm thấp để không che con đang khoe trên tay */
  stirSand({ x, y, z }: Point, thin = false) {
    const origin = new THREE.Vector3(x, y + 0.03, z)
    if (thin) return this.sandPuff.emit(origin, 5, 0.16)
    this.sandPuff.emit(origin, this.quality === 'low' ? 6 : 11, 0.3)
  }

  /** Luật con vật: bản Rust khi lõi Rust đang chạy */
  get preyRules() {
    return this.rust?.prey ?? preyRules
  }

  /** Đẩy người chơi ra khỏi đá, đáy và mặt nước */
  collide(player: Player, waterTop: number) {
    if (this.rust) return this.rust.collide(player.position, player.velocity, waterTop)
    player.collide(this.site.height, this.obstacles, waterTop)
  }

  get boatGroup() {
    return this.boat!.group
  }

  get bounds() {
    if (this.zone === 'zone_wall') return WALL_BOUNDS
    return this.zone === 'zone_fjord' ? { halfWidth: 30, length: 40 } : { halfWidth: REEF.sizeM[0] / 2, length: REEF.sizeM[1] }
  }

  /** Ở dưới nước mà cả khung hình đều chúi xuống thì không tia nhìn nào gặp mặt nước, khỏi vẽ */
  hideUnseenSurface(camera: THREE.PerspectiveCamera) {
    const pitch = Math.asin(camera.getWorldDirection(this.gaze).y)
    const top = pitch + THREE.MathUtils.degToRad(camera.fov / 2)
    this.surface.visible = camera.position.y > -0.5 || top > -GAZE_MARGIN
  }

  update(time: number, dt: number, camera: THREE.Vector3) {
    this.surface.position.set(Math.round(camera.x), 0, Math.round(camera.z))
    this.terrain?.update(camera)
    this.reef?.update(camera)
    this.rust?.update(time, dt, camera)
    // khi Rust lo phần rạn thì cells đã trống, chỗ này chỉ còn báo cho rong biết người lặn ở đâu
    this.scenery?.update(camera)
    this.props?.update(camera)
    this.boat?.update(time)
    this.boatGroup.visible = !isWading()
    if (this.coast) this.coast.visible = isWading()
    if (!this.rust) this.fish?.update(time, dt, camera)
    this.bubbles.update(dt, time)
    this.sandPuff.update(dt, time)
    this.creatures.forEach((creature) => {
      creature.update(dt, this.ground, camera)
      if (creature.kicksSand) this.stirSand(creature.object.position)
    })
  }

  dispose() {
    this.spawnTurn++
    freeMemory(this.group)
    this.textures.forEach((texture) => texture.dispose())
  }
}

/** Trả bộ nhớ card đồ họa của cả nhánh; cần lại thì three.js tự nạp lên */
function freeMemory(root: THREE.Object3D) {
  root.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose()
    if (node instanceof THREE.InstancedMesh) node.dispose()
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Points)) return
    node.geometry.dispose()
    for (const material of [node.material].flat()) disposeTextures(material)
  })
}

/** Ảnh nằm trong material, và trong uniform riêng của shader tự viết */
function disposeTextures(material: THREE.Material) {
  const shared: object[] = Object.values(waterUniforms)
  const uniforms = material instanceof THREE.ShaderMaterial ? Object.values(material.uniforms) : []
  const own = uniforms.filter((uniform) => !shared.includes(uniform)).map(({ value }) => value)
  for (const value of [...Object.values(material), ...own]) {
    if (value instanceof THREE.Texture) value.dispose()
  }
}
