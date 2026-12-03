import {
  CAMPUS_DARK_GROUND,
  CAMPUS_DARK_SURFACE,
  campusPalette,
  contrastRatio,
} from './campus-palette';

describe('campusPalette', () => {
  it('hereda los colores de marca y las superficies al limpiar la paleta oscura', () => {
    const { css } = campusPalette(
      {
        primaryColor: '#ff00ff',
        secondaryColor: '#001105',
        darkPrimaryColor: null,
        darkSecondaryColor: null,
        darkBackgroundColor: null,
        darkSurfaceColor: null,
      },
      'dark',
    );
    expect(css['--primary-color']).toBe('#ff00ff');
    expect(css['--secondary-color']).toBe('#001105');
    expect(css['--surface-ground']).toBe(CAMPUS_DARK_GROUND);
    expect(css['--surface-card']).toBe(CAMPUS_DARK_SURFACE);
  });

  it.each([
    ['#fefefe', '#010101', '#ffffff', '#000000'],
    ['#000000', '#ffffff', '#000000', '#ffffff'],
    ['#0000ff', '#fc0000', '#6f787d', '#777777'],
    ['#fb4331', '#131122', '#fdf10a', '#385d40'],
  ])(
    'mantiene contraste para fondo %s, tarjeta %s y ambos botones',
    (
      darkBackgroundColor,
      darkSurfaceColor,
      darkPrimaryColor,
      darkSecondaryColor,
    ) => {
      const { css } = campusPalette(
        {
          primaryColor: '#ff00ff',
          secondaryColor: '#001105',
          darkPrimaryColor,
          darkSecondaryColor,
          darkBackgroundColor,
          darkSurfaceColor,
        },
        'dark',
      );

      for (const [surface, cssName] of [
        ['ground', 'ground'],
        ['card', 'card'],
        ['overlay', 'overlay'],
        ['hover', 'hover'],
      ]) {
        const background = css[`--surface-${cssName}`];
        for (const token of ['text', 'muted', 'accent', 'secondary-accent']) {
          expect(
            contrastRatio(css[`--campus-${surface}-${token}`], background),
          ).toBeGreaterThanOrEqual(4.5);
        }
        for (const token of ['border', 'primary-border', 'secondary-border']) {
          expect(
            contrastRatio(css[`--campus-${surface}-${token}`], background),
          ).toBeGreaterThanOrEqual(3);
        }
      }

      expect(
        contrastRatio(css['--primary-color-text'], darkPrimaryColor),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(css['--secondary-color-text'], darkSecondaryColor),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );
});
