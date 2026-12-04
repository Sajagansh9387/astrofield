// Annual meteor showers (IMO working list). Solar longitudes are J2000.0.
export interface MeteorShower {
  id: string;
  name: string;
  /** Solar longitude of peak (deg, J2000) */
  peakSolarLon: number;
  /** Activity window (MM-DD, inclusive) */
  start: string;
  end: string;
  zhr: number;
  /** Radiant at peak (J2000) */
  ra: number;
  dec: number;
  speed: number;
  /** Population index r */
  r: number;
  /** Peak sharpness: e-folding width in days */
  width: number;
  parent: string;
  notes: string;
}

export const METEOR_SHOWERS: MeteorShower[] = [
  { id: 'QUA', name: 'Quadrantids', peakSolarLon: 283.15, start: '12-28', end: '01-12', zhr: 80, ra: 15.33, dec: 49.5, speed: 41, r: 2.1, width: 0.5, parent: 'asteroid 2003 EH1', notes: 'Very sharp peak lasting only a few hours; radiant in northern Boötes rises late in the night.' },
  { id: 'LYR', name: 'Lyrids', peakSolarLon: 32.32, start: '04-14', end: '04-30', zhr: 18, ra: 18.07, dec: 34, speed: 49, r: 2.1, width: 1.0, parent: 'comet C/1861 G1 (Thatcher)', notes: 'Bright, fast meteors from near Vega; occasional surprise outbursts.' },
  { id: 'ETA', name: 'Eta Aquariids', peakSolarLon: 45.5, start: '04-19', end: '05-28', zhr: 50, ra: 22.53, dec: -1, speed: 66, r: 2.4, width: 3.0, parent: 'comet 1P/Halley', notes: 'Best from the tropics and southern hemisphere in the last 2 hours before dawn.' },
  { id: 'SDA', name: 'Southern Delta Aquariids', peakSolarLon: 127, start: '07-12', end: '08-23', zhr: 25, ra: 22.67, dec: -16, speed: 41, r: 2.5, width: 4.0, parent: 'comet 96P/Machholz', notes: 'Faint meteors; broad maximum, favours southern and tropical sites.' },
  { id: 'CAP', name: 'Alpha Capricornids', peakSolarLon: 127, start: '07-03', end: '08-15', zhr: 5, ra: 20.47, dec: -10, speed: 23, r: 2.5, width: 4.0, parent: 'comet 169P/NEAT', notes: 'Low rates but slow, bright fireballs.' },
  { id: 'PER', name: 'Perseids', peakSolarLon: 140.0, start: '07-17', end: '08-24', zhr: 100, ra: 3.2, dec: 58, speed: 59, r: 2.2, width: 2.0, parent: 'comet 109P/Swift–Tuttle', notes: 'The most popular shower: warm nights, fast bright meteors with trains.' },
  { id: 'DRA', name: 'Draconids', peakSolarLon: 195.4, start: '10-06', end: '10-10', zhr: 10, ra: 17.47, dec: 54, speed: 20, r: 2.6, width: 0.5, parent: 'comet 21P/Giacobini–Zinner', notes: 'Evening shower; usually weak but capable of storms.' },
  { id: 'STA', name: 'Southern Taurids', peakSolarLon: 197, start: '09-10', end: '11-20', zhr: 5, ra: 2.13, dec: 9, speed: 27, r: 2.3, width: 8.0, parent: 'comet 2P/Encke', notes: 'Slow, long-lasting activity; known for fireballs.' },
  { id: 'ORI', name: 'Orionids', peakSolarLon: 208, start: '10-02', end: '11-07', zhr: 20, ra: 6.33, dec: 16, speed: 66, r: 2.5, width: 3.0, parent: 'comet 1P/Halley', notes: 'Fast meteors from above Betelgeuse after midnight.' },
  { id: 'NTA', name: 'Northern Taurids', peakSolarLon: 230, start: '10-20', end: '12-10', zhr: 5, ra: 3.87, dec: 22, speed: 29, r: 2.3, width: 8.0, parent: 'comet 2P/Encke', notes: 'Slow fireballs, best around midnight.' },
  { id: 'LEO', name: 'Leonids', peakSolarLon: 235.27, start: '11-06', end: '11-30', zhr: 15, ra: 10.2, dec: 22, speed: 71, r: 2.5, width: 1.0, parent: 'comet 55P/Tempel–Tuttle', notes: 'The fastest meteors of the year; radiant in Leo’s Sickle rises around midnight.' },
  { id: 'GEM', name: 'Geminids', peakSolarLon: 262.2, start: '12-04', end: '12-20', zhr: 150, ra: 7.47, dec: 32, speed: 35, r: 2.6, width: 1.2, parent: 'asteroid 3200 Phaethon', notes: 'The richest annual shower: bright, slow, multi-coloured meteors all night long.' },
  { id: 'URS', name: 'Ursids', peakSolarLon: 270.7, start: '12-17', end: '12-26', zhr: 10, ra: 14.47, dec: 76, speed: 33, r: 3.0, width: 0.8, parent: 'comet 8P/Tuttle', notes: 'Circumpolar radiant near Kochab; best for northern observers.' },
];
