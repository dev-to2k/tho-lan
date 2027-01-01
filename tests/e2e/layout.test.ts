// Nút bấm trên màn nhỏ: ở mỗi màn và mỗi cỡ điện thoại, nút phải thấy được, đủ to và không bị thứ khác che.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { closeAll, openGame, storyDone, type Session } from './browser.ts'

const SIZES = [[568, 320], [667, 375], [740, 360], [863, 360], [915, 412], [360, 640], [412, 915]]
const MIN_TAP = 44

const BIG_BAG = Array.from({ length: 14 }, (_, id) => {
  const isLobster = id % 3 === 0
  return { id, species: isLobster ? 'green_lobster' : 'top_shell', weightKg: 0.28, damaged: isLobster }
})

interface Screen {
  name: string
  /** phần tử chỉ có ở màn này, để chắc là đang đo đúng màn */
  root: string
  state: Record<string, unknown>
  buttons: number
}

const TITLE: Screen = { name: 'màn đầu, người mới', root: '.title', state: { phase: 'title' }, buttons: 4 }
const HUD: Screen = {
  name: 'đang lặn', root: '.hud', buttons: 7,
  state: { phase: 'diving', bag: BIG_BAG, prompt: 'E: bắt từ trên lưng', action: 'grab', shiftLeft: 20 },
}
const MARKET: Screen = { name: 'chợ, túi nhiều con', root: '.market', state: { phase: 'market', bag: BIG_BAG, saleMult: 0.5, money: 0 }, buttons: 5 }
const PAUSED: Screen = { name: 'tạm dừng', root: '.pause', state: { phase: 'paused' }, buttons: 11 }
const BLACKOUT: Screen = { name: 'ngất', root: '.blackout', state: { phase: 'blackout' }, buttons: 1 }
const TITLE_SAVED: Screen = { ...TITLE, name: 'màn đầu, có ván lưu', buttons: 5 }

let session: Session

before(async () => {
  session = await openGame('phone')
})
after(closeAll)

/** Vào một màn, đổi lần lượt các cỡ rồi gom mọi chỗ sai. */
async function inspectSizes({ root, state }: Screen, inspect: (input: number[]) => string[]) {
  const { page } = session
  await page.evaluate((next: object) => (window as any).__qa.setState(next), state)
  await page.waitForSelector(root)
  await storyDone(page)
  // bảng gỗ còn đang thả xuống thì chưa đo được; hoạt ảnh lặp mãi thì để yên
  await page.evaluate(() => {
    const isEndless = (animation: Animation) => animation.effect?.getComputedTiming().endTime === Infinity
    document.getAnimations().filter((animation) => !isEndless(animation)).forEach((animation) => animation.finish())
  })
  const problems: string[] = []
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    const found: string[] = await page.evaluate(inspect, [width, height, MIN_TAP])
    problems.push(...found.map((problem) => `${width}x${height}: ${problem}`))
  }
  return problems
}

/**
 * Chạy trong trang: cuộn tới từng nút như người chơi rồi thử chạm giữa nút và bốn phía quanh đó.
 * Cầm máy dọc thì game tự xoay ngang (src/input/landscape.ts), nên đo theo khung đã xoay.
 */
