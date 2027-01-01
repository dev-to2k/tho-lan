import type { SyntheticEvent } from 'react'

/** Loài hoặc món chưa có hình thì bỏ trống, không hiện khung ảnh hỏng. */
function hideBroken(event: SyntheticEvent<HTMLImageElement>) {
  event.currentTarget.style.visibility = 'hidden'
}

export function CatchPicture({ species }: { species: string }) {
  return <img src={`./assets/ui/catch/${species}.webp`} alt="" draggable={false} onError={hideBroken} />
}

export function GearPicture({ id }: { id: string }) {
  return <img src={`./assets/ui/gear/${id}.webp`} alt="" draggable={false} onError={hideBroken} />
}

export function TreasurePicture({ id }: { id: string }) {
  return <img src={`./assets/ui/treasure/${id}.webp`} alt="" draggable={false} onError={hideBroken} />
}
