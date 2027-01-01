import * as THREE from 'three'
import { takeLoadedTextures } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import { Solids } from '../engine/solids'
import { setWaterZone, waterUniforms } from '../engine/water'
import { isWading, showNests, wadeNests, weighNests } from '../engine/wade'
import { createReefBlocks, lightGrotto } from '../hero/block'
import type { Quality, SpeciesId, ZoneId } from '../game/types'
import { REEF, FJORD, SPECIES } from '../game/balance'
import { guaranteedKg, spawnCount } from '../game/spawnCount'
import { createBoat } from './boat'
import { createCreatures, type Creature, type Placement } from './creatures'
import { createFish } from './fish'
import { openRust, startRust } from '../rust/start'
import { createFjordScenery } from './fjord'
import { createGround } from './ground'
import { Bubbles, createMarineSnow, SandPuff } from './particles'
import { preyRules, type Point } from './prey'
import { setOutlineZone } from './outline'
import { createProps } from './props'
import { forgetReefModels } from './reefModels'
import { createScenery, type DenSpot } from './scatter'
import { createSeaLife } from './seaLife'
import { isStale, scatterSpecies, shuffleFresh } from './spawn'
import { createBackdrop, createSurface, cullSurface } from './surface'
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

/** Phần tôm nằm trong hang, số còn lại rải ra ngoài */
const DEN_SHARE = 0.4
/** Con đầu tiên ở trong hang gần thuyền, để lượt nào cũng có tôm bắt được sớm */
const NEAR_DEN_M = 14

