import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { getLetter } from '../../../../utils/utils';
import {
  ImpugnacionesExamen,
  PreguntaImpugnada,
} from '../../../models/examen.model';

/** Solicitudes de los alumnos y lo que el profesor puede hacer con cada una. */
@Component({
  selector: 'app-impugnaciones-examen',
  standalone: true,
  imports: [DatePipe, ButtonModule, TagModule],
  templateUrl: './impugnaciones-examen.component.html',
  styleUrl: './impugnaciones-examen.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImpugnacionesExamenComponent {
  impugnaciones = input<ImpugnacionesExamen | null>(null);
  errorCarga = input(false);
  /** Pregunta con una acción en curso: mientras, no se puede pulsar nada. */
  preguntaEnProceso = input<number | null>(null);

  anular = output<number>();
  volverAContar = output<number>();
  mantener = output<number>();
  reintentar = output<void>();

  readonly getLetter = getLetter;

  preguntas = computed(() =>
    [...(this.impugnaciones()?.preguntas ?? [])].sort(
      (a, b) => Number(!this.porRevisar(a)) - Number(!this.porRevisar(b)),
    ),
  );

  porRevisar(pregunta: PreguntaImpugnada): boolean {
    return !pregunta.anulada && pregunta.estado === 'PENDIENTE';
  }
}
