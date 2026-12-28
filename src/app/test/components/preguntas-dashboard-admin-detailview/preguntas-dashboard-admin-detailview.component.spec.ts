import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { COMMON_TEST_PROVIDERS } from '../../../testing';
import { of } from 'rxjs';
import { LibrilloPdfApiService } from '../../../estudio/previa/librillo-pdf-api.service';
import { Rol } from '../../../shared/models/user.model';


import { PreguntasDashboardAdminDetailviewComponent } from './preguntas-dashboard-admin-detailview.component';

describe('PreguntasDashboardAdminDetailviewComponent', () => {
  let component: PreguntasDashboardAdminDetailviewComponent;
  let fixture: ComponentFixture<PreguntasDashboardAdminDetailviewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [PreguntasDashboardAdminDetailviewComponent],
      providers: [...COMMON_TEST_PROVIDERS],
      schemas: [NO_ERRORS_SCHEMA],
    })
    .compileComponents();

    fixture = TestBed.createComponent(PreguntasDashboardAdminDetailviewComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('conserva el alta privada desde texto del alumno y emite el material creado', async () => {
    const api = TestBed.inject(LibrilloPdfApiService);
    const material = { id: 87 } as any;
    const crear = jest
      .spyOn(api, 'crearMaterial')
      .mockReturnValue(of(material));
    const emit = jest.spyOn(component.preguntaCreada, 'emit');
    const editores = jest
      .spyOn(component as any, 'initEditor')
      .mockImplementation(() => {});
    component.desdeTextoLibrillo = { temaId: 8, texto: 'Texto seleccionado' };
    expect(editores).toHaveBeenCalledWith('Texto seleccionado', '');
    expect(component.expectedRole).toBe(Rol.ALUMNO);
    expect(component.mode).toBe('injected');
    expect(component.respuestas.controls.every((c) => c.enabled)).toBe(true);
    component.formGroup.controls.descripcion.setValue('Pregunta del alumno');
    component.formGroup.controls.respuestaCorrectaIndex.setValue(1);
    await component.crearPregunta();
    expect(crear).toHaveBeenCalledWith(8, 'test', {
      descripcion: 'Pregunta del alumno',
      solucion: 'Texto seleccionado',
      respuestas: ['Texto seleccionado', '', '', ''],
      respuestaCorrectaIndex: 1,
    });
    expect(emit).toHaveBeenCalledWith(material);
  });

  it('no guarda cuando se ha eliminado la respuesta correcta sin elegir otra', async () => {
    const api = TestBed.inject(LibrilloPdfApiService);
    const crear = jest.spyOn(api, 'crearMaterial');
    jest.spyOn(component as any, 'initEditor').mockImplementation(() => {});
    component.desdeTextoLibrillo = { temaId: 8, texto: 'Texto seleccionado' };
    component.formGroup.controls.respuestaCorrectaIndex.setValue(null);
    await expect(component.crearPregunta()).rejects.toThrow(
      'Selecciona la respuesta correcta',
    );
    expect(crear).not.toHaveBeenCalled();
  });
});
