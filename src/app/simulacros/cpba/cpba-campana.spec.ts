import {
  CPBA_CAMPANA_APERTURA_ISO,
  CPBA_CAMPANA_CIERRE_ISO,
  CPBA_CAMPANA_SKU,
  esExamenCampanaCpba,
  esSkuCampanaCpba,
  esTramoFinalCampana,
  etiquetaEstadoCampana,
  fechaHoraMadrid,
  formatearCuentaAtras,
  horaMadrid,
  restanteMs,
  resultadosCampanaDisponibles,
} from './cpba-campana';

describe('Campaña CPBA · contrato y utilidades', () => {
  it('identifica el SKU exacto y los exámenes de campaña sin depender del ID', () => {
    expect(CPBA_CAMPANA_SKU).toBe('CPBA-SIMULACRO-GRATIS-2026');
    expect(esSkuCampanaCpba('CPBA-SIMULACRO-GRATIS-2026')).toBe(true);
    expect(esSkuCampanaCpba('CPBA-SIMULACRO-GRATIS-2026-COPIA')).toBe(false);
    expect(esExamenCampanaCpba({ woocommerceSku: CPBA_CAMPANA_SKU })).toBe(
      true,
    );
    expect(esExamenCampanaCpba({ cpba: null, woocommerceSku: 'OTRO' })).toBe(
      false,
    );
    expect(
      esExamenCampanaCpba({
        woocommerceSku: 'OTRO',
        cpba: {
          apertura: CPBA_CAMPANA_APERTURA_ISO,
          cierre: CPBA_CAMPANA_CIERRE_ISO,
          estado: 'ESPERA',
        },
      }),
    ).toBe(true);
  });

  it('muestra las fechas oficiales en hora de Madrid (07:00 y 21:00)', () => {
    expect(fechaHoraMadrid(CPBA_CAMPANA_APERTURA_ISO)).toBe(
      '28 de diciembre de 2026 a las 07:00 (Madrid)',
    );
    expect(fechaHoraMadrid(CPBA_CAMPANA_CIERRE_ISO)).toBe(
      '30 de diciembre de 2026 a las 21:00 (Madrid)',
    );
    expect(horaMadrid(CPBA_CAMPANA_CIERRE_ISO)).toBe('21:00');
  });

  it('formatea cuentas atrás y acota el restante a cero', () => {
    expect(formatearCuentaAtras(3_661_000)).toBe('01:01:01');
    expect(formatearCuentaAtras(90_000_000)).toBe('1d 01:00:00');
    expect(formatearCuentaAtras(-500)).toBe('00:00:00');
    expect(
      restanteMs(
        CPBA_CAMPANA_CIERRE_ISO,
        new Date(CPBA_CAMPANA_APERTURA_ISO).getTime(),
      ),
    ).toBe(
      new Date(CPBA_CAMPANA_CIERRE_ISO).getTime() -
        new Date(CPBA_CAMPANA_APERTURA_ISO).getTime(),
    );
    expect(
      restanteMs(CPBA_CAMPANA_CIERRE_ISO, Date.now() + 10_000_000_000),
    ).toBe(0);
  });

  it('marca el tramo final solo cuando queda una hora o menos antes del cierre', () => {
    const cierre = new Date(CPBA_CAMPANA_CIERRE_ISO).getTime();
    expect(
      esTramoFinalCampana(CPBA_CAMPANA_CIERRE_ISO, cierre - 90 * 60_000),
    ).toBe(false);
    expect(
      esTramoFinalCampana(CPBA_CAMPANA_CIERRE_ISO, cierre - 30 * 60_000),
    ).toBe(true);
    expect(esTramoFinalCampana(CPBA_CAMPANA_CIERRE_ISO, cierre)).toBe(false);
  });

  it('solo permite resultados con el examen cerrado o en estado RESULTADOS', () => {
    const cierre = new Date(CPBA_CAMPANA_CIERRE_ISO).getTime();
    const base = {
      estado: 'ENTREGADO' as const,
      cierre: CPBA_CAMPANA_CIERRE_ISO,
    };
    expect(resultadosCampanaDisponibles(base, cierre - 1)).toBe(false);
    expect(resultadosCampanaDisponibles(base, cierre)).toBe(true);
    expect(
      resultadosCampanaDisponibles(
        { estado: 'RESULTADOS', cierre: CPBA_CAMPANA_CIERRE_ISO },
        cierre - 10_000,
      ),
    ).toBe(true);
    expect(
      resultadosCampanaDisponibles(
        { estado: 'CERRADO', cierre: CPBA_CAMPANA_CIERRE_ISO },
        cierre + 10_000,
      ),
    ).toBe(false);
  });

  it('expone etiquetas legibles para los estados de campaña', () => {
    expect(etiquetaEstadoCampana('SIN_ACCESO')).toBe('Sin acceso');
    expect(etiquetaEstadoCampana('ESPERA')).toBe('En espera');
    expect(etiquetaEstadoCampana('DISPONIBLE')).toBe('Disponible');
    expect(etiquetaEstadoCampana('EN_CURSO')).toBe('En curso');
    expect(etiquetaEstadoCampana('ENTREGADO')).toBe('Entrega registrada');
    expect(etiquetaEstadoCampana('CERRADO')).toBe('Cerrado');
    expect(etiquetaEstadoCampana('RESULTADOS')).toBe('Resultados disponibles');
  });
});