function findBadButtons([screenWidth, screenHeight, minTap]: number[]) {
  const problems: string[] = []
  const isTurned = matchMedia('(pointer: coarse) and (orientation: portrait)').matches
  const [width, height] = isTurned ? [screenHeight, screenWidth] : [screenWidth, screenHeight]
  const boxOf = (element: Element) => {
    const box = element.getBoundingClientRect()
    return isTurned ? new DOMRect(box.top, screenWidth - box.right, box.height, box.width) : box
  }
  const elementAt = (x: number, y: number) => (isTurned ? document.elementFromPoint(screenWidth - y, x) : document.elementFromPoint(x, y))
  const middle = (box: DOMRect) => box.top + box.height / 2
  const nameOf = (element: Element | null) => element?.getAttribute('aria-label') ?? element?.textContent?.trim().slice(0, 24) ?? 'ngoài màn hình'
  const canScroll = (element: Element) => /auto|scroll/.test(getComputedStyle(element).overflowY)

  const scrollTo = (button: Element) => {
    for (let box = button.parentElement; box; box = box.parentElement) {
      if (canScroll(box)) box.scrollTop += middle(boxOf(button)) - middle(boxOf(box))
    }
  }
  const checkTouch = (button: Element, box: DOMRect) => {
    const x = box.left + box.width / 2
    const y = middle(box)
    const reach = minTap / 2 - 1
    for (const [dx, dy] of [[0, 0], [-reach, 0], [reach, 0], [0, -reach], [0, reach]]) {
      const hit = elementAt(x + dx, y + dy)
      if (button.contains(hit)) continue
      problems.push(`chạm nút "${nameOf(button)}", lệch tâm (${dx}, ${dy}), lại trúng "${nameOf(hit)}"`)
      return
    }
  }
  const checkButton = (button: Element) => {
    scrollTo(button)
    const box = boxOf(button)
    const size = `${box.width.toFixed(0)}x${box.height.toFixed(0)}`
    if (Math.min(box.width, box.height) < minTap) problems.push(`nút "${nameOf(button)}" chỉ ${size}`)
    if (box.top < -1 || box.bottom > height + 1) problems.push(`nút "${nameOf(button)}" thò ra ngoài theo chiều dọc`)
    checkTouch(button, box)
  }
  /** Chỉ xét chỗ có chữ và nút: khung gỗ, kim đồng hồ là hình trang trí, được phép lấn mép. */
  const hasText = (element: Element) => [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
  const checkWidth = (element: Element) => {
    if (element.tagName !== 'BUTTON' && !hasText(element)) return
    const { left, right } = boxOf(element)
    if (right > left && (left < -1 || right > width + 1)) problems.push(`"${element.className || element.tagName}" tràn ngang, từ ${left.toFixed(0)} tới ${right.toFixed(0)}`)
  }

  document.querySelectorAll('.ui button').forEach((button) => button.checkVisibility() && checkButton(button))
  document.querySelectorAll('.ui, .ui :not(svg *)').forEach(checkWidth)
  return problems
}

function countButtons() {
  return session.page.evaluate(() => [...document.querySelectorAll('.ui button')].filter((button) => button.checkVisibility()).length)
}

/** Lần lặn ở màn thứ hai tạo ra ván lưu, nên màn đầu được kiểm trước và sau đó. */
for (const screen of [TITLE, HUD, MARKET, PAUSED, BLACKOUT, TITLE_SAVED]) {
  test(`${screen.name}: nút nào cũng bấm trúng`, async () => {
    assert.deepEqual(await inspectSizes(screen, findBadButtons), [])
    const found = await countButtons()
    assert.ok(found >= screen.buttons, `màn này mất nút: còn ${found}, ít nhất phải có ${screen.buttons}`)
    assert.deepEqual(session.errors, [])
  })
}

test('màn đầu: thấy trọn tên game', async () => {
  const findHiddenTitle = () => {
    document.querySelector('.title')!.scrollTop = 0
    const box = document.querySelector('.title h1')!.getBoundingClientRect()
    const isTurned = matchMedia('(pointer: coarse) and (orientation: portrait)').matches
    const [boardTop, boardHeight] = isTurned ? [innerWidth - box.right, box.width] : [box.top, box.height]
    // phần tư trên của bảng hiệu là dây treo, được phép khuất
    const top = boardTop + boardHeight / 4
    return top < 0 ? [`tên game bị cắt ${-top.toFixed(0)} px phía trên`] : []
  }
  assert.deepEqual(await inspectSizes(TITLE, findHiddenTitle), [])
})

test('đang lặn: nút không che bảng túi', async () => {
  const findCoveredBag = () => {
    const bag = document.querySelector('.bag')!.getBoundingClientRect()
    // chạm mép dưới 4 px thì không che chữ nào
    const covers = ({ left, right, top, bottom }: DOMRect) => left < bag.right - 4 && right > bag.left + 4 && top < bag.bottom - 4 && bottom > bag.top + 4
    const buttons = [...document.querySelectorAll('.hud button')].filter((button) => covers(button.getBoundingClientRect()))
    return buttons.map((button) => `nút "${button.getAttribute('aria-label') ?? button.textContent}" đè lên bảng túi`)
  }
  assert.deepEqual(await inspectSizes(HUD, findCoveredBag), [])
})

test('chợ: danh sách cân đọc được trọn dòng', { todo: 'lỗi đang mở: ở 568x320 danh sách thấp hơn một dòng' }, async () => {
  const findCutList = () => {
    const list = document.querySelector('.receipt ul')!
    const row = list.querySelector('li')!.offsetHeight
    const problems: string[] = []
    if (list.scrollWidth > list.clientWidth) problems.push(`giá bị cắt ${list.scrollWidth - list.clientWidth} px bên phải`)
    if (list.clientHeight < row) problems.push(`danh sách cao ${list.clientHeight} px, một dòng cần ${row} px`)
    return problems
  }
  assert.deepEqual(await inspectSizes(MARKET, findCutList), [])
})
