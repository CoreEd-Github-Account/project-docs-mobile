export const brand = {
  burgundy: '#7A0F2E', deepBurgundy: '#5A0B1F', olive: '#556B2F',
  sage: '#8FA779', ivory: '#FAF8F5', gold: '#D4AF7C',
};

export const lightMaterial = {
  canvas: '#F7F4EA',
  cream: '#FFFCF5',
  oat: '#EFEBDF',
  oliveTint: '#E8EAD9',
  divider: '#C2BBAC',
  cashmere: '#D8CEC0',
  mutedSage: '#A4AD91',
  porcelain: '#F5F1E9',
};

export const darkMaterial = {
  brushedGold: '#BBA583',
  silkIvory: '#E8DFD4',
};

export const palettes = {
  light: {
    background: lightMaterial.canvas, surface: lightMaterial.cream, input: '#FFFFFF',
    text: '#201818', muted: '#625B50', border: lightMaterial.divider, accent: brand.olive, error: '#AD243C',
  },
  dark: {
    background: '#000000', surface: '#141416', input: '#1C1C1E',
    text: brand.ivory, muted: '#A1A1A6', border: '#38383A', accent: '#B3C992', error: '#FFACB8',
  },
};

export const dashboard = {
  spacing: { xs: 4, sm: 8, compact: 12, md: 16, lg: 24, xl: 32 },
  radius: { projects: 20, tile: 16, badge: 12, menu: 16 },
  size: { target: 48, badge: 40, moduleBadge: 36, projects: 88, compactProjects: 84, tile: 100, compactTile: 96 },
  typography: {
    hero: { fontSize: 24, lineHeight: 29, fontWeight: '700' },
    projects: { fontSize: 23, lineHeight: 29, fontWeight: '700' },
    subtitle: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
    tile: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
    menu: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  },
  motion: { pressedScale: 0.985, duration: 140 },
  menuShadow: '0 8px 24px rgba(0,0,0,0.24)',
  menuElevation: 4,
  focusWidth: 2,
} as const;

export const dashboardColors = {
  background: '#100D0F',
  surface: '#1B171A',
  inset: '#151214',
  iconSurface: '#151214',
  menu: '#1B171A',
  featured: '#1B171A',
  text: brand.ivory,
  cardText: darkMaterial.silkIvory,
  muted: '#BDB6BB',
  accent: '#B3C992',
  focus: '#B3C992',
  border: '#443A41',
  featuredBorder: `${darkMaterial.brushedGold}88`,
  feedback: 'rgba(250,248,245,0.08)',
  terminal: '#00CE82',
};

export const homePalettes = {
  dark: { ...dashboardColors, brandAccent: dashboardColors.text, oliveBadge: '#2B3324', brandCaption: dashboardColors.accent },
  light: {
    background: palettes.light.background, surface: palettes.light.surface, inset: lightMaterial.porcelain, iconSurface: lightMaterial.oat,
    menu: palettes.light.surface, featured: lightMaterial.oat, text: palettes.light.text, cardText: palettes.light.text, muted: palettes.light.muted,
    accent: brand.deepBurgundy, brandAccent: brand.deepBurgundy, focus: brand.olive, brandCaption: palettes.light.muted,
    border: lightMaterial.cashmere, featuredBorder: lightMaterial.cashmere,
    feedback: 'rgba(90,11,31,0.08)', terminal: dashboardColors.terminal, oliveBadge: lightMaterial.oliveTint,
  },
};

export type HomeColors = typeof homePalettes.dark;

export const libraryPalettes = {
  dark: {
    ...homePalettes.dark,
    heading: homePalettes.dark.text,
    actionSurface: homePalettes.dark.menu,
    filterSelected: '#301923',
    filterText: '#BB7285',
    filterCount: '#CD8296',
    filterInactive: lightMaterial.oliveTint,
  },
  light: {
    ...homePalettes.light,
    inset: '#F0EDE5',
    heading: brand.deepBurgundy,
    cardText: brand.deepBurgundy,
    accent: brand.olive,
    actionSurface: lightMaterial.oliveTint,
    filterSelected: '#F0E3E7',
    filterText: brand.deepBurgundy,
    filterCount: palettes.light.muted,
    filterInactive: palettes.light.muted,
  },
};

export type LibraryColors = typeof libraryPalettes.dark;

export const commandPalettes = {
  dark: {
    syntax: { command: '#6DEAB2', symbol: '#56DBAD', flag: '#7BDFF6', argument: '#E1DCE1', quote: '#F4CA82', space: undefined },
  },
  light: {
    syntax: { command: '#116341', symbol: '#186347', flag: '#005B78', argument: '#352B35', quote: '#804900', space: undefined },
  },
} as const;