/** Chỗ nằm ở lượt trước của từng vùng, để lượt sau rải sang chỗ khác */
const lastSpots = new Map<ZoneId, Placement[]>()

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
  /** quả cầu thô cho đàn cá và camera */
  obstacles: Obstacle[] = []
  /** lưới nhẹ cho người lặn chạm vào */
  solids = new Solids()
  bubbles: Bubbles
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
  private cullSurface = cullSurface(this.surface)
  private gaze = new THREE.Vector3()
  private scenery: Awaited<ReturnType<typeof createScenery>> | null = null
  /** bờ nhìn từ bãi cạn, chỉ tải khi lội */
  private coast: THREE.Mesh | null = null
  private terrain: Awaited<ReturnType<typeof createTerrain>> | null = null
  private props: ReturnType<typeof createProps> | null = null
  private boat: Awaited<ReturnType<typeof createBoat>> | null = null
  private reef: Awaited<ReturnType<typeof createReefBlocks>> | null = null
  private fish: Awaited<ReturnType<typeof createFish>> | null = null
  private seaLife: ReturnType<typeof createSeaLife> | null = null
  /** Lõi Rust thay phần tính của rạn và đàn cá khi mở trang với #rust hoặc ?engine=rust */
  private rust: Awaited<ReturnType<typeof startRust>> = null

  private constructor(zone: ZoneId, quality: Quality, site: Site) {
    this.zone = zone
    this.quality = quality
    this.bubbles = new Bubbles(quality)
    this.site = site
    this.ground = createGround(this.site, quality)
  }

  static async create(zone: ZoneId, quality: Quality, renderer: THREE.WebGLRenderer) {
    const rust = await openRust(zone)
    const world = new World(zone, quality, rust?.site ?? createSite(zone))
    setWaterZone(zone)
    setOutlineZone(zone)
    takeLoadedTextures()
    const [terrain, scenery, boat, fish, reef] = await Promise.all([
      createTerrain(world.site, quality),
      createZoneScenery(zone, world.site, quality),
      createBoat((hull) => world.solids.add(hull, () => !isWading())),
      createFish(world.site, zone, quality),
      zone === 'zone_reef' ? createReefBlocks(world.site, quality, DENS) : null,
    ])
    world.textures = takeLoadedTextures()
    world.boat = boat
    world.fish = fish
    world.scenery = scenery
    world.obstacles = scenery.obstacles
    if (rust) world.solids = rust.solids
    world.solids.add([...scenery.cells.flatMap((cell) => cell.solids), ...(reef?.solids ?? [])])
    world.solids.add(boat.solids, () => !isWading() && boat.isTu)
    world.terrain = terrain
    world.seabed.add(terrain.group, scenery.group)
    world.group.add(createBackdrop(), world.seabed, boat.group, world.surface, createMarineSnow(quality), world.bubbles.mesh, world.sandPuff.mesh)
    if (fish) world.seabed.add(fish.group)
    if (reef) {
      world.reef = reef
      reef.gather(scenery.cells)
      world.obstacles.push(...reef.obstacles)
      world.seabed.add(reef.group)
      lightGrotto(terrain.group)
    }
    if (zone === 'zone_reef') world.addProps()
    fish?.setRocks(world.obstacles)
    world.seaLife = createSeaLife(world.ground, zone, quality, world.obstacles)
    world.seabed.add(world.seaLife.group)
    forgetReefModels()
    world.rust = await startRust(rust, [scenery.cells, reef?.cells ?? []], fish.schools, world.obstacles, { renderer, group: world.group })
    world.bubbles.source = world.rust?.bubbles ?? null
    world.sandPuff.source = world.rust?.sand ?? null
    return world
  }

  /** Nhận nguyên đàn con vật đang sống từ cảnh cũ */
  adopt(old: World) {
    old.rust?.view?.releaseCreatures()
    this.creatures = old.creatures
    this.creatures.forEach((creature) => this.group.add(creature.object))
    this.rust?.view?.takeCreatures(this.creatures)
  }

  /** Đồ vật dưới đáy: vật cản có ngay, hình tải sau */
  private addProps() {
    this.props = createProps(this.ground, (cells) => this.reef?.gather(cells))
    this.terrain!.addMounds(this.props.mounds)
    this.obstacles = [...this.obstacles, ...this.props.obstacles]
    this.seabed.add(this.props.group)
    void this.props.load(this.solids)
  }

  /** Mỗi ngày mới con vật đầy lại, chọn ngẫu nhiên một phần chỗ đặt sẵn */
  async respawn() {
    const turn = ++this.spawnTurn
    if (isWading() && !this.coast) void this.addCoast(turn)
    // bãi cạn không có ghẹ, con cũ ở lại thì lời nhắc đầu tiên chỉ nhầm con
    if (isWading()) this.clearCatch()
    const creatures = await this.createCatch()
    if (this.rust) creatures.forEach((creature) => creature.replaceMotion(this.rust!.motion))
    // trong lúc tải đã sang lượt khác thì lượt đó tự rải con mới
    if (turn !== this.spawnTurn) return
    // con cũ ở lại tới khi có con mới, biển không lúc nào trống
    this.clearCatch()
    this.creatures = creatures
    lastSpots.set(this.zone, creatures.map(({ prey }) => ({ ...prey.home, yaw: prey.yaw })))
    this.creatures.forEach((creature) => this.group.add(creature.object))
    this.rust?.view?.takeCreatures(this.creatures)
  }

  private clearCatch() {
    this.rust?.view?.releaseCreatures()
    this.creatures.forEach((creature) => {
      this.group.remove(creature.object)
      freeMemory(creature.object)
    })
    this.creatures = []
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
      const spots = this.scatter('king_crab', spawnCount('zone_fjord', 'king_crab'), [])
      return createCreatures('king_crab', FJORD.king_crab, spots, height, this.quality, guaranteedKg('zone_fjord', 'king_crab'))
    }
    if (this.zone === 'zone_wall') {
      const facingOut = (spot: Placement) => ({ ...spot, yaw: openYaw(this.site, spot) })
      const greenSpots = this.placeLobsters('green_lobster', spawnCount('zone_wall', 'green_lobster'), WALL_LOBSTER_SPOTS, facingOut)
      const ornateSpots = this.placeLobsters('ornate_lobster', spawnCount('zone_wall', 'ornate_lobster'), WALL_ORNATE_SPOTS, facingOut, greenSpots)
      const [greens, ornates] = await Promise.all([
        createCreatures('green_lobster', SPECIES.green_lobster, greenSpots, height, this.quality),
        createCreatures('ornate_lobster', SPECIES.ornate_lobster, ornateSpots, height, this.quality),
      ])
      return [...greens, ...ornates]
    }
    // tôm trong hang nằm sát miệng, râu chìa ra chỗ có nắng
    const atMouth = ({ x, z, yaw }: Placement) => ({ x: x + Math.sin(yaw) * 0.18, z: z + Math.cos(yaw) * 0.18, yaw })
    const wading = isWading()
    // hai lượt tập ở bãi cạn theo poc.json
    const lobsterCount = wading ? SPECIES.green_lobster.count : spawnCount('zone_reef', 'green_lobster')
    const shellCount = wading ? SPECIES.top_shell.count + 1 : spawnCount('zone_reef', 'top_shell')
    const lobsterSpots = this.placeLobsters('green_lobster', lobsterCount, DENS, atMouth)
    // wadeNests bỏ hai ổ, thêm một ổ ngay trước mặt
    const nests = this.scatter('top_shell', shellCount, lobsterSpots)
    const shellSpots = wading ? wadeNests(nests) : nests
    // hai lượt tập chỉ nhặt ốc tay không, chưa gặp ghẹ kẹp
    const crabSpots = wading ? [] : this.scatter('blue_crab', spawnCount('zone_reef', 'blue_crab'), [...lobsterSpots, ...shellSpots])
    const [lobsters, shells, crabs] = await Promise.all([
      createCreatures('green_lobster', SPECIES.green_lobster, lobsterSpots, height, this.quality),
      createCreatures('top_shell', SPECIES.top_shell, shellSpots, height, this.quality),
      createCreatures('blue_crab', SPECIES.blue_crab, crabSpots, height, this.quality),
    ])
    if (wading) {
      weighNests(shells)
      showNests(shells)
    }
    return [...lobsters, ...shells, ...crabs]
  }

  private scatter(species: SpeciesId, count: number, taken: Placement[]) {
    return scatterSpecies(this.zone, species, count, { height: this.ground.height, rocks: this.obstacles, taken, bounds: this.bounds, before: this.before })
  }

  private get before() {
    return lastSpots.get(this.zone) ?? []
  }

  /** Con trong hang đứng đầu danh sách: bài hướng dẫn dẫn tới một con trong hang */
  private placeLobsters(species: SpeciesId, count: number, dens: Placement[], settle: (den: Placement) => Placement, taken: Placement[] = []) {
    const shuffled = shuffleFresh(dens, this.before)
    // vách chỉ có một hang gần: lượt trước đã dùng thì thôi, con rải ngoài vẫn có một con ở gần
    const near = shuffled.filter((den) => Math.hypot(den.x, den.z) < NEAR_DEN_M && !isStale(den, this.before)).slice(0, 1)
    const others = shuffled.filter((den) => !near.includes(den)).slice(0, Math.ceil(count * DEN_SHARE) - near.length)
    const inDens = [...near, ...others].map(settle)
    const outside = this.scatter(species, count - inDens.length, [...taken, ...inDens])
    return [...inDens, ...outside]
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

  /** Gọi lúc còn trên bờ để thuyền đúng đã sẵn khi rời bến */
  readyBoat() {
    this.boat?.changeBoat()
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
    if (this.surface.visible) this.cullSurface()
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
    this.seaLife?.update(time, dt, camera)
    this.bubbles.update(dt, time)
    this.sandPuff.update(dt, time)
    this.creatures.forEach((creature) => {
      creature.update(dt, this.ground, camera)
      if (creature.kicksSand) this.stirSand(creature.object.position)
    })
  }

  dispose() {
    this.spawnTurn++
    this.rust?.view?.dispose()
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
