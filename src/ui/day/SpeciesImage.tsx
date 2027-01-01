import type { CareerSpecies } from '../../game/career/types.ts'
import lobster from './tex/green_lobster.webp'
import crab from './tex/king_crab.webp'
import shell from './tex/top_shell.webp'

const SPECIES_IMAGE: Partial<Record<CareerSpecies, string>> = { green_lobster: lobster, top_shell: shell, king_crab: crab }

/** Loài chưa có hình thì để trống. */
export function SpeciesImage({ id }: { id: CareerSpecies }) {
  return <img className="species" src={SPECIES_IMAGE[id]} alt="" hidden={!SPECIES_IMAGE[id]} />
}
