import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { COMMON_TEST_PROVIDERS } from '../../../testing';
import { of } from 'rxjs';
import { LibrilloPdfApiService } from '../../../estudio/previa/librillo-pdf-api.service';
import { Rol } from '../../../shared/models/user.model';

import { FlashcardDetailviewAdminComponent } from './flashcard-detailview-admin.component';

describe('FlashcardDetailviewAdminComponent', () => {
  let component: FlashcardDetailviewAdminComponent;
  let fixture: ComponentFixture<FlashcardDetailviewAdminComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [FlashcardDetailviewAdminComponent],
      providers: [...COMMON_TEST_PROVIDERS],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(FlashcardDetailviewAdminComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('conserva el alta privada desde texto del alumno y emite la tarjeta creada', async () => {
    const api = TestBed.inject(LibrilloPdfApiService);
    const material = { id: 88 } as any;
    const crear = jest
      .spyOn(api, 'crearMaterial')
      .mockReturnValue(of(material));
    const emit = jest.spyOn(component.flashcardCreada, 'emit');
    const editores = jest
      .spyOn(component as any, 'initEditor')
      .mockImplementation(() => {});
    component.desdeTextoLibrillo = { temaId: 9, texto: 'Texto seleccionado' };
    expect(editores).toHaveBeenCalledWith('Texto seleccionado', '');
    expect(component.expectedRole).toBe(Rol.ALUMNO);
    expect(component.mode).toBe('injected');
    component.formGroup.controls.descripcion.setValue('Frente de tarjeta');
    await component.crearFlashcard();
    expect(crear).toHaveBeenCalledWith(9, 'flashcards', {
      descripcion: 'Frente de tarjeta',
      solucion: 'Texto seleccionado',
    });
    expect(emit).toHaveBeenCalledWith(material);
  });

  // Regresion: el checkbox "Crear otra" quedaba con una zona pulsable de 20x20,
  // imposible de marcar con el dedo (reportado por Raul, 2026-07-16). La clase
  // .checkbox-touch es la que la lleva a 44x44; si alguien la quita, el bug vuelve.
  it('envuelve el checkbox "Crear otra" en .checkbox-touch junto a su label', () => {
    const route = TestBed.inject(ActivatedRoute);
    (route.snapshot.paramMap.get as jest.Mock).mockReturnValue('new');
    component.mode = 'edit';
    fixture.detectChanges();

    const wrapper = fixture.nativeElement.querySelector('.checkbox-touch');
    expect(wrapper).toBeTruthy();
    expect(wrapper.querySelector('p-checkbox')).toBeTruthy();
    expect(wrapper.querySelector('label[for="crearOtra"]')).toBeTruthy();
  });
});
