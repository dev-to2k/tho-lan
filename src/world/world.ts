import * as THREE from 'three'
import type { Obstacle } from '../engine/player'
import { setWaterZone } from '../engine/water'
import { createReefBlocks, lightGrotto } from '../hero/block'
import type { Quality, ZoneId } from '../game/types'
import { REEF, FJORD, SPECIES } from '../game/balance'
import { createBoat } from './boat'
import { createCreatures, type Creature, type Placement } from './creatures'
import { createFish } from './fish'
import { startRust } from '../rust/start'
import { createFjordScenery, FJORD_CRAB_SPOTS } from './fjord'
import { Bubbles, createMarineSnow, SandPuff } from './particles'
import type { Point } from './prey'
import { createScenery, type DenSpot } from './scatter'
import { createBackdrop, createSurface, waveHeight } from './surface'
import { createSite, createTerrain, type Site } from './terrain'
import { createWallScenery, openYaw, WALL_BOUNDS, WALL_LOBSTER_SPOTS } from './wall'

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
  [2.2, 4.2], [3.4, 5.6], [1.2, 6.4], [4.1, 6.9], [-3.1, 6.2], [-4.4, 8.1], [7.5, 11], [-8.6, 13.5],
  [5.5, 15.5], [-2.2, 17.4], [9.8, 23], [-10.5, 27], [14, 29], [3.4, 31.5],
].map(([x, z], i) => ({ x, z, yaw: i * 1.7 }))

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
  private quality: Quality
  private surface = createSurface()
  private scenery: Awaited<ReturnType<typeof createScenery>> | null = null
  private terrain: Awaited<ReturnType<typeof createTerrain>> | null = null
  private boat: Awaited<ReturnType<typeof createBoat>> | null = null
  private reef: Awaited<ReturnType<typeof createReefBlocks>> | null = null
  private fish: Awaited<ReturnType<typeof createFish>> | null = null
  /** Lõi Rust thay phần tính của rạn và đàn cá khi mở trang với #rust hoặc ?engine=rust */
  private rust: ((time: number, dt: number, camera: THREE.Vector3) => void) | null = null

  private constructor(zone: ZoneId, quality: Quality) {
    this.zone = zone
    this.quality = quality
    this.site = createSite(zone)
  }

  static async create(zone: ZoneId, quality: Quality) {
    const world = new World(zone, quality)
    setWaterZone(zone)
    const [terrain, scenery, boat, fish, reef] = await Promise.all([
      createTerrain(world.site, quality),
      createZoneScenery(zone, world.site, quality),
      createBoat(),
      createFish(world.site, zone, quality),
      zone === 'zone_reef' ? createReefBlocks(world.site, quality, DENS) : null,
    ])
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
    world.rust = await startRust(scenery.cells, fish.schools, world.site)
    return world
  }

  /** Mỗi ngày mới con vật đầy lại, chọn ngẫu nhiên một phần chỗ đặt sẵn */
  async respawn() {
    this.creatures.forEach((creature) => this.group.remove(creature.object))
    const { height } = this.site
    if (this.zone === 'zone_fjord') {
      this.creatures = await createCreatures('king_crab', FJORD.king_crab, pickSome(FJORD_CRAB_SPOTS, FJORD.king_crab.count, 1), height)
    } else if (this.zone === 'zone_wall') {
      const spots = pickSome(WALL_LOBSTER_SPOTS, WALL_LOBSTER_COUNT, 0).map((spot) => ({ ...spot, yaw: openYaw(this.site, spot) }))
      this.creatures = await createCreatures('green_lobster', SPECIES.green_lobster, spots, height)
    } else {
      // tôm nằm sát miệng hang, râu chìa ra chỗ có nắng
      const lobsterSpots = pickSome(DENS, SPECIES.green_lobster.count, 2).map(({ x, z, yaw }) => ({
        x: x + Math.sin(yaw) * 0.18,
        z: z + Math.cos(yaw) * 0.18,
        yaw,
      }))
      const [lobsters, shells] = await Promise.all([
        createCreatures('green_lobster', SPECIES.green_lobster, lobsterSpots, height),
        createCreatures('top_shell', SPECIES.top_shell, pickSome(SHELLS, SPECIES.top_shell.count, 4), height),
      ])
      this.creatures = [...lobsters, ...shells]
    }
    this.creatures.forEach((creature) => this.group.add(creature.object))
  }

  /** Cát tung lên khi chộp con vật */
  stirSand({ x, y, z }: Point) {
    this.sandPuff.emit(new THREE.Vector3(x, y + 0.03, z), this.quality === 'low' ? 6 : 11, 0.3)
  }

  get bounds() {
    if (this.zone === 'zone_wall') return WALL_BOUNDS
    return this.zone === 'zone_fjord' ? { halfWidth: 30, length: 40 } : { halfWidth: REEF.sizeM[0] / 2, length: REEF.sizeM[1] }
  }

  update(time: number, dt: number, camera: THREE.Vector3) {
    this.surface.position.set(Math.round(camera.x), 0, Math.round(camera.z))
    this.terrain?.update(camera)
    this.reef?.update(camera)
    this.rust?.(time, dt, camera)
    if (!this.rust) this.scenery?.update(camera)
    // máy yếu: đứng trên mặt nước thì khỏi vẽ đáy
    this.seabed.visible = this.quality !== 'low' || camera.y < waveHeight(camera.x, camera.z, time)
    this.boat?.update(time)
    if (!this.rust) this.fish?.update(time, dt, camera)
    this.bubbles.update(dt, time)
    this.sandPuff.update(dt, time)
    this.creatures.forEach((creature) => creature.update(dt, this.site.height, camera))
  }

  dispose() {
    this.group.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.geometry.dispose()
      for (const material of [mesh.material].flat()) disposeTextures(material)
    })
  }
}

/** Trả bộ nhớ card đồ họa của ảnh bề mặt; vùng sau cần lại thì three.js tự nạp lên */
function disposeTextures(material: THREE.Material) {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) value.dispose()
  }
}
