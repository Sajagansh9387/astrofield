// Annual meteor showers (IMO working list): the major showers plus the minor ones. Solar longitudes are J2000.0.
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
  // Minor showers (IMO working list): low rates, worth a look from a dark site or as a bonus on a clear night.
  { id: 'ACE', name: 'Alpha Centaurids', peakSolarLon: 319.2, start: '01-31', end: '02-20', zhr: 6, ra: 14.0, dec: -59, speed: 58, r: 2.0, width: 1.5, parent: 'unknown', notes: 'A southern shower with occasional bright meteors and outbursts.' },
  { id: 'GNO', name: 'Gamma Normids', peakSolarLon: 354, start: '02-25', end: '03-28', zhr: 6, ra: 15.93, dec: -50, speed: 56, r: 2.4, width: 2.0, parent: 'unknown', notes: 'Southern-hemisphere shower; the radiant rises after midnight.' },
  { id: 'PPU', name: 'Pi Puppids', peakSolarLon: 33.5, start: '04-15', end: '04-28', zhr: 5, ra: 7.33, dec: -45, speed: 18, r: 2.0, width: 0.5, parent: 'comet 26P/Grigg–Skjellerup', notes: 'Very slow meteors; variable, strongest in years when the parent comet is near perihelion. Evening radiant for southern observers.' },
  { id: 'ELY', name: 'Eta Lyrids', peakSolarLon: 48.4, start: '05-03', end: '05-14', zhr: 3, ra: 19.13, dec: 44, speed: 43, r: 3.0, width: 2.0, parent: 'comet C/1983 H1 (IRAS–Araki–Alcock)', notes: 'Weak northern shower from near Vega, best before dawn.' },
  { id: 'JBO', name: 'June Boötids', peakSolarLon: 95.7, start: '06-22', end: '07-02', zhr: 2, ra: 14.93, dec: 48, speed: 18, r: 2.2, width: 0.5, parent: 'comet 7P/Pons–Winnecke', notes: 'Usually almost inactive, but produced surprise outbursts of 50–100/h in 1998 and 2004. Very slow meteors.' },
  { id: 'PAU', name: 'Piscis Austrinids', peakSolarLon: 125, start: '07-15', end: '08-10', zhr: 5, ra: 22.73, dec: -30, speed: 35, r: 3.2, width: 3.0, parent: 'unknown', notes: 'Southern shower that overlaps the Delta Aquariids; radiant near Fomalhaut.' },
  { id: 'KCG', name: 'Kappa Cygnids', peakSolarLon: 145, start: '08-03', end: '08-28', zhr: 3, ra: 19.07, dec: 59, speed: 23, r: 3.0, width: 3.0, parent: 'asteroid 2008 ED69 (suggested)', notes: 'Slow meteors and the odd fireball while the Perseids are winding down; enhanced activity some years.' },
  { id: 'AUR', name: 'Alpha Aurigids', peakSolarLon: 158.6, start: '08-28', end: '09-05', zhr: 6, ra: 6.07, dec: 39, speed: 66, r: 2.5, width: 0.6, parent: 'comet C/1911 N1 (Kiess)', notes: 'Short, sharp peak with occasional outbursts; radiant near Capella, best before dawn.' },
  { id: 'SPE', name: 'September Epsilon Perseids', peakSolarLon: 166.7, start: '09-05', end: '09-21', zhr: 5, ra: 3.2, dec: 40, speed: 64, r: 3.0, width: 1.5, parent: 'unknown', notes: 'Fast meteors from near Algol after midnight; occasional short outbursts.' },
  { id: 'OCT', name: 'October Camelopardalids', peakSolarLon: 192.58, start: '10-05', end: '10-06', zhr: 5, ra: 10.93, dec: 79, speed: 47, r: 2.5, width: 0.3, parent: 'unknown long-period comet', notes: 'A brief, circumpolar northern shower lasting only hours.' },
  { id: 'EGE', name: 'Epsilon Geminids', peakSolarLon: 205, start: '10-14', end: '10-27', zhr: 3, ra: 6.8, dec: 27, speed: 70, r: 3.0, width: 2.0, parent: 'unknown', notes: 'Fast meteors close to the Orionid radiant; hard to tell apart.' },
  { id: 'LMI', name: 'Leonis Minorids', peakSolarLon: 211, start: '10-19', end: '10-27', zhr: 2, ra: 10.8, dec: 37, speed: 62, r: 3.0, width: 1.5, parent: 'comet C/1739 K1 (Zanotti)', notes: 'Weak shower for the hours before dawn.' },
  { id: 'AMO', name: 'Alpha Monocerotids', peakSolarLon: 239.32, start: '11-15', end: '11-25', zhr: 5, ra: 7.8, dec: 1, speed: 65, r: 2.4, width: 0.2, parent: 'unknown long-period comet', notes: 'Normally weak, but short storms of hundreds per hour occurred in 1925, 1935, 1985 and 1995. Peak lasts under an hour.' },
  { id: 'PHO', name: 'Phoenicids', peakSolarLon: 250.0, start: '11-28', end: '12-09', zhr: 5, ra: 1.2, dec: -53, speed: 18, r: 2.8, width: 0.5, parent: 'comet 289P/Blanpain', notes: 'Slow southern meteors; strong outbursts in 1956 and 2014. Evening radiant.' },
  { id: 'PUP', name: 'Puppid-Velids', peakSolarLon: 255, start: '12-01', end: '12-15', zhr: 10, ra: 8.2, dec: -45, speed: 40, r: 2.9, width: 3.0, parent: 'unknown', notes: 'A complex of southern radiants with some bright meteors.' },
  { id: 'MON', name: 'December Monocerotids', peakSolarLon: 257, start: '11-27', end: '12-20', zhr: 3, ra: 6.8, dec: 8, speed: 41, r: 3.0, width: 3.0, parent: 'comet C/1917 F1 (Mellish)', notes: 'Faint meteors that share the sky with the Geminids.' },
  { id: 'HYD', name: 'Sigma Hydrids', peakSolarLon: 257, start: '11-22', end: '01-04', zhr: 7, ra: 8.33, dec: 2, speed: 58, r: 3.0, width: 4.0, parent: 'unknown', notes: 'Fast meteors after midnight; a useful extra before the Geminid peak.' },
  { id: 'COM', name: 'Coma Berenicids', peakSolarLon: 264, start: '12-12', end: '12-23', zhr: 3, ra: 11.67, dec: 18, speed: 65, r: 3.0, width: 2.0, parent: 'unknown', notes: 'Weak, fast meteors in the early morning.' },
  { id: 'DLM', name: 'December Leonis Minorids', peakSolarLon: 268, start: '12-05', end: '02-04', zhr: 5, ra: 10.73, dec: 30, speed: 64, r: 3.0, width: 6.0, parent: 'unknown', notes: 'Long-lasting, low-rate activity through the winter mornings.' },
];
