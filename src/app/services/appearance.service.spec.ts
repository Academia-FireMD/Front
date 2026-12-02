import { AppearanceService, APPEARANCE_KEY } from './appearance.service';

describe('AppearanceService', () => {
  let listener: (event: MediaQueryListEvent) => void;
  let media: MediaQueryList;
  beforeEach(() => {
    localStorage.clear();
    media = {
      matches: false,
      addEventListener: jest.fn((_type, fn) => {
        listener = fn as typeof listener;
      }),
    } as unknown as MediaQueryList;
    window.matchMedia = jest.fn(() => media);
  });
  it('empieza claro, persiste la elección y emite el contrato', () => {
    const event = jest.fn();
    window.addEventListener('campus-appearance-change', event);
    const service = new AppearanceService();
    expect(document.documentElement.dataset['campusTheme']).toBe('light');
    service.setPreference('dark');
    expect(localStorage.getItem(APPEARANCE_KEY)).toBe('dark');
    expect(document.documentElement.dataset['campusTheme']).toBe('dark');
    expect(event).toHaveBeenCalledTimes(2);
    window.removeEventListener('campus-appearance-change', event);
  });
  it('sigue el sistema únicamente cuando está seleccionado', () => {
    const service = new AppearanceService();
    service.setPreference('system');
    Object.defineProperty(media, 'matches', {
      value: true,
      configurable: true,
    });
    listener({} as MediaQueryListEvent);
    expect(document.documentElement.dataset['campusTheme']).toBe('dark');
    service.setPreference('light');
    listener({} as MediaQueryListEvent);
    expect(document.documentElement.dataset['campusTheme']).toBe('light');
  });
  it('sigue funcionando sin almacenamiento', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw Error('blocked');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('blocked');
    });
    const service = new AppearanceService();
    service.setPreference('dark');
    expect(document.documentElement.dataset['campusTheme']).toBe('dark');
    jest.restoreAllMocks();
  });
});
