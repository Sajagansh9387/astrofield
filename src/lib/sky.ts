/**
 * Sky-map star field and constellation figures (src/data/sky.json, from d3-celestial, BSD-3-Clause).
 * Loaded lazily after start-up; the sky map shows the bundled guide stars until it arrives.
 */
export interface SkyData {
  /** Stars to mag 5.0 as J2000 RA (hours), Dec (degrees) and magnitude */
  stars: { ra: number; dec: number; mag: number }[]
  /** Constellation figures: IAU abbreviation → polylines of J2000 [RA hours, Dec degrees] */
  figures: { con: string; points: { ra: number; dec: number }[] }[]
  /** Constellation name positions */
  labels: { con: string; name: string; ra: number; dec: number; rank: number }[]
}

let promise: Promise<SkyData | null> | null = null

export function loadSky(): Promise<SkyData | null> {
  promise ??= import('../data/sky.json')
    .then(({ default: d }) => {
      const stars: SkyData['stars'] = []
      for (let i = 0; i + 2 < d.stars.length; i += 3) stars.push({ ra: d.stars[i], dec: d.stars[i + 1], mag: d.stars[i + 2] })
      const figures: SkyData['figures'] = []
      for (const [con, polys] of Object.entries(d.figures as Record<string, number[][]>)) {
        for (const flat of polys) {
          const points: { ra: number; dec: number }[] = []
          for (let i = 0; i + 1 < flat.length; i += 2) points.push({ ra: flat[i], dec: flat[i + 1] })
          figures.push({ con, points })
        }
      }
      const labels = (d.labels as [string, string, number, number, number][]).map(([con, name, ra, dec, rank]) => ({ con, name, ra, dec, rank }))
      return { stars, figures, labels }
    })
    .catch((err) => {
      promise = null
      console.warn('Sky data failed to load', err)
      return null
    })
  return promise
}
