import { lightInnerCard } from '@/theme/colors';

type ProjectPreviewCardColors = {
  surface: string;
  inset: string;
  border: string;
};

export function getProjectPreviewCardSurfaces(
  colors: ProjectPreviewCardColors,
  appearance: 'light' | 'dark',
) {
  return {
    outer: {
      backgroundColor: `${colors.surface}CC`,
      borderColor: `${colors.border}80`,
    },
    inner: appearance === 'light'
      ? lightInnerCard
      : {
          backgroundColor: colors.inset,
          borderColor: `${colors.border}59`,
        },
  };
}
